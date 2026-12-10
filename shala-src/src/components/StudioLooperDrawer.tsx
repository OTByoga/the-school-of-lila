import React, { useEffect, useState, useCallback } from 'react';
import {
  type LooperStateSnapshot,
  type LooperMixerPercent,
  type StreamMixState,
} from '../types/shala';

interface StudioLooperDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  canMixIntoStream: boolean;
  onStreamMixToggled?: (enabled: boolean, track: MediaStreamTrack | null) => void;
  onStateSummaryChange?: (summary: { isPlaying: boolean; label: string }) => void;
}

const GROOVE_OPTIONS = [
  { key: 'heartbeat_nod', label: '1. Heartbeat & Nod (Teardrop Trip-Hop)' },
  { key: 'jocke_break', label: '2. Breakbeat' },
  { key: 'reggae_onedrop', label: '3. Reggae One-Drop Dub (Meditative)' },
  { key: 'dub_stepper', label: '4. Midnight Dub (Lazy Bounce)' },
  { key: 'deep_meditative', label: '5. Shamanic Heartbeat (Earth Ceremony)' },
];

const DRONE_WAVE_OPTIONS = [
  { key: 'harmonium', label: 'Warm Harmonium (Wood Reed)' },
  { key: 'velvet_organ', label: 'Velvet Drawbar Organ' },
  { key: 'bamboo_hollow', label: 'Hollow Bamboo Tube' },
  { key: 'tampura_bloom', label: 'Tampura Overtone Shimmer' },
  { key: 'analog_tape', label: 'Dirty Tape Synth' },
  { key: 'moog_model_d', label: "Minimoog '70 (Analog Ladder)" },
  { key: 'rhodes_71', label: "Rhodes '71 (Warm Tine)" },
  { key: 'cs80_vangelis', label: 'Yamaha CS-80 (Silk Pad)' },
  { key: 'mellotron_tape', label: "Mellotron '63 (Tape Flute)" },
];

const DRONE_PRESETS = ['Pure Sine', 'Deep Sub', 'Warm Pad', 'Full Shimmer'] as const;

