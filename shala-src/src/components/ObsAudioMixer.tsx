import React, { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  RefreshCw,
  FlipHorizontal2,
  Mic,
  Radio,
  Music2,
  Cable,
  Sliders,
  Headphones,
  ExternalLink,
} from 'lucide-react';
import {
  type ShalaAudioMixer,
  type MixerChannelId,
  type MixerSnapshot,
  formatAudioDeviceLabel,
  formatDbLabel,
  getBlockedFrameMediaFeatures,
} from '../lib/audioMixer';

export interface VideoDeviceOption {
  deviceId: string;
  label: string;
  isObsOrVirtual: boolean;
}

interface ObsAudioMixerProps {
  mixer: ShalaAudioMixer;
  snapshot: MixerSnapshot;
  // Camera section (matching FV Studio's OBS Virtual Cam & DirectShow picker)
  videoDevices: VideoDeviceOption[];
  selectedCameraId: string;
  camEnabled: boolean;
  camMirrored: boolean;
  activeCameraLabel: string;
  onSelectCamera: (deviceId: string) => void;
  onToggleMirror: () => void;
  onRefreshDevices: () => void;
  onOpenLooper: () => void;
}

const DB_TICKS = [-60, -50, -40, -30, -20, -10, -5, 0];

/** Draw a single crisp OBS-style horizontal dB meter bar on a canvas */
function drawObsMeter(
  canvas: HTMLCanvasElement,
  rmsDb: number,
  peakDb: number,
  peakHoldDb: number,
  muted: boolean,
  active: boolean
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(120, Math.round(rect.width));
  const h = Math.max(10, Math.round(rect.height));

  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);

  // Dark OBS trough background
  ctx.fillStyle = '#0E100F';
  ctx.fillRect(0, 0, w, h);

  const dbToX = (db: number) => {
    const clamped = Math.max(-60, Math.min(0, db));
    return ((clamped + 60) / 60) * w;
  };

  // Nominal OBS color zones (-20 dB green->amber, -9 dB amber->red)
  const xGreenEnd = dbToX(-20);
  const xAmberEnd = dbToX(-9);

  ctx.fillStyle = 'rgba(74, 124, 89, 0.16)';
  ctx.fillRect(0, 0, xGreenEnd, h);
  ctx.fillStyle = 'rgba(200, 157, 84, 0.16)';
  ctx.fillRect(xGreenEnd, 0, xAmberEnd - xGreenEnd, h);
  ctx.fillStyle = 'rgba(217, 83, 79, 0.18)';
  ctx.fillRect(xAmberEnd, 0, w - xAmberEnd, h);

  if (active && !muted) {
    const drawSegmentedFill = (endX: number, alpha: number) => {
      if (endX <= 0.5) return;
      const gW = Math.min(endX, xGreenEnd);
      if (gW > 0) {
        ctx.fillStyle = `rgba(76, 175, 112, ${alpha})`;
        ctx.fillRect(0, 0, gW, h);
      }
      if (endX > xGreenEnd) {
        const aW = Math.min(endX, xAmberEnd) - xGreenEnd;
        ctx.fillStyle = `rgba(218, 174, 72, ${alpha})`;
        ctx.fillRect(xGreenEnd, 0, aW, h);
      }
      if (endX > xAmberEnd) {
        const rW = Math.min(endX, w) - xAmberEnd;
        ctx.fillStyle = `rgba(224, 82, 78, ${alpha})`;
        ctx.fillRect(xAmberEnd, 0, rW, h);
      }
    };

    // Peak body + bright RMS body — classic OBS meter look
    drawSegmentedFill(dbToX(peakDb), 0.52);
    drawSegmentedFill(dbToX(rmsDb), 0.96);

    // Floating peak-hold tick marker
    if (peakHoldDb > -59.5) {
      const holdX = Math.max(1, Math.min(w - 2, dbToX(peakHoldDb)));
      ctx.fillStyle =
        peakHoldDb >= -9 ? '#FF6B66' : peakHoldDb >= -20 ? '#F4D599' : '#9CE5B4';
      ctx.fillRect(holdX - 1, 0, 2.5, h);
    }
  }

  // Vertical tick dividers matching OBS scale
  ctx.fillStyle = 'rgba(17, 19, 18, 0.55)';
  for (const tick of DB_TICKS) {
    if (tick === -60 || tick === 0) continue;
    const x = Math.round(dbToX(tick));
    ctx.fillRect(x, 0, 1, h);
  }

  ctx.restore();
}

