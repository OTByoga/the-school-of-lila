// ============================================================================
// THE SHALA — OBS-STYLE WEB AUDIO MIXER & BUS ENGINE
// Clean Mix-Minus architecture:
//   - Shares Looper v4.5.7's single AudioContext when available so Looper audio
//     connects directly as a native AudioNode (zero Chromium cross-context bug,
//     lower CPU, zero sample-rate drift!).
//   - Voice Bus: Mic input (Echo Cancellation ON by default for room speakers)
//   - Music Bus: Stereo Hi-Fi sum of Looper v4.5.7 + Music Tab + Aux/Line-In
//     (100% isolated from incoming participant audio — zero echo feedback!)
//   - Real OBS-style dBFS RMS + Peak + Peak-Hold metering (zero CPU when idle)
// ============================================================================

export type MixerChannelId = 'mic' | 'looper' | 'tab' | 'aux';

export interface MeterReading {
  rmsDb: number;       // -60..0
  peakDb: number;      // -60..0
  peakHoldDb: number;  // -60..0
  clipping: boolean;
  active: boolean;
}

export interface ChannelSnapshot {
  id: MixerChannelId;
  label: string;
  active: boolean;
  muted: boolean;
  fader: number;       // 0..1 (OBS cubic perceptual curve -> -60..0 dB)
  gainDb: number;      // -60..0 or -Infinity
  deviceId: string;
  sourceLabel: string;
  externalLinked?: boolean;
  echoCancellation: boolean;
  error: string | null;
}

export interface MixerSnapshot {
  channels: Record<MixerChannelId, ChannelSnapshot>;
  monitorEnabled: boolean;
}

const MIN_DB = -60;
const PEAK_HOLD_MS = 1400;
const PEAK_DECAY_DB_PER_SEC = 28;

const LS_MIC_ID = 'shala_audio_mic_device_id';
const LS_AUX_ID = 'shala_audio_aux_device_id';

export function formatAudioDeviceLabel(rawLabel: string, index: number, prefix = 'Audio Input'): string {
  const cleaned = String(rawLabel || '')
    .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '')
    .trim();
  return cleaned || `${prefix} ${index + 1}`;
}

/** Check whether the current document is inside an iframe whose Permissions-Policy blocks camera or mic */
export function getBlockedFrameMediaFeatures(): {
  isInIframe: boolean;
  cameraBlocked: boolean;
  micBlocked: boolean;
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { isInIframe: false, cameraBlocked: false, micBlocked: false };
  }
  const isInIframe = window.self !== window.top;
  const policy = (
    document as Document & {
      permissionsPolicy?: { allowsFeature?: (f: string) => boolean };
      featurePolicy?: { allowsFeature?: (f: string) => boolean };
    }
  ).permissionsPolicy ||
    (
      document as Document & {
        featurePolicy?: { allowsFeature?: (f: string) => boolean };
      }
    ).featurePolicy;

  let cameraBlocked = false;
  let micBlocked = false;
  if (policy && typeof policy.allowsFeature === 'function') {
    try {
      cameraBlocked = policy.allowsFeature('camera') === false;
    } catch {
      cameraBlocked = false;
    }
    try {
      micBlocked = policy.allowsFeature('microphone') === false;
    } catch {
      micBlocked = false;
    }
  }
  return { isInIframe, cameraBlocked, micBlocked };
}

/** OBS-style perceptual fader (0..1) -> linear gain (0..1) */
export function faderToLinearGain(fader: number): number {
  const clamped = Math.max(0, Math.min(1, fader));
  if (clamped <= 0.001) return 0;
  return Math.pow(clamped, 3);
}

/** Linear gain -> dBFS (-60..0 or -Infinity) */
export function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 0.00001) return -Infinity;
  return Math.max(MIN_DB, Math.min(0, 20 * Math.log10(linear)));
}

export function formatDbLabel(db: number): string {
  if (!Number.isFinite(db) || db <= MIN_DB + 0.1) return '-∞ dB';
  return `${db >= -0.05 ? '0.0' : db.toFixed(1)} dB`;
}

