// ============================================================================
// FULLVINYASA LOOPER BRIDGE (window.LooperBridge)
// Cross-App Technical Contract connecting looper.4.5.7.js <-> FV Studio
// Does NOT modify looper.4.5.7.js; hooks cleanly into its global Web Audio engine.
// ============================================================================

(function () {
    // Capture native Section 18 window.LooperBridge created by ../looper/looper.4.5.7.js
    const nativeBridge = (window.LooperBridge && typeof window.LooperBridge._emitBeat === 'function')
        ? window.LooperBridge
        : null;

    const beatListeners = new Set();
    const seamListeners = new Set();
    const stateListeners = new Set();
    const sceneAppliedListeners = new Set();

    let instructionGainNode = null;
    let instructionVolume = nativeBridge && typeof nativeBridge.getInstructionVolume === 'function'
        ? nativeBridge.getInstructionVolume()
        : 0.85;
    let studioMasterFadeGain = null;
    let hooksInstalled = false;
    let assetsReadyPollStarted = false;
    let storageUrlCache = {};
    let storageFolderIndexCache = {};

    // Left-to-Right session-only cascade (FV -> NV -> RELAX) with per-layer override protection:
    // - Never flows backwards (NV never alters FV; RELAX never alters FV or NV)
    // - Drum mutes NEVER cascade (NV drum mutes stay muted until explicitly unmuted in NV; RELAX drums stay muted)
    // - Rhythm mix/groove & Breath flow FV -> NV only (both stay muted in RELAX)
    // - Drone/Binaural (harmony), Nature & Flow Chain flow FV -> NV -> RELAX
    const STUDIO_SCENE_KEYS = ['FV', 'NV', 'RELAX'];
    const factorySceneBackups = {};
    const modifiedScenes = { FV: false, NV: false, RELAX: false };
    const sceneGrooveMap = { FV: null, NV: null, RELAX: null };
    const createEmptyLayerFlags = () => ({
        rhythm: false,
        breath: false,
        harmony: false,
        nature: false,
        flowChain: false
    });
    const sceneLayerCustomized = {
        FV: createEmptyLayerFlags(),
        NV: createEmptyLayerFlags(),
        RELAX: createEmptyLayerFlags()
    };

    // Baseline per-slot percentages (0..100) captured on scene/groove load so the single
    // Rhythm Level slider scales Kick, Clack & Perc proportionally instead of flattening them
    let drumBaselinePct = { Kick: 76, Clack: 34, Perc: 40 };

    function captureDrumBaselineFromMixer(mixerObj) {
        const m = mixerObj || getMixerPercent();
        if (!m) return;
        const k = Math.max(0, Math.min(100, Number(m.Kick) || 0));
        const c = Math.max(0, Math.min(100, Number(m.Clack) || 0));
        const p = Math.max(0, Math.min(100, Number(m.Perc) || 0));
        // Only update baseline when at least one drum channel is non-zero (keeps ratios if dragged to 0%)
        if (Math.max(k, c, p) > 0) {
            drumBaselinePct = { Kick: k, Clack: c, Perc: p };
        }
    }

    function getQuickDrumLevelPercent(mixerObj) {
        const m = mixerObj || getMixerPercent();
        if (!m) return 80;
        return Math.round(Math.max(
            Math.max(0, Math.min(100, Number(m.Kick) || 0)),
            Math.max(0, Math.min(100, Number(m.Clack) || 0)),
            Math.max(0, Math.min(100, Number(m.Perc) || 0))
        ));
    }

    // Prevent mid-loop applySceneState / applyFlowChainStage during steps 32..63 (the 2nd "eight")
    // from shifting Flow Chain stage transitions permanently onto Step 32 instead of Step 0
    function alignChainPhaseAfterMidLoopReset() {
        if (typeof isEngineRunning !== 'undefined' && isEngineRunning &&
            typeof currentStepIndex === 'number' && currentStepIndex >= 32 &&
            typeof chainLoopsElapsedInStage === 'number') {
            chainLoopsElapsedInStage = -0.5;
        }
    }

    function ensureFactorySceneBackups() {
        if (typeof projectScenes === 'undefined' || !projectScenes) return;
        STUDIO_SCENE_KEYS.forEach(k => {
            if (!factorySceneBackups[k] && projectScenes[k]) {
                try {
                    factorySceneBackups[k] = JSON.parse(JSON.stringify(projectScenes[k]));
                    if (!sceneGrooveMap[k]) {
                        sceneGrooveMap[k] = projectScenes[k].masterGroove || 'heartbeat_nod';
                    }
                } catch (e) { }
            }
        });
    }

    function applyTargetSceneGroove(sceneKey) {
        ensureFactorySceneBackups();
        if (typeof projectScenes === 'undefined' || !projectScenes || !projectScenes[sceneKey]) return;
        const targetScene = projectScenes[sceneKey];
        const desiredGroove = sceneGrooveMap[sceneKey]
            || targetScene.masterGroove
            || (factorySceneBackups[sceneKey] && factorySceneBackups[sceneKey].masterGroove)
            || 'heartbeat_nod';
        if (typeof currentMasterGroove !== 'undefined' && desiredGroove && currentMasterGroove !== desiredGroove) {
            currentMasterGroove = desiredGroove;
        }
        // Restore this scene's exact drum sample selection so a different groove in another scene doesn't bleed over
        if (typeof DRUM_SLOTS !== 'undefined' && typeof seqTracks !== 'undefined' && typeof sampleLibrary !== 'undefined' && targetScene.seq) {
            DRUM_SLOTS.forEach(slot => {
                const fx = seqTracks[slot];
                const st = targetScene.seq[slot];
                if (!fx || !st) return;
                const cat = (typeof SLOT_SAMPLE_CATEGORY !== 'undefined' && SLOT_SAMPLE_CATEGORY[slot]) || slot;
                const targetSound = st.selectedSound || (typeof getDefaultSampleForSlot === 'function' ? getDefaultSampleForSlot(slot) : null);
                if (targetSound && sampleLibrary[cat] && sampleLibrary[cat][targetSound]) {
                    fx.selectedSound = targetSound;
                }
            });
        }
    }

    function cascadeLayerLeftToRight(sourceKey, snap, layerType) {
        if (!snap || !layerType || layerType === 'drum_mute') return;
        if (typeof projectScenes === 'undefined' || !projectScenes) return;

        // 1. Rhythm (Groove / Drum Level / Echo): FV -> NV ONLY, strictly preserving NV's mute states; never to RELAX
        if (layerType === 'rhythm') {
            if (sourceKey === 'FV' && projectScenes.NV && !sceneLayerCustomized.NV.rhythm) {
                const target = projectScenes.NV;
                if (snap.masterGroove) {
                    target.masterGroove = snap.masterGroove;
                    sceneGrooveMap.NV = snap.masterGroove;
                }
                if (snap.seq && target.seq && typeof DRUM_SLOTS !== 'undefined') {
                    DRUM_SLOTS.forEach(slot => {
                        const srcSlot = snap.seq[slot];
                        const dstSlot = target.seq[slot];
                        if (!srcSlot || !dstSlot) return;
                        const preservedMute = !!dstSlot.isMuted;
                        try {
                            target.seq[slot] = {
                                ...JSON.parse(JSON.stringify(dstSlot)),
                                ...JSON.parse(JSON.stringify(srcSlot)),
                                isMuted: preservedMute
                            };
                        } catch (e) { }
                    });
                }
            }
            return;
        }

        // 2. Breath: FV -> NV ONLY; RELAX keeps breath muted
        if (layerType === 'breath') {
            if (sourceKey === 'FV' && projectScenes.NV && !sceneLayerCustomized.NV.breath) {
                if (snap.seq && snap.seq.Breath && projectScenes.NV.seq && projectScenes.NV.seq.Breath) {
                    try {
                        projectScenes.NV.seq.Breath = {
                            ...projectScenes.NV.seq.Breath,
                            storedVolume: snap.seq.Breath.storedVolume,
                            isMuted: snap.seq.Breath.isMuted,
                            storedSend: snap.seq.Breath.storedSend,
                            storedReverb: snap.seq.Breath.storedReverb
                        };
                    } catch (e) { }
                }
            }
            return;
        }

        // 3. Downstream targets for Drone/Binaural (harmony), Nature, and Flow Chain: FV -> NV & RELAX, NV -> RELAX
        const downstreamTargets = sourceKey === 'FV'
            ? ['NV', 'RELAX']
            : (sourceKey === 'NV' ? ['RELAX'] : []);

        downstreamTargets.forEach(targetKey => {
            const target = projectScenes[targetKey];
            if (!target || !sceneLayerCustomized[targetKey]) return;
            if (sceneLayerCustomized[targetKey][layerType]) return;

            try {
                if (layerType === 'harmony' && snap.binaural) {
                    target.binaural = JSON.parse(JSON.stringify(snap.binaural));
                } else if (layerType === 'nature' && snap.ambient) {
                    target.ambient = JSON.parse(JSON.stringify(snap.ambient));
                } else if (layerType === 'flowChain' && snap.flowChain) {
                    target.flowChain = JSON.parse(JSON.stringify(snap.flowChain));
                }
            } catch (e) { }
        });
    }

    function saveActiveSceneSessionSnapshot(layerType = null, markModified = true) {
        ensureFactorySceneBackups();
        if (typeof activeScene === 'undefined' || typeof projectScenes === 'undefined' || !projectScenes) return;
        const key = activeScene;
        let snap = null;
        if (typeof captureCurrentMixSnapshot === 'function') {
            try {
                snap = captureCurrentMixSnapshot();
                if (typeof currentMasterGroove !== 'undefined') {
                    snap.masterGroove = currentMasterGroove;
                    sceneGrooveMap[key] = currentMasterGroove;
                }
                projectScenes[key] = snap;
            } catch (e) { }
        }
        if (markModified && Object.prototype.hasOwnProperty.call(modifiedScenes, key)) {
            modifiedScenes[key] = true;
        }
        if (layerType && sceneLayerCustomized[key] && Object.prototype.hasOwnProperty.call(sceneLayerCustomized[key], layerType)) {
            sceneLayerCustomized[key][layerType] = true;
        }
        if (snap && layerType) {
            cascadeLayerLeftToRight(key, snap, layerType);
        }
    }

    try {
        sessionStorage.removeItem('fv_studio_storage_url_cache');
    } catch (e) { }

    function notifyStateListeners() {
        const snapshot = getState();
        stateListeners.forEach(fn => {
            try { fn(snapshot); } catch (e) { console.error('[LooperBridge] state listener error:', e); }
        });
    }

    function notifySceneAppliedListeners(payload) {
        const scene = (payload && payload.scene) || (typeof activeScene !== 'undefined' ? activeScene : 'FV');
        const mixer = (payload && payload.mixer) || getMixerPercent();
        captureDrumBaselineFromMixer(mixer);
        const evt = { scene, mixer };
        sceneAppliedListeners.forEach(fn => {
            try { fn(evt); } catch (e) { console.error('[LooperBridge] onSceneApplied error:', e); }
        });
    }

    function getChannelLayerType(channel) {
        switch (channel) {
            case 'Kick':
            case 'Clack':
            case 'Perc':
                return 'rhythm';
            case 'Breath':
                return 'breath';
            case 'Drone':
            case 'Binaural':
                return 'harmony';
            case 'Nature':
                return 'nature';
            default:
                return null;
        }
    }

    function getMixerPercent() {
        if (nativeBridge && typeof nativeBridge.getMixerPercent === 'function') {
            return nativeBridge.getMixerPercent();
        }
        // Fallback when running against an older looper.4.5.7.js without native getMixerPercent
        const kickPct = (typeof seqTracks !== 'undefined' && seqTracks.Kick)
            ? Math.round(Math.max(0, Math.min(1, (seqTracks.Kick.storedVolume ?? 0.68) / 0.85)) * 100)
            : 80;
        const clackPct = (typeof seqTracks !== 'undefined' && seqTracks.Clack)
            ? Math.round(Math.max(0, Math.min(1, (seqTracks.Clack.storedVolume ?? 0.34) / 0.42)) * 100)
            : 80;
        const percPct = (typeof seqTracks !== 'undefined' && seqTracks.Perc)
            ? Math.round(Math.max(0, Math.min(1, (seqTracks.Perc.storedVolume ?? 0.36) / 0.45)) * 100)
            : 80;
        const breathMuted = !!(typeof breathCueTrack !== 'undefined' && breathCueTrack && breathCueTrack.isMuted);
        const breathPct = (typeof breathCueTrack !== 'undefined' && breathCueTrack)
            ? Math.round(Math.max(0, Math.min(1, (breathCueTrack.storedVolume ?? 0.26) / 0.55)) * 100)
            : 48;
        const binMuted = !!(typeof binauralTrack !== 'undefined' && binauralTrack && binauralTrack.isMuted);
        const binauralPct = (typeof binauralTrack !== 'undefined' && binauralTrack)
            ? Math.round(Math.max(0, Math.min(1, (binauralTrack.storedVolume ?? 0.28) / 0.6)) * 100)
            : 48;
        const dronePct = (typeof binauralTrack !== 'undefined' && binauralTrack)
            ? Math.round(Math.max(0, Math.min(100, binauralTrack.warmth ?? 25)))
            : 25;
        let naturePct = 45;
        let natureMuted = false;
        if (typeof ambientTrackNames !== 'undefined' && typeof ambientFX !== 'undefined' && ambientTrackNames.length) {
            const activeAmbName = ambientTrackNames.find(n => ambientFX[n] && !ambientFX[n].isMuted) || ambientTrackNames[0];
            const amb = ambientFX[activeAmbName];
            if (amb) {
                natureMuted = !!amb.isMuted;
                naturePct = Math.round(Math.max(0, Math.min(1, (amb.storedVolume ?? 0.17) / 0.38)) * 100);
            }
        }
        const instrVol = (nativeBridge && typeof nativeBridge.getInstructionVolume === 'function')
            ? nativeBridge.getInstructionVolume()
            : instructionVolume;

        return {
            Kick: kickPct,
            Clack: clackPct,
            Perc: percPct,
            Breath: breathPct,
            Binaural: binauralPct,
            Drone: dronePct,
            Nature: naturePct,
            Instruction: Math.round(Math.max(0, Math.min(1, instrVol)) * 100),
            mutes: {
                Kick: !!(typeof seqTracks !== 'undefined' && seqTracks.Kick && seqTracks.Kick.isMuted),
                Clack: !!(typeof seqTracks !== 'undefined' && seqTracks.Clack && seqTracks.Clack.isMuted),
                Perc: !!(typeof seqTracks !== 'undefined' && seqTracks.Perc && seqTracks.Perc.isMuted),
                Breath: breathMuted,
                Binaural: binMuted,
                Drone: binMuted,
                Nature: natureMuted
            }
        };
    }

    function ensureInstructionBus() {
        if (nativeBridge && typeof nativeBridge.getInstructionGainNode === 'function') {
            return nativeBridge.getInstructionGainNode();
        }
        if (typeof ensureAudioContext !== 'function') return null;
        const ctx = ensureAudioContext();
        if (!instructionGainNode && ctx) {
            instructionGainNode = ctx.createGain();
            instructionGainNode.gain.setValueAtTime(instructionVolume, ctx.currentTime);
            instructionGainNode.connect(ctx.destination);
        }
        return instructionGainNode;
    }

    function isLooperAssetsReady() {
        if (nativeBridge && typeof nativeBridge.getState === 'function') {
            try { return !!nativeBridge.getState().assetsReady; } catch (e) { }
        }
        return typeof assetsReady !== 'undefined' ? !!assetsReady : false;
    }

    function startAssetsReadyWatcher() {
        if (assetsReadyPollStarted) return;
        assetsReadyPollStarted = true;
        if (isLooperAssetsReady()) return;
        const timer = setInterval(() => {
            if (isLooperAssetsReady()) {
                clearInterval(timer);
                notifyStateListeners();
            }
        }, 180);
        setTimeout(() => clearInterval(timer), 30000);
    }

    function waitForAssetsReady(timeoutMs = 15000) {
        if (isLooperAssetsReady()) return Promise.resolve(true);
        return new Promise((resolve) => {
            const started = Date.now();
            const timer = setInterval(() => {
                if (isLooperAssetsReady()) {
                    clearInterval(timer);
                    notifyStateListeners();
                    resolve(true);
                } else if (Date.now() - started >= timeoutMs) {
                    clearInterval(timer);
                    resolve(false);
                }
            }, 120);
        });
    }

    function installSchedulerHooks() {
        if (hooksInstalled) return;
        if (typeof window.scheduleSequencerStep !== 'function' || typeof window.scheduleLoopSeam !== 'function') {
            return;
        }

        const origScheduleSequencerStep = window.scheduleSequencerStep;
        const origScheduleLoopSeam = window.scheduleLoopSeam;
        const origCombinedTogglePlayStop = window.combinedTogglePlayStop;

        // Keep visual mode strictly locked to activeScene before Looper schedules breath cues
        window.scheduleSequencerStep = function (stepIndex, loopCounter, stepTime) {
            if (typeof activeScene !== 'undefined' && typeof currentVisualMode !== 'undefined') {
                const expectedVisual = activeScene === 'NV'
                    ? '16Beats'
                    : (activeScene === 'RELAX' ? 'Relax' : (activeScene === 'BOX' ? '16Box' : '8Beats'));
                if (currentVisualMode !== expectedVisual) {
                    currentVisualMode = expectedVisual;
                }
                if (typeof queuedVisualMode !== 'undefined' && queuedVisualMode !== null) {
                    queuedVisualMode = null;
                }
            }

            origScheduleSequencerStep(stepIndex, loopCounter, stepTime);

            // Fallback beat emitter only if native Section 18 LooperBridge is not present
            if (!nativeBridge && stepIndex % 4 === 0) {
                const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
                if (!ctx) return;
                const beatInLoop = Math.floor(stepIndex / 4);
                const delayMs = Math.max(0, (stepTime - ctx.currentTime) * 1000);
                const timerId = setTimeout(() => {
                    if (typeof isEngineRunning !== 'undefined' && !isEngineRunning) return;
                    const payload = {
                        beatInLoop,
                        beatIndex: beatInLoop,
                        stepIndex,
                        loopCounter,
                        audioTime: stepTime,
                        bpm: typeof currentBPM !== 'undefined' ? currentBPM : 66,
                        beatSec: typeof BEAT_SEC !== 'undefined' ? BEAT_SEC : (60 / 66),
                        scene: typeof activeScene !== 'undefined' ? activeScene : 'FV',
                        stage: typeof activeChainStage !== 'undefined' ? activeChainStage : 'A'
                    };
                    beatListeners.forEach(fn => {
                        try { fn(payload); } catch (err) { console.error('[LooperBridge] onBeat error:', err); }
                    });
                }, delayMs);

                if (typeof uiStepTimers !== 'undefined' && Array.isArray(uiStepTimers)) {
                    uiStepTimers.push(timerId);
                }
            }
        };

        // Ensure queued scene inherits its isolated Studio groove at the loop seam
        window.scheduleLoopSeam = function (seamTime) {
            if (typeof queuedScene !== 'undefined' && queuedScene) {
                applyTargetSceneGroove(queuedScene);
            }
            origScheduleLoopSeam(seamTime);

            // Fallback seam emitter only if native Section 18 LooperBridge is not present
            if (!nativeBridge) {
                const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
                if (!ctx) return;
                const delayMs = Math.max(0, (seamTime - ctx.currentTime) * 1000);
                const scheduledStage = typeof activeChainStage !== 'undefined' ? activeChainStage : 'A';
                const timerId = setTimeout(() => {
                    if (typeof isEngineRunning !== 'undefined' && !isEngineRunning) return;
                    const payload = {
                        loopCounter: typeof currentLoopCounter !== 'undefined' ? currentLoopCounter : 0,
                        loopCount: typeof currentLoopCounter !== 'undefined' ? currentLoopCounter : 0,
                        audioTime: seamTime,
                        bpm: typeof currentBPM !== 'undefined' ? currentBPM : 66,
                        scene: typeof activeScene !== 'undefined' ? activeScene : 'FV',
                        stage: scheduledStage
                    };
                    seamListeners.forEach(fn => {
                        try { fn(payload); } catch (err) { console.error('[LooperBridge] onLoopSeam error:', err); }
                    });
                    notifyStateListeners();
                }, delayMs);

                if (typeof uiStepTimers !== 'undefined' && Array.isArray(uiStepTimers)) {
                    uiStepTimers.push(timerId);
                }
            }
        };

        // Wrap scheduleHalfLoopChainSeam (Step 32) once so half-loop stage switches refresh Studio's Chain UI on time
        if (typeof window.scheduleHalfLoopChainSeam === 'function') {
            const origHalfSeam = window.scheduleHalfLoopChainSeam;
            window.scheduleHalfLoopChainSeam = function (seamTime) {
                const prevStage = typeof activeChainStage !== 'undefined' ? activeChainStage : 'A';
                origHalfSeam(seamTime);
                const nextStage = typeof activeChainStage !== 'undefined' ? activeChainStage : 'A';
                if (nextStage !== prevStage) {
                    const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
                    const delayMs = ctx ? Math.max(0, (seamTime - ctx.currentTime) * 1000) : 0;
                    const halfTimerId = setTimeout(() => {
                        if (typeof isEngineRunning !== 'undefined' && !isEngineRunning) return;
                        notifyStateListeners();
                    }, delayMs);
                    if (typeof uiStepTimers !== 'undefined' && Array.isArray(uiStepTimers)) {
                        uiStepTimers.push(halfTimerId);
                    }
                }
            };
        }

        // Subscribe cleanly to native Section 18 LooperBridge beat & loop-seam hooks
        if (nativeBridge) {
            nativeBridge.onBeat((nativePayload) => {
                const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
                const stepTime = nativePayload && typeof nativePayload.audioTime === 'number'
                    ? nativePayload.audioTime
                    : (ctx ? ctx.currentTime : 0);
                const delayMs = ctx ? Math.max(0, (stepTime - ctx.currentTime) * 1000) : 0;
                const beatInLoop = nativePayload && typeof nativePayload.beatIndex === 'number'
                    ? nativePayload.beatIndex
                    : Math.floor(((nativePayload && nativePayload.stepIndex) || 0) / 4);
                // Capture stage at schedule time so lookahead mutations for future bars never bleed into earlier beats
                const scheduledStage = (nativePayload && nativePayload.stage)
                    || (typeof activeChainStage !== 'undefined' ? activeChainStage : 'A');

                const timerId = setTimeout(() => {
                    if (typeof isEngineRunning !== 'undefined' && !isEngineRunning) return;
                    const payload = {
                        beatInLoop,
                        beatIndex: beatInLoop,
                        stepIndex: nativePayload ? nativePayload.stepIndex : beatInLoop * 4,
                        loopCounter: typeof currentLoopCounter !== 'undefined' ? currentLoopCounter : 0,
                        audioTime: stepTime,
                        bpm: (nativePayload && nativePayload.bpm) || (typeof currentBPM !== 'undefined' ? currentBPM : 66),
                        beatSec: typeof BEAT_SEC !== 'undefined' ? BEAT_SEC : (60 / 66),
                        scene: (nativePayload && nativePayload.scene) || (typeof activeScene !== 'undefined' ? activeScene : 'FV'),
                        stage: scheduledStage
                    };
                    beatListeners.forEach(fn => {
                        try { fn(payload); } catch (err) { console.error('[LooperBridge] onBeat error:', err); }
                    });
                }, delayMs);

                if (typeof uiStepTimers !== 'undefined' && Array.isArray(uiStepTimers)) {
                    uiStepTimers.push(timerId);
                }
            });

            nativeBridge.onLoopSeam((nativePayload) => {
                const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
                const seamTime = nativePayload && typeof nativePayload.audioTime === 'number'
                    ? nativePayload.audioTime
                    : (ctx ? ctx.currentTime : 0);
                const delayMs = ctx ? Math.max(0, (seamTime - ctx.currentTime) * 1000) : 0;
                const scheduledStage = (nativePayload && nativePayload.stage)
                    || (typeof activeChainStage !== 'undefined' ? activeChainStage : 'A');

                const timerId = setTimeout(() => {
                    if (typeof isEngineRunning !== 'undefined' && !isEngineRunning) return;
                    const lc = (nativePayload && typeof nativePayload.loopCount === 'number')
                        ? nativePayload.loopCount
                        : (typeof currentLoopCounter !== 'undefined' ? currentLoopCounter : 0);
                    const payload = {
                        loopCounter: lc,
                        loopCount: lc,
                        audioTime: seamTime,
                        bpm: typeof currentBPM !== 'undefined' ? currentBPM : 66,
                        scene: (nativePayload && nativePayload.scene) || (typeof activeScene !== 'undefined' ? activeScene : 'FV'),
                        stage: scheduledStage
                    };
                    seamListeners.forEach(fn => {
                        try { fn(payload); } catch (err) { console.error('[LooperBridge] onLoopSeam error:', err); }
                    });
                    notifyStateListeners();
                }, delayMs);

                if (typeof uiStepTimers !== 'undefined' && Array.isArray(uiStepTimers)) {
                    uiStepTimers.push(timerId);
                }
            });

            if (typeof nativeBridge.onSceneApplied === 'function') {
                nativeBridge.onSceneApplied((payload) => {
                    notifySceneAppliedListeners(payload);
                    notifyStateListeners();
                });
            }
        }

        if (typeof origCombinedTogglePlayStop === 'function') {
            window.combinedTogglePlayStop = async function () {
                const res = await origCombinedTogglePlayStop();
                notifyStateListeners();
                return res;
            };
        }

        hooksInstalled = true;
    }

    // Procedural Root-Tuned Harmonic Chime (delegates directly to native Section 18 singing-bowl chime w/ reverb + delay)
    function triggerNVChime(type = 'single', startTime = null) {
        if (nativeBridge && typeof nativeBridge.triggerNVChime === 'function') {
            return nativeBridge.triggerNVChime(type, startTime);
        }
        if (typeof ensureAudioContext !== 'function') return;
        const ctx = ensureAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            ctx.resume().catch(() => { });
        }

        let carrierHz = 81;
        if (typeof binauralTrack !== 'undefined' && binauralTrack && binauralTrack.currentCarrierFreq) {
            carrierHz = parseFloat(binauralTrack.currentCarrierFreq) || 81;
        } else if (typeof flowChain !== 'undefined' && flowChain && flowChain.stages && typeof activeChainStage !== 'undefined') {
            const stg = flowChain.stages[activeChainStage];
            if (stg && stg.freq) carrierHz = parseFloat(stg.freq) || 81;
        }

        const baseBellHz = carrierHz <= 144 ? carrierHz * 4 : carrierHz * 2;
        const now = (typeof startTime === 'number' && startTime >= ctx.currentTime) ? startTime : (ctx.currentTime + 0.02);
        const notes = type === 'double'
            ? [{ freq: baseBellHz, offset: 0, peak: 0.08, decay: 4.8 }, { freq: baseBellHz * 1.5, offset: 0.42, peak: 0.068, decay: 5.2 }]
            : [{ freq: baseBellHz, offset: 0, peak: 0.08, decay: 4.8 }];

        notes.forEach(n => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(n.freq, now + n.offset);
            gain.gain.setValueAtTime(0.0001, now + n.offset);
            gain.gain.linearRampToValueAtTime(n.peak, now + n.offset + 0.035);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.decay);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + n.offset);
            osc.stop(now + n.offset + n.decay + 0.06);
        });
    }

    function getState() {
        ensureFactorySceneBackups();
        const isPlaying = (window.remoteRole === 'controller')
            ? !!window.remoteHostIsPlaying
            : (typeof isEngineRunning !== 'undefined' ? !!isEngineRunning : false);

        const mixer = getMixerPercent();
        const mutes = (mixer && mixer.mutes) || {};
        const drumVol = Math.max(0, Math.min(1, getQuickDrumLevelPercent(mixer) / 100));
        const breathVol = mutes.Breath ? 0 : Math.max(0, Math.min(1, (mixer.Breath ?? 48) / 100));
        const binauralVol = mutes.Binaural ? 0 : Math.max(0, Math.min(1, (mixer.Binaural ?? 48) / 100));
        const droneVol = mutes.Drone ? 0 : Math.max(0, Math.min(1, (mixer.Drone ?? 25) / 100));
        const natureVol = mutes.Nature ? 0 : Math.max(0, Math.min(1, (mixer.Nature ?? 45) / 100));
        const instrVol = Math.max(0, Math.min(1, (mixer.Instruction ?? Math.round(instructionVolume * 100)) / 100));

        let droneWaveKey = 'harmonium';
        let carrierHz = 81;
        if (typeof binauralTrack !== 'undefined' && binauralTrack) {
            droneWaveKey = binauralTrack.droneWaveKey || 'harmonium';
            carrierHz = binauralTrack.baseFreq || binauralTrack.currentCarrierFreq || 81;
        }

        return {
            isPlaying,
            bpm: 66,
            beatSec: 60 / 66,
            scene: typeof activeScene !== 'undefined' ? activeScene : 'FV',
            groove: typeof currentMasterGroove !== 'undefined' ? currentMasterGroove : 'heartbeat_nod',
            stage: typeof activeChainStage !== 'undefined' ? activeChainStage : 'A',
            flowChainEnabled: typeof flowChain !== 'undefined' && flowChain ? !!flowChain.enabled : true,
            carrierHz,
            instructionVolume: instrVol,
            drumVol,
            breathVol,
            binauralVol,
            droneVol,
            natureVol,
            mixer,
            droneWaveKey,
            modifiedScenes: { ...modifiedScenes },
            assetsReady: typeof assetsReady !== 'undefined' ? !!assetsReady : false
        };
    }

    let storageFolderListPromises = {};

    function clearStorageCache(dirPrefix = '') {
        if (!dirPrefix) {
            storageUrlCache = {};
            storageFolderIndexCache = {};
            storageFolderListPromises = {};
            return;
        }
        delete storageFolderIndexCache[dirPrefix];
        delete storageFolderListPromises[dirPrefix];
        Object.keys(storageUrlCache).forEach(k => {
            if (k.startsWith(dirPrefix)) {
                delete storageUrlCache[k];
            }
        });
    }

    function normalizeStorageStem(name) {
        if (!name || typeof name !== 'string') return '';
        const dotIdx = name.lastIndexOf('.');
        const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
        return base.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    }

    async function resolveStorageUrl(pathOrUrl, forceRefresh = false) {
        if (!pathOrUrl) return '';
        if (/^(https?:|blob:|data:)/i.test(pathOrUrl)) return pathOrUrl;
        if (forceRefresh) {
            delete storageUrlCache[pathOrUrl];
        } else if (storageUrlCache[pathOrUrl]) {
            return storageUrlCache[pathOrUrl];
        }

        if (typeof firebase !== 'undefined' && typeof firebase.storage === 'function') {
            const storage = firebase.storage();

            // 1. Direct exact getDownloadURL FIRST: completely bypasses any stale browser/ServiceWorker HTTP cache on listAll()
            try {
                const exactUrl = await storage.ref(pathOrUrl).getDownloadURL();
                if (exactUrl) {
                    storageUrlCache[pathOrUrl] = exactUrl;
                    return exactUrl;
                }
            } catch (e) {
                // Exact path not found (casing or extension may differ); fall through to folder index & variant probing
            }

            const lastSlash = pathOrUrl.lastIndexOf('/');
            const dirPath = lastSlash >= 0 ? pathOrUrl.slice(0, lastSlash) : '';
            const fileName = lastSlash >= 0 ? pathOrUrl.slice(lastSlash + 1) : pathOrUrl;
            const dotIdx = fileName.lastIndexOf('.');
            const baseName = dotIdx >= 0 ? fileName.slice(0, dotIdx) : fileName;
            const ext = dotIdx >= 0 ? fileName.slice(dotIdx) : '';
            const baseLower = baseName.toLowerCase();
            const reqNormStem = normalizeStorageStem(baseName);

            // 2. Scan directory (and any 1-level subfolders) via listAll() for case- & extension-insensitive matching
            if (dirPath) {
                try {
                    if (forceRefresh) {
                        delete storageFolderIndexCache[dirPath];
                        delete storageFolderListPromises[dirPath];
                    }
                    if (!storageFolderIndexCache[dirPath]) {
                        if (!storageFolderListPromises[dirPath]) {
                            storageFolderListPromises[dirPath] = (async () => {
                                const res = await storage.ref(dirPath).listAll();
                                const exactMap = {};
                                const stemMap = {};
                                const allItems = [];
                                const registerItem = (item, isSubfolder = false) => {
                                    if (!item || !item.name) return;
                                    const lowerName = item.name.toLowerCase();
                                    const normStem = normalizeStorageStem(item.name);
                                    if (!isSubfolder || !exactMap[lowerName]) {
                                        exactMap[lowerName] = item;
                                    }
                                    if (!isSubfolder || !stemMap[normStem]) {
                                        stemMap[normStem] = item;
                                    }
                                    allItems.push({ item, lowerName, normStem, fullPath: (item.fullPath || '').toLowerCase() });
                                };
                                (res.items || []).forEach(item => registerItem(item, false));
                                if (res.prefixes && res.prefixes.length > 0) {
                                    await Promise.all(res.prefixes.map(async prefixRef => {
                                        try {
                                            const subRes = await prefixRef.listAll();
                                            const prefixLower = (prefixRef.name || '').toLowerCase();
                                            (subRes.items || []).forEach(subItem => {
                                                registerItem(subItem, true);
                                                if (prefixLower.includes('light')) {
                                                    const subStem = normalizeStorageStem(subItem.name);
                                                    const syntheticLightStem = subStem.endsWith('_light') ? subStem : `${subStem}_light`;
                                                    if (!stemMap[syntheticLightStem]) {
                                                        stemMap[syntheticLightStem] = subItem;
                                                    }
                                                }
                                            });
                                        } catch (subErr) { }
                                    }));
                                }
                                const indexObj = { exactMap, stemMap, allItems };
                                storageFolderIndexCache[dirPath] = indexObj;
                                delete storageFolderListPromises[dirPath];
                                return indexObj;
                            })().catch(err => {
                                delete storageFolderListPromises[dirPath];
                                throw err;
                            });
                        }
                        await storageFolderListPromises[dirPath];
                    }
                    const folderIndex = storageFolderIndexCache[dirPath];
                    if (folderIndex && folderIndex.allItems && folderIndex.allItems.length > 0) {
                        const { exactMap, stemMap, allItems } = folderIndex;
                        let matchedRef = exactMap[fileName.toLowerCase()]
                            || exactMap[`${baseLower}.jpg`]
                            || exactMap[`${baseLower}.jpeg`]
                            || exactMap[`${baseLower}.png`]
                            || exactMap[`${baseLower}.webp`]
                            || exactMap[`${baseLower}.avif`]
                            || stemMap[reqNormStem];

                        if (!matchedRef && reqNormStem.endsWith('_light')) {
                            const poseStem = reqNormStem.slice(0, -6);
                            const fuzzy = allItems.find(entry => {
                                const hasLight = entry.normStem.includes('light') || entry.fullPath.includes('/light/');
                                if (!hasLight) return false;
                                const cleaned = entry.normStem
                                    .replace(/^light_/, '')
                                    .replace(/_light.*$/, '')
                                    .replace(/_button.*$/, '');
                                return cleaned === poseStem || entry.normStem === `${poseStem}_light` || entry.normStem === `light_${poseStem}`;
                            });
                            if (fuzzy) matchedRef = fuzzy.item;
                        }

                        if (matchedRef) {
                            const url = await matchedRef.getDownloadURL();
                            if (url) {
                                storageUrlCache[pathOrUrl] = url;
                                return url;
                            }
                        }
                    }
                } catch (e) {
                    // Continue to direct variant fallback below
                }
            }

            // 3. Direct casing/extension variants fallback (even if listAll() was stale/cached or blocked)
            const isLightReq = /_light$/i.test(baseName);
            const rawPoseBase = isLightReq ? baseName.slice(0, -6) : baseName;
            const baseVariants = Array.from(new Set(isLightReq ? [
                `${rawPoseBase.toUpperCase()}_light`,
                `${rawPoseBase.toUpperCase()}_LIGHT`,
                `${rawPoseBase.toUpperCase()}_Light`,
                `${rawPoseBase.toLowerCase()}_light`
            ] : [
                baseName.toUpperCase(),
                baseName.toLowerCase()
            ]));
            const isImageExt = !ext || /\.(jpe?g|png|webp|avif)$/i.test(ext);
            const extVariants = isImageExt
                ? Array.from(new Set([
                    ext.toLowerCase() || '.jpg',
                    '.jpg',
                    '.png',
                    '.jpeg',
                    '.webp',
                    '.JPG'
                ]))
                : Array.from(new Set([ext.toLowerCase(), ext.toUpperCase()]));

            const candidatePaths = [];
            extVariants.forEach(extV => {
                baseVariants.forEach(baseV => {
                    const full = dirPath ? `${dirPath}/${baseV}${extV}` : `${baseV}${extV}`;
                    if (full !== pathOrUrl) {
                        candidatePaths.push(full);
                    }
                });
            });

            const BATCH_SIZE = 6;
            for (let i = 0; i < candidatePaths.length; i += BATCH_SIZE) {
                const batch = candidatePaths.slice(i, i + BATCH_SIZE);
                const results = await Promise.all(batch.map(async candidate => {
                    try {
                        const url = await storage.ref(candidate).getDownloadURL();
                        return url || '';
                    } catch (err) {
                        return '';
                    }
                }));
                const hit = results.find(Boolean);
                if (hit) {
                    storageUrlCache[pathOrUrl] = hit;
                    return hit;
                }
            }
        }
        return '';
    }

    window.LooperBridge = {
        // Preserve native Section 18 clock emitters called directly by ../looper/looper.4.5.7.js
        _emitBeat(payload) {
            if (nativeBridge && typeof nativeBridge._emitBeat === 'function') {
                nativeBridge._emitBeat(payload);
            }
        },
        _emitLoopSeam(payload) {
            if (nativeBridge && typeof nativeBridge._emitLoopSeam === 'function') {
                nativeBridge._emitLoopSeam(payload);
            }
        },
        _emitSceneApplied(payload) {
            if (nativeBridge && typeof nativeBridge._emitSceneApplied === 'function') {
                nativeBridge._emitSceneApplied(payload);
            } else {
                notifySceneAppliedListeners(payload);
            }
        },
        init() {
            installSchedulerHooks();
            startAssetsReadyWatcher();
            if (typeof window.updateMasterBPM === 'function') {
                window.updateMasterBPM(66, false);
            }
            ensureInstructionBus();
            notifyStateListeners();
            notifySceneAppliedListeners({ scene: typeof activeScene !== 'undefined' ? activeScene : 'FV', mixer: getMixerPercent() });
        },
        waitForAssetsReady,
        getAudioContext() {
            if (nativeBridge && typeof nativeBridge.getAudioContext === 'function') {
                return nativeBridge.getAudioContext();
            }
            return typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
        },
        getInstructionGainNode() {
            return ensureInstructionBus();
        },
        playInstructionAudio(audioBufferOrElement, startTime = null) {
            if (nativeBridge && typeof nativeBridge.playInstructionAudio === 'function') {
                return nativeBridge.playInstructionAudio(audioBufferOrElement, startTime);
            }
            return null;
        },
        stopInstructionAudio(fadeSec = 0.08) {
            if (nativeBridge && typeof nativeBridge.stopInstructionAudio === 'function') {
                nativeBridge.stopInstructionAudio(fadeSec);
            }
        },
        getState,
        getMixerPercent,
        setChannelPercent(channel, value, skipSnapshot = false) {
            const pct = Math.max(0, Math.min(100, Number(value) || 0));
            if (channel === 'Instruction') {
                this.setInstructionVolume(pct / 100);
                return pct;
            }
            if (nativeBridge && typeof nativeBridge.setChannelPercent === 'function') {
                nativeBridge.setChannelPercent(channel, pct);
                const layer = getChannelLayerType(channel);
                if (!skipSnapshot && layer) {
                    saveActiveSceneSessionSnapshot(layer, true);
                }
                notifyStateListeners();
                return pct;
            }
            // Legacy fallback when running against an older looper.4.5.7.js
            const norm = pct / 100;
            if (channel === 'Instruction') {
                this.setInstructionVolume(norm);
            } else if (channel === 'Breath') {
                this.setQuickBreathLevel(norm);
            } else if (channel === 'Binaural') {
                this.setQuickBinauralLevel(norm);
            } else if (channel === 'Drone') {
                this.setQuickDroneLevel(norm);
            } else if (channel === 'Nature') {
                this.setQuickNatureLevel(norm);
            } else if (channel === 'Kick' || channel === 'Clack' || channel === 'Perc') {
                if (typeof seqTracks !== 'undefined' && seqTracks[channel]) {
                    const fx = seqTracks[channel];
                    const scale = channel === 'Kick' ? 0.85 : (channel === 'Clack' ? 0.42 : 0.45);
                    fx.storedVolume = norm * scale;
                    if (fx.trackOutput && typeof smoothAudioParamFade === 'function') {
                        smoothAudioParamFade(fx.trackOutput.gain, fx.isMuted ? 0 : fx.storedVolume, 0.08);
                    }
                    if (fx.ui && typeof fx.ui.refreshUI === 'function') fx.ui.refreshUI();
                }
                if (!skipSnapshot) saveActiveSceneSessionSnapshot('rhythm', true);
                notifyStateListeners();
            }
            return pct;
        },
        setChannelMuted(channel, isMuted) {
            const muted = !!isMuted;
            if (nativeBridge && typeof nativeBridge.setChannelMuted === 'function') {
                nativeBridge.setChannelMuted(channel, muted);
                // Guard: ensure drum echo & reverb send gains also restore/mute cleanly with trackOutput
                if ((channel === 'Kick' || channel === 'Clack' || channel === 'Perc') &&
                    typeof seqTracks !== 'undefined' && seqTracks[channel] &&
                    typeof smoothAudioParamFade === 'function') {
                    const fx = seqTracks[channel];
                    const fadeSec = typeof MUTE_FADE_RHYTHM_SEC !== 'undefined' ? MUTE_FADE_RHYTHM_SEC : 1.4;
                    if (fx.sendGain) {
                        smoothAudioParamFade(fx.sendGain.gain, muted ? 0 : (fx.storedSend || 0), muted ? 0.08 : fadeSec);
                    }
                    if (fx.reverbSendGain) {
                        smoothAudioParamFade(fx.reverbSendGain.gain, muted ? 0 : (fx.storedReverb || 0), muted ? 0.08 : fadeSec);
                    }
                }
                const layer = (channel === 'Kick' || channel === 'Clack' || channel === 'Perc')
                    ? 'drum_mute'
                    : getChannelLayerType(channel);
                if (layer) saveActiveSceneSessionSnapshot(layer, true);
                notifyStateListeners();
                return !muted;
            }
            // Legacy fallback for older looper.4.5.7.js
            if (channel === 'Kick' || channel === 'Clack' || channel === 'Perc') {
                if (typeof seqTracks !== 'undefined' && seqTracks[channel]) {
                    if (!!seqTracks[channel].isMuted !== muted) {
                        return this.toggleDrumSlotMute(channel);
                    }
                    return !muted;
                }
            }
            return !muted;
        },
        onSceneApplied(cb) {
            installSchedulerHooks();
            sceneAppliedListeners.add(cb);
            return () => sceneAppliedListeners.delete(cb);
        },
        onBeat(cb) {
            installSchedulerHooks();
            beatListeners.add(cb);
            return () => beatListeners.delete(cb);
        },
        onLoopSeam(cb) {
            installSchedulerHooks();
            seamListeners.add(cb);
            return () => seamListeners.delete(cb);
        },
        onStateChange(cb) {
            stateListeners.add(cb);
            return () => stateListeners.delete(cb);
        },
        async togglePlay() {
            installSchedulerHooks();
            if (!isLooperAssetsReady()) {
                await waitForAssetsReady(15000);
            }
            if (typeof window.combinedTogglePlayStop === 'function') {
                await window.combinedTogglePlayStop();
                notifyStateListeners();
            }
        },
        async start() {
            installSchedulerHooks();
            if (!isLooperAssetsReady()) {
                await waitForAssetsReady(15000);
            }
            const st = getState();
            if (!st.isPlaying && typeof window.combinedTogglePlayStop === 'function') {
                await window.combinedTogglePlayStop();
                notifyStateListeners();
            }
        },
        async play() {
            return await this.start();
        },
        async stop() {
            installSchedulerHooks();
            if (nativeBridge && typeof nativeBridge.stopInstructionAudio === 'function') {
                nativeBridge.stopInstructionAudio(0.08);
            }
            const st = getState();
            if (st.isPlaying && typeof window.combinedTogglePlayStop === 'function') {
                await window.combinedTogglePlayStop();
                notifyStateListeners();
            }
        },
        setBPM() {
            // Locked at 66 BPM to match recorded video blocks
            if (typeof window.updateMasterBPM === 'function') {
                window.updateMasterBPM(66, false);
                notifyStateListeners();
            }
        },
        setScene(sceneKey, immediateOrOptions = true) {
            ensureFactorySceneBackups();
            const immediate = (typeof immediateOrOptions === 'object' && immediateOrOptions !== null)
                ? !!immediateOrOptions.immediate
                : !!immediateOrOptions;
            if (typeof applySceneState === 'function' && immediate) {
                applyTargetSceneGroove(sceneKey);
                applySceneState(sceneKey, true);
                alignChainPhaseAfterMidLoopReset();
                captureDrumBaselineFromMixer();
                if (typeof currentVisualMode !== 'undefined') {
                    currentVisualMode = sceneKey === 'NV'
                        ? '16Beats'
                        : (sceneKey === 'RELAX' ? 'Relax' : (sceneKey === 'BOX' ? '16Box' : '8Beats'));
                }
                if (typeof queuedVisualMode !== 'undefined') queuedVisualMode = null;
                if (typeof queuedScene !== 'undefined') queuedScene = null;
                if (typeof loopsRemainingInCycle !== 'undefined') loopsRemainingInCycle = 1;
                if (!(nativeBridge && typeof nativeBridge.onSceneApplied === 'function')) {
                    notifySceneAppliedListeners({ scene: sceneKey, mixer: getMixerPercent() });
                }
                notifyStateListeners();
            } else if (typeof window.selectScene === 'function') {
                applyTargetSceneGroove(sceneKey);
                window.selectScene(sceneKey);
                if (!(nativeBridge && typeof nativeBridge.onSceneApplied === 'function')) {
                    notifySceneAppliedListeners({ scene: sceneKey, mixer: getMixerPercent() });
                }
                notifyStateListeners();
            }
        },
        resetSceneToFactory(sceneKey) {
            ensureFactorySceneBackups();
            const key = sceneKey || (typeof activeScene !== 'undefined' ? activeScene : 'FV');
            if (!factorySceneBackups[key] || typeof projectScenes === 'undefined' || !projectScenes) return false;
            try {
                projectScenes[key] = JSON.parse(JSON.stringify(factorySceneBackups[key]));
                modifiedScenes[key] = false;
                if (sceneLayerCustomized[key]) {
                    sceneLayerCustomized[key] = createEmptyLayerFlags();
                }
                sceneGrooveMap[key] = factorySceneBackups[key].masterGroove || 'heartbeat_nod';
                if (typeof activeScene !== 'undefined' && activeScene === key && typeof applySceneState === 'function') {
                    applyTargetSceneGroove(key);
                    applySceneState(key, true);
                }
                if (!(nativeBridge && typeof nativeBridge.onSceneApplied === 'function')) {
                    notifySceneAppliedListeners({ scene: key, mixer: getMixerPercent() });
                }
                notifyStateListeners();
                return true;
            } catch (e) {
                return false;
            }
        },
        getModifiedScenes() {
            return { ...modifiedScenes };
        },
        queueSceneForSeam(sceneKey) {
            if (typeof activeScene !== 'undefined' && activeScene !== sceneKey) {
                if (typeof queuedScene !== 'undefined') queuedScene = sceneKey;
                if (typeof loopsRemainingInCycle !== 'undefined') loopsRemainingInCycle = 1;
            }
        },
        alignStepToBeat(beatInBlock = 0) {
            if (typeof currentStepIndex === 'number') {
                // Preserve the sub-beat 16th-note offset (0..3) while locking the quarter-note beat (0..15) to beatInBlock % 16
                const subStep = ((currentStepIndex % 4) + 4) % 4;
                const targetBeatInLoop = ((Math.floor(beatInBlock) % 16) + 16) % 16;
                currentStepIndex = (targetBeatInLoop * 4 + subStep) % 64;
            }
            if (typeof loopsRemainingInCycle !== 'undefined') {
                loopsRemainingInCycle = 1;
            }
        },
        alignFlowChainToDownbeat() {
            if (typeof chainLoopsElapsedInStage === 'number') {
                const frac = Math.abs(chainLoopsElapsedInStage - Math.round(chainLoopsElapsedInStage));
                if (frac > 0.1) {
                    chainLoopsElapsedInStage = Math.max(0, Math.floor(chainLoopsElapsedInStage));
                }
            }
        },
        setFlowStage(stageKey) {
            if (typeof applyFlowChainStage === 'function') {
                const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
                applyFlowChainStage(stageKey, true, ctx ? ctx.currentTime : 0, false);
                alignChainPhaseAfterMidLoopReset();
                notifyStateListeners();
            }
        },
        fadeMasterOutput(durationSec = 45) {
            if (typeof masterTrimGain !== 'undefined' && masterTrimGain && typeof smoothAudioParamFade === 'function') {
                smoothAudioParamFade(masterTrimGain.gain, 0, Math.max(1, durationSec));
            }
        },
        restoreMasterOutput(fadeSec = 0.25) {
            if (typeof masterTrimGain !== 'undefined' && masterTrimGain) {
                const target = typeof currentMasterTrim === 'number' ? currentMasterTrim : 0.9;
                if (typeof smoothAudioParamFade === 'function') {
                    smoothAudioParamFade(masterTrimGain.gain, target, fadeSec);
                } else {
                    masterTrimGain.gain.value = target;
                }
            }
        },
        setMasterGroove(grooveKey) {
            ensureFactorySceneBackups();
            if (typeof window.changeMasterGroove === 'function') {
                const curKey = typeof activeScene !== 'undefined' ? activeScene : 'FV';
                // Snapshot other scenes completely so changeMasterGroove affects ONLY the currently selected scene
                const preservedOtherScenes = {};
                if (typeof projectScenes !== 'undefined' && projectScenes) {
                    STUDIO_SCENE_KEYS.forEach(k => {
                        if (k !== curKey && projectScenes[k]) {
                            try {
                                preservedOtherScenes[k] = JSON.parse(JSON.stringify(projectScenes[k]));
                            } catch (e) { }
                        }
                    });
                }
                // Pass userTriggered = false so looper.4.5.7.js doesn't cascade across other scenes
                window.changeMasterGroove(grooveKey, false);
                if (typeof projectScenes !== 'undefined' && projectScenes) {
                    STUDIO_SCENE_KEYS.forEach(k => {
                        if (k !== curKey && preservedOtherScenes[k]) {
                            projectScenes[k] = preservedOtherScenes[k];
                        }
                    });
                }
                saveActiveSceneSessionSnapshot('rhythm', true);
                captureDrumBaselineFromMixer();
                notifyStateListeners();
            }
        },
        setInstructionVolume(vol, fadeSec = 0.06) {
            instructionVolume = Math.max(0, Math.min(1, parseFloat(vol) || 0));
            // Call nativeBridge.setInstructionVolume directly — never nativeBridge.setChannelPercent('Instruction'),
            // which bounces back into window.LooperBridge.setInstructionVolume in looper.4.5.7.js!
            if (nativeBridge && typeof nativeBridge.setInstructionVolume === 'function') {
                nativeBridge.setInstructionVolume(instructionVolume, fadeSec);
            } else {
                const bus = ensureInstructionBus();
                if (bus && typeof smoothAudioParamFade === 'function') {
                    smoothAudioParamFade(bus.gain, instructionVolume, fadeSec);
                } else if (bus) {
                    bus.gain.value = instructionVolume;
                }
            }
            notifyStateListeners();
            return instructionVolume;
        },
        getInstructionVolume() {
            if (nativeBridge && typeof nativeBridge.getInstructionVolume === 'function') {
                const v = nativeBridge.getInstructionVolume();
                if (typeof v === 'number' && Number.isFinite(v)) return v;
            }
            return instructionVolume;
        },
        getQuickDrumLevelPercent,
        setQuickDrumLevel(normVal) {
            const v = Math.max(0, Math.min(1, parseFloat(normVal) || 0));
            const targetPct = Math.round(v * 100);
            const refBase = Math.max(drumBaselinePct.Kick, drumBaselinePct.Clack, drumBaselinePct.Perc, 1);
            const scaledSlotPct = (slot) => {
                const base = drumBaselinePct[slot] ?? 0;
                const ratio = base / refBase;
                return Math.max(0, Math.min(100, Math.round(targetPct * ratio)));
            };

            if (nativeBridge && typeof nativeBridge.setChannelPercent === 'function') {
                ['Kick', 'Clack', 'Perc'].forEach(slot => {
                    nativeBridge.setChannelPercent(slot, scaledSlotPct(slot));
                });
                saveActiveSceneSessionSnapshot('rhythm', true);
                notifyStateListeners();
                return;
            }
            if (typeof DRUM_SLOTS !== 'undefined' && typeof seqTracks !== 'undefined') {
                DRUM_SLOTS.forEach(slot => {
                    const fx = seqTracks[slot];
                    if (!fx) return;
                    const scale = slot === 'Kick' ? 0.85 : (slot === 'Clack' ? 0.42 : 0.45);
                    fx.storedVolume = (scaledSlotPct(slot) / 100) * scale;
                    if (fx.trackOutput && typeof smoothAudioParamFade === 'function') {
                        smoothAudioParamFade(fx.trackOutput.gain, fx.isMuted ? 0 : fx.storedVolume, 0.08);
                    }
                    if (fx.ui && typeof fx.ui.refreshUI === 'function') fx.ui.refreshUI();
                });
            }
            saveActiveSceneSessionSnapshot('rhythm', true);
            notifyStateListeners();
        },
        toggleDrumSlotMute(slot) {
            if (nativeBridge && typeof nativeBridge.setChannelMuted === 'function') {
                const m = getMixerPercent();
                const currentlyMuted = !!(m && m.mutes && m.mutes[slot]);
                return this.setChannelMuted(slot, !currentlyMuted);
            }
            if (typeof seqTracks === 'undefined' || !seqTracks[slot]) return null;
            const fx = seqTracks[slot];
            fx.isMuted = !fx.isMuted;
            const fadeSec = typeof MUTE_FADE_RHYTHM_SEC !== 'undefined' ? MUTE_FADE_RHYTHM_SEC : 1.4;
            if (typeof smoothAudioParamFade === 'function') {
                if (fx.isMuted) {
                    smoothAudioParamFade(fx.trackOutput.gain, 0, fadeSec);
                    smoothAudioParamFade(fx.sendGain.gain, 0, 0.08);
                    smoothAudioParamFade(fx.reverbSendGain.gain, 0, 0.08);
                } else {
                    smoothAudioParamFade(fx.trackOutput.gain, fx.storedVolume, fadeSec);
                    smoothAudioParamFade(fx.sendGain.gain, fx.storedSend || 0, fadeSec);
                    smoothAudioParamFade(fx.reverbSendGain.gain, fx.storedReverb || 0, fadeSec);
                }
            }
            if (fx.ui && typeof fx.ui.refreshUI === 'function') fx.ui.refreshUI();
            saveActiveSceneSessionSnapshot('drum_mute', true);
            notifyStateListeners();
            return !fx.isMuted;
        },
        setDrumSlotEcho(slot, normVal) {
            if (typeof seqTracks === 'undefined' || !seqTracks[slot]) return;
            const fx = seqTracks[slot];
            const v = Math.max(0, Math.min(1, parseFloat(normVal) || 0));
            fx.storedSend = v;
            if (fx.sendGain && !fx.isMuted && typeof smoothAudioParamFade === 'function') {
                smoothAudioParamFade(fx.sendGain.gain, v, 0.06);
            }
            if (fx.ui && typeof fx.ui.refreshUI === 'function') fx.ui.refreshUI();
            saveActiveSceneSessionSnapshot('rhythm', true);
            notifyStateListeners();
        },
        getDrumSlotsState() {
            const out = {};
            const mixer = getMixerPercent();
            const mutes = (mixer && mixer.mutes) || {};
            ['Kick', 'Clack', 'Perc'].forEach(slot => {
                const fx = (typeof seqTracks !== 'undefined' && seqTracks) ? seqTracks[slot] : null;
                out[slot] = {
                    muted: Object.prototype.hasOwnProperty.call(mutes, slot) ? !!mutes[slot] : (fx ? !!fx.isMuted : false),
                    echo: fx ? Math.round((fx.storedSend || 0) * 100) : 0
                };
            });
            return out;
        },
        setQuickBreathLevel(normVal) {
            const v = Math.max(0, Math.min(1, parseFloat(normVal) || 0));
            if (nativeBridge && typeof nativeBridge.setChannelPercent === 'function') {
                this.setChannelPercent('Breath', Math.round(v * 100));
                return;
            }
            if (typeof breathCueTrack !== 'undefined' && breathCueTrack) {
                breathCueTrack.storedVolume = v * 0.55;
                breathCueTrack.isMuted = (v <= 0.005);
                if (breathCueTrack.trackOutput && typeof smoothAudioParamFade === 'function') {
                    smoothAudioParamFade(breathCueTrack.trackOutput.gain, breathCueTrack.isMuted ? 0 : breathCueTrack.storedVolume, 0.08);
                }
                if (breathCueTrack.ui && typeof breathCueTrack.ui.refreshUI === 'function') breathCueTrack.ui.refreshUI();
            }
            saveActiveSceneSessionSnapshot('breath', true);
            notifyStateListeners();
        },
        setQuickBinauralLevel(normVal) {
            const v = Math.max(0, Math.min(1, parseFloat(normVal) || 0));
            if (nativeBridge && typeof nativeBridge.setChannelPercent === 'function') {
                this.setChannelPercent('Binaural', Math.round(v * 100));
                return;
            }
            if (typeof binauralTrack !== 'undefined' && binauralTrack) {
                binauralTrack.storedVolume = v * 0.6;
                if (v > 0.005 && binauralTrack.isMuted) {
                    binauralTrack.isMuted = false;
                    if (binauralTrack.trackOutput && typeof smoothAudioParamFade === 'function') {
                        smoothAudioParamFade(binauralTrack.trackOutput.gain, 1.0, 0.08);
                    }
                    if (binauralTrack.sineTrackOutput && typeof smoothAudioParamFade === 'function') {
                        smoothAudioParamFade(binauralTrack.sineTrackOutput.gain, 1.0, 0.08);
                    }
                }
                if (typeof updateBinauralParameters === 'function') {
                    updateBinauralParameters(binauralTrack, false);
                }
                if (binauralTrack.ui && typeof binauralTrack.ui.refreshUI === 'function') binauralTrack.ui.refreshUI();
            }
            saveActiveSceneSessionSnapshot('harmony', true);
            notifyStateListeners();
        },
        setQuickDroneLevel(normVal) {
            const v = Math.max(0, Math.min(1, parseFloat(normVal) || 0));
            if (nativeBridge && typeof nativeBridge.setChannelPercent === 'function') {
                this.setChannelPercent('Drone', Math.round(v * 100));
                return;
            }
            if (typeof binauralTrack !== 'undefined' && binauralTrack) {
                binauralTrack.warmth = Math.round(v * 100);
                if (v > 0.005 && binauralTrack.isMuted) {
                    binauralTrack.isMuted = false;
                    if (binauralTrack.trackOutput && typeof smoothAudioParamFade === 'function') {
                        smoothAudioParamFade(binauralTrack.trackOutput.gain, 1.0, 0.08);
                    }
                    if (binauralTrack.sineTrackOutput && typeof smoothAudioParamFade === 'function') {
                        smoothAudioParamFade(binauralTrack.sineTrackOutput.gain, 1.0, 0.08);
                    }
                }
                if (typeof updateBinauralParameters === 'function') {
                    updateBinauralParameters(binauralTrack, false);
                }
                if (typeof syncBinauralSends === 'function' && !binauralTrack.isMuted && typeof isEngineRunning !== 'undefined' && isEngineRunning) {
                    syncBinauralSends(binauralTrack, 0.08, false);
                }
                if (binauralTrack.ui && typeof binauralTrack.ui.refreshUI === 'function') binauralTrack.ui.refreshUI();
            }
            saveActiveSceneSessionSnapshot('harmony', true);
            notifyStateListeners();
        },
        setQuickNatureLevel(normVal) {
            const v = Math.max(0, Math.min(1, parseFloat(normVal) || 0));
            if (nativeBridge && typeof nativeBridge.setChannelPercent === 'function') {
                this.setChannelPercent('Nature', Math.round(v * 100));
                return;
            }
            if (typeof ambientTrackNames !== 'undefined' && typeof ambientFX !== 'undefined') {
                ambientTrackNames.forEach((name, idx) => {
                    const fx = ambientFX[name];
                    if (!fx) return;
                    if (idx === 0 || !fx.isMuted) {
                        fx.storedVolume = v * 0.38;
                        fx.isMuted = (v <= 0.005);
                        if (fx.trackOutput && typeof smoothAudioParamFade === 'function') {
                            smoothAudioParamFade(fx.trackOutput.gain, fx.isMuted ? 0 : fx.storedVolume, 0.15);
                        }
                        if (typeof syncAmbientTrackPlaybackState === 'function') {
                            syncAmbientTrackPlaybackState(name, 0.25);
                        }
                        if (fx.ui && typeof fx.ui.refreshUI === 'function') fx.ui.refreshUI();
                    }
                });
            }
            saveActiveSceneSessionSnapshot('nature', true);
            notifyStateListeners();
        },
        setDroneQuickMix(presetLabel) {
            if (typeof binauralTrack === 'undefined' || !binauralTrack || typeof SOUND === 'undefined') return null;
            const mixes = (SOUND.binaural && SOUND.binaural.quickMixes) || [];
            const qm = mixes.find(m => m.label.toLowerCase() === String(presetLabel).toLowerCase());
            if (!qm) return null;

            binauralTrack.warmth = qm.droneVol;
            binauralTrack.droneTone = qm.bright;
            binauralTrack.storedReverb = qm.room;

            if (qm.droneVol > 0 && binauralTrack.isMuted) {
                binauralTrack.isMuted = false;
                if (binauralTrack.trackOutput && typeof smoothAudioParamFade === 'function') {
                    smoothAudioParamFade(binauralTrack.trackOutput.gain, 1.0, 0.08);
                }
                if (binauralTrack.sineTrackOutput && typeof smoothAudioParamFade === 'function') {
                    smoothAudioParamFade(binauralTrack.sineTrackOutput.gain, 1.0, 0.08);
                }
            }

            if (typeof updateBinauralParameters === 'function') {
                updateBinauralParameters(binauralTrack, true);
            }
            if (typeof syncBinauralSends === 'function' && !binauralTrack.isMuted && typeof isEngineRunning !== 'undefined' && isEngineRunning) {
                syncBinauralSends(binauralTrack, 0.25, false);
            }
            if (binauralTrack.ui && typeof binauralTrack.ui.refreshUI === 'function') {
                binauralTrack.ui.refreshUI();
            }
            saveActiveSceneSessionSnapshot('harmony', true);
            notifyStateListeners();
            return qm;
        },
        setDroneWave(waveKey) {
            if (typeof binauralTrack === 'undefined' || !binauralTrack || typeof DRONE_WAVE_PRESETS === 'undefined') return;
            if (!DRONE_WAVE_PRESETS[waveKey]) return;

            binauralTrack.droneWaveKey = waveKey;
            if (waveKey !== 'custom') {
                binauralTrack.lastNonCustomPreset = waveKey;
                binauralTrack.customHarmonics = [...DRONE_WAVE_PRESETS[waveKey].harmonics];
                binauralTrack.customDirt = DRONE_WAVE_PRESETS[waveKey].satDrive;
                binauralTrack.droneResonance = null;
                binauralTrack.droneChorus = null;
                binauralTrack.droneSubMix = null;
            }
            if (typeof applyBinauralWaveShape === 'function') {
                applyBinauralWaveShape(binauralTrack, true);
            }
            if (typeof updateBinauralParameters === 'function') {
                updateBinauralParameters(binauralTrack, true);
            }
            if (binauralTrack.ui && typeof binauralTrack.ui.refreshUI === 'function') {
                binauralTrack.ui.refreshUI();
            }
            saveActiveSceneSessionSnapshot('harmony', true);
            notifyStateListeners();
        },
        getFlowChainConfig() {
            if (typeof flowChain === 'undefined' || !flowChain) return null;
            return {
                enabled: !!flowChain.enabled,
                syncDrums: !!flowChain.syncDrums,
                activeStage: typeof activeChainStage !== 'undefined' ? activeChainStage : 'A',
                stages: flowChain.stages,
                carriers: typeof BINAURAL_CARRIERS !== 'undefined' ? BINAURAL_CARRIERS : {},
                feels: typeof getDynamicFeelOptions === 'function'
                    ? getDynamicFeelOptions(typeof currentMasterGroove !== 'undefined' ? currentMasterGroove : 'heartbeat_nod', null, true)
                    : { main: 'Main Groove', simple: 'Simple', skip: 'Skip Stage' }
            };
        },
        setFlowChainMeta(enabled, syncDrums) {
            if (typeof flowChain === 'undefined' || !flowChain) return;
            if (typeof enabled === 'boolean') flowChain.enabled = enabled;
            if (typeof syncDrums === 'boolean') flowChain.syncDrums = syncDrums;
            if (binauralTrack && binauralTrack.ui && typeof binauralTrack.ui.refreshUI === 'function') {
                binauralTrack.ui.refreshUI();
            }
            saveActiveSceneSessionSnapshot('flowChain', true);
            notifyStateListeners();
        },
        updateFlowChainStageConfig(stageKey, field, val) {
            if (typeof flowChain === 'undefined' || !flowChain || !flowChain.stages || !flowChain.stages[stageKey]) return;
            const stg = flowChain.stages[stageKey];
            if (field === 'freq') {
                stg.freq = parseFloat(val) || 81;
            } else if (field === 'loops') {
                stg.loops = Math.max(0.5, parseFloat(val) || 1);
            } else if (field === 'feel') {
                stg.feel = String(val);
            }
            if (typeof activeChainStage !== 'undefined' && activeChainStage === stageKey && typeof applyFlowChainStage === 'function') {
                const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
                applyFlowChainStage(stageKey, true, ctx ? ctx.currentTime : 0, false);
                alignChainPhaseAfterMidLoopReset();
            }
            if (binauralTrack && binauralTrack.ui && typeof binauralTrack.ui.refreshUI === 'function') {
                binauralTrack.ui.refreshUI();
            }
            saveActiveSceneSessionSnapshot('flowChain', true);
            notifyStateListeners();
        },
        exportFlowChainCode() {
            if (typeof flowChain === 'undefined' || !flowChain) return '';
            const stageLines = Object.keys(flowChain.stages).map(k => {
                const s = flowChain.stages[k];
                return `            ${k}: { feel: "${s.feel}", freq: ${s.freq}, loops: ${s.loops} }`;
            }).join(',\n');
            return `function createDefaultFlowChain() {\n    return {\n        enabled: ${!!flowChain.enabled},\n        syncDrums: ${!!flowChain.syncDrums},\n        stages: {\n${stageLines}\n        }\n    };\n}`;
        },
        triggerNVChime,
        resolveStorageUrl,
        clearStorageCache,
        getAudioCurrentTime() {
            const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
            return ctx ? ctx.currentTime : (performance.now() / 1000);
        },
        getGrooveList() {
            if (typeof MASTER_GROOVES === 'undefined') return [];
            return Object.keys(MASTER_GROOVES).map(key => ({
                key,
                name: MASTER_GROOVES[key].name || key
            }));
        }
    };

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => {
            setTimeout(() => {
                installSchedulerHooks();
                startAssetsReadyWatcher();
            }, 50);
        });
    } else {
        setTimeout(() => {
            installSchedulerHooks();
            startAssetsReadyWatcher();
        }, 50);
    }
})();