export const StudioLooperDrawer: React.FC<StudioLooperDrawerProps> = ({
  isOpen,
  onClose,
  canMixIntoStream,
  onStreamMixToggled,
  onStateSummaryChange,
}) => {
  const [looperState, setLooperState] = useState<LooperStateSnapshot | null>(null);
  const [mixer, setMixer] = useState<LooperMixerPercent>({
    Kick: 76,
    Clack: 76,
    Perc: 76,
    Breath: 75,
    Binaural: 70,
    Drone: 50,
    Nature: 20,
    Instruction: 85,
    mutes: {},
  });
  const [drumSlots, setDrumSlots] = useState<Record<string, { muted: boolean; echo: number }>>({
    Kick: { muted: false, echo: 0 },
    Clack: { muted: false, echo: 0 },
    Perc: { muted: false, echo: 45 },
  });
  const [streamMix, setStreamMix] = useState<StreamMixState>({
    enabled: false,
    tapped: false,
    gain: 0.92,
    hasTrack: false,
    sampleRate: 48000,
    contextState: 'uninitialized',
  });
  const [ambientTracks, setAmbientTracks] = useState<
    Array<{ name: string; muted: boolean; level: number }>
  >([]);
  const [activeDronePreset, setActiveDronePreset] = useState<string>('Deep Sub');
  const [showFlowChain, setShowFlowChain] = useState(false);
  const [showNativeLooper, setShowNativeLooper] = useState(false);
  const [playBusy, setPlayBusy] = useState(false);
  const [chainTick, setChainTick] = useState(0);

  const syncFromBridge = useCallback(() => {
    const bridge = window.LooperBridge;
    if (!bridge) return;
    try {
      const st = bridge.getState();
      setLooperState(st);
      if (onStateSummaryChange) {
        const scene = st.scene || 'FV';
        const stage = st.stage || 'A';
        const hz = st.carrierHz ? `${Math.round(st.carrierHz)} Hz` : '81 Hz';
        onStateSummaryChange({
          isPlaying: Boolean(st.isPlaying),
          label: `${scene} Scene · Stage ${stage} (${hz}) · ${st.bpm || 66} BPM`,
        });
      }
      if (typeof bridge.getMixerPercent === 'function') {
        setMixer(bridge.getMixerPercent());
      }
      if (typeof bridge.getDrumSlotsState === 'function') {
        setDrumSlots(bridge.getDrumSlotsState());
      }
      if (typeof bridge.getStreamMixState === 'function') {
        setStreamMix(bridge.getStreamMixState());
      }
      if (typeof bridge.getAmbientTrackList === 'function') {
        setAmbientTracks(bridge.getAmbientTrackList());
      }
    } catch {
      // bridge still booting
    }
  }, [onStateSummaryChange]);

  useEffect(() => {
    const bridge = window.LooperBridge;
    if (!bridge) return;
    if (typeof bridge.init === 'function') {
      bridge.init();
    }
    syncFromBridge();

    const unsubState = bridge.onStateChange(() => syncFromBridge());
    const unsubScene = bridge.onSceneApplied(() => syncFromBridge());
    const unsubMix = bridge.onStreamMixChange
      ? bridge.onStreamMixChange((ms) => setStreamMix(ms))
      : () => {};

    const bootPoll = setInterval(() => {
      syncFromBridge();
      if (window.LooperBridge?.getState().assetsReady) {
        clearInterval(bootPoll);
      }
    }, 600);

    return () => {
      unsubState();
      unsubScene();
      unsubMix();
      clearInterval(bootPoll);
    };
  }, [syncFromBridge]);

  useEffect(() => {
    if (isOpen) {
      syncFromBridge();
    }
  }, [isOpen, syncFromBridge]);

  const handleTogglePlay = async () => {
    const bridge = window.LooperBridge;
    if (!bridge || playBusy) return;
    setPlayBusy(true);
    try {
      await bridge.togglePlay();
      syncFromBridge();
    } finally {
      setPlayBusy(false);
    }
  };

  const handleMixIntoStreamToggle = () => {
    const bridge = window.LooperBridge;
    if (!bridge || typeof bridge.setMixIntoStream !== 'function') return;
    const next = !streamMix.enabled;
    bridge.setMixIntoStream(next);
    const track = next && bridge.getStreamAudioTrack ? bridge.getStreamAudioTrack() : null;
    if (onStreamMixToggled) {
      onStreamMixToggled(next, track);
    }
    syncFromBridge();
  };

  const handleSceneSelect = (sceneKey: 'FV' | 'NV' | 'RELAX') => {
    window.LooperBridge?.setScene(sceneKey, true);
    syncFromBridge();
  };

  const handleResetScene = () => {
    const scene = looperState?.scene || 'FV';
    window.LooperBridge?.resetSceneToFactory(scene);
    syncFromBridge();
  };

  const activeScene = looperState?.scene || 'FV';
  const isPlaying = Boolean(looperState?.isPlaying);
  const assetsReady = Boolean(looperState?.assetsReady);
  const modScenes = looperState?.modifiedScenes || {};
  const hzReadout = looperState?.carrierHz ? `${Math.round(looperState.carrierHz)} Hz` : '81 Hz';
  const flowChainCfg =
    showFlowChain && window.LooperBridge?.getFlowChainConfig
      ? window.LooperBridge.getFlowChainConfig()
      : null;

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[3px] transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Exact FV Studio Slide-Up Looper Sheet (kept mounted so native Looper v4.5.7 DOM stays stable) */}
      <aside
        aria-label="Studio Looper Engine"
        aria-hidden={!isOpen}
        className={`fixed left-0 right-0 bottom-0 z-50 bg-[#1A1D1C] border-t border-[#C89D54]/35 rounded-t-[24px] max-h-[84vh] flex flex-col transition-transform duration-200 ease-out shadow-2xl ${
          isOpen ? 'translate-y-0 pointer-events-auto' : 'translate-y-full pointer-events-none'
        }`}
      >
        <div className="w-[42px] h-[5px] bg-[#E8E6DF]/[0.22] rounded-full mx-auto mt-2.5 mb-1 shrink-0" />

        {/* Drawer Header (Exact FV Studio proportion) */}
        <div className="px-5 pt-2 pb-3.5 border-b border-[#E8E6DF]/[0.09] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#E8E6DF] leading-tight">
              Fullvinyasa Looper v4.5.7 Sound Engine
            </h2>
            <p className="text-xs text-[#A5A39B] mt-0.5 font-mono-tabular">
              {assetsReady
                ? `Flow Chain → Stage ${looperState?.stage || 'A'} (${hzReadout} · ${looperState?.bpm || 66} BPM)`
                : 'Loading Samples/ library...'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canMixIntoStream && (
              <button
                type="button"
                role="switch"
                aria-checked={streamMix.enabled}
                onClick={handleMixIntoStreamToggle}
                className={`min-h-[40px] px-3.5 text-xs font-display font-semibold rounded-[10px] border transition-colors cursor-pointer whitespace-nowrap ${
                  streamMix.enabled
                    ? 'bg-[#4A7C59]/25 border-[#65A879] text-[#B4E4C3]'
                    : 'bg-[#222624] border-[#C89D54]/40 text-[#C89D54] hover:border-[#C89D54]'
                }`}
              >
                {streamMix.enabled ? 'Mix into Stream: On' : 'Mix into Stream'}
              </button>
            )}

            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={playBusy}
              className={`min-h-[40px] px-4 text-xs font-medium rounded-[10px] border transition-colors cursor-pointer whitespace-nowrap ${
                isPlaying
                  ? 'bg-[#222624] border-[#E8E6DF]/[0.14] text-[#E8E6DF] hover:border-[#C89D54]/50'
                  : 'bg-[#C89D54] border-[#C89D54] text-[#111312] font-display font-bold hover:opacity-90'
              }`}
            >
              {playBusy ? 'Loading...' : isPlaying ? 'Stop Looper' : 'Play Looper'}
            </button>

            <button
              type="button"
              onClick={() => window.LooperBridge?.triggerNVChime('single')}
              className="min-h-[40px] px-3.5 text-xs font-medium text-[#E8E6DF] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/40 rounded-[10px] transition-colors cursor-pointer whitespace-nowrap"
            >
              Single Chime
            </button>

            <button
              type="button"
              onClick={() => window.LooperBridge?.triggerNVChime('double')}
              className="min-h-[40px] px-3.5 text-xs font-medium text-[#E8E6DF] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/40 rounded-[10px] transition-colors cursor-pointer whitespace-nowrap hidden sm:inline-flex items-center"
            >
              Double Chime
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 text-xs font-medium text-[#E8E6DF] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/40 rounded-[10px] cursor-pointer whitespace-nowrap"
            >
              Done ▾
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {/* Active Stream Mix Send Trim (only shown when host enables Mix into Stream) */}
          {canMixIntoStream && streamMix.enabled && (
            <div className="px-4 py-2.5 bg-[#4A7C59]/15 border border-[#4A7C59]/50 rounded-[10px] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#B4E4C3]">
                Looper master bus routed cleanly to LiveKit stereo stream (zero mic bleed).
              </span>
              <div className="flex items-center gap-2.5 w-44">
                <span className="text-xs font-mono-tabular text-[#B4E4C3] shrink-0">
                  Send {Math.round(streamMix.gain * 100)}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(streamMix.gain * 100)}
                  onChange={(e) => {
                    window.LooperBridge?.setStreamMixGain?.(Number(e.target.value) / 100);
                  }}
                  className="shala-range"
                  aria-label="Stream mix send level"
                />
              </div>
            </div>
          )}

          {/* Scene Bar (Exact FV Studio .drawer-scene-bar) */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-[#222624] border border-[#E8E6DF]/[0.09] rounded-[10px]">
            <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Looper scenes">
              {(
                [
                  { key: 'FV', label: 'FV · Active Flow (8B)' },
                  { key: 'NV', label: 'NV · Nullvinyasa (16B)' },
                  { key: 'RELAX', label: 'RELAX · Savasana' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={activeScene === tab.key}
                  onClick={() => handleSceneSelect(tab.key)}
                  className={`min-h-[36px] px-3.5 text-xs font-display font-semibold rounded-[7px] border inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    activeScene === tab.key
                      ? 'bg-[#C89D54]/[0.14] border-[#C89D54] text-[#C89D54]'
                      : 'bg-[#1A1D1C] border-[#E8E6DF]/[0.09] text-[#A5A39B] hover:border-[#C89D54]/40 hover:text-[#E8E6DF]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {modScenes[tab.key] && <span className="w-1.5 h-1.5 rounded-full bg-[#C89D54]" />}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs text-[#A5A39B] hidden xl:inline">
                Tweaks flow Left → Right (FV → NV → Relax). Drum mutes &amp; Relax silence stay independent.
              </span>
              <button
                type="button"
                onClick={handleResetScene}
                disabled={!modScenes[activeScene]}
                className="min-h-[34px] px-3 text-xs text-[#A5A39B] bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/40 disabled:opacity-50 rounded-[7px] cursor-pointer whitespace-nowrap"
              >
                {modScenes[activeScene] ? `Reset ${activeScene}` : `${activeScene}: Factory`}
              </button>
            </div>
          </div>

          {/* Exact 4-Column FV Studio Quick Sound Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* CARD 1: Master Groove Pattern */}
            <div className="p-4 border border-[#E8E6DF]/[0.09] rounded-[12px] bg-[#1E2220] flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <label htmlFor="shalaQuickGroove" className="block text-xs text-[#A5A39B]">
                  Master Groove Pattern (66 BPM)
                </label>
                <select
                  id="shalaQuickGroove"
                  value={looperState?.groove || 'heartbeat_nod'}
                  onChange={(e) => {
                    window.LooperBridge?.setMasterGroove(e.target.value);
                    syncFromBridge();
                  }}
                  className="w-full min-h-[42px] px-3 text-xs font-medium bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.09] focus:border-[#C89D54] rounded-[10px]"
                >
                  {GROOVE_OPTIONS.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>

              {ambientTracks.length > 0 && (
                <div className="pt-3 border-t border-[#E8E6DF]/[0.07]">
                  <div className="text-[11px] text-[#72716A] mb-2">Ambient Stems</div>
                  <div className="flex flex-wrap gap-1.5">
                    {ambientTracks.map((amb) => (
                      <button
                        key={amb.name}
                        type="button"
                        onClick={() => {
                          window.LooperBridge?.setAmbientTrackMuted?.(amb.name, !amb.muted);
                          syncFromBridge();
                        }}
                        className={`min-h-[30px] px-2.5 text-xs rounded-[7px] border transition-colors cursor-pointer ${
                          !amb.muted
                            ? 'border-[#C89D54] bg-[#C89D54]/[0.14] text-[#C89D54] font-medium'
                            : 'border-[#E8E6DF]/[0.08] bg-[#1A1D1C] text-[#A5A39B] hover:border-[#C89D54]/40'
                        }`}
                      >
                        {amb.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* CARD 2: Rhythm Master + Kick / Clack / Perc + Echo */}
            <div className="p-4 border border-[#E8E6DF]/[0.09] rounded-[12px] bg-[#1E2220] space-y-3.5">
              <div className="space-y-2">
                <div className="text-xs text-[#A5A39B]">
                  Rhythm Master: <strong className="font-mono-tabular text-[#E8E6DF]">{mixer.Kick}%</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={mixer.Kick}
                  onChange={(e) => {
                    const pct = Number(e.target.value);
                    setMixer((prev) => ({ ...prev, Kick: pct }));
                    window.LooperBridge?.setQuickDrumLevel(pct / 100);
                  }}
                  className="shala-range"
                  aria-label="Rhythm master level"
                />
              </div>

              <div className="space-y-2 pt-1">
                {(['Kick', 'Clack', 'Perc'] as const).map((slot) => {
                  const slotInfo = drumSlots[slot] || { muted: false, echo: 0 };
                  const isMuted = mixer.mutes?.[slot] ?? slotInfo.muted;
                  return (
                    <div key={slot} className="grid grid-cols-[68px_1fr_40px] items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          window.LooperBridge?.setChannelMuted(slot, !isMuted);
                          syncFromBridge();
                        }}
                        className={`min-h-[30px] px-2.5 text-xs font-medium rounded-[7px] border inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                          !isMuted
                            ? 'border-[#C89D54]/75 bg-[#C89D54]/[0.14] text-[#C89D54]'
                            : 'border-[#E8E6DF]/[0.08] bg-[#1A1D1C] text-[#72716A]'
                        }`}
                      >
                        <span>{slot}</span>
                        {!isMuted && <span className="text-[10px]">•</span>}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={slotInfo.echo}
                        onChange={(e) => {
                          const pct = Number(e.target.value);
                          setDrumSlots((prev) => ({
                            ...prev,
                            [slot]: { ...prev[slot], echo: pct },
                          }));
                          window.LooperBridge?.setDrumSlotEcho(slot, pct / 100);
                        }}
                        className="shala-range"
                        aria-label={`${slot} echo send`}
                      />
                      <span className="text-[11px] font-mono-tabular text-[#A5A39B] text-right">
                        E:{slotInfo.echo}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* CARD 3: Breath, Binaural & Nature */}
            <div className="p-4 border border-[#E8E6DF]/[0.09] rounded-[12px] bg-[#1E2220] space-y-3.5">
              <div className="space-y-1.5">
                <div className="text-xs text-[#A5A39B]">
                  Breath:{' '}
                  <strong className="font-mono-tabular text-[#E8E6DF]">
                    {mixer.mutes?.Breath ? '0%' : `${mixer.Breath}%`}
                  </strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={mixer.mutes?.Breath ? 0 : mixer.Breath}
                  onChange={(e) => {
                    const pct = Number(e.target.value);
                    setMixer((prev) => ({ ...prev, Breath: pct }));
                    window.LooperBridge?.setChannelPercent('Breath', pct);
                  }}
                  className="shala-range"
                  aria-label="Breath cues volume"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs text-[#A5A39B]">
                  Binaural:{' '}
                  <strong className="font-mono-tabular text-[#E8E6DF]">
                    {mixer.mutes?.Binaural ? '0%' : `${mixer.Binaural}%`}
                  </strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={mixer.mutes?.Binaural ? 0 : mixer.Binaural}
                  onChange={(e) => {
                    const pct = Number(e.target.value);
                    setMixer((prev) => ({ ...prev, Binaural: pct }));
                    window.LooperBridge?.setChannelPercent('Binaural', pct);
                  }}
                  className="shala-range"
                  aria-label="Binaural level"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs text-[#A5A39B]">
                  Nature &amp; Atmosphere:{' '}
                  <strong className="font-mono-tabular text-[#E8E6DF]">
                    {mixer.mutes?.Nature ? '0%' : `${mixer.Nature}%`}
                  </strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={mixer.mutes?.Nature ? 0 : mixer.Nature}
                  onChange={(e) => {
                    const pct = Number(e.target.value);
                    setMixer((prev) => ({ ...prev, Nature: pct }));
                    window.LooperBridge?.setChannelPercent('Nature', pct);
                  }}
                  className="shala-range"
                  aria-label="Nature and atmosphere level"
                />
              </div>
            </div>

            {/* CARD 4: Drone Sound, Volume & 4 Harmonic Presets */}
            <div className="p-4 border border-[#E8E6DF]/[0.09] rounded-[12px] bg-[#1E2220] space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="shalaDroneWave" className="block text-xs text-[#A5A39B]">
                  Drone Sound (1s Morph)
                </label>
                <select
                  id="shalaDroneWave"
                  value={looperState?.droneWaveKey || 'harmonium'}
                  onChange={(e) => {
                    window.LooperBridge?.setDroneWave(e.target.value);
                    syncFromBridge();
                  }}
                  className="w-full min-h-[40px] px-3 text-xs font-medium bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.09] focus:border-[#C89D54] rounded-[10px]"
                >
                  {DRONE_WAVE_OPTIONS.map((w) => (
                    <option key={w.key} value={w.key}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs text-[#A5A39B]">
                  Drone Volume:{' '}
                  <strong className="font-mono-tabular text-[#E8E6DF]">
                    {mixer.mutes?.Drone ? '0%' : `${mixer.Drone}%`}
                  </strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={mixer.mutes?.Drone ? 0 : mixer.Drone}
                  onChange={(e) => {
                    const pct = Number(e.target.value);
                    setActiveDronePreset('');
                    setMixer((prev) => ({ ...prev, Drone: pct }));
                    window.LooperBridge?.setChannelPercent('Drone', pct);
                  }}
                  className="shala-range"
                  aria-label="Drone volume"
                />
              </div>

              <div className="grid grid-cols-2 xl:grid-cols-4 gap-1.5 pt-0.5">
                {DRONE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setActiveDronePreset(preset);
                      window.LooperBridge?.setDroneQuickMix(preset);
                      syncFromBridge();
                    }}
                    className={`min-h-[34px] px-2 text-[11px] font-medium rounded-[8px] border transition-colors cursor-pointer whitespace-nowrap ${
                      activeDronePreset === preset
                        ? 'border-[#C89D54] bg-[#C89D54]/[0.14] text-[#C89D54] font-semibold'
                        : 'border-[#E8E6DF]/[0.09] bg-[#222624] text-[#E8E6DF] hover:border-[#C89D54]/40'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Exact FV Studio Bottom Technical Disclosures */}
          <div className="pt-2 border-t border-[#E8E6DF]/[0.09] flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => setShowFlowChain((v) => !v)}
              className="text-xs font-display font-semibold text-[#C89D54] hover:opacity-85 inline-flex items-center gap-1.5 py-1 cursor-pointer"
            >
              <span>{showFlowChain ? '▾' : '▸'}</span>
              <span>Edit Harmonic &amp; Groove Flow Chain (Stages A → H)</span>
            </button>

            <button
              type="button"
              onClick={() => setShowNativeLooper((v) => !v)}
              className="text-xs font-display font-medium text-[#A5A39B] hover:text-[#E8E6DF] inline-flex items-center gap-1.5 py-1 cursor-pointer"
            >
              <span>{showNativeLooper ? '▾' : '▸'}</span>
              <span>Native Looper v4.5.7 Sequencer &amp; Stems</span>
            </button>
          </div>

          {/* Collapsible 8-Stage Flow Chain */}
          {showFlowChain && flowChainCfg && (
            <div className="space-y-3" data-tick={chainTick}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#A5A39B]">
                  Stage progression and Cloud Glide carrier shifts.
                </p>
                <div className="flex items-center gap-4 text-xs text-[#E8E6DF]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={flowChainCfg.enabled}
                      onChange={(e) => {
                        window.LooperBridge?.setFlowChainMeta(e.target.checked, flowChainCfg.syncDrums);
                        setChainTick((t) => t + 1);
                      }}
                      className="accent-[#C89D54]"
                    />
                    <span>Auto-Advance</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={flowChainCfg.syncDrums}
                      onChange={(e) => {
                        window.LooperBridge?.setFlowChainMeta(flowChainCfg.enabled, e.target.checked);
                        setChainTick((t) => t + 1);
                      }}
                      className="accent-[#C89D54]"
                    />
                    <span>Link Drum Feel</span>
                  </label>
                </div>
              </div>

              <div className="overflow-x-auto border border-[#E8E6DF]/[0.09] rounded-[10px]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#222624] border-b border-[#E8E6DF]/[0.09] text-[#A5A39B]">
                    <tr>
                      <th className="py-2 px-3 font-medium">Stage</th>
                      <th className="py-2 px-3 font-medium">Root Carrier</th>
                      <th className="py-2 px-3 font-medium">Groove Feel</th>
                      <th className="py-2 px-3 font-medium">Loops</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E6DF]/[0.07]">
                    {Object.entries(flowChainCfg.stages).map(([stageKey, stg]) => (
                      <tr
                        key={stageKey}
                        className={
                          flowChainCfg.activeStage === stageKey
                            ? 'bg-[#C89D54]/[0.1]'
                            : 'bg-[#1A1D1C]'
                        }
                      >
                        <td className="py-2 px-3 font-mono-tabular font-semibold text-[#E8E6DF]">
                          {stageKey}
                          {flowChainCfg.activeStage === stageKey && (
                            <span className="text-[#C89D54]"> · active</span>
                          )}
                        </td>
                        <td className="py-1.5 px-3">
                          <select
                            value={String(stg.freq)}
                            onChange={(e) => {
                              window.LooperBridge?.updateFlowChainStageConfig(stageKey, 'freq', e.target.value);
                              setChainTick((t) => t + 1);
                            }}
                            className="min-h-[32px] px-2 border border-[#E8E6DF]/[0.09] rounded-[6px] bg-[#222624] text-[#E8E6DF] text-xs font-mono-tabular"
                          >
                            {Object.entries(flowChainCfg.carriers).map(([hz, label]) => (
                              <option key={hz} value={hz}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-3">
                          <select
                            value={stg.feel}
                            onChange={(e) => {
                              window.LooperBridge?.updateFlowChainStageConfig(stageKey, 'feel', e.target.value);
                              setChainTick((t) => t + 1);
                            }}
                            className="min-h-[32px] px-2 border border-[#E8E6DF]/[0.09] rounded-[6px] bg-[#222624] text-[#E8E6DF] text-xs"
                          >
                            {Object.entries(flowChainCfg.feels).map(([fKey, fLabel]) => (
                              <option key={fKey} value={fKey}>
                                {fLabel}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-3">
                          <input
                            type="number"
                            min={1}
                            max={16}
                            value={stg.loops}
                            onChange={(e) => {
                              window.LooperBridge?.updateFlowChainStageConfig(stageKey, 'loops', e.target.value);
                              setChainTick((t) => t + 1);
                            }}
                            className="w-16 min-h-[32px] px-2 border border-[#E8E6DF]/[0.09] rounded-[6px] bg-[#222624] text-[#E8E6DF] text-xs font-mono-tabular"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Native Looper v4.5.7 DOM Containers (Always mounted for null-safe engine initialization) */}
          <div className={showNativeLooper ? 'pt-2' : 'hidden'}>
            <div id="loader" className="text-xs text-[#A5A39B] mb-2" />
            <div className="hidden">
              <button id="playStopButton" type="button">Play</button>
              <select id="masterGrooveSelect" />
              <span id="bpmValueDisplay">66</span>
              <input id="bpmSlider" type="range" min={60} max={72} defaultValue={66} />
            </div>
            <div className="shala-native-looper-mount grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <div id="sequencerContainer" />
                <div id="breathTrackContainer" />
              </div>
              <div>
                <div id="ambientTrackContainer" />
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
