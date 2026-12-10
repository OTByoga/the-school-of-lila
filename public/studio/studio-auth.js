// ============================================================================
// FULLVINYASA STUDIO — SCHOOL OF LILA AUTH, MEMBERSHIP & PRIVATE STREAM QUOTA
// Delegates auth, redirects, and live users/{uid} subscription directly to
// ../core/firebase-init.js (Firebase v13.4.0 via requireShalaLogin).
// Never touches Firebase v8 firebase.auth() and never deducts quota client-side.
// ============================================================================

(function () {
    const BETA_OPEN_ACCESS = true;
    const DEFAULT_PRIVATE_STREAM_TOKEN_ENDPOINT = '/api/private-stream-token';

    let coreModule = null;
    let currentUser = null;
    let currentProfile = null;
    let currentAccess = null;
    let currentStanding = null;
    let shalaUnsubscribe = null;
    let activePrivateStreamSession = null;
    let isStartingPrivateStream = false;
    const stateListeners = new Set();

    const authState = {
        ready: false,
        authenticated: false,
        hasAccess: BETA_OPEN_ACCESS,
        isStaff: false,
        privateStreamsRemaining: 0,
        profileLoaded: false,
        previewBypass: false,
        uid: null
    };

    function evaluateIsStaff(profile, access) {
        if (access && typeof access.isStaff === 'boolean') return access.isStaff;
        if (!profile || typeof profile !== 'object') return false;
        const role = typeof profile.role === 'string' ? profile.role.trim().toLowerCase() : '';
        return role === 'teacher' || role === 'ambassador' || profile.isAmbassador === true;
    }

    function evaluateDigitalAccess(profile, access) {
        if (BETA_OPEN_ACCESS) return true;
        if (access && typeof access.hasDigitalShala === 'boolean') return access.hasDigitalShala;
        if (!profile || typeof profile !== 'object') return false;
        const status = typeof profile.subscriptionStatus === 'string'
            ? profile.subscriptionStatus.trim().toLowerCase()
            : '';
        const role = typeof profile.role === 'string' ? profile.role.trim().toLowerCase() : '';
        return (
            status === 'active' ||
            status === 'grandfathered' ||
            profile.isPillar === true ||
            role === 'teacher' ||
            role === 'ambassador' ||
            profile.isAmbassador === true
        );
    }

    function evaluatePrivateStreamsRemaining(profile, access) {
        if (access && typeof access.privateStreamsRemaining === 'number' && Number.isFinite(access.privateStreamsRemaining)) {
            return Math.max(0, Math.floor(access.privateStreamsRemaining));
        }
        if (!profile || typeof profile !== 'object') return 0;
        const raw = Number(profile.privateStreamsRemaining || 0);
        return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
    }

    function getSafeTokenEndpoint() {
        const configured = (typeof window.FV_PRIVATE_STREAM_TOKEN_URL === 'string' && window.FV_PRIVATE_STREAM_TOKEN_URL.trim())
            ? window.FV_PRIVATE_STREAM_TOKEN_URL.trim()
            : DEFAULT_PRIVATE_STREAM_TOKEN_ENDPOINT;
        try {
            const parsed = new URL(configured, window.location.origin);
            if (parsed.protocol !== 'https:' && parsed.origin !== window.location.origin) {
                return DEFAULT_PRIVATE_STREAM_TOKEN_ENDPOINT;
            }
            return parsed.href;
        } catch (e) {
            return DEFAULT_PRIVATE_STREAM_TOKEN_ENDPOINT;
        }
    }

    function getShalaAuthSnapshot() {
        return {
            ready: authState.ready,
            authenticated: authState.authenticated,
            hasAccess: authState.hasAccess,
            isStaff: authState.isStaff,
            privateStreamsRemaining: authState.privateStreamsRemaining,
            profileLoaded: authState.profileLoaded,
            previewBypass: authState.previewBypass,
            uid: authState.uid,
            standing: currentStanding,
            betaOpenAccess: BETA_OPEN_ACCESS,
            activeStream: activePrivateStreamSession
        };
    }

    function notifyAuthStateListeners() {
        const snapshot = getShalaAuthSnapshot();
        stateListeners.forEach((cb) => {
            try { cb(snapshot); } catch (err) { console.error('[ShalaAuth] listener error:', err); }
        });
    }

    function setAuthOverlayState(mode) {
        const overlay = document.getElementById('shalaAuthGateOverlay');
        const loadingBox = document.getElementById('shalaAuthLoadingBox');
        const deniedBox = document.getElementById('shalaAuthDeniedBox');
        if (!overlay) return;

        if (mode === 'hidden') {
            overlay.style.display = 'none';
            return;
        }
        overlay.style.display = 'flex';
        if (loadingBox) loadingBox.style.display = mode === 'loading' ? 'flex' : 'none';
        if (deniedBox) deniedBox.style.display = mode === 'denied' ? 'flex' : 'none';
    }

    function setPrivateStreamFeedback(message, isError = false) {
        const el = document.getElementById('privateStreamFeedbackMsg');
        if (!el) return;
        if (!message) {
            el.textContent = '';
            el.style.display = 'none';
            el.classList.remove('is-error');
            return;
        }
        el.textContent = message;
        el.style.display = 'block';
        el.classList.toggle('is-error', !!isError);
    }

    function renderPrivateStreamUI() {
        const btn = document.getElementById('privateStreamStartBtn');
        const quotaNote = document.getElementById('privateStreamQuotaNote');
        const exhaustedMsg = document.getElementById('privateStreamExhaustedMsg');
        if (!btn) return;

        const isExhausted = authState.profileLoaded && !authState.isStaff && authState.privateStreamsRemaining <= 0;
        const isActive = !!activePrivateStreamSession;

        if (isActive) {
            btn.disabled = false;
            btn.setAttribute('aria-disabled', 'false');
            btn.classList.add('active');
            btn.textContent = 'End Private Stream';
        } else if (isStartingPrivateStream) {
            btn.disabled = true;
            btn.setAttribute('aria-disabled', 'true');
            btn.classList.remove('active');
            btn.textContent = 'Starting Private Stream…';
        } else {
            const shouldDisable = isExhausted || !authState.hasAccess;
            btn.disabled = shouldDisable;
            btn.setAttribute('aria-disabled', shouldDisable ? 'true' : 'false');
            btn.classList.remove('active');
            btn.textContent = 'Start Private Stream';
        }

        if (quotaNote) {
            if (!authState.profileLoaded) {
                quotaNote.textContent = '';
                quotaNote.style.display = 'none';
            } else if (authState.isStaff) {
                quotaNote.textContent = 'Unlimited';
                quotaNote.style.display = 'inline';
            } else if (authState.privateStreamsRemaining > 0) {
                const count = authState.privateStreamsRemaining;
                quotaNote.textContent = `${count} private ${count === 1 ? 'stream' : 'streams'} left this month`;
                quotaNote.style.display = 'inline';
            } else {
                quotaNote.textContent = '';
                quotaNote.style.display = 'none';
            }
        }

        if (exhaustedMsg) {
            exhaustedMsg.style.display = (isExhausted && !isActive) ? 'block' : 'none';
        }
    }

    function handleAuthenticatedStudioState(user, profile, access, standing) {
        if (!user || !user.uid || user.isAnonymous === true) return;
        currentUser = user;
        currentProfile = (profile && typeof profile === 'object') ? profile : {};
        currentAccess = (access && typeof access === 'object')
            ? access
            : (coreModule && typeof coreModule.getAccessFlags === 'function' ? coreModule.getAccessFlags(currentProfile) : null);
        currentStanding = standing || null;

        authState.ready = true;
        authState.authenticated = true;
        authState.uid = user.uid;
        authState.profileLoaded = true;
        authState.isStaff = evaluateIsStaff(currentProfile, currentAccess);
        authState.privateStreamsRemaining = evaluatePrivateStreamsRemaining(currentProfile, currentAccess);
        authState.hasAccess = evaluateDigitalAccess(currentProfile, currentAccess);

        if (!authState.hasAccess) {
            setAuthOverlayState('denied');
            if (window.LooperBridge && typeof window.LooperBridge.stop === 'function') {
                try { window.LooperBridge.stop(); } catch (e) { }
            }
        } else {
            setAuthOverlayState('hidden');
        }

        renderPrivateStreamUI();
        notifyAuthStateListeners();
    }

    async function getFreshIdToken(forceRefresh = false) {
        const activeUser = (currentUser && typeof currentUser.getIdToken === 'function')
            ? currentUser
            : (coreModule && coreModule.auth && coreModule.auth.currentUser && !coreModule.auth.currentUser.isAnonymous
                ? coreModule.auth.currentUser
                : null);
        if (!activeUser || typeof activeUser.getIdToken !== 'function') return null;
        return await activeUser.getIdToken(!!forceRefresh);
    }

    async function requestPrivateStreamToken(extraPayload = {}) {
        if (!authState.authenticated || !authState.uid) {
            throw new Error('Sign in required to start a private stream.');
        }
        if (!authState.hasAccess) {
            throw new Error('An active School of Lila membership is required.');
        }
        if (!authState.isStaff && authState.privateStreamsRemaining <= 0) {
            throw new Error("You've used your private streams for this billing cycle.");
        }

        const idToken = await getFreshIdToken(false);
        if (!idToken) {
            throw new Error('Could not verify your sign-in session. Please refresh or sign in on your Profile.');
        }

        const endpoint = getSafeTokenEndpoint();
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${idToken}`
            },
            body: JSON.stringify({
                source: 'fv-studio',
                ...extraPayload
            })
        });

        let data = null;
        try {
            data = await res.json();
        } catch (e) {
            data = null;
        }

        if (!res.ok) {
            const serverMsg = (data && (data.error || data.message))
                ? String(data.error || data.message)
                : `Unable to start private stream (${res.status}).`;
            throw new Error(serverMsg);
        }

        return data || { ok: true };
    }

    window.togglePrivateStreamSession = async function () {
        if (isStartingPrivateStream) return;

        if (activePrivateStreamSession) {
            activePrivateStreamSession = null;
            setPrivateStreamFeedback('');
            renderPrivateStreamUI();
            notifyAuthStateListeners();
            window.dispatchEvent(new CustomEvent('fv-private-stream-ended'));
            return;
        }

        if (authState.profileLoaded && !authState.isStaff && authState.privateStreamsRemaining <= 0) {
            renderPrivateStreamUI();
            return;
        }

        if (!authState.authenticated) {
            setPrivateStreamFeedback('Please sign in on your School of Lila Profile to start a private stream.');
            return;
        }

        isStartingPrivateStream = true;
        setPrivateStreamFeedback('');
        renderPrivateStreamUI();

        try {
            const tokenResponse = await requestPrivateStreamToken();
            activePrivateStreamSession = tokenResponse;
            setPrivateStreamFeedback('Private stream ready.');
            window.dispatchEvent(new CustomEvent('fv-private-stream-started', { detail: tokenResponse }));
        } catch (err) {
            setPrivateStreamFeedback(err && err.message ? err.message : 'Unable to start private stream right now.', true);
        } finally {
            isStartingPrivateStream = false;
            renderPrivateStreamUI();
            notifyAuthStateListeners();
        }
    };

    async function initShalaAuth() {
        try {
            const coreInitUrl = new URL('../core/firebase-init.js', window.location.href).href;
            coreModule = await import(/* @vite-ignore */ coreInitUrl);
        } catch (e) {
            coreModule = null;
        }

        if (coreModule && typeof coreModule.requireShalaLogin === 'function') {
            shalaUnsubscribe = coreModule.requireShalaLogin({
                onReady: ({ user, profile, access, standing }) => {
                    handleAuthenticatedStudioState(user, profile, access, standing);
                },
                onUpdate: ({ user, profile, access, standing }) => {
                    handleAuthenticatedStudioState(user, profile, access, standing);
                }
            });
            return;
        }

        // Isolated preview fallback when ../core/firebase-init.js is not present on disk
        authState.ready = true;
        authState.previewBypass = true;
        authState.hasAccess = BETA_OPEN_ACCESS;
        setAuthOverlayState('hidden');
        renderPrivateStreamUI();
        notifyAuthStateListeners();
    }

    window.addEventListener('beforeunload', () => {
        if (typeof shalaUnsubscribe === 'function') {
            try { shalaUnsubscribe(); } catch (e) { }
            shalaUnsubscribe = null;
        }
    });

    window.ShalaAuth = {
        BETA_OPEN_ACCESS,
        getState: getShalaAuthSnapshot,
        getIdToken: getFreshIdToken,
        requestPrivateStreamToken,
        subscribe(cb) {
            if (typeof cb !== 'function') return () => { };
            stateListeners.add(cb);
            try { cb(getShalaAuthSnapshot()); } catch (e) { }
            return () => stateListeners.delete(cb);
        }
    };

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => { initShalaAuth(); });
    } else {
        initShalaAuth();
    }
})();