interface InternalChannel {
  id: MixerChannelId;
  label: string;
  active: boolean;
  muted: boolean;
  fader: number;
  deviceId: string;
  sourceLabel: string;
  externalLinked: boolean;
  echoCancellation: boolean;
  error: string | null;
  stream: MediaStream | null;
  externalSourceNode: AudioNode | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  gainNode: GainNode | null;
  analyser: AnalyserNode | null;
  timeBuffer: Float32Array<ArrayBuffer> | null;
  peakHoldDb: number;
  peakHoldAt: number;
  lastMeterAt: number;
}

function createEmptyChannel(
  id: MixerChannelId,
  label: string,
  defaultFader: number,
  echoCancellation: boolean,
  savedDeviceId = ''
): InternalChannel {
  return {
    id,
    label,
    active: false,
    muted: false,
    fader: defaultFader,
    deviceId: savedDeviceId,
    sourceLabel: '',
    externalLinked: false,
    echoCancellation,
    error: null,
    stream: null,
    externalSourceNode: null,
    sourceNode: null,
    gainNode: null,
    analyser: null,
    timeBuffer: null,
    peakHoldDb: MIN_DB,
    peakHoldAt: 0,
    lastMeterAt: 0,
  };
}

export class ShalaAudioMixer {
  private ctx: AudioContext | null = null;
  private ownsContext = false;
  private voiceDest: MediaStreamAudioDestinationNode | null = null;
  private musicBusGain: GainNode | null = null;
  private musicDest: MediaStreamAudioDestinationNode | null = null;
  private monitorGain: GainNode | null = null;

  private monitorEnabled = false;

  private listeners = new Set<(snap: MixerSnapshot) => void>();
  private trackChangeListeners = new Set<
    (tracks: { voiceTrack: MediaStreamTrack | null; musicTrack: MediaStreamTrack | null }) => void
  >();

  private channels: Record<MixerChannelId, InternalChannel>;

  constructor() {
    let savedMic = '';
    let savedAux = '';
    try {
      savedMic = localStorage.getItem(LS_MIC_ID) || '';
      savedAux = localStorage.getItem(LS_AUX_ID) || '';
    } catch {
      // ignore storage errors
    }

    this.channels = {
      mic: createEmptyChannel('mic', 'Mic / Voice', 0.92, true, savedMic),
      looper: createEmptyChannel('looper', 'Looper v4.5.7', 0.85, false),
      tab: createEmptyChannel('tab', 'Studio / Music Tab', 0.88, false),
      aux: createEmptyChannel('aux', 'Aux / Line-In (Virtual Cable)', 0.85, false, savedAux),
    };
  }

