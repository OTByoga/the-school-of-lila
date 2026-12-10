import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Sliders,
  LogOut,
  Wrench,
  Radio,
  Volume2,
  VolumeX,
  AudioLines,
  ExternalLink,
  MonitorUp,
  MonitorOff,
  RefreshCw,
} from 'lucide-react';
import {
  type ShalaSession,
  type ShalaUserProfile,
  type GuestIdentity,
  type ChatMessage,
  type MatPresence,
  type HostSceneId,
  type InstrumentHook,
  type LiveKitConfig,
  canUseCompanionCam,
  getModeLabel,
  formatShortClock,
  getTodayFV30Theme,
} from '../types/shala';
import {
  subscribeSessionMessages,
  sendSessionMessage,
  subscribeSessionPresence,
  setMatPresence,
  removeMatPresence,
  resolveShalaMediaUrl,
} from '../lib/firebase';
import {
  ShalaLiveKitController,
  loadLiveKitConfig,
  saveLiveKitConfig,
  requestLiveKitToken,
  type RemoteParticipantView,
} from '../lib/livekit';
import {
  ShalaAudioMixer,
  getBlockedFrameMediaFeatures,
  type MixerSnapshot,
} from '../lib/audioMixer';
import { ObsAudioMixer, type VideoDeviceOption } from './ObsAudioMixer';

const LS_CAM_DEVICE_ID = 'shala_webcam_device_id';

function formatWebcamLabel(rawLabel: string, index: number): string {
  const cleaned = String(rawLabel || '')
    .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '')
    .trim();
  return cleaned || `Camera ${index + 1}`;
}

function isObsOrRearCamera(label: string): boolean {
  return /obs|virtual|back|rear|environment/i.test(label);
}

interface LiveStageProps {
  session: ShalaSession;
  user: ShalaUserProfile | null;
  guest: GuestIdentity | null;
  isHost: boolean;
  isLooperMixActive: boolean;
  isCloudFallback: boolean;
  onOpenLooper: () => void;
  onEndSession: (sessionId: string) => Promise<void>;
  onLeaveRoom: () => void;
  onUpdateSession: (sessionId: string, patch: Partial<ShalaSession>) => Promise<void>;
  onRegisterLooperTrackHandler?: (handler: (enabled: boolean, track: MediaStreamTrack | null) => void) => void;
}

const RemoteAudioTrackEl: React.FC<{ track: MediaStreamTrack }> = ({ track }) => {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    el.play().catch(() => {});
    return () => {
      el.srcObject = null;
    };
  }, [track]);

  return <audio ref={audioRef} autoPlay playsInline />;
};

