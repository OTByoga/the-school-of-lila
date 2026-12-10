// ============================================================================
// THE SHALA — AUDIO ROUTING WIRE ("Mix into Stream")
// Extends window.LooperBridge without modifying looper.4.5.7.js or looper-bridge.js.
// Taps masterTrimGain via AudioContext.createMediaStreamDestination() so hosts
// can route studio-grade Looper audio directly into LiveKit without mic bleed.
// ============================================================================

(function () {
    let streamDestNode = null;
    let streamMixGain = null;
    let mixerTapGain = null;
    let isTappedToMaster = false;
    let isMixerTappedToMaster = false;
    let mixIntoStreamEnabled = false;
    let mixGainLevel = 0.92;
    const streamMixListeners = new Set();

    function notifyStreamMixListeners() {
        const snapshot = getStreamMixState();
        streamMixListeners.forEach((fn) => {
            try { fn(snapshot); } catch (e) { console.error('[ShalaStreamWire] listener error:', e); }
        });
    }

    function ensureLooperContextAndMaster() {
        if (typeof ensureAudioContext !== 'function') return null;
        const ctx = ensureAudioContext();
        if (!ctx) return null;
        if (typeof ensureMasterBuses === 'function') {
            try { ensureMasterBuses(); } catch (e) { }
        }
        return ctx;
    }

    function ensureStreamTap() {
        const ctx = ensureLooperContextAndMaster();
        if (!ctx || typeof ctx.createMediaStreamDestination !== 'function') return null;

        if (!streamDestNode) {
            streamDestNode = ctx.createMediaStreamDestination();
            streamMixGain = ctx.createGain();
            streamMixGain.gain.setValueAtTime(mixIntoStreamEnabled ? mixGainLevel : 0, ctx.currentTime);
            streamMixGain.connect(streamDestNode);
        }

        if (!isTappedToMaster && typeof masterTrimGain !== 'undefined' && masterTrimGain) {
            try {
                masterTrimGain.connect(streamMixGain);
                isTappedToMaster = true;
            } catch (e) {
                console.warn('[ShalaStreamWire] Could not tap masterTrimGain yet:', e);
            }
        }

        return streamDestNode;
    }

    // Direct native AudioNode parallel tap (unity gain) in the Looper's own AudioContext
    // so ShalaAudioMixer meters & mixes real stereo Looper output with zero cross-context bug.
    function getMasterTapNode() {
        const ctx = ensureLooperContextAndMaster();
        if (!ctx) return null;

        if (!mixerTapGain) {
            mixerTapGain = ctx.createGain();
            mixerTapGain.gain.setValueAtTime(1, ctx.currentTime);
        }

        if (!isMixerTappedToMaster && typeof masterTrimGain !== 'undefined' && masterTrimGain) {
            try {
                masterTrimGain.connect(mixerTapGain);
                isMixerTappedToMaster = true;
            } catch (e) {
                console.warn('[ShalaStreamWire] Could not attach mixerTapGain yet:', e);
                return null;
            }
        }

        if (!isMixerTappedToMaster) return null;
        return { ctx, node: mixerTapGain };
    }

    function getStreamMixState() {
        const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
        const stream = streamDestNode ? streamDestNode.stream : null;
        const track = stream ? stream.getAudioTracks()[0] || null : null;
        return {
            enabled: mixIntoStreamEnabled,
            tapped: isTappedToMaster || isMixerTappedToMaster,
            gain: mixGainLevel,
            hasTrack: !!track,
            sampleRate: ctx ? ctx.sampleRate : 48000,
            contextState: ctx ? ctx.state : 'uninitialized'
        };
    }

    function setMixIntoStream(enabled) {
        mixIntoStreamEnabled = !!enabled;
        const dest = ensureStreamTap();
        const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
        if (streamMixGain && ctx) {
            const target = mixIntoStreamEnabled ? mixGainLevel : 0;
            if (typeof smoothAudioParamFade === 'function') {
                smoothAudioParamFade(streamMixGain.gain, target, 0.12);
            } else {
                streamMixGain.gain.setTargetAtTime(target, ctx.currentTime, 0.04);
            }
        }
        notifyStreamMixListeners();
        return dest ? dest.stream : null;
    }

    function setStreamMixGain(normVal) {
        mixGainLevel = Math.max(0, Math.min(1, parseFloat(normVal) || 0));
        const ctx = typeof ensureAudioContext === 'function' ? ensureAudioContext() : null;
        if (streamMixGain && ctx && mixIntoStreamEnabled) {
            streamMixGain.gain.setTargetAtTime(mixGainLevel, ctx.currentTime, 0.04);
        }
        notifyStreamMixListeners();
        return mixGainLevel;
    }

    function getStreamAudioStream() {
        const dest = ensureStreamTap();
        return dest ? dest.stream : null;
    }

    function getStreamAudioTrack() {
        const stream = getStreamAudioStream();
        return stream ? (stream.getAudioTracks()[0] || null) : null;
    }

    function getAmbientTrackList() {
        if (typeof ambientTrackNames === 'undefined' || !Array.isArray(ambientTrackNames)) return [];
        return ambientTrackNames.map((name) => {
            const fx = (typeof ambientFX !== 'undefined' && ambientFX) ? ambientFX[name] : null;
            return {
                name,
                muted: fx ? !!fx.isMuted : true,
                level: fx ? Math.round(Math.max(0, Math.min(1, (fx.storedVolume || 0) / 0.38)) * 100) : 0
            };
        });
    }

    function setAmbientTrackMuted(name, muted) {
        if (window.LooperBridge && typeof window.LooperBridge.setChannelMuted === 'function') {
            return window.LooperBridge.setChannelMuted(name, muted);
        }
        return !!muted;
    }

    function setAmbientTrackPercent(name, pct) {
        if (window.LooperBridge && typeof window.LooperBridge.setChannelPercent === 'function') {
            return window.LooperBridge.setChannelPercent(name, pct);
        }
        return pct;
    }

    function attachToBridge() {
        if (!window.LooperBridge) return;
        window.LooperBridge.setMixIntoStream = setMixIntoStream;
        window.LooperBridge.setStreamMixGain = setStreamMixGain;
        window.LooperBridge.getStreamMixState = getStreamMixState;
        window.LooperBridge.getStreamAudioStream = getStreamAudioStream;
        window.LooperBridge.getStreamAudioTrack = getStreamAudioTrack;
        window.LooperBridge.getMasterTapNode = getMasterTapNode;
        window.LooperBridge.getAmbientTrackList = getAmbientTrackList;
        window.LooperBridge.setAmbientTrackMuted = setAmbientTrackMuted;
        window.LooperBridge.setAmbientTrackPercent = setAmbientTrackPercent;
        window.LooperBridge.onStreamMixChange = function (cb) {
            streamMixListeners.add(cb);
            return () => streamMixListeners.delete(cb);
        };
    }

    attachToBridge();
    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', attachToBridge);
    }
})();