  private ensureContext(preferredCtx?: AudioContext | null): AudioContext {
    if (!this.ctx) {
      // Prefer sharing Looper v4.5.7's single AudioContext so native AudioNode tapping works
      // instantaneously with zero Chromium cross-context MediaStream silence bug.
      const looperCtx =
        preferredCtx ||
        window.LooperBridge?.getMasterTapNode?.()?.ctx ||
        window.LooperBridge?.getAudioContext?.() ||
        null;

      if (looperCtx && looperCtx.state !== 'closed') {
        this.ctx = looperCtx;
        this.ownsContext = false;
      } else {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AudioCtx({ latencyHint: 'playback' });
        this.ownsContext = true;
      }

      // Voice Bus (isolated so WebRTC / room speakers stay echo-cancelled)
      this.voiceDest = this.ctx.createMediaStreamDestination();

      // Music Bus (Stereo Hi-Fi: Looper + Music Tab + Aux)
      this.musicBusGain = this.ctx.createGain();
      this.musicBusGain.gain.value = 1;

      this.musicDest = this.ctx.createMediaStreamDestination();

      this.monitorGain = this.ctx.createGain();
      this.monitorGain.gain.value = 0;

      this.musicBusGain.connect(this.musicDest);
      this.musicBusGain.connect(this.monitorGain);
      this.monitorGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  public subscribe(listener: (snap: MixerSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => this.listeners.delete(listener);
  }

  public onTracksChange(
    listener: (tracks: { voiceTrack: MediaStreamTrack | null; musicTrack: MediaStreamTrack | null }) => void
  ): () => void {
    this.trackChangeListeners.add(listener);
    return () => this.trackChangeListeners.delete(listener);
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  private emitTracks(): void {
    const voiceTrack = this.getVoiceTrack();
    const musicTrack = this.getMusicBusTrack();
    this.trackChangeListeners.forEach((fn) => fn({ voiceTrack, musicTrack }));
  }

  public getSnapshot(): MixerSnapshot {
    const mapChannel = (ch: InternalChannel): ChannelSnapshot => {
      const lin = ch.muted ? 0 : faderToLinearGain(ch.fader);
      return {
        id: ch.id,
        label: ch.label,
        active: ch.active,
        muted: ch.muted,
        fader: ch.fader,
        gainDb: linearToDb(lin),
        deviceId: ch.deviceId,
        sourceLabel: ch.sourceLabel,
        externalLinked: ch.externalLinked,
        echoCancellation: ch.echoCancellation,
        error: ch.error,
      };
    };

    return {
      channels: {
        mic: mapChannel(this.channels.mic),
        looper: mapChannel(this.channels.looper),
        tab: mapChannel(this.channels.tab),
        aux: mapChannel(this.channels.aux),
      },
      monitorEnabled: this.monitorEnabled,
    };
  }

  private attachAudioNodeToChannel(
    id: MixerChannelId,
    upstreamNode: AudioNode,
    nodeCtx: AudioContext,
    sourceLabel: string
  ): void {
    const ctx = this.ensureContext(nodeCtx);
    const ch = this.channels[id];

    this.detachChannelNodes(ch, false);

    const gainNode = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.55;

    const targetGain = ch.muted ? 0 : faderToLinearGain(ch.fader);
    gainNode.gain.setValueAtTime(targetGain, ctx.currentTime);

    upstreamNode.connect(gainNode);
    gainNode.connect(analyser);

    if (id === 'mic') {
      if (this.voiceDest) gainNode.connect(this.voiceDest);
    } else {
      if (this.musicBusGain) gainNode.connect(this.musicBusGain);
    }

    ch.externalSourceNode = upstreamNode;
    ch.gainNode = gainNode;
    ch.analyser = analyser;
    ch.timeBuffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    ch.active = true;
    ch.sourceLabel = sourceLabel;
    ch.error = null;

    this.emit();
    this.emitTracks();
  }

  private attachStreamToChannel(
    id: MixerChannelId,
    stream: MediaStream,
    sourceLabel: string
  ): void {
    const ctx = this.ensureContext();
    const ch = this.channels[id];

    this.detachChannelNodes(ch, false);

    const sourceNode = ctx.createMediaStreamSource(stream);
    const gainNode = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.55;

    const targetGain = ch.muted ? 0 : faderToLinearGain(ch.fader);
    gainNode.gain.setValueAtTime(targetGain, ctx.currentTime);

    sourceNode.connect(gainNode);
    gainNode.connect(analyser);

    if (id === 'mic') {
      if (this.voiceDest) gainNode.connect(this.voiceDest);
    } else {
      if (this.musicBusGain) gainNode.connect(this.musicBusGain);
    }

    ch.stream = stream;
    ch.sourceNode = sourceNode;
    ch.gainNode = gainNode;
    ch.analyser = analyser;
    ch.timeBuffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    ch.active = true;
    ch.sourceLabel = sourceLabel;
    ch.error = null;

    const audioTrack = stream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.addEventListener(
        'ended',
        () => {
          if (ch.stream === stream) {
            this.disableChannel(id);
          }
        },
        { once: true }
      );
    }

    this.emit();
    this.emitTracks();
  }

  private detachChannelNodes(ch: InternalChannel, stopMediaTracks: boolean): void {
    if (ch.externalSourceNode && ch.gainNode) {
      try {
        ch.externalSourceNode.disconnect(ch.gainNode);
      } catch {
        // ignore if already disconnected
      }
    }
    try {
      ch.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      ch.gainNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      ch.analyser?.disconnect();
    } catch {
      // ignore
    }
    if (stopMediaTracks && ch.stream) {
      ch.stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    }
    ch.stream = null;
    ch.externalSourceNode = null;
    ch.sourceNode = null;
    ch.gainNode = null;
    ch.analyser = null;
    ch.timeBuffer = null;
    ch.active = false;
    ch.externalLinked = false;
    ch.peakHoldDb = MIN_DB;
  }

  // --------------------------------------------------------------------------
  // CHANNEL 1: MIC / VOICE
  // --------------------------------------------------------------------------
  public async enableMic(preferredDeviceId?: string): Promise<boolean> {
    const ch = this.channels.mic;
    ch.error = null;
    const targetId = preferredDeviceId !== undefined ? preferredDeviceId : ch.deviceId;

    const { isInIframe, micBlocked } = getBlockedFrameMediaFeatures();
    if (isInIframe && micBlocked) {
      ch.error =
        'Microphone is blocked inside this embedded preview iframe. Open The Shala in a new browser tab to use your microphone.';
      this.emit();
      return false;
    }

    this.detachChannelNodes(ch, true);

    const ec = ch.echoCancellation;
    const attempts: MediaStreamConstraints[] = [];
    if (targetId && targetId !== 'default') {
      attempts.push({
        audio: {
          deviceId: { exact: targetId },
          echoCancellation: ec,
          noiseSuppression: ec,
          autoGainControl: ec,
        },
        video: false,
      });
    }
    attempts.push({
      audio: {
        echoCancellation: ec,
        noiseSuppression: ec,
        autoGainControl: ec,
      },
      video: false,
    });
    attempts.push({ audio: true, video: false });

    let stream: MediaStream | null = null;
    let lastErr: unknown = null;
    for (const constraints of attempts) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (err) {
        lastErr = err;
        const name = (err as { name?: string })?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          break;
        }
      }
    }

    if (!stream) {
      const name = (lastErr as { name?: string })?.name || '';
      ch.error =
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? isInIframe
            ? 'Microphone blocked by the AI Studio preview frame. Click "Open in New Tab" above to unlock mic & cam.'
            : 'Microphone permission denied in browser settings.'
          : name === 'NotReadableError'
          ? 'Microphone is busy in another app.'
          : 'No microphone found.';
      this.emit();
      return false;
    }

    const track = stream.getAudioTracks()[0];
    const settings = track?.getSettings?.() || {};
    const actualId = settings.deviceId || targetId || '';
    if (actualId) {
      ch.deviceId = actualId;
      try {
        localStorage.setItem(LS_MIC_ID, actualId);
      } catch {
        // ignore
      }
    }

    const label = formatAudioDeviceLabel(track?.label || '', 0, 'Microphone');
    this.attachStreamToChannel('mic', stream, label);
    return true;
  }

  public async setMicEchoCancellation(enabled: boolean): Promise<void> {
    const ch = this.channels.mic;
    ch.echoCancellation = enabled;
    if (ch.active) {
      await this.enableMic(ch.deviceId);
    } else {
      this.emit();
    }
  }

  // --------------------------------------------------------------------------
  // CHANNEL 2: FULLVINYASA LOOPER v4.5.7 (Direct Native Web Audio Tap!)
  // --------------------------------------------------------------------------
  public enableLooperTap(): boolean {
    const ch = this.channels.looper;
    ch.error = null;
    const bridge = window.LooperBridge;
    if (!bridge) {
      ch.error = 'Looper engine is still loading.';
      this.emit();
      return false;
    }

    // Preferred path: native AudioNode connection in the Looper's own AudioContext!
    if (typeof bridge.getMasterTapNode === 'function') {
      const tap = bridge.getMasterTapNode();
      if (tap && tap.ctx && tap.node) {
        // If mixer already created a different AudioContext before Looper booted, avoid cross-context error
        if (this.ctx && this.ctx !== tap.ctx) {
          // Fall back cleanly if context mismatch occurred
          bridge.setMixIntoStream?.(true);
          const stream = bridge.getStreamAudioStream?.();
          if (stream && stream.getAudioTracks().length > 0) {
            this.attachStreamToChannel('looper', stream, 'Looper v4.5.7 Stereo Bus');
            return true;
          }
        } else {
          bridge.setMixIntoStream?.(true);
          this.attachAudioNodeToChannel('looper', tap.node, tap.ctx, 'Looper v4.5.7 Direct Bus');
          return true;
        }
      }
    }

    ch.error = 'Click "Play Looper" once to wake the sound engine, then tap Route Looper.';
    this.emit();
    return false;
  }

  // --------------------------------------------------------------------------
  // CHANNEL 3: MUSIC TAB (Spotify Web / YouTube / SoundCloud — Zero Participant Echo!)
  // --------------------------------------------------------------------------
  public async captureMusicTab(): Promise<boolean> {
    const ch = this.channels.tab;
    ch.error = null;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      ch.error = 'Tab audio capture requires desktop Chrome or Edge.';
      this.emit();
      return false;
    }

    this.detachChannelNodes(ch, true);

    try {
      const displayConstraints = {
        video: true,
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
      // Drop the video track immediately for minimal CPU (Spotify Now Playing will use Spotify Web API later)
      stream.getVideoTracks().forEach((vt) => {
        vt.stop();
        stream.removeTrack(vt);
      });

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        ch.error = 'No audio was shared. Pick a Chrome tab (e.g. Spotify Web) and check "Share tab audio".';
        this.emit();
        return false;
      }

      const rawLabel = audioTracks[0].label || 'Browser Music Tab';
      this.attachStreamToChannel('tab', stream, rawLabel);
      return true;
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      const { isInIframe } = getBlockedFrameMediaFeatures();
      if (name === 'NotAllowedError' && isInIframe) {
        ch.error = 'Tab capture is blocked inside the preview iframe. Open The Shala in a new tab.';
      } else if (name !== 'AbortError' && name !== 'NotAllowedError') {
        ch.error = 'Could not capture tab audio.';
      }
      this.emit();
      return false;
    }
  }