const RemoteVideoTile: React.FC<{
  participant: RemoteParticipantView;
  compact?: boolean;
  preferScreenShare?: boolean;
  contain?: boolean;
}> = ({ participant, compact, preferScreenShare, contain }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const activeVideoTrack = preferScreenShare
    ? participant.screenShareTrack || participant.videoTrack
    : participant.videoTrack || participant.screenShareTrack;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (activeVideoTrack) {
      el.srcObject = new MediaStream([activeVideoTrack]);
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [activeVideoTrack]);

  return (
    <div className="relative aspect-video bg-[#0A0C0B] border border-[#E8E6DF]/[0.1] rounded-[10px] overflow-hidden">
      {activeVideoTrack ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full ${contain ? 'object-contain bg-black' : 'object-cover'}`}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-[#141716] text-[#A5A39B] text-xs font-medium">
          {participant.name}
        </div>
      )}
      {!compact &&
        participant.audioTracks.map((t) => <RemoteAudioTrackEl key={t.id} track={t} />)}
      <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-[#111312]/80 border border-[#E8E6DF]/10 text-[#E8E6DF] text-[11px] rounded-[5px]">
        {participant.name}
        {participant.isHost ? ' · Host' : ''}
      </div>
    </div>
  );
};

export const LiveStage: React.FC<LiveStageProps> = ({
  session,
  user,
  guest,
  isHost,
  isLooperMixActive,
  isCloudFallback,
  onOpenLooper,
  onEndSession,
  onLeaveRoom,
  onUpdateSession,
  onRegisterLooperTrackHandler,
}) => {
  const todayTheme = getTodayFV30Theme();

  // Local camera (FV Studio DirectShow + OBS Virtual Cam logic) & Audio Mixer state
  const [camEnabled, setCamEnabled] = useState(false);
  const [camMirrored, setCamMirrored] = useState(true);
  const [videoDevices, setVideoDevices] = useState<VideoDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_CAM_DEVICE_ID) || '';
    } catch {
      return '';
    }
  });
  const [activeCameraLabel, setActiveCameraLabel] = useState('');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Broadcast Mode: Full-HD Tab Share (FV Studio / YOGAFUNC) + auto-linked stereo audio
  const [broadcastTabStream, setBroadcastTabStream] = useState<MediaStream | null>(null);
  const [broadcastSourceLabel, setBroadcastSourceLabel] = useState('');
  const [broadcastResolution, setBroadcastResolution] = useState('');
  const [broadcastHasAudio, setBroadcastHasAudio] = useState(false);

  // OBS-style Audio Mixer instance (persists cleanly for this LiveStage mount)
  const mixerRef = useRef<ShalaAudioMixer | null>(null);
  if (!mixerRef.current) {
    mixerRef.current = new ShalaAudioMixer();
  }
  const [mixerSnap, setMixerSnap] = useState<MixerSnapshot>(() => mixerRef.current!.getSnapshot());
  const [showAudioMixer, setShowAudioMixer] = useState(false);

  const micEnabled = mixerSnap.channels.mic.active && !mixerSnap.channels.mic.muted;

  const [remoteParticipants, setRemoteParticipants] = useState<RemoteParticipantView[]>([]);
  const [lkStatus, setLkStatus] = useState<'preview' | 'connecting' | 'connected' | 'error'>('preview');
  const [lkError, setLkError] = useState<string | null>(null);
  const [lkConfig, setLkConfig] = useState<LiveKitConfig>(() => loadLiveKitConfig());
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);

  // Host Console ("OBS in the Browser") state
  const [showTechConsole, setShowTechConsole] = useState(false);
  const [activeScene, setActiveScene] = useState<HostSceneId>('live_camera');
  const [instrumentHook, setInstrumentHook] = useState<InstrumentHook>('fv_studio');
  const [overlayEnabled, setOverlayEnabled] = useState(false);
  const [overlayText, setOverlayText] = useState(
    session.dailyFocus || `#FV30plus · ${todayTheme.code} ${todayTheme.focus}`
  );
  const [guestLinkCopied, setGuestLinkCopied] = useState(false);
  const [endingSession, setEndingSession] = useState(false);

  // Synced Restream state
  const [resolvedVideoUrl, setResolvedVideoUrl] = useState<string>('');
  const [restreamMuted, setRestreamMuted] = useState(false);
  const [restreamOffsetSec, setRestreamOffsetSec] = useState<number>(0);
  const [videoDurationSec, setVideoDurationSec] = useState<number>(0);
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);

  // Chat & "On the mat" presence
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [presenceList, setPresenceList] = useState<MatPresence[]>([]);
  const [onTheMat, setOnTheMat] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const stageWrapRef = useRef<HTMLDivElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const dockCamVideoRef = useRef<HTMLVideoElement>(null);
  const broadcastVideoRef = useRef<HTMLVideoElement>(null);
  const companionSelfVideoRef = useRef<HTMLVideoElement>(null);
  const restreamVideoRef = useRef<HTMLVideoElement>(null);
  const programCanvasRef = useRef<HTMLCanvasElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const lkControllerRef = useRef<ShalaLiveKitController | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const broadcastTabStreamRef = useRef<MediaStream | null>(null);
  const canvasLoopRef = useRef<number | null>(null);

  const identityUid = user ? user.uid : guest ? 'guest' : '';
  const identityPresenceId = user ? user.uid : guest ? guest.guestId : '';
  const identityName = user ? user.username : guest ? guest.displayName : '';
  const canInteract = Boolean(identityName);

  const isRestream = session.mode === 'restream';
  const isBroadcast = session.mode === 'broadcast';
  const companionEligible = Boolean(
    isRestream && session.allowCompanionCams && user && canUseCompanionCam(user)
  );
  const canToggleCamera = isHost
    ? true
    : session.mode === 'mysore' || session.mode === 'popup'
    ? canInteract
    : companionEligible;
  const canToggleMic = isRestream
    ? false
    : isHost
    ? true
    : session.mode === 'mysore' || session.mode === 'popup'
    ? canInteract
    : false;

  useEffect(() => {
    const unsubMsgs = subscribeSessionMessages(session.id, setMessages);
    const unsubPresence = subscribeSessionPresence(session.id, (list) => {
      setPresenceList(list);
      if (identityPresenceId) {
        setOnTheMat(list.some((p) => p.id === identityPresenceId));
      }
    });
    return () => {
      unsubMsgs();
      unsubPresence();
    };
  }, [session.id, identityPresenceId]);

  useEffect(() => {
    if (!identityPresenceId || !identityName) return;
    setMatPresence(session.id, {
      id: identityPresenceId,
      uid: identityUid,
      displayName: identityName,
      isGuest: Boolean(guest && !user),
      guestToken: guest?.guestToken,
      isHost,
      camOn: camEnabled,
    });
    setOnTheMat(true);

    return () => {
      removeMatPresence(session.id, identityPresenceId).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id, identityPresenceId, identityName]);

  useEffect(() => {
    if (!onTheMat || !identityPresenceId || !identityName) return;
    setMatPresence(session.id, {
      id: identityPresenceId,
      uid: identityUid,
      displayName: identityName,
      isGuest: Boolean(guest && !user),
      guestToken: guest?.guestToken,
      isHost,
      camOn: camEnabled,
    }).catch(() => {});
  }, [camEnabled, onTheMat, session.id, identityPresenceId, identityUid, identityName, guest, user, isHost]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  useEffect(() => {
    if (!isRestream || !session.videoUrl) {
      setResolvedVideoUrl('');
      return;
    }
    let cancelled = false;
    setVideoLoadFailed(false);
    resolveShalaMediaUrl(session.videoUrl).then((url) => {
      if (!cancelled) setResolvedVideoUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [isRestream, session.videoUrl]);

  useEffect(() => {
    if (!isRestream) return;
    const waveStartMs = session.startedAt || session.scheduledAt;

    const syncClock = () => {
      const elapsedSec = Math.max(0, (Date.now() - waveStartMs) / 1000);
      setRestreamOffsetSec(elapsedSec);
      const vid = restreamVideoRef.current;
      if (vid && vid.readyState >= 1) {
        const dur = vid.duration && Number.isFinite(vid.duration) ? vid.duration : 0;
        const target = dur > 0 ? Math.min(elapsedSec, Math.max(0, dur - 0.25)) : elapsedSec;
        if (Math.abs(vid.currentTime - target) > 1.25) {
          try {
            vid.currentTime = target;
          } catch {
            // ignore seek error before metadata
          }
        }
        if (vid.paused && (dur === 0 || elapsedSec < dur)) {
          vid.play().catch(() => {});
        }
      }
    };

    syncClock();
    const timer = window.setInterval(syncClock, 1000);
    return () => window.clearInterval(timer);
  }, [isRestream, session.startedAt, session.scheduledAt]);

  const connectLiveKitIfConfigured = useCallback(async () => {
    if (!lkConfig.tokenEndpoint) {
      setLkStatus('preview');
      return;
    }
    setLkStatus('connecting');
    setLkError(null);
    try {
      const res = await requestLiveKitToken({
        endpoint: lkConfig.tokenEndpoint,
        sessionId: session.id,
        guestToken: guest?.guestToken,
        guestName: guest?.displayName,
      });
      const wsUrl = res.wsUrl || lkConfig.wsUrl;
      if (!wsUrl || !res.token) {
        throw new Error('LiveKit token response missing wsUrl or token');
      }
      if (!lkControllerRef.current) {
        lkControllerRef.current = new ShalaLiveKitController(
          setRemoteParticipants,
          (canPlay) => setAudioPlaybackBlocked(!canPlay)
        );
      }
      await lkControllerRef.current.connect(wsUrl, res.token);
      setLkStatus('connected');

      // Publish any already-active tracks from our unified media engines immediately
      const activeBroadcastVideo = broadcastTabStreamRef.current?.getVideoTracks?.()[0];
      if (activeBroadcastVideo) {
        lkControllerRef.current.publishBroadcastVideoTrack(activeBroadcastVideo).catch(() => {});
      }
      const activeCamTrack = localStreamRef.current?.getVideoTracks?.()[0];
      if (activeCamTrack) {
        lkControllerRef.current.publishCameraTrack(activeCamTrack).catch(() => {});
      }
      const activeVoiceTrack = mixerRef.current?.getVoiceTrack?.();
      if (activeVoiceTrack) {
        lkControllerRef.current.publishVoiceTrack(activeVoiceTrack).catch(() => {});
      }
      const activeMusicTrack = mixerRef.current?.getMusicBusTrack?.();
      if (activeMusicTrack) {
        lkControllerRef.current.publishMusicBusTrack(activeMusicTrack).catch(() => {});
      }
    } catch (err) {
      setLkStatus('error');
      setLkError(err instanceof Error ? err.message : 'Unable to connect to LiveKit');
    }
  }, [lkConfig.tokenEndpoint, lkConfig.wsUrl, session.id, guest]);

  // Subscribe to OBS-style Audio Mixer state & wire BOTH Voice Bus + Stereo Music Bus to LiveKit
  useEffect(() => {
    const mixer = mixerRef.current;
    if (!mixer) return;
    const unsubSnap = mixer.subscribe(setMixerSnap);
    const unsubTracks = mixer.onTracksChange(({ voiceTrack, musicTrack }) => {
      if (!lkControllerRef.current?.isConnected()) return;
      if (voiceTrack) {
        lkControllerRef.current.publishVoiceTrack(voiceTrack).catch(() => {});
      } else {
        lkControllerRef.current.unpublishVoiceTrack().catch(() => {});
      }
      if (musicTrack) {
        lkControllerRef.current.publishMusicBusTrack(musicTrack).catch(() => {});
      } else {
        lkControllerRef.current.unpublishMusicBusTrack().catch(() => {});
      }
    });
    return () => {
      unsubSnap();
      unsubTracks();
    };
  }, []);

  // Dispose mixer cleanly when leaving the LiveStage
  useEffect(() => {
    return () => {
      mixerRef.current?.dispose();
    };
  }, []);

  // Enumerate cameras (matching FV Studio's DirectShow & OBS Virtual Cam scanner)
  const refreshVideoDevices = useCallback(async (activeDeviceId = '') => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const cams = all
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => {
          const label = formatWebcamLabel(d.label, idx);
          return {
            deviceId: d.deviceId,
            label,
            isObsOrVirtual: isObsOrRearCamera(label),
          };
        });
      setVideoDevices(cams);
      if (activeDeviceId && cams.some((c) => c.deviceId === activeDeviceId)) {
        setSelectedCameraId(activeDeviceId);
      }
    } catch {
      // ignore enumeration errors
    }
  }, []);

  useEffect(() => {
    refreshVideoDevices();
    const onChange = () => refreshVideoDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', onChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', onChange);
    };
  }, [refreshVideoDevices]);

  useEffect(() => {
    connectLiveKitIfConfigured();
    return () => {
      lkControllerRef.current?.disconnect().catch(() => {});
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (broadcastTabStreamRef.current) {
        broadcastTabStreamRef.current.getTracks().forEach((t) => t.stop());
        broadcastTabStreamRef.current = null;
      }
    };
  }, [connectLiveKitIfConfigured]);

  useEffect(() => {
    if (!onRegisterLooperTrackHandler) return;
    onRegisterLooperTrackHandler((enabled, track) => {
      if (enabled) {
        mixerRef.current?.enableLooperTap();
      } else {
        mixerRef.current?.disableChannel('looper');
      }
      if (!lkControllerRef.current?.isConnected()) return;
      const musicTrack = mixerRef.current?.getMusicBusTrack() || track;
      if (enabled && musicTrack) {
        lkControllerRef.current.publishMusicBusTrack(musicTrack).catch(() => {});
      } else {
        lkControllerRef.current.unpublishMusicBusTrack().catch(() => {});
      }
    });
  }, [onRegisterLooperTrackHandler]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
      if (localStream) localVideoRef.current.play().catch(() => {});
    }
    if (dockCamVideoRef.current) {
      dockCamVideoRef.current.srcObject = localStream;
      if (localStream) dockCamVideoRef.current.play().catch(() => {});
    }
    if (companionSelfVideoRef.current) {
      companionSelfVideoRef.current.srcObject = localStream;
      if (localStream) companionSelfVideoRef.current.play().catch(() => {});
    }
  }, [localStream, activeScene, isRestream, camEnabled, broadcastTabStream]);

  useEffect(() => {
    const el = broadcastVideoRef.current;
    if (!el) return;
    if (broadcastTabStream) {
      const videoTracks = broadcastTabStream.getVideoTracks();
      el.srcObject = videoTracks.length > 0 ? new MediaStream(videoTracks) : null;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [broadcastTabStream]);

  const useProgramCanvas =
    isHost && !isRestream && !broadcastTabStream && (activeScene === 'instrument_core' || overlayEnabled);

  useEffect(() => {
    if (!useProgramCanvas) {
      if (canvasLoopRef.current) {
        clearInterval(canvasLoopRef.current);
        canvasLoopRef.current = null;
      }
      return;
    }

    const canvas = programCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawFrame = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#0A0C0B';
      ctx.fillRect(0, 0, w, h);

      if (activeScene === 'instrument_core') {
        ctx.fillStyle = '#111312';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(200, 157, 84, 0.28)';
        ctx.lineWidth = 1;
        ctx.strokeRect(48, 48, w - 96, h - 96);

        ctx.fillStyle = '#C89D54';
        ctx.font = '600 18px "JetBrains Mono", monospace';
        ctx.fillText('SCENE 2 · INSTRUMENT CORE (MANUAL MIC)', 84, 120);

        ctx.fillStyle = '#E8E6DF';
        ctx.font = '700 42px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          instrumentHook === 'fv_studio'
            ? 'FV Studio — Recorded Active Flow'
            : 'YOGAFUNC Studio — Choreography & Mix',
          84,
          210
        );

        ctx.fillStyle = '#A5A39B';
        ctx.font = '400 22px "DM Sans", sans-serif';
        ctx.fillText(
          instrumentHook === 'fv_studio'
            ? 'FV Studio integration ready for docked live camera + guests.'
            : 'YOGAFUNC Studio integration ready for playlist sync & choreography blocks.',
          84,
          262
        );
      } else if (localVideoRef.current && localVideoRef.current.readyState >= 2) {
        const vid = localVideoRef.current;
        const vr = vid.videoWidth / (vid.videoHeight || 1);
        const cr = w / h;
        let dw = w;
        let dh = h;
        let dx = 0;
        let dy = 0;
        if (vr > cr) {
          dw = h * vr;
          dx = (w - dw) / 2;
        } else {
          dh = w / vr;
          dy = (h - dh) / 2;
        }
        ctx.save();
        if (camMirrored) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(vid, dx, dy, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = '#E8E6DF';
        ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Camera off — enable camera to publish live video', 84, h / 2);
      }

      if (overlayEnabled && overlayText.trim()) {
        ctx.fillStyle = 'rgba(17, 19, 18, 0.82)';
        ctx.fillRect(48, h - 108, Math.min(w - 96, 680), 56);
        ctx.strokeStyle = 'rgba(200, 157, 84, 0.45)';
        ctx.strokeRect(48, h - 108, Math.min(w - 96, 680), 56);
        ctx.fillStyle = '#E8E6DF';
        ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(overlayText.trim(), 70, h - 72);
      }
    };

    drawFrame();
    canvasLoopRef.current = window.setInterval(drawFrame, 42);

    if (lkControllerRef.current?.isConnected() && typeof canvas.captureStream === 'function') {
      const stream = canvas.captureStream(24);
      const track = stream.getVideoTracks()[0];
      if (track) {
        lkControllerRef.current.publishCanvasVideoTrack(track).catch(() => {});
      }
    }

    return () => {
      if (canvasLoopRef.current) {
        clearInterval(canvasLoopRef.current);
        canvasLoopRef.current = null;
      }
    };
  }, [useProgramCanvas, activeScene, instrumentHook, overlayEnabled, overlayText, camEnabled, camMirrored]);

  const stopLocalVideoTracks = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      setLocalStream(null);
    }
  };

  const stopBroadcastTabShare = useCallback(() => {
    if (broadcastTabStreamRef.current) {
      broadcastTabStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      broadcastTabStreamRef.current = null;
    }
    setBroadcastTabStream(null);
    setBroadcastSourceLabel('');
    setBroadcastResolution('');
    setBroadcastHasAudio(false);
    mixerRef.current?.detachExternalTabAudio();
    lkControllerRef.current?.unpublishBroadcastVideoTrack().catch(() => {});
  }, []);

  const handleStartBroadcastTabShare = async () => {
    setMediaError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setMediaError('Tab broadcast capture requires desktop Chrome or Edge.');
      return;
    }

    try {
      const displayConstraints = {
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          suppressLocalAudioPlayback: false,
        },
        preferCurrentTab: false,
        selfBrowserSurface: 'exclude',
        systemAudio: 'exclude',
      } as DisplayMediaStreamOptions;

      const stream = await navigator.mediaDevices.getDisplayMedia(displayConstraints);
      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        stream.getTracks().forEach((t) => t.stop());
        setMediaError('No video track was shared. Select your FV Studio or YOGAFUNC Chrome tab.');
        return;
      }

      // Stop any previous broadcast tab capture cleanly
      stopBroadcastTabShare();

      if ('contentHint' in videoTrack) {
        try {
          videoTrack.contentHint = 'motion';
        } catch {
          // ignore
        }
      }

      const settings = videoTrack.getSettings?.() || {};
      const cleanLabel =
        (videoTrack.label || 'Studio Tab').replace(/^web-contents-media-stream:\/\/.*$/i, 'Shared Chrome Tab');
      const resLabel =
        settings.width && settings.height
          ? `${settings.width}×${settings.height}${settings.frameRate ? ` · ${Math.round(settings.frameRate)} fps` : ''}`
          : '';

      broadcastTabStreamRef.current = stream;
      setBroadcastTabStream(stream);
      setBroadcastSourceLabel(cleanLabel);
      setBroadcastResolution(resLabel);

      // Auto-link tab stereo audio directly into OBS Audio Mixer Channel 3 (single Chrome prompt!)
      const audioTrack = stream.getAudioTracks()[0] || null;
      if (audioTrack) {
        setBroadcastHasAudio(true);
        mixerRef.current?.attachExternalTabAudio(audioTrack, cleanLabel);
        audioTrack.addEventListener(
          'ended',
          () => {
            if (broadcastTabStreamRef.current === stream) {
              setBroadcastHasAudio(false);
              mixerRef.current?.detachExternalTabAudio();
            }
          },
          { once: true }
        );
      } else {
        setBroadcastHasAudio(false);
      }

      // Clean teardown if the user clicks Chrome's native "Stop sharing" button
      videoTrack.addEventListener(
        'ended',
        () => {
          if (broadcastTabStreamRef.current === stream) {
            stopBroadcastTabShare();
          }
        },
        { once: true }
      );

      // Publish directly to LiveKit at crisp HD if already connected
      if (lkControllerRef.current?.isConnected()) {
        await lkControllerRef.current.publishBroadcastVideoTrack(videoTrack).catch(() => {});
      }
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      const { isInIframe } = getBlockedFrameMediaFeatures();
      if (name === 'NotAllowedError' && isInIframe) {
        setMediaError(
          'Tab sharing is blocked inside the embedded AI Studio preview frame. Open The Shala in a new browser tab to broadcast FV Studio or YOGAFUNC.'
        );
      } else if (name !== 'AbortError' && name !== 'NotAllowedError') {
        setMediaError(err instanceof Error ? err.message : 'Unable to start Studio tab share.');
      }
    }
  };

  // Mirrors FV Studio's Studio.js openWebcamStream: always stops prior stream first so
  // Windows DirectShow & OBS Virtual Camera release cleanly, then steps down constraints.
  const openWebcamStream = async (preferredDeviceId = ''): Promise<MediaStream> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera API is unavailable in this browser context.');
    }

    stopLocalVideoTracks();

    const attempts: MediaStreamConstraints[] = [];
    if (preferredDeviceId) {
      attempts.push({
        video: {
          deviceId: { exact: preferredDeviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });
      attempts.push({
        video: { deviceId: { exact: preferredDeviceId } },
        audio: false,
      });
    }
    attempts.push({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: false,
    });
    attempts.push({
      video: { width: { ideal: 640 }, height: { ideal: 360 } },
      audio: false,
    });
    attempts.push({ video: true, audio: false });

    let lastErr: unknown = null;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        lastErr = err;
        const name = (err as { name?: string })?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          throw err;
        }
      }
    }
    throw lastErr || new Error('Unable to open camera');
  };

  const activateCameraDevice = async (preferredDeviceId = '') => {
    setMediaError(null);
    try {
      const stream = await openWebcamStream(preferredDeviceId);
      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings?.() || {};
      const actualId = settings.deviceId || preferredDeviceId || '';
      const rawLabel = track?.label || '';

      if (actualId) {
        setSelectedCameraId(actualId);
        try {
          localStorage.setItem(LS_CAM_DEVICE_ID, actualId);
        } catch {
          // ignore
        }
      }

      if (rawLabel) {
        const cleanLabel = formatWebcamLabel(rawLabel, 0);
        setActiveCameraLabel(cleanLabel);
        // Auto-unmirror for OBS Virtual Camera / rear cameras (exact FV Studio rule)
        setCamMirrored(!isObsOrRearCamera(rawLabel));
      }

      localStreamRef.current = stream;
      setLocalStream(stream);
      setCamEnabled(true);
      await refreshVideoDevices(actualId);

      // Publish this exact single camera / OBS Virtual Camera track to LiveKit
      if (track && lkControllerRef.current?.isConnected()) {
        await lkControllerRef.current.publishCameraTrack(track).catch(() => {});
      }
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      const { isInIframe, cameraBlocked } = getBlockedFrameMediaFeatures();
      if (isInIframe && (cameraBlocked || name === 'NotAllowedError' || name === 'PermissionDeniedError')) {
        setMediaError(
          'This embedded AI Studio preview frame blocks camera access. Open The Shala in a new browser tab to use your laptop webcam, OBS Virtual Camera, and microphone.'
        );
      } else if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMediaError(
          'Camera permission was denied by the browser. Click the camera/lock icon in your address bar to allow camera access, then try again.'
        );
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setMediaError(
          'Your webcam is currently in use by another app (like OBS or Zoom). Close that app or pick OBS Virtual Camera in Mixer & Cam.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setMediaError('No camera device was detected on this machine.');
      } else {
        setMediaError(err instanceof Error ? err.message : 'Unable to start camera.');
      }
      setCamEnabled(false);
    }
  };

  const handleToggleCamera = async () => {
    if (!canToggleCamera) return;
    setMediaError(null);
    const nextCam = !camEnabled;

    if (nextCam) {
      await activateCameraDevice(selectedCameraId);
    } else {
      await lkControllerRef.current?.unpublishCameraTrack().catch(() => {});
      stopLocalVideoTracks();
      setCamEnabled(false);
    }
  };

  const handleSelectCameraDevice = async (deviceId: string) => {
    setSelectedCameraId(deviceId);
    try {
      localStorage.setItem(LS_CAM_DEVICE_ID, deviceId);
    } catch {
      // ignore
    }
    if (camEnabled) {
      await activateCameraDevice(deviceId);
    }
  };

  const handleToggleMic = async () => {
    if (!canToggleMic || !mixerRef.current) return;
    setMediaError(null);

    const mixer = mixerRef.current;
    const ch = mixer.getSnapshot().channels.mic;

    if (!ch.active) {
      const ok = await mixer.enableMic();
      if (!ok) {
        setMediaError(mixer.getSnapshot().channels.mic.error || 'Microphone access was denied.');
        return;
      }
      mixer.setChannelMuted('mic', false);
      const voiceTrack = mixer.getVoiceTrack();
      if (voiceTrack && lkControllerRef.current?.isConnected()) {
        await lkControllerRef.current.publishVoiceTrack(voiceTrack).catch(() => {});
      }
    } else {
      const nextMuted = !ch.muted;
      mixer.setChannelMuted('mic', nextMuted);
    }
  };

  const handleSwitchScene = (nextScene: HostSceneId) => {
    setActiveScene(nextScene);
  };

  const handleCopyGuestLink = () => {
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}?session=${encodeURIComponent(session.id)}&guest=${encodeURIComponent(
      session.guestToken
    )}`;
    navigator.clipboard?.writeText(url).then(() => {
      setGuestLinkCopied(true);
      setTimeout(() => setGuestLinkCopied(false), 2200);
    });
  };

  const handleToggleFullscreen = async () => {
    const el = stageWrapRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      try {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } catch {
        // ignore
      }
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = chatInput.trim();
    if (!cleaned || !canInteract) return;
    setChatInput('');
    await sendSessionMessage(session.id, {
      uid: identityUid,
      displayName: identityName,
      text: cleaned,
      isHost,
      guestToken: guest?.guestToken,
    });
  };

  const handleToggleMatPresence = async () => {
    if (!identityPresenceId || !identityName) return;
    if (onTheMat) {
      await removeMatPresence(session.id, identityPresenceId);
      setOnTheMat(false);
    } else {
      await setMatPresence(session.id, {
        id: identityPresenceId,
        uid: identityUid,
        displayName: identityName,
        isGuest: Boolean(guest && !user),
        guestToken: guest?.guestToken,
        isHost,
        camOn: camEnabled,
      });
      setOnTheMat(true);
    }
  };

  const handleEndSessionClick = async () => {
    setEndingSession(true);
    try {
      stopBroadcastTabShare();
      stopLocalVideoTracks();
      mixerRef.current?.dispose();
      await lkControllerRef.current?.disconnect();
      await onEndSession(session.id);
    } finally {
      setEndingSession(false);
    }
  };

  const formatDuration = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <section id="stage" className="space-y-4">
      {/* Studio Context Strip */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3.5 border-b border-[#E8E6DF]/[0.09]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#A5A39B] font-mono-tabular">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#F0C7B8]">
              <span className="w-2 h-2 rounded-full bg-[#D9534F] shala-live-dot" />
              LIVE
            </span>
            <span className="text-[#72716A]" aria-hidden="true">·</span>
            <span className="text-[#C89D54]">{getModeLabel(session.mode)}</span>
            <span className="text-[#72716A]" aria-hidden="true">·</span>
            <span>{session.hostName}</span>
            {session.mode === 'restream' && (
              <>
                <span className="text-[#72716A]" aria-hidden="true">·</span>
                <span>Synced {formatDuration(restreamOffsetSec)}</span>
              </>
            )}
            {session.youtubeEgress && (
              <>
                <span className="text-[#72716A]" aria-hidden="true">·</span>
                <span>YouTube mirror</span>
              </>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#E8E6DF] tracking-tight mt-1">
            {session.title}
          </h1>
        </div>

        <div className="flex items-center gap-2.5 text-xs font-mono-tabular text-[#A5A39B]">
          <span>
            {presenceList.length} on the mat
            {session.mode === 'popup' ? ` / ${session.maxParticipants}` : ''}
          </span>
          {lkStatus === 'connected' && (
            <>
              <span className="text-[#72716A]" aria-hidden="true">·</span>
              <span className="text-[#7EB892]">WebRTC</span>
            </>
          )}
        </div>
      </div>

      {/* Host Console Bar (Simple by default; Technical expandable) */}
      {isHost && (
        <div className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[14px] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#C89D54] pr-1">
                Host
              </span>

              <button
                type="button"
                onClick={handleCopyGuestLink}
                className="min-h-[38px] px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/50 text-[#E8E6DF] rounded-[9px] transition-colors cursor-pointer whitespace-nowrap"
              >
                {guestLinkCopied ? <Check className="w-3.5 h-3.5 text-[#7EB892]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{guestLinkCopied ? 'Guest link copied' : 'Copy Guest Link'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenLooper}
                className={`min-h-[38px] px-3 inline-flex items-center gap-1.5 text-xs font-display font-semibold border rounded-[9px] transition-colors cursor-pointer whitespace-nowrap ${
                  isLooperMixActive
                    ? 'bg-[#4A7C59]/25 border-[#65A879] text-[#B4E4C3]'
                    : 'bg-[#222624] border-[#C89D54]/35 hover:border-[#C89D54] text-[#C89D54]'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{isLooperMixActive ? 'Looper · Mixing' : 'Studio Looper'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowTechConsole((v) => !v)}
                className={`min-h-[38px] px-3 inline-flex items-center gap-1.5 text-xs font-medium border rounded-[9px] transition-colors cursor-pointer whitespace-nowrap ${
                  showTechConsole
                    ? 'bg-[#C89D54]/[0.14] border-[#C89D54] text-[#C89D54]'
                    : 'bg-[#222624] border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/40 text-[#A5A39B]'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Technical</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleEndSessionClick}
              disabled={endingSession}
              className="min-h-[38px] px-3.5 text-xs font-semibold text-[#F0C7B8] bg-[#B86B52]/15 border border-[#B86B52]/50 hover:bg-[#B86B52]/25 rounded-[9px] transition-colors cursor-pointer whitespace-nowrap"
            >
              {endingSession ? 'Ending...' : 'End Session'}
            </button>
          </div>

          {showTechConsole && (
            <div className="pt-3 border-t border-[#E8E6DF]/[0.09] grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
              {/* Programmatic Scene Switcher */}
              <div className="p-3.5 bg-[#222624] border border-[#E8E6DF]/[0.08] rounded-[10px] space-y-2.5">
                <div className="font-display font-semibold text-[#E8E6DF]">Browser Scene Switcher</div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      { id: 'live_camera', label: 'Scene 1 — Live Camera' },
                      { id: 'instrument_core', label: 'Scene 2 — Instrument Core' },
                      { id: 'live_integration', label: 'Scene 3 — Live Integration / Q&A' },
                    ] as const
                  ).map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => handleSwitchScene(sc.id)}
                      className={`min-h-[34px] px-2.5 text-left rounded-[7px] border transition-colors cursor-pointer ${
                        activeScene === sc.id
                          ? 'border-[#C89D54] bg-[#C89D54]/[0.14] text-[#C89D54] font-medium'
                          : 'border-[#E8E6DF]/[0.08] bg-[#1A1D1C] text-[#A5A39B] hover:text-[#E8E6DF]'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>

                {activeScene === 'instrument_core' && (
                  <div className="pt-1 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInstrumentHook('fv_studio')}
                      className={`flex-1 min-h-[32px] px-2 rounded-[7px] border cursor-pointer ${
                        instrumentHook === 'fv_studio'
                          ? 'border-[#C89D54] bg-[#C89D54]/[0.12] text-[#C89D54] font-medium'
                          : 'border-[#E8E6DF]/[0.08] bg-[#1A1D1C] text-[#A5A39B]'
                      }`}
                    >
                      FV Studio
                    </button>
                    <button
                      type="button"
                      onClick={() => setInstrumentHook('yf_studio')}
                      className={`flex-1 min-h-[32px] px-2 rounded-[7px] border cursor-pointer ${
                        instrumentHook === 'yf_studio'
                          ? 'border-[#C89D54] bg-[#C89D54]/[0.12] text-[#C89D54] font-medium'
                          : 'border-[#E8E6DF]/[0.08] bg-[#1A1D1C] text-[#A5A39B]'
                      }`}
                    >
                      YOGAFUNC
                    </button>
                  </div>
                )}
              </div>

              {/* Minimal Canvas Overlay & Broadcast */}
              <div className="p-3.5 bg-[#222624] border border-[#E8E6DF]/[0.08] rounded-[10px] space-y-2.5">
                <div className="font-display font-semibold text-[#E8E6DF]">Canvas Overlay &amp; Broadcast</div>
                <label className="flex items-center gap-2 cursor-pointer text-[#E8E6DF] min-h-[28px]">
                  <input
                    type="checkbox"
                    checked={overlayEnabled}
                    onChange={(e) => setOverlayEnabled(e.target.checked)}
                    className="accent-[#C89D54]"
                  />
                  <span>Draw text overlay on stream</span>
                </label>
                <input
                  type="text"
                  value={overlayText}
                  onChange={(e) => setOverlayText(e.target.value)}
                  placeholder="#FV30plus daily focus"
                  className="w-full min-h-[36px] px-2.5 bg-[#1A1D1C] text-[#E8E6DF] border border-[#E8E6DF]/[0.09] rounded-[8px] text-xs"
                />

                {session.mode === 'broadcast' && (
                  <label className="flex items-center gap-2 cursor-pointer text-[#E8E6DF] min-h-[28px]">
                    <input
                      type="checkbox"
                      checked={session.youtubeEgress}
                      onChange={(e) => onUpdateSession(session.id, { youtubeEgress: e.target.checked })}
                      className="accent-[#C89D54]"
                    />
                    <span>Mirror to YouTube Live (RTMP)</span>
                  </label>
                )}

                <div className="text-[11px] text-[#72716A]">
                  OBS WHIP/RTMP room: <span className="font-mono-tabular text-[#A5A39B]">shala_{session.id}</span>
                </div>
              </div>

              {/* LiveKit Cloud Connection */}
              <div className="p-3.5 bg-[#222624] border border-[#E8E6DF]/[0.08] rounded-[10px] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-[#E8E6DF]">LiveKit Cloud</span>
                  <span
                    className={`text-[11px] font-mono-tabular ${
                      lkStatus === 'connected'
                        ? 'text-[#7EB892]'
                        : lkStatus === 'connecting'
                        ? 'text-[#C89D54]'
                        : lkStatus === 'error'
                        ? 'text-[#F0C7B8]'
                        : 'text-[#72716A]'
                    }`}
                  >
                    {lkStatus === 'connected'
                      ? 'Connected'
                      : lkStatus === 'connecting'
                      ? 'Connecting...'
                      : lkStatus === 'error'
                      ? 'Error'
                      : 'Local preview'}
                  </span>
                </div>
                <input
                  type="url"
                  value={lkConfig.tokenEndpoint}
                  onChange={(e) => setLkConfig((c) => ({ ...c, tokenEndpoint: e.target.value }))}
                  placeholder="Token URL: https://.../getLiveKitToken"
                  aria-label="LiveKit Token Endpoint URL"
                  className="w-full min-h-[34px] px-2.5 bg-[#1A1D1C] text-[#E8E6DF] placeholder:text-[#72716A] border border-[#E8E6DF]/[0.09] rounded-[8px] font-mono-tabular text-[11px]"
                />
                <input
                  type="url"
                  value={lkConfig.wsUrl}
                  onChange={(e) => setLkConfig((c) => ({ ...c, wsUrl: e.target.value }))}
                  placeholder="Optional wsUrl (auto-supplied by function)"
                  aria-label="LiveKit WebSocket URL"
                  className="w-full min-h-[34px] px-2.5 bg-[#1A1D1C] text-[#E8E6DF] placeholder:text-[#72716A] border border-[#E8E6DF]/[0.09] rounded-[8px] font-mono-tabular text-[11px]"
                />
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={lkStatus === 'connecting'}
                    onClick={() => {
                      saveLiveKitConfig(lkConfig);
                      connectLiveKitIfConfigured();
                    }}
                    className="min-h-[34px] px-3 bg-[#C89D54] text-[#111312] font-display font-bold rounded-[8px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {lkStatus === 'connected' ? 'Reconnect' : 'Connect'}
                  </button>
                  {lkStatus === 'connected' && (
                    <button
                      type="button"
                      onClick={() => {
                        lkControllerRef.current?.disconnect().catch(() => {});
                        setLkStatus('preview');
                      }}
                      className="min-h-[34px] px-3 bg-[#1A1D1C] border border-[#E8E6DF]/[0.1] text-[#A5A39B] hover:text-[#E8E6DF] rounded-[8px] cursor-pointer"
                    >
                      Disconnect
                    </button>
                  )}
                </div>
                {lkError && <p className="text-[11px] text-[#F0C7B8]">{lkError}</p>}
                {isCloudFallback && (
                  <p className="text-[11px] text-[#72716A] pt-1 border-t border-[#E8E6DF]/[0.08]">
                    Publish firestore.shala.rules so LiveKit Cloud Function can verify sessions in Firestore.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mobile / Safari Autoplay Unlock Banner (Only shown if browser blocks incoming room audio) */}
      {audioPlaybackBlocked && lkStatus === 'connected' && (
        <div className="px-4 py-2.5 rounded-[12px] bg-[#222624] border border-[#C89D54]/50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#E8E6DF]">
            Your browser paused live room audio until you interact with the page.
          </div>
          <button
            type="button"
            onClick={() => lkControllerRef.current?.startAudio().catch(() => {})}
            className="min-h-[36px] px-3.5 rounded-[8px] bg-[#C89D54] text-[#111312] font-display text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Enable Room Audio</span>
          </button>
        </div>
      )}

      {/* Main FV Studio Split: 16:9 Stage Left + On the Mat / Chat Panel Right */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,0.95fr)] gap-5 items-start">
        {/* LEFT: MAIN VIDEO STAGE + CONTROLS */}
        <div className="space-y-3 min-w-0" ref={stageWrapRef}>
          <div className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[16px] overflow-hidden">
            {isRestream ? (
              <div className="relative aspect-video w-full shala-stage-backdrop flex items-center justify-center">
                {resolvedVideoUrl && !videoLoadFailed ? (
                  <video
                    ref={restreamVideoRef}
                    src={resolvedVideoUrl}
                    autoPlay
                    playsInline
                    muted={restreamMuted}
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      if (Number.isFinite(vid.duration)) {
                        setVideoDurationSec(vid.duration);
                      }
                      const waveStart = session.startedAt || session.scheduledAt;
                      const offset = Math.max(0, (Date.now() - waveStart) / 1000);
                      if (offset < vid.duration) {
                        vid.currentTime = offset;
                      }
                    }}
                    onSeeking={(e) => {
                      const vid = e.currentTarget;
                      const waveStart = session.startedAt || session.scheduledAt;
                      const syncedTarget = Math.max(0, (Date.now() - waveStart) / 1000);
                      if (Math.abs(vid.currentTime - syncedTarget) > 2) {
                        vid.currentTime = Math.min(syncedTarget, vid.duration || syncedTarget);
                      }
                    }}
                    onError={() => setVideoLoadFailed(true)}
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                    <img
                      src="/assets/aistudio/fullvinyasa_logo_web_white_2028ac99.png"
                      alt="Fullvinyasa"
                      className="h-7 w-auto opacity-85 mb-5"
                      referrerPolicy="no-referrer"
                    />
                    <div className="text-[11px] font-mono-tabular tracking-[0.14em] text-[#C89D54]">
                      SYNCED TIME-ZONE WAVE · LOCKED PLAYBACK
                    </div>
                    <div className="text-3xl sm:text-4xl font-mono-tabular font-semibold text-[#E8E6DF] mt-2">
                      {formatDuration(restreamOffsetSec)}
                    </div>
                    <p className="text-xs text-[#A5A39B] max-w-md mt-3 leading-relaxed">
                      Everyone in this wave breathes on the exact same second. Seeking ahead is disabled.
                    </p>
                  </div>
                )}

                <div className="absolute bottom-0 left-0 right-0 px-4 py-2.5 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-center justify-between text-xs text-[#E8E6DF]">
                  <div className="flex items-center gap-2 font-mono-tabular">
                    <span>Synced {formatDuration(restreamOffsetSec)}</span>
                    {videoDurationSec > 0 && (
                      <span className="text-[#A5A39B]">/ {formatDuration(videoDurationSec)}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRestreamMuted((m) => !m)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#1A1D1C]/85 border border-[#E8E6DF]/15 rounded-[7px] text-[#E8E6DF] cursor-pointer"
                  >
                    {restreamMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{restreamMuted ? 'Unmute' : 'Audio on'}</span>
                  </button>
                </div>
              </div>
            ) : session.mode === 'mysore' || session.mode === 'popup' ? (
              <div className="p-3 sm:p-4 shala-stage-backdrop min-h-[280px] sm:min-h-[380px]">
                {useProgramCanvas && (
                  <video ref={localVideoRef} autoPlay playsInline muted className="hidden" />
                )}

                <div
                  className={`grid gap-3 ${
                    remoteParticipants.length === 0
                      ? 'grid-cols-1'
                      : remoteParticipants.length === 1
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-2 md:grid-cols-3'
                  }`}
                >
                  <div className="relative aspect-video bg-[#0A0C0B] border border-[#E8E6DF]/[0.1] rounded-[12px] overflow-hidden">
                    {useProgramCanvas ? (
                      <canvas
                        ref={programCanvasRef}
                        width={1280}
                        height={720}
                        className="w-full h-full object-contain"
                      />
                    ) : camEnabled ? (
                      <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`w-full h-full object-cover ${camMirrored ? 'scale-x-[-1]' : ''}`}
                      />
                    ) : (
                      <div className="w-full h-full shala-stage-backdrop flex flex-col items-center justify-center p-6 text-center">
                        <img
                          src="/assets/aistudio/fullvinyasa_logo_web_white_2028ac99.png"
                          alt=""
                          className="h-6 opacity-80 mb-3"
                          referrerPolicy="no-referrer"
                        />
                        <div className="text-sm font-semibold text-[#E8E6DF]">
                          {identityName || 'The Shala Mat Room'}
                        </div>
                        <p className="text-xs text-[#A5A39B] mt-1 max-w-xs">
                          {session.mode === 'mysore'
                            ? 'Calm Mysore mat grid. Enable your camera whenever you step onto the mat.'
                            : 'Small-group Pop-Up room. Enable your camera or audio to practice together.'}
                        </p>
                      </div>
                    )}
                    <div className="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 bg-[#111312]/80 border border-[#E8E6DF]/10 text-[#E8E6DF] text-[11px] rounded-[6px]">
                      {identityName || 'You'}
                      {isHost ? ' · Host' : ''}
                      {!micEnabled ? ' · Muted' : ''}
                    </div>
                  </div>

                  {remoteParticipants.map((p) => (
                    <RemoteVideoTile key={p.identity} participant={p} />
                  ))}
                </div>
              </div>
            ) : (
              /* BROADCAST MODE (FV Studio / YOGAFUNC full-HD tab share, or Camera / OBS) */
              (() => {
                const hostRemote = remoteParticipants.find((p) => p.isHost) || null;
                const guestDockParticipants = remoteParticipants.filter(
                  (p) => !p.isHost && Boolean(p.videoTrack)
                );
                const showHostExtraCamInDock = Boolean(isHost && broadcastTabStream && camEnabled);
                const hasGuestOrExtraDock = showHostExtraCamInDock || guestDockParticipants.length > 0;

                return (
                  <div
                    className={`w-full bg-[#0A0C0B] ${
                      hasGuestOrExtraDock
                        ? 'grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_220px] gap-2.5 p-2.5'
                        : ''
                    }`}
                  >
                    {/* PRIMARY 16:9 BROADCAST MONITOR */}
                    <div
                      className={`relative aspect-video w-full shala-stage-backdrop flex items-center justify-center overflow-hidden ${
                        hasGuestOrExtraDock ? 'rounded-[10px] border border-[#E8E6DF]/[0.09]' : ''
                      }`}
                    >
                      {useProgramCanvas && (
                        <video ref={localVideoRef} autoPlay playsInline muted className="hidden" />
                      )}

                      {isHost ? (
                        broadcastTabStream ? (
                          <>
                            <video
                              ref={broadcastVideoRef}
                              autoPlay
                              playsInline
                              muted
                              onLoadedMetadata={(e) => {
                                const v = e.currentTarget;
                                if (v.videoWidth && v.videoHeight) {
                                  setBroadcastResolution(`${v.videoWidth}×${v.videoHeight}`);
                                }
                              }}
                              onResize={(e) => {
                                const v = e.currentTarget;
                                if (v.videoWidth && v.videoHeight) {
                                  setBroadcastResolution(`${v.videoWidth}×${v.videoHeight}`);
                                }
                              }}
                              className="w-full h-full object-contain bg-black"
                            />
                            <div className="absolute bottom-0 left-0 right-0 px-3.5 py-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#E8E6DF]">
                              <div className="flex items-center gap-2 min-w-0 font-mono-tabular">
                                <span className="w-2 h-2 rounded-full bg-[#65A879] shrink-0" />
                                <span className="truncate font-medium text-[#E8E6DF]">
                                  {broadcastSourceLabel || 'Studio Tab'}
                                </span>
                                {broadcastResolution && (
                                  <>
                                    <span className="text-[#72716A]" aria-hidden="true">·</span>
                                    <span className="text-[#C89D54] shrink-0">{broadcastResolution}</span>
                                  </>
                                )}
                                <span className="text-[#72716A]" aria-hidden="true">·</span>
                                <span
                                  className={`shrink-0 ${
                                    broadcastHasAudio ? 'text-[#7EB892]' : 'text-[#F0C7B8]'
                                  }`}
                                >
                                  {broadcastHasAudio ? 'Tab audio → Mixer' : 'Video only (no tab audio)'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={handleStartBroadcastTabShare}
                                  className="min-h-[28px] px-2.5 inline-flex items-center gap-1 bg-[#1A1D1C]/90 border border-[#E8E6DF]/15 hover:border-[#C89D54] text-[#E8E6DF] rounded-[6px] cursor-pointer whitespace-nowrap"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>Switch Tab</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={stopBroadcastTabShare}
                                  className="min-h-[28px] px-2.5 inline-flex items-center gap-1 bg-[#B86B52]/25 border border-[#B86B52]/60 hover:bg-[#B86B52]/35 text-[#F0C7B8] rounded-[6px] cursor-pointer whitespace-nowrap"
                                >
                                  <MonitorOff className="w-3 h-3" />
                                  <span>Stop</span>
                                </button>
                              </div>
                            </div>
                          </>
                        ) : useProgramCanvas ? (
                          <canvas
                            ref={programCanvasRef}
                            width={1280}
                            height={720}
                            className="w-full h-full object-contain"
                          />
                        ) : camEnabled ? (
                          <video
                            ref={localVideoRef}
                            autoPlay
                            playsInline
                            muted
                            className={`w-full h-full object-cover ${camMirrored ? 'scale-x-[-1]' : ''}`}
                          />
                        ) : (
                          <div className="text-center p-6 max-w-md space-y-4">
                            <img
                              src="/assets/aistudio/fullvinyasa_logo_web_white_2028ac99.png"
                              alt="Fullvinyasa"
                              className="h-7 w-auto mx-auto opacity-85"
                              referrerPolicy="no-referrer"
                            />
                            <div className="space-y-1.5">
                              <p className="text-sm sm:text-base font-display font-semibold text-[#E8E6DF]">
                                Broadcast Stage Ready
                              </p>
                              <p className="text-xs text-[#A5A39B] leading-relaxed">
                                Open FV Studio (with your Live Cam) or YOGAFUNC in another Chrome tab, then share it here at full HD. Check &ldquo;Share tab audio&rdquo; to feed its Looper &amp; sound directly into the mixer.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                              <button
                                type="button"
                                onClick={handleStartBroadcastTabShare}
                                className="min-h-[42px] px-4 inline-flex items-center gap-2 bg-[#C89D54] text-[#111312] font-display text-xs font-bold rounded-[10px] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
                              >
                                <MonitorUp className="w-4 h-4" />
                                <span>Share Studio / App Tab</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleToggleCamera}
                                className="min-h-[42px] px-4 inline-flex items-center gap-2 bg-[#222624] border border-[#E8E6DF]/[0.12] hover:border-[#C89D54]/60 text-[#E8E6DF] font-display text-xs font-semibold rounded-[10px] transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Camera className="w-4 h-4" />
                                <span>Use Camera / OBS</span>
                              </button>
                            </div>
                          </div>
                        )
                      ) : hostRemote ? (
                        <div className="w-full h-full">
                          <RemoteVideoTile participant={hostRemote} preferScreenShare contain />
                        </div>
                      ) : (
                        <div className="text-center p-6">
                          <img
                            src="/assets/aistudio/fullvinyasa_logo_web_white_2028ac99.png"
                            alt="Fullvinyasa"
                            className="h-7 w-auto mx-auto opacity-85 mb-4"
                            referrerPolicy="no-referrer"
                          />
                          <p className="text-sm font-semibold text-[#E8E6DF]">
                            Broadcast Stage · {session.hostName}
                          </p>
                          <p className="text-xs text-[#A5A39B] mt-1">
                            Waiting for host video feed. Live chat and mat presence are active.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* OPTIONAL GUEST / EXTRA CAM DOCK (Only renders when a LiveKit guest joins or host opens a 2nd cam) */}
                    {hasGuestOrExtraDock && (
                      <div className="flex md:flex-col gap-2.5 overflow-x-auto md:overflow-y-auto">
                        {showHostExtraCamInDock && (
                          <div className="relative aspect-video min-w-[170px] md:min-w-0 bg-[#141716] border border-[#E8E6DF]/[0.1] rounded-[10px] overflow-hidden shrink-0">
                            <video
                              ref={dockCamVideoRef}
                              autoPlay
                              playsInline
                              muted
                              className={`w-full h-full object-cover ${camMirrored ? 'scale-x-[-1]' : ''}`}
                            />
                            <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 bg-[#111312]/80 border border-[#E8E6DF]/10 text-[#E8E6DF] text-[10px] rounded-[5px]">
                              {identityName || 'Host'} · Cam
                            </div>
                          </div>
                        )}
                        {guestDockParticipants.map((g) => (
                          <div key={g.identity} className="min-w-[170px] md:min-w-0 shrink-0">
                            <RemoteVideoTile participant={g} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()
            )}

            {/* FV Studio Under-Stage Transport Strip */}
            <div className="px-4 py-3 bg-[#1A1D1C] border-t border-[#E8E6DF]/[0.09] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                {isBroadcast && isHost && (
                  <button
                    type="button"
                    onClick={broadcastTabStream ? stopBroadcastTabShare : handleStartBroadcastTabShare}
                    className={`min-h-[42px] px-3.5 inline-flex items-center gap-2 text-xs font-display font-semibold rounded-[10px] border transition-colors cursor-pointer whitespace-nowrap ${
                      broadcastTabStream
                        ? 'bg-[#4A7C59] border-[#65A879] text-[#E8E6DF]'
                        : 'bg-[#C89D54] border-[#C89D54] text-[#111312] font-bold hover:opacity-90'
                    }`}
                  >
                    {broadcastTabStream ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
                    <span>{broadcastTabStream ? 'Stop Studio Tab' : 'Share Studio Tab'}</span>
                  </button>
                )}

                {canToggleCamera && (
                  <button
                    type="button"
                    onClick={handleToggleCamera}
                    title={
                      isBroadcast && broadcastTabStream
                        ? 'Optional: turn on a second camera in the dock (leave off if FV Studio Live Cam is already active)'
                        : undefined
                    }
                    className={`min-h-[42px] px-3.5 inline-flex items-center gap-2 text-xs font-display font-semibold rounded-[10px] border transition-colors cursor-pointer whitespace-nowrap ${
                      camEnabled
                        ? 'bg-[#4A7C59] border-[#65A879] text-[#E8E6DF]'
                        : 'bg-[#222624] border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/50 text-[#E8E6DF]'
                    }`}
                  >
                    {camEnabled ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                    <span>
                      {isRestream
                        ? camEnabled
                          ? 'Companion On'
                          : 'Companion Cam'
                        : isBroadcast && broadcastTabStream
                        ? camEnabled
                          ? 'Dock Cam On'
                          : 'Add Dock Cam'
                        : camEnabled
                        ? 'Camera On'
                        : 'Camera'}
                    </span>
                  </button>
                )}

                {canToggleMic ? (
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className={`min-h-[42px] px-3.5 inline-flex items-center gap-2 text-xs font-display font-semibold rounded-[10px] border transition-colors cursor-pointer whitespace-nowrap ${
                      micEnabled
                        ? 'bg-[#4A7C59] border-[#65A879] text-[#E8E6DF]'
                        : 'bg-[#222624] border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/50 text-[#E8E6DF]'
                    }`}
                  >
                    {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                    <span>{micEnabled ? 'Mic On' : 'Muted'}</span>
                  </button>
                ) : (
                  <span className="text-xs text-[#A5A39B] px-1">
                    {isRestream
                      ? 'Audio locked to restream · Mics off'
                      : isBroadcast
                      ? 'Broadcast viewer · Listen & chat'
                      : ''}
                  </span>
                )}

                {(isHost || canToggleCamera || canToggleMic) && !isRestream && (
                  <button
                    type="button"
                    onClick={() => setShowAudioMixer((v) => !v)}
                    className={`min-h-[42px] px-3.5 inline-flex items-center gap-2 text-xs font-display font-semibold rounded-[10px] border transition-colors cursor-pointer whitespace-nowrap ${
                      showAudioMixer
                        ? 'bg-[#C89D54]/[0.16] border-[#C89D54] text-[#C89D54]'
                        : 'bg-[#222624] border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/50 text-[#E8E6DF]'
                    }`}
                  >
                    <AudioLines className="w-4 h-4 text-[#C89D54]" />
                    <span>Mixer &amp; Cam</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="min-h-[42px] min-w-[42px] px-2.5 inline-flex items-center justify-center text-xs text-[#A5A39B] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/50 hover:text-[#E8E6DF] rounded-[10px] cursor-pointer"
                  aria-label="Toggle fullscreen"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopBroadcastTabShare();
                    stopLocalVideoTracks();
                    mixerRef.current?.dispose();
                    lkControllerRef.current?.disconnect().catch(() => {});
                    onLeaveRoom();
                  }}
                  className="min-h-[42px] px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#A5A39B] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#B86B52] hover:text-[#E8E6DF] rounded-[10px] cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave</span>
                </button>
              </div>
            </div>
          </div>

          {mediaError && (
            <div className="px-3.5 py-2.5 rounded-[10px] bg-[#222624] border border-[#B86B52]/50 text-xs text-[#F0C7B8] flex flex-wrap items-center justify-between gap-3">
              <span>{mediaError}</span>
              {typeof window !== 'undefined' && window.self !== window.top && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[32px] px-3 rounded-[7px] bg-[#C89D54] text-[#111312] font-display text-[11px] font-bold inline-flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  <span>Open in New Tab</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          {/* OBS-STYLE AUDIO MIXER & FV STUDIO CAMERA PICKER (Zero CPU when collapsed) */}
          {showAudioMixer && mixerRef.current && (
            <ObsAudioMixer
              mixer={mixerRef.current}
              snapshot={mixerSnap}
              videoDevices={videoDevices}
              selectedCameraId={selectedCameraId}
              camEnabled={camEnabled}
              camMirrored={camMirrored}
              activeCameraLabel={activeCameraLabel}
              onSelectCamera={handleSelectCameraDevice}
              onToggleMirror={() => setCamMirrored((m) => !m)}
              onRefreshDevices={() => refreshVideoDevices(selectedCameraId)}
              onOpenLooper={onOpenLooper}
            />
          )}

          {/* SILENT COMPANION CAMERAS STRIP (Restream Mode Only) */}
          {isRestream && session.allowCompanionCams && (
            <div className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[14px] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#E8E6DF]">
                  Silent Companion Cameras
                  <span className="font-normal text-[#A5A39B]"> · Video only</span>
                </div>
                {!companionEligible && (
                  <span className="text-[11px] text-[#72716A]">
                    Unlocked for €50+ pace, €70 local Mysore, and Pillars
                  </span>
                )}
              </div>

              {camEnabled || remoteParticipants.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {camEnabled && (
                    <div className="relative aspect-video bg-[#0A0C0B] border border-[#E8E6DF]/[0.1] rounded-[8px] overflow-hidden">
                      <video
                        ref={companionSelfVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`w-full h-full object-cover ${camMirrored ? 'scale-x-[-1]' : ''}`}
                      />
                      <div className="absolute bottom-1 left-1.5 px-1.5 py-0.5 bg-[#111312]/80 text-[#E8E6DF] text-[10px] rounded-[4px]">
                        {identityName} (Silent)
                      </div>
                    </div>
                  )}
                  {remoteParticipants.map((p) => (
                    <RemoteVideoTile key={p.identity} participant={p} compact />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#72716A]">
                  {companionEligible
                    ? 'Toggle Companion Cam above to practice visibly alongside other members.'
                    : 'Practitioners with companion cameras enabled appear quietly here.'}
                </p>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: FV STUDIO PANEL — ON THE MAT PRESENCE + LIVE CHAT */}
        <aside className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[16px] flex flex-col min-h-[380px] lg:h-[540px] overflow-hidden">
          <div className="p-4 border-b border-[#E8E6DF]/[0.09] bg-[#141716] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-xs font-semibold uppercase tracking-wider text-[#C89D54]">
                On the mat
              </span>
              {canInteract && (
                <button
                  type="button"
                  onClick={handleToggleMatPresence}
                  className="text-xs text-[#A5A39B] hover:text-[#E8E6DF] underline underline-offset-2 cursor-pointer"
                >
                  {onTheMat ? 'Step off' : 'Check in'}
                </button>
              )}
            </div>
            <p className="text-xs text-[#E8E6DF]/85 leading-relaxed">
              {presenceList.length > 0
                ? presenceList.map((p) => p.displayName).join(', ')
                : 'Quiet room — step onto the mat to check in.'}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
                <Radio className="w-4 h-4 text-[#72716A] mb-2" />
                <p className="text-xs text-[#72716A] leading-relaxed">
                  Persistent room chat. Say hi before practice or leave a note after Savasana.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="text-sm leading-snug">
                  <div className="flex items-baseline gap-2 text-xs">
                    <span className="font-semibold text-[#E8E6DF]">
                      {m.displayName}
                      {m.isHost && <span className="text-[#C89D54]"> · Host</span>}
                    </span>
                    <span className="text-[#72716A] font-mono-tabular text-[11px]">
                      {formatShortClock(m.createdAt)}
                    </span>
                  </div>
                  <p className="text-[#D4D1C8] mt-0.5 break-words">{m.text}</p>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="p-3 border-t border-[#E8E6DF]/[0.09] bg-[#141716] flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={!canInteract}
              maxLength={500}
              placeholder={canInteract ? 'Write a quiet note...' : 'Sign in to chat'}
              className="flex-1 min-h-[42px] px-3 text-sm bg-[#222624] text-[#E8E6DF] placeholder:text-[#72716A] border border-[#E8E6DF]/[0.09] focus:border-[#C89D54] rounded-[10px] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!canInteract || !chatInput.trim()}
              className="min-h-[42px] px-4 text-xs font-display font-bold bg-[#C89D54] text-[#111312] rounded-[10px] hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              Send
            </button>
          </form>
        </aside>
      </div>
    </section>
  );
};
