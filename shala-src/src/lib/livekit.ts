import {
  Room,
  RoomEvent,
  Track,
  LocalAudioTrack,
  LocalVideoTrack,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';
import { type LiveKitConfig } from '../types/shala';
import { getFirebaseIdToken } from './firebase';

const LK_CONFIG_KEY = 'shala_v1_livekit_config';
const DEFAULT_LIVEKIT_TOKEN_ENDPOINT =
  'https://europe-west1-the-school-of-lila.cloudfunctions.net/getLiveKitToken';

export function loadLiveKitConfig(): LiveKitConfig {
  const envWs = String(import.meta.env.VITE_LIVEKIT_WS_URL || '').trim();
  const envEndpoint =
    String(import.meta.env.VITE_LIVEKIT_TOKEN_ENDPOINT || '').trim() ||
    DEFAULT_LIVEKIT_TOKEN_ENDPOINT;

  try {
    const raw = localStorage.getItem(LK_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        wsUrl: String(parsed.wsUrl || '').trim() || envWs,
        tokenEndpoint: String(parsed.tokenEndpoint || '').trim() || envEndpoint,
      };
    }
  } catch {
    // ignore
  }
  return {
    wsUrl: envWs,
    tokenEndpoint: envEndpoint,
  };
}

export function saveLiveKitConfig(cfg: LiveKitConfig): void {
  try {
    localStorage.setItem(
      LK_CONFIG_KEY,
      JSON.stringify({
        wsUrl: String(cfg.wsUrl || '').trim(),
        tokenEndpoint: String(cfg.tokenEndpoint || '').trim(),
      })
    );
  } catch {
    // ignore
  }
}

export interface RemoteParticipantView {
  identity: string;
  name: string;
  isHost: boolean;
  videoTrack: MediaStreamTrack | null;
  screenShareTrack: MediaStreamTrack | null;
  audioTracks: MediaStreamTrack[];
  isSpeaking: boolean;
}

export interface LiveKitTokenResponse {
  token: string;
  wsUrl?: string;
  roomName?: string;
  grants?: {
    canPublish: boolean;
    canPublishSources: string[];
    canSubscribe: boolean;
    roleLabel: string;
  };
}

function assertSafeEndpointUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Enter a valid HTTPS token endpoint URL.');
  }
  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
    throw new Error('Token endpoint must use HTTPS.');
  }
  return parsed.toString();
}

export async function requestLiveKitToken(params: {
  endpoint: string;
  sessionId: string;
  guestToken?: string;
  guestName?: string;
}): Promise<LiveKitTokenResponse> {
  const safeEndpoint = assertSafeEndpointUrl(params.endpoint);
  const idToken = await getFirebaseIdToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const res = await fetch(safeEndpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      sessionId: params.sessionId,
      guestToken: params.guestToken,
      guestName: params.guestName,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    let message = `Token request failed (${res.status})`;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error) message = String(parsed.error);
    } catch {
      if (text) message = text.slice(0, 200);
    }
    throw new Error(message);
  }

  return (await res.json()) as LiveKitTokenResponse;
}

export class ShalaLiveKitController {
  private room: Room | null = null;
  private cameraTrack: LocalVideoTrack | null = null;
  private voiceTrack: LocalAudioTrack | null = null;
  private musicBusTrack: LocalAudioTrack | null = null;
  private canvasVideoTrack: LocalVideoTrack | null = null;
  private broadcastVideoTrack: LocalVideoTrack | null = null;
  private onParticipantsChanged: (list: RemoteParticipantView[]) => void;
  private onAudioPlaybackChanged?: (canPlayback: boolean) => void;

  constructor(
    onParticipantsChanged: (list: RemoteParticipantView[]) => void,
    onAudioPlaybackChanged?: (canPlayback: boolean) => void
  ) {
    this.onParticipantsChanged = onParticipantsChanged;
    this.onAudioPlaybackChanged = onAudioPlaybackChanged;
  }