export const ObsAudioMixer: React.FC<ObsAudioMixerProps> = ({
  mixer,
  snapshot,
  videoDevices,
  selectedCameraId,
  camEnabled,
  camMirrored,
  activeCameraLabel,
  onSelectCamera,
  onToggleMirror,
  onRefreshDevices,
  onOpenLooper,
}) => {
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [busyChannel, setBusyChannel] = useState<MixerChannelId | null>(null);
  const framePolicy = getBlockedFrameMediaFeatures();
  const isFrameBlockingMedia =
    framePolicy.isInIframe && (framePolicy.cameraBlocked || framePolicy.micBlocked);

  const snapshotRef = useRef<MixerSnapshot>(snapshot);
  snapshotRef.current = snapshot;

  const canvasRefs = useRef<Record<MixerChannelId, HTMLCanvasElement | null>>({
    mic: null,
    looper: null,
    tab: null,
    aux: null,
  });

  const refreshAudioInputs = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all.filter((d) => d.kind === 'audioinput' && d.deviceId);
      setAudioInputs(inputs);
    } catch {
      // ignore
    }
  };

  // Auto-tap Looper v4.5.7 native AudioNode when mixer opens so Looper levels show immediately!
  useEffect(() => {
    if (!snapshotRef.current.channels.looper.active) {
      mixer.enableLooperTap();
    }
    const unsubLooper = window.LooperBridge?.onStateChange?.((st) => {
      if (st.isPlaying && !snapshotRef.current.channels.looper.active) {
        mixer.enableLooperTap();
      }
    });
    return () => {
      unsubLooper?.();
    };
  }, [mixer]);

  useEffect(() => {
    refreshAudioInputs();
    const onDeviceChange = () => {
      refreshAudioInputs();
      onRefreshDevices();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-enumerate real device labels immediately after mic/cam permission is granted
  useEffect(() => {
    if (snapshot.channels.mic.active || snapshot.channels.aux.active || camEnabled) {
      refreshAudioInputs();
    }
  }, [snapshot.channels.mic.active, snapshot.channels.aux.active, camEnabled]);

  // Single smooth low-CPU (~24fps) rAF loop ONLY while ObsAudioMixer is open
  useEffect(() => {
    let rafId = 0;
    let lastDraw = 0;
    const ids: MixerChannelId[] = ['mic', 'looper', 'tab', 'aux'];

    const tick = (now: number) => {
      if (now - lastDraw >= 40) {
        lastDraw = now;
        const curSnap = snapshotRef.current;
        for (const id of ids) {
          const canvas = canvasRefs.current[id];
          if (!canvas) continue;
          const chSnap = curSnap.channels[id];
          const reading = mixer.readMeter(id, now);
          drawObsMeter(
            canvas,
            reading.rmsDb,
            reading.peakDb,
            reading.peakHoldDb,
            chSnap.muted,
            reading.active
          );
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [mixer]);

  const handleToggleMicChannel = async () => {
    setBusyChannel('mic');
    try {
      if (snapshot.channels.mic.active) {
        mixer.disableChannel('mic');
      } else {
        await mixer.enableMic();
        await refreshAudioInputs();
      }
    } finally {
      setBusyChannel(null);
    }
  };

  const handleToggleLooperChannel = () => {
    if (snapshot.channels.looper.active) {
      mixer.disableChannel('looper');
    } else {
      mixer.enableLooperTap();
    }
  };

  const handleToggleTabChannel = async () => {
    setBusyChannel('tab');
    try {
      if (snapshot.channels.tab.active) {
        mixer.disableChannel('tab');
      } else {
        await mixer.captureMusicTab();
      }
    } finally {
      setBusyChannel(null);
    }
  };

  const handleAuxSelect = async (deviceId: string) => {
    setBusyChannel('aux');
    try {
      if (!deviceId) {
        mixer.disableChannel('aux');
      } else {
        await mixer.enableAuxInput(deviceId);
        await refreshAudioInputs();
      }
    } finally {
      setBusyChannel(null);
    }
  };

  const hasUnlockedAudioLabels = audioInputs.some((d) => Boolean(d.label));

  const renderChannelRow = (
    id: MixerChannelId,
    icon: React.ReactNode,
    busBadge: string,
    sourceControl: React.ReactNode,
    extraRight?: React.ReactNode
  ) => {
    const ch = snapshot.channels[id];

    return (
      <div
        key={id}
        className="p-3 rounded-[10px] bg-[#141716] border border-[#E8E6DF]/[0.08] space-y-2"
      >
        {/* Top Row: Channel Name, Bus Badge, Live dB */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                ch.active && !ch.muted
                  ? 'bg-[#65A879]'
                  : ch.active && ch.muted
                  ? 'bg-[#B86B52]'
                  : 'bg-[#3C423F]'
              }`}
            />
            <span className="text-[#C89D54] shrink-0">{icon}</span>
            <span className="font-display text-xs font-semibold text-[#E8E6DF] truncate">
              {ch.label}
            </span>
            <span className="font-mono-tabular text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-[4px] bg-[#222624] text-[#A5A39B] shrink-0">
              {busBadge}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {extraRight}
            <span className="font-mono-tabular text-[11px] text-[#E8E6DF] min-w-[54px] text-right">
              {formatDbLabel(ch.gainDb)}
            </span>
          </div>
        </div>

        {/* Source Picker / Action Row */}
        <div className="flex flex-wrap items-center gap-2">{sourceControl}</div>

        {/* OBS-Style dB Meter + Scale */}
        <div className="space-y-1">
          <div className="w-full h-[11px] rounded-[3px] overflow-hidden border border-[#E8E6DF]/[0.08]">
            <canvas
              ref={(el) => {
                canvasRefs.current[id] = el;
              }}
              className="w-full h-full block"
            />
          </div>
          <div className="flex items-center justify-between text-[9px] font-mono-tabular text-[#72716A] select-none px-0.5">
            {DB_TICKS.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
        </div>

        {/* OBS-Style Volume Fader + Mute Button */}
        <div className="flex items-center gap-2.5 pt-0.5">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(ch.fader * 100)}
            onChange={(e) => mixer.setChannelFader(id, Number(e.target.value) / 100)}
            aria-label={`${ch.label} volume`}
            className="shala-range flex-1"
          />
          <button
            type="button"
            onClick={() => mixer.toggleChannelMute(id)}
            title={ch.muted ? `Unmute ${ch.label}` : `Mute ${ch.label}`}
            className={`min-h-[30px] min-w-[34px] px-2 rounded-[7px] border inline-flex items-center justify-center transition-colors cursor-pointer ${
              ch.muted
                ? 'bg-[#B86B52]/20 border-[#B86B52] text-[#F0C7B8]'
                : 'bg-[#222624] border-[#E8E6DF]/[0.09] text-[#A5A39B] hover:text-[#E8E6DF]'
            }`}
          >
            {ch.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        {ch.error && <p className="text-[11px] text-[#F0C7B8]">{ch.error}</p>}
      </div>
    );
  };

  return (
    <div className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[14px] p-4 space-y-4">
      {/* IFRAME PERMISSIONS-POLICY NOTICE (AI Studio preview embeds can block camera/mic) */}
      {isFrameBlockingMedia && (
        <div className="p-3 rounded-[10px] bg-[#222624] border border-[#C89D54]/45 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#E8E6DF] space-y-0.5">
            <div className="font-display font-semibold text-[#C89D54]">
              Preview frame is blocking Camera &amp; Mic access
            </div>
            <p className="text-[#A5A39B] text-[11px]">
              AI Studio&apos;s embedded preview frame restricts camera/mic permissions. Open The Shala directly in a new tab to unlock your laptop cam, OBS Virtual Camera, mic picker, and Spotify tab capture.
            </p>
          </div>
          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3.5 rounded-[8px] bg-[#C89D54] text-[#111312] font-display text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <span>Open in New Tab</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* SECTION 1: CAMERA INPUT (FV Studio DirectShow + OBS Virtual Camera Logic) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#E8E6DF]/[0.09]">
        <div className="space-y-0.5">
          <div className="font-display text-xs font-semibold text-[#E8E6DF] flex items-center gap-2">
            <span>Camera Input &amp; OBS Virtual Camera</span>
            {activeCameraLabel && camEnabled && (
              <span className="font-mono-tabular text-[10px] text-[#7EB892] font-normal">
                · {activeCameraLabel}
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#72716A]">
            Pick your laptop webcam, USB cam, or start OBS Virtual Camera to route OBS scenes directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedCameraId}
            onChange={(e) => onSelectCamera(e.target.value)}
            aria-label="Camera device"
            className="min-h-[34px] px-2.5 bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.1] rounded-[8px] text-xs max-w-[230px]"
          >
            {videoDevices.length === 0 ? (
              <option value="">Default camera (click Camera to scan)</option>
            ) : (
              videoDevices.map((d) => (
                <option key={d.deviceId || d.label} value={d.deviceId}>
                  {d.label}
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            onClick={onToggleMirror}
            title="Mirror / flip local camera preview (auto-off for OBS Virtual Camera)"
            className={`min-h-[34px] px-2.5 inline-flex items-center gap-1.5 rounded-[8px] border text-xs cursor-pointer transition-colors ${
              camMirrored
                ? 'bg-[#222624] border-[#C89D54]/50 text-[#C89D54]'
                : 'bg-[#222624] border-[#E8E6DF]/[0.09] text-[#A5A39B] hover:text-[#E8E6DF]'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            <span>{camMirrored ? 'Mirrored' : 'Normal'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onRefreshDevices();
              refreshAudioInputs();
            }}
            title="Rescan cameras and audio inputs"
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-[8px] bg-[#222624] border border-[#E8E6DF]/[0.09] text-[#A5A39B] hover:text-[#E8E6DF] cursor-pointer"
            aria-label="Refresh devices"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* SECTION 2: OBS-STYLE AUDIO MIXER */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#E8E6DF]">
              Audio Mixer (Mix-Minus · Zero Participant Echo)
            </h3>
            <p className="text-[11px] text-[#72716A] mt-0.5">
              Voice and stereo Music Bus stay isolated from incoming participant audio. Aim Voice around -12 dB and Music around -22 dB.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => mixer.setMonitorEnabled(!snapshot.monitorEnabled)}
              title="Monitor Music Bus in your headphones during soundcheck"
              className={`min-h-[32px] px-2.5 inline-flex items-center gap-1.5 rounded-[8px] border text-[11px] cursor-pointer transition-colors ${
                snapshot.monitorEnabled
                  ? 'bg-[#C89D54]/[0.14] border-[#C89D54] text-[#C89D54]'
                  : 'bg-[#222624] border-[#E8E6DF]/[0.09] text-[#A5A39B] hover:text-[#E8E6DF]'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>{snapshot.monitorEnabled ? 'Monitor: ON' : 'Monitor Bus'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Channel 1: Mic / Voice */}
          {renderChannelRow(
            'mic',
            <Mic className="w-3.5 h-3.5" />,
            'VOICE BUS',
            <>
              <button
                type="button"
                disabled={busyChannel === 'mic'}
                onClick={handleToggleMicChannel}
                className={`min-h-[30px] px-2.5 rounded-[7px] border text-[11px] font-medium cursor-pointer transition-colors ${
                  snapshot.channels.mic.active
                    ? 'bg-[#4A7C59]/25 border-[#65A879] text-[#B4E4C3]'
                    : 'bg-[#222624] border-[#C89D54]/40 text-[#C89D54] hover:border-[#C89D54]'
                }`}
              >
                {snapshot.channels.mic.active ? 'Mic Live' : 'Enable Mic'}
              </button>

              <select
                value={snapshot.channels.mic.deviceId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (nextId) mixer.enableMic(nextId);
                }}
                aria-label="Microphone device"
                className="flex-1 min-w-[140px] min-h-[30px] px-2 bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.09] rounded-[7px] text-[11px]"
              >
                {!hasUnlockedAudioLabels ? (
                  <option value="">Click &quot;Enable Mic&quot; first to list microphones</option>
                ) : (
                  audioInputs.map((d, idx) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {formatAudioDeviceLabel(d.label, idx, 'Microphone')}
                    </option>
                  ))
                )}
              </select>
            </>,
            <button
              type="button"
              onClick={() => mixer.setMicEchoCancellation(!snapshot.channels.mic.echoCancellation)}
              title="Keep Echo Cancellation ON when teaching on room speakers"
              className={`px-2 py-0.5 rounded-[5px] border text-[10px] font-mono-tabular cursor-pointer ${
                snapshot.channels.mic.echoCancellation
                  ? 'bg-[#4A7C59]/20 border-[#4A7C59]/60 text-[#A9D9BA]'
                  : 'bg-[#222624] border-[#E8E6DF]/[0.1] text-[#A5A39B]'
              }`}
            >
              EC {snapshot.channels.mic.echoCancellation ? 'ON' : 'OFF'}
            </button>
          )}

          {/* Channel 2: Fullvinyasa Looper v4.5.7 */}
          {renderChannelRow(
            'looper',
            <Radio className="w-3.5 h-3.5" />,
            'STEREO MUSIC',
            <>
              <button
                type="button"
                onClick={handleToggleLooperChannel}
                className={`min-h-[30px] px-2.5 rounded-[7px] border text-[11px] font-medium cursor-pointer transition-colors ${
                  snapshot.channels.looper.active
                    ? 'bg-[#4A7C59]/25 border-[#65A879] text-[#B4E4C3]'
                    : 'bg-[#222624] border-[#C89D54]/35 text-[#C89D54] hover:border-[#C89D54]'
                }`}
              >
                {snapshot.channels.looper.active ? 'Connected to Bus' : 'Connect Looper'}
              </button>

              <button
                type="button"
                onClick={onOpenLooper}
                className="min-h-[30px] px-2.5 inline-flex items-center gap-1 rounded-[7px] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/50 text-[11px] text-[#A5A39B] hover:text-[#E8E6DF] cursor-pointer"
              >
                <Sliders className="w-3 h-3" />
                <span>Open Looper</span>
              </button>
            </>
          )}

          {/* Channel 3: Studio / Music Tab (FV Studio, YOGAFUNC, or Spotify Web) */}
          {renderChannelRow(
            'tab',
            <Music2 className="w-3.5 h-3.5" />,
            snapshot.channels.tab.externalLinked ? 'STUDIO AUDIO' : 'STEREO MUSIC',
            <>
              <button
                type="button"
                disabled={busyChannel === 'tab'}
                onClick={handleToggleTabChannel}
                className={`min-h-[30px] px-2.5 rounded-[7px] border text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  snapshot.channels.tab.active
                    ? 'bg-[#4A7C59]/25 border-[#65A879] text-[#B4E4C3]'
                    : 'bg-[#222624] border-[#C89D54]/35 text-[#C89D54] hover:border-[#C89D54]'
                }`}
              >
                {snapshot.channels.tab.externalLinked
                  ? 'Linked to Stage'
                  : snapshot.channels.tab.active
                  ? 'Stop Tab Audio'
                  : 'Capture Music Tab'}
              </button>

              <span className="text-[11px] text-[#72716A] truncate flex-1">
                {snapshot.channels.tab.externalLinked
                  ? `${snapshot.channels.tab.sourceLabel} · synced from Broadcast Tab`
                  : snapshot.channels.tab.active
                  ? snapshot.channels.tab.sourceLabel
                  : 'Auto-links when sharing FV Studio / YOGAFUNC tab, or capture Spotify Web'}
              </span>
            </>
          )}

          {/* Channel 4: Aux / Virtual Cable (Desktop Spotify via VB-Cable / BlackHole / Interface) */}
          {renderChannelRow(
            'aux',
            <Cable className="w-3.5 h-3.5" />,
            'STEREO LINE-IN',
            <>
              <select
                value={snapshot.channels.aux.active ? snapshot.channels.aux.deviceId : ''}
                onChange={(e) => handleAuxSelect(e.target.value)}
                disabled={busyChannel === 'aux'}
                aria-label="Aux or Virtual Cable audio input"
                className="flex-1 min-w-[160px] min-h-[30px] px-2 bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.09] rounded-[7px] text-[11px]"
              >
                <option value="">
                  {hasUnlockedAudioLabels
                    ? 'Off — pick VB-Cable / BlackHole / Interface'
                    : 'Enable Mic first to list VB-Cable / Audio Inputs'}
                </option>
                {hasUnlockedAudioLabels &&
                  audioInputs.map((d, idx) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {formatAudioDeviceLabel(d.label, idx, 'Audio Input')}
                    </option>
                  ))}
              </select>

              {snapshot.channels.aux.active && (
                <button
                  type="button"
                  onClick={() => mixer.disableChannel('aux')}
                  className="min-h-[30px] px-2 rounded-[7px] bg-[#222624] border border-[#E8E6DF]/[0.09] text-[11px] text-[#A5A39B] hover:text-[#E8E6DF] cursor-pointer"
                >
                  Disconnect
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