  /**
   * Attach the stereo audio track from an active Broadcast Tab Share (e.g. FV Studio or YOGAFUNC)
   * directly into the Studio / Music Tab mixer channel so only one Chrome share prompt is needed.
   */
  public attachExternalTabAudio(audioTrack: MediaStreamTrack, sourceLabel: string): boolean {
    const ch = this.channels.tab;
    ch.error = null;
    this.detachChannelNodes(ch, !ch.externalLinked);

    const audioOnlyStream = new MediaStream([audioTrack]);
    this.attachStreamToChannel('tab', audioOnlyStream, sourceLabel || 'Broadcast Studio Tab');
    ch.externalLinked = true;
    this.emit();
    return true;
  }

  public detachExternalTabAudio(): void {
    const ch = this.channels.tab;
    if (!ch.externalLinked) return;
    this.detachChannelNodes(ch, false);
    ch.sourceLabel = '';
    ch.error = null;
    this.emit();
    this.emitTracks();
  }

  // --------------------------------------------------------------------------
  // CHANNEL 4: AUX / LINE-IN (Desktop Spotify via VB-Cable / BlackHole / Interface)
  // --------------------------------------------------------------------------
  public async enableAuxInput(deviceId: string): Promise<boolean> {
    const ch = this.channels.aux;
    ch.error = null;

    if (!deviceId) {
      this.disableChannel('aux');
      return false;
    }

    this.detachChannelNodes(ch, true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: deviceId },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: 2 },
        },
        video: false,
      });

      ch.deviceId = deviceId;
      try {
        localStorage.setItem(LS_AUX_ID, deviceId);
      } catch {
        // ignore
      }

      const track = stream.getAudioTracks()[0];
      const label = formatAudioDeviceLabel(track?.label || '', 0, 'Aux Line-In');
      this.attachStreamToChannel('aux', stream, label);
      return true;
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      ch.error =
        name === 'NotReadableError'
          ? 'Aux audio device is busy in another app.'
          : 'Could not open selected Aux input.';
      this.emit();
      return false;
    }
  }

  // --------------------------------------------------------------------------
  // SHARED CONTROLS
  // --------------------------------------------------------------------------
  public disableChannel(id: MixerChannelId): void {
    const ch = this.channels[id];
    const shouldStopTracks = id !== 'looper' && !ch.externalLinked;
    if (id === 'looper') {
      window.LooperBridge?.setMixIntoStream?.(false);
    }
    this.detachChannelNodes(ch, shouldStopTracks);
    ch.sourceLabel = '';
    ch.error = null;
    this.emit();
    this.emitTracks();
  }

  public setChannelFader(id: MixerChannelId, fader: number): void {
    const ch = this.channels[id];
    ch.fader = Math.max(0, Math.min(1, fader));
    if (ch.gainNode && this.ctx) {
      const target = ch.muted ? 0 : faderToLinearGain(ch.fader);
      ch.gainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
    this.emit();
  }

  public toggleChannelMute(id: MixerChannelId): void {
    const ch = this.channels[id];
    ch.muted = !ch.muted;
    if (ch.gainNode && this.ctx) {
      const target = ch.muted ? 0 : faderToLinearGain(ch.fader);
      ch.gainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
    this.emit();
  }

  public setChannelMuted(id: MixerChannelId, muted: boolean): void {
    const ch = this.channels[id];
    if (ch.muted === muted) return;
    this.toggleChannelMute(id);
  }

  public setMonitorEnabled(enabled: boolean): void {
    this.monitorEnabled = enabled;
    if (this.monitorGain && this.ctx) {
      this.monitorGain.gain.setTargetAtTime(enabled ? 0.85 : 0, this.ctx.currentTime, 0.03);
    }
    this.emit();
  }

  // --------------------------------------------------------------------------
  // LOW-CPU METERING
  // --------------------------------------------------------------------------
  public readMeter(id: MixerChannelId, nowMs = performance.now()): MeterReading {
    const ch = this.channels[id];
    if (!ch.active || !ch.analyser || !ch.timeBuffer) {
      ch.peakHoldDb = MIN_DB;
      return { rmsDb: MIN_DB, peakDb: MIN_DB, peakHoldDb: MIN_DB, clipping: false, active: false };
    }

    if (ch.muted || ch.fader <= 0.001) {
      ch.peakHoldDb = MIN_DB;
      return { rmsDb: MIN_DB, peakDb: MIN_DB, peakHoldDb: MIN_DB, clipping: false, active: true };
    }

    ch.analyser.getFloatTimeDomainData(ch.timeBuffer);
    let sumSq = 0;
    let peak = 0;
    const len = ch.timeBuffer.length;
    for (let i = 0; i < len; i++) {
      const abs = Math.abs(ch.timeBuffer[i]);
      if (abs > peak) peak = abs;
      sumSq += abs * abs;
    }

    const rms = Math.sqrt(sumSq / len);
    const rmsDb = rms <= 0.0001 ? MIN_DB : Math.max(MIN_DB, Math.min(0, 20 * Math.log10(rms)));
    const peakDb = peak <= 0.0001 ? MIN_DB : Math.max(MIN_DB, Math.min(0, 20 * Math.log10(peak)));

    const dtSec = ch.lastMeterAt > 0 ? Math.min(0.25, (nowMs - ch.lastMeterAt) / 1000) : 0;
    ch.lastMeterAt = nowMs;

    if (peakDb >= ch.peakHoldDb) {
      ch.peakHoldDb = peakDb;
      ch.peakHoldAt = nowMs;
    } else if (nowMs - ch.peakHoldAt > PEAK_HOLD_MS) {
      ch.peakHoldDb = Math.max(peakDb, ch.peakHoldDb - PEAK_DECAY_DB_PER_SEC * dtSec);
    }

    return {
      rmsDb,
      peakDb,
      peakHoldDb: ch.peakHoldDb,
      clipping: peakDb >= -0.8,
      active: true,
    };
  }

  // --------------------------------------------------------------------------
  // OUTPUT TRACKS FOR LIVEKIT (Phase 2 ready!)
  // --------------------------------------------------------------------------
  public getVoiceTrack(): MediaStreamTrack | null {
    if (!this.channels.mic.active || !this.voiceDest) return null;
    return this.voiceDest.stream.getAudioTracks()[0] || null;
  }

  public getMusicBusTrack(): MediaStreamTrack | null {
    const anyMusic =
      this.channels.looper.active || this.channels.tab.active || this.channels.aux.active;
    if (!anyMusic || !this.musicDest) return null;
    return this.musicDest.stream.getAudioTracks()[0] || null;
  }

  public dispose(): void {
    this.disableChannel('mic');
    this.disableChannel('looper');
    this.disableChannel('tab');
    this.disableChannel('aux');
    try {
      this.musicBusGain?.disconnect();
      this.monitorGain?.disconnect();
    } catch {
      // ignore
    }
    // NEVER close the shared Looper AudioContext — only close if we created our own!
    if (this.ctx && this.ownsContext) {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.ownsContext = false;
    this.listeners.clear();
    this.trackChangeListeners.clear();
  }
}