  private emitParticipants() {
    if (!this.room) {
      this.onParticipantsChanged([]);
      return;
    }
    const list: RemoteParticipantView[] = [];
    this.room.remoteParticipants.forEach((p: RemoteParticipant) => {
      let videoTrack: MediaStreamTrack | null = null;
      let screenShareTrack: MediaStreamTrack | null = null;
      const audioTracks: MediaStreamTrack[] = [];

      p.trackPublications.forEach((pub: RemoteTrackPublication) => {
        if (!pub.track || pub.isMuted) return;
        if (pub.track.kind === Track.Kind.Video) {
          if (pub.source === Track.Source.ScreenShare) {
            screenShareTrack = pub.track.mediaStreamTrack;
          } else {
            videoTrack = pub.track.mediaStreamTrack;
          }
        } else if (pub.track.kind === Track.Kind.Audio) {
          audioTracks.push(pub.track.mediaStreamTrack);
        }
      });

      let isHost = false;
      try {
        const meta = p.metadata ? JSON.parse(p.metadata) : null;
        isHost = meta?.role === 'host';
      } catch {
        // ignore
      }

      list.push({
        identity: p.identity,
        name: p.name || p.identity,
        isHost,
        videoTrack,
        screenShareTrack,
        audioTracks,
        isSpeaking: p.isSpeaking,
      });
    });
    this.onParticipantsChanged(list);
  }

  async connect(wsUrl: string, token: string): Promise<void> {
    await this.disconnect();
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });

    room.on(RoomEvent.ParticipantConnected, () => this.emitParticipants());
    room.on(RoomEvent.ParticipantDisconnected, () => this.emitParticipants());
    room.on(RoomEvent.TrackSubscribed, (_track: RemoteTrack) => this.emitParticipants());
    room.on(RoomEvent.TrackUnsubscribed, () => this.emitParticipants());
    room.on(RoomEvent.TrackMuted, () => this.emitParticipants());
    room.on(RoomEvent.TrackUnmuted, () => this.emitParticipants());
    room.on(RoomEvent.ActiveSpeakersChanged, () => this.emitParticipants());
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      this.onAudioPlaybackChanged?.(room.canPlaybackAudio);
    });

    await room.connect(wsUrl, token);
    this.room = room;
    this.onAudioPlaybackChanged?.(room.canPlaybackAudio);
    this.emitParticipants();
  }

  async startAudio(): Promise<void> {
    if (!this.room) return;
    await this.room.startAudio();
    this.onAudioPlaybackChanged?.(this.room.canPlaybackAudio);
  }

  /** Publish the exact camera / OBS Virtual Camera MediaStreamTrack managed by LiveStage */
  async publishCameraTrack(mediaStreamTrack: MediaStreamTrack): Promise<void> {
    if (!this.room) return;
    if (this.cameraTrack?.mediaStreamTrack === mediaStreamTrack) return;
    await this.unpublishCameraTrack();
    const localVideo = new LocalVideoTrack(mediaStreamTrack, undefined, false);
    this.cameraTrack = localVideo;
    await this.room.localParticipant.publishTrack(localVideo, {
      name: 'shala_camera',
      source: Track.Source.Camera,
      videoEncoding: {
        maxBitrate: 1_200_000,
        maxFramerate: 24,
      },
    });
  }

  async unpublishCameraTrack(): Promise<void> {
    if (!this.room || !this.cameraTrack) return;
    try {
      await this.room.localParticipant.unpublishTrack(this.cameraTrack, false);
    } catch {
      // ignore
    }
    this.cameraTrack = null;
  }

  /** Publish the OBS Audio Mixer Voice Bus track (single mic open, fader + mute + EC controlled by mixer) */
  async publishVoiceTrack(mediaStreamTrack: MediaStreamTrack): Promise<void> {
    if (!this.room) return;
    if (this.voiceTrack?.mediaStreamTrack === mediaStreamTrack) return;
    await this.unpublishVoiceTrack();
    const localAudio = new LocalAudioTrack(mediaStreamTrack, undefined, false);
    this.voiceTrack = localAudio;
    await this.room.localParticipant.publishTrack(localAudio, {
      name: 'shala_voice_bus',
      source: Track.Source.Microphone,
      audioPreset: { maxBitrate: 48_000 },
      dtx: true,
      red: true,
    });
  }

  async unpublishVoiceTrack(): Promise<void> {
    if (!this.room || !this.voiceTrack) return;
    try {
      await this.room.localParticipant.unpublishTrack(this.voiceTrack, false);
    } catch {
      // ignore
    }
    this.voiceTrack = null;
  }

  /** Publish the OBS Audio Mixer Stereo Music Bus (Studio Tab Audio + Looper + Spotify + Aux) */
  async publishMusicBusTrack(mediaStreamTrack: MediaStreamTrack): Promise<void> {
    if (!this.room) return;
    if (this.musicBusTrack?.mediaStreamTrack === mediaStreamTrack) return;
    await this.unpublishMusicBusTrack();
    const localTrack = new LocalAudioTrack(mediaStreamTrack, undefined, false);
    this.musicBusTrack = localTrack;
    await this.room.localParticipant.publishTrack(localTrack, {
      name: 'shala_music_bus',
      source: Track.Source.ScreenShareAudio,
      audioPreset: { maxBitrate: 128_000 },
      dtx: false,
      red: false,
    });
  }

  async unpublishMusicBusTrack(): Promise<void> {
    if (!this.room || !this.musicBusTrack) return;
    try {
      await this.room.localParticipant.unpublishTrack(this.musicBusTrack, false);
    } catch {
      // ignore
    }
    this.musicBusTrack = null;
  }

  async publishCanvasVideoTrack(mediaStreamTrack: MediaStreamTrack): Promise<void> {
    if (!this.room) return;
    if (this.canvasVideoTrack?.mediaStreamTrack === mediaStreamTrack) return;
    await this.unpublishCanvasVideoTrack();
    const localVideo = new LocalVideoTrack(mediaStreamTrack, undefined, false);
    this.canvasVideoTrack = localVideo;
    await this.room.localParticipant.publishTrack(localVideo, {
      name: 'shala_program_canvas',
      source: Track.Source.Camera,
    });
  }

  async unpublishCanvasVideoTrack(): Promise<void> {
    if (!this.room || !this.canvasVideoTrack) return;
    try {
      await this.room.localParticipant.unpublishTrack(this.canvasVideoTrack, false);
    } catch {
      // ignore
    }
    this.canvasVideoTrack = null;
  }

  /** Publish full-HD 1080p/30fps Broadcast Tab Share (FV Studio / YOGAFUNC) */
  async publishBroadcastVideoTrack(mediaStreamTrack: MediaStreamTrack): Promise<void> {
    if (!this.room) return;
    if (this.broadcastVideoTrack?.mediaStreamTrack === mediaStreamTrack) return;
    await this.unpublishBroadcastVideoTrack();
    const localVideo = new LocalVideoTrack(mediaStreamTrack, undefined, false);
    this.broadcastVideoTrack = localVideo;
    await this.room.localParticipant.publishTrack(localVideo, {
      name: 'shala_studio_broadcast',
      source: Track.Source.ScreenShare,
      videoEncoding: {
        maxBitrate: 3_000_000,
        maxFramerate: 30,
      },
      degradationPreference: 'maintain-resolution',
    });
  }

  async unpublishBroadcastVideoTrack(): Promise<void> {
    if (!this.room || !this.broadcastVideoTrack) return;
    try {
      await this.room.localParticipant.unpublishTrack(this.broadcastVideoTrack, false);
    } catch {
      // ignore
    }
    this.broadcastVideoTrack = null;
  }

  isConnected(): boolean {
    return Boolean(this.room && this.room.state === 'connected');
  }

  getRoomName(): string {
    return this.room?.name || '';
  }

  async disconnect(): Promise<void> {
    if (this.room) {
      await this.unpublishCameraTrack();
      await this.unpublishVoiceTrack();
      await this.unpublishMusicBusTrack();
      await this.unpublishCanvasVideoTrack();
      await this.unpublishBroadcastVideoTrack();
      await this.room.disconnect();
      this.room = null;
    }
    this.onAudioPlaybackChanged?.(true);
    this.onParticipantsChanged([]);
  }
}
