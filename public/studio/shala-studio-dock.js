/**
 * Fullvinyasa Studio <-> The Shala LiveKit Camera Dock
 * ----------------------------------------------------
 * Drop-in standalone script for Fullvinyasa Studio (public/Studio/shala-studio-dock.js).
 * Add one line before </body> in Studio/index.html:
 *   <script src="shala-studio-dock.js" defer></script>
 *
 * Behavior:
 * - Zero overhead / zero network requests when no Shala Broadcast is running.
 * - Automatically detects an active Shala Broadcast on the same origin via BroadcastChannel.
 * - Connects to LiveKit as a hidden, muted, receive-only participant (`studio_dock`).
 * - Subscribes ONLY to viewer camera tracks (never Host screen share, never audio -> zero loop, zero echo).
 * - Positions viewer camera tiles directly underneath #studioWebcamOverlay inside Studio's 22.5% black right column,
 *   so they align seamlessly and are automatically included in Tab Share / OBS / YouTube streams.
 */
(function () {
    'use strict';

    if (window.__FV_SHALA_STUDIO_DOCK_LOADED__) return;
    window.__FV_SHALA_STUDIO_DOCK_LOADED__ = true;

    var CHANNEL_NAME = 'fv_shala_studio_dock_v1';
    var LS_ACTIVE_BROADCAST = 'fv_shala_active_broadcast_v1';
    var LIVEKIT_UMD_URLS = [
        'https://cdn.jsdelivr.net/npm/livekit-client@2.25.0/dist/livekit-client.umd.js',
        'https://unpkg.com/livekit-client@2.25.0/dist/livekit-client.umd.js',
    ];
    var MAX_VISIBLE_CAMS = 6;

    var channel = null;
    var room = null;
    var activeSessionId = null;
    var connectingSessionId = null;
    var livekitLoadPromise = null;
    var heartbeatTimer = null;
    var tokenRetryTimer = null;
    var hiddenIdentities = new Set();
    var tilesByIdentity = new Map(); // identity -> { el, videoEl, track, name }

    var viewportEl = null;
    var webcamOverlayEl = null;
    var dockEl = null;
    var resizeObserver = null;
    var mutationObserver = null;

    function injectStyles() {
        if (document.getElementById('shalaStudioDockStyles')) return;
        var style = document.createElement('style');
        style.id = 'shalaStudioDockStyles';
        style.textContent = [
            /* When viewer cams are open even if Host's own Studio webcam is off, keep the exact same 76% / 24% black collage */
            '.player-viewport.has-shala-docked-cams,',
            '.player-viewport:fullscreen.has-shala-docked-cams,',
            '.player-viewport:-webkit-full-screen.has-shala-docked-cams,',
            '.player-viewport.is-fullscreen-stage.has-shala-docked-cams {',
            '  background: #000 !important;',
            '}',
            '.player-viewport.has-shala-docked-cams .player-video-el,',
            '.player-viewport.has-shala-docked-cams .player-nv-image {',
            '  left: 0;',
            '  right: auto;',
            '  width: 76%;',
            '  object-fit: contain;',
            '  object-position: left center;',
            '  background: #000;',
            '}',
            '.shala-guest-cam-dock {',
            '  position: absolute;',
            '  top: clamp(3.35rem, 16.5%, 6.5rem);',
            '  right: clamp(0.6rem, 1.4%, 1.25rem);',
            '  bottom: clamp(2.85rem, 9.5%, 4.4rem);',
            '  width: 22.5%;',
            '  min-width: 108px;',
            '  max-width: 24%;',
            '  z-index: 6;',
            '  display: none;',
            '  flex-direction: column;',
            '  gap: 8px;',
            '  overflow: hidden;',
            '  pointer-events: none;',
            '}',
            '.shala-guest-cam-dock.has-cams {',
            '  display: flex;',
            '}',
            '.shala-guest-cam-dock.is-grid {',
            '  display: grid;',
            '  grid-template-columns: repeat(2, minmax(0, 1fr));',
            '  align-content: start;',
            '  gap: 6px;',
            '}',
            '.shala-guest-cam-tile {',
            '  position: relative;',
            '  width: 100%;',
            '  aspect-ratio: 16 / 9;',
            '  flex: 0 1 auto;',
            '  min-height: 0;',
            '  background: #000;',
            '  border: 1px solid rgba(255, 255, 255, 0.08);',
            '  border-radius: 10px;',
            '  overflow: hidden;',
            '  pointer-events: auto;',
            '  transition: border-color 180ms ease;',
            '}',
            '.shala-guest-cam-dock.is-grid .shala-guest-cam-tile {',
            '  border-radius: 7px;',
            '}',
            '.shala-guest-cam-tile:hover {',
            '  border-color: rgba(200, 157, 84, 0.45);',
            '}',
            '.shala-guest-cam-video {',
            '  width: 100%;',
            '  height: 100%;',
            '  object-fit: cover;',
            '  display: block;',
            '  background: #000;',
            '}',
            '.shala-guest-cam-label {',
            '  position: absolute;',
            '  left: 6px;',
            '  bottom: 5px;',
            '  max-width: calc(100% - 28px);',
            '  padding: 2px 6px;',
            '  background: rgba(10, 12, 11, 0.72);',
            '  border: 1px solid rgba(255, 255, 255, 0.1);',
            '  border-radius: 5px;',
            '  color: #E8E6DF;',
            '  font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;',
            '  font-size: 10px;',
            '  font-weight: 500;',
            '  line-height: 1.25;',
            '  white-space: nowrap;',
            '  overflow: hidden;',
            '  text-overflow: ellipsis;',
            '  pointer-events: none;',
            '}',
            '.shala-guest-cam-dock.is-grid .shala-guest-cam-label {',
            '  font-size: 9px;',
            '  padding: 1px 4px;',
            '  left: 4px;',
            '  bottom: 4px;',
            '}',
            '.shala-guest-cam-hide {',
            '  position: absolute;',
            '  top: 5px;',
            '  right: 5px;',
            '  width: 20px;',
            '  height: 20px;',
            '  border-radius: 5px;',
            '  border: 1px solid rgba(255, 255, 255, 0.16);',
            '  background: rgba(10, 12, 11, 0.78);',
            '  color: #E8E6DF;',
            '  font-size: 12px;',
            '  line-height: 1;',
            '  display: flex;',
            '  align-items: center;',
            '  justify-content: center;',
            '  cursor: pointer;',
            '  opacity: 0;',
            '  transition: opacity 160ms ease, background-color 160ms ease;',
            '}',
            '.shala-guest-cam-tile:hover .shala-guest-cam-hide,',
            '.shala-guest-cam-hide:focus-visible {',
            '  opacity: 1;',
            '}',
            '.shala-guest-cam-hide:hover {',
            '  background: rgba(184, 107, 82, 0.85);',
            '}',
        ].join('\n');
        document.head.appendChild(style);
    }

    function ensureDockContainer() {
        viewportEl = document.getElementById('playerViewport');
        webcamOverlayEl = document.getElementById('studioWebcamOverlay');
        if (!viewportEl) return null;

        if (!dockEl || !dockEl.isConnected) {
            dockEl = document.getElementById('shalaGuestCamDock');
            if (!dockEl) {
                dockEl = document.createElement('div');
                dockEl.id = 'shalaGuestCamDock';
                dockEl.className = 'shala-guest-cam-dock';
                dockEl.setAttribute('aria-label', 'Shala Participant Cameras');
                if (webcamOverlayEl && webcamOverlayEl.parentNode === viewportEl) {
                    webcamOverlayEl.insertAdjacentElement('afterend', dockEl);
                } else {
                    viewportEl.appendChild(dockEl);
                }
            }
        }
        return dockEl;
    }

    function updateDockPosition() {
        var dock = ensureDockContainer();
        if (!dock || !viewportEl) return;

        var count = tilesByIdentity.size;
        dock.classList.toggle('has-cams', count > 0);
        dock.classList.toggle('is-grid', count >= 3);
        viewportEl.classList.toggle('has-shala-docked-cams', count > 0);

        if (count === 0) return;

        // Align directly beneath #studioWebcamOverlay when Host's own Studio webcam is docked
        var hostCamDocked =
            webcamOverlayEl &&
            webcamOverlayEl.classList.contains('is-docked') &&
            window.getComputedStyle(webcamOverlayEl).display !== 'none' &&
            webcamOverlayEl.offsetHeight > 0;

        if (hostCamDocked) {
            var topPx = Math.round(webcamOverlayEl.offsetTop + webcamOverlayEl.offsetHeight + 8);
            dock.style.top = topPx + 'px';
        } else {
            dock.style.top = '';
        }
    }

    function setupObservers() {
        ensureDockContainer();
        if (!viewportEl) return;

        if (typeof ResizeObserver !== 'undefined' && !resizeObserver) {
            resizeObserver = new ResizeObserver(function () {
                updateDockPosition();
            });
            resizeObserver.observe(viewportEl);
            if (webcamOverlayEl) resizeObserver.observe(webcamOverlayEl);
        }

        if (typeof MutationObserver !== 'undefined' && webcamOverlayEl && !mutationObserver) {
            mutationObserver = new MutationObserver(function () {
                updateDockPosition();
            });
            mutationObserver.observe(webcamOverlayEl, {
                attributes: true,
                attributeFilter: ['style', 'class'],
            });
        }

        window.addEventListener('resize', updateDockPosition);
        document.addEventListener('fullscreenchange', function () {
            window.setTimeout(updateDockPosition, 60);
        });
    }

    function loadLiveKitSDK() {
        if (window.LivekitClient && window.LivekitClient.Room) {
            return Promise.resolve(window.LivekitClient);
        }
        if (livekitLoadPromise) return livekitLoadPromise;

        livekitLoadPromise = new Promise(function (resolve, reject) {
            var idx = 0;
            function tryNext() {
                if (idx >= LIVEKIT_UMD_URLS.length) {
                    livekitLoadPromise = null;
                    reject(new Error('Unable to load LiveKit client library'));
                    return;
                }
                var script = document.createElement('script');
                script.src = LIVEKIT_UMD_URLS[idx++];
                script.async = true;
                script.onload = function () {
                    if (window.LivekitClient && window.LivekitClient.Room) {
                        resolve(window.LivekitClient);
                    } else {
                        tryNext();
                    }
                };
                script.onerror = function () {
                    script.remove();
                    tryNext();
                };
                document.head.appendChild(script);
            }
            tryNext();
        });

        return livekitLoadPromise;
    }

    function getParticipantRole(participant) {
        try {
            var meta = participant && participant.metadata ? JSON.parse(participant.metadata) : null;
            return typeof meta?.role === 'string' ? meta.role : '';
        } catch (e) {
            return '';
        }
    }

    function isEligibleViewerCam(participant, pub) {
        if (!participant || !pub) return false;
        var role = getParticipantRole(participant);
        if (role === 'host' || role === 'studio_dock') return false;
        if (hiddenIdentities.has(participant.identity)) return false;

        var LK = window.LivekitClient;
        var isVideo = pub.kind === 'video' || (LK && pub.kind === LK.Track.Kind.Video);
        var isCamera =
            pub.source === 'camera' ||
            (LK && pub.source === LK.Track.Source.Camera);
        return Boolean(isVideo && isCamera);
    }

    function postDockStatus(type) {
        if (!channel || !activeSessionId) return;
        try {
            channel.postMessage({
                type: type,
                sessionId: activeSessionId,
                camCount: tilesByIdentity.size,
            });
        } catch (e) {
            // ignore
        }
    }

    function removeTile(identity) {
        var entry = tilesByIdentity.get(identity);
        if (!entry) return;
        try {
            if (entry.track && entry.videoEl) {
                entry.track.detach(entry.videoEl);
            }
        } catch (e) {
            // ignore
        }
        if (entry.el && entry.el.parentNode) {
            entry.el.parentNode.removeChild(entry.el);
        }
        tilesByIdentity.delete(identity);
        updateDockPosition();
        postDockStatus('studio_dock_connected');
    }

    function clearAllTiles() {
        Array.from(tilesByIdentity.keys()).forEach(removeTile);
        hiddenIdentities.clear();
    }

    function attachViewerTrack(participant, track) {
        var dock = ensureDockContainer();
        if (!dock || !participant || !track) return;
        var id = participant.identity;
        if (hiddenIdentities.has(id)) return;

        var existing = tilesByIdentity.get(id);
        if (existing) {
            if (existing.track === track) return;
            try {
                existing.track.detach(existing.videoEl);
            } catch (e) {
                // ignore
            }
            track.attach(existing.videoEl);
            existing.videoEl.muted = true;
            existing.videoEl.play().catch(function () { });
            existing.track = track;
            updateDockPosition();
            return;
        }

        if (tilesByIdentity.size >= MAX_VISIBLE_CAMS) return;

        var tile = document.createElement('div');
        tile.className = 'shala-guest-cam-tile';
        tile.dataset.identity = id;

        var videoEl = document.createElement('video');
        videoEl.className = 'shala-guest-cam-video';
        videoEl.autoplay = true;
        videoEl.playsInline = true;
        videoEl.muted = true;
        videoEl.setAttribute('playsinline', '');
        videoEl.setAttribute('webkit-playsinline', '');

        var label = document.createElement('div');
        label.className = 'shala-guest-cam-label';
        label.textContent = participant.name || 'Practitioner';

        var hideBtn = document.createElement('button');
        hideBtn.type = 'button';
        hideBtn.className = 'shala-guest-cam-hide';
        hideBtn.title = 'Hide camera from Studio stage';
        hideBtn.setAttribute('aria-label', 'Hide camera from Studio stage');
        hideBtn.textContent = '×';
        hideBtn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            hiddenIdentities.add(id);
            removeTile(id);
            // Unsubscribe so LiveKit stops sending video bytes for this hidden tile
            if (room) {
                var rp = room.remoteParticipants.get(id);
                if (rp) {
                    rp.trackPublications.forEach(function (pub) {
                        if (pub.isSubscribed) pub.setSubscribed(false);
                    });
                }
            }
        });

        tile.appendChild(videoEl);
        tile.appendChild(label);
        tile.appendChild(hideBtn);
        dock.appendChild(tile);

        track.attach(videoEl);
        videoEl.muted = true;
        videoEl.play().catch(function () { });

        tilesByIdentity.set(id, {
            el: tile,
            videoEl: videoEl,
            track: track,
            name: participant.name || id,
        });
        updateDockPosition();
        postDockStatus('studio_dock_connected');
    }

    function syncParticipantSubscriptions(participant) {
        if (!participant) return;
        participant.trackPublications.forEach(function (pub) {
            if (isEligibleViewerCam(participant, pub)) {
                if (!pub.isSubscribed && tilesByIdentity.size < MAX_VISIBLE_CAMS) {
                    pub.setSubscribed(true);
                }
                if (pub.track && !pub.isMuted) {
                    attachViewerTrack(participant, pub.track);
                }
            } else if (pub.isSubscribed) {
                pub.setSubscribed(false);
            }
        });
    }

    function disconnectRoom(notifyShala) {
        if (heartbeatTimer) {
            window.clearInterval(heartbeatTimer);
            heartbeatTimer = null;
        }
        if (tokenRetryTimer) {
            window.clearTimeout(tokenRetryTimer);
            tokenRetryTimer = null;
        }
        if (notifyShala && activeSessionId) {
            postDockStatus('studio_dock_disconnected');
        }
        if (room) {
            try {
                room.disconnect();
            } catch (e) {
                // ignore
            }
            room = null;
        }
        activeSessionId = null;
        connectingSessionId = null;
        clearAllTiles();
        updateDockPosition();
    }

    async function connectToShalaRoom(sessionId, wsUrl, token) {
        if (!sessionId || !wsUrl || !token) return;
        if (room && activeSessionId === sessionId) {
            postDockStatus('studio_dock_connected');
            return;
        }

        disconnectRoom(false);
        connectingSessionId = sessionId;

        try {
            var LK = await loadLiveKitSDK();
            if (connectingSessionId !== sessionId) return;

            var nextRoom = new LK.Room({
                adaptiveStream: true,
                dynacast: true,
            });

            nextRoom.on(LK.RoomEvent.TrackPublished, function (pub, participant) {
                if (isEligibleViewerCam(participant, pub) && tilesByIdentity.size < MAX_VISIBLE_CAMS) {
                    pub.setSubscribed(true);
                }
            });

            nextRoom.on(LK.RoomEvent.TrackSubscribed, function (track, pub, participant) {
                if (isEligibleViewerCam(participant, pub) && !pub.isMuted) {
                    attachViewerTrack(participant, track);
                } else if (pub.isSubscribed) {
                    pub.setSubscribed(false);
                }
            });

            nextRoom.on(LK.RoomEvent.TrackUnpublished, function (pub, participant) {
                // If viewer turns cam off, clear local hide state so re-opening works fresh later
                if (participant) {
                    hiddenIdentities.delete(participant.identity);
                    removeTile(participant.identity);
                }
            });

            nextRoom.on(LK.RoomEvent.TrackUnsubscribed, function (track, pub, participant) {
                if (participant) removeTile(participant.identity);
            });

            nextRoom.on(LK.RoomEvent.TrackMuted, function (pub, participant) {
                if (participant && pub && pub.kind === LK.Track.Kind.Video) {
                    removeTile(participant.identity);
                }
            });

            nextRoom.on(LK.RoomEvent.TrackUnmuted, function (pub, participant) {
                if (participant && pub && pub.track && isEligibleViewerCam(participant, pub)) {
                    attachViewerTrack(participant, pub.track);
                }
            });

            nextRoom.on(LK.RoomEvent.ParticipantDisconnected, function (participant) {
                if (participant) {
                    hiddenIdentities.delete(participant.identity);
                    removeTile(participant.identity);
                }
            });

            nextRoom.on(LK.RoomEvent.Disconnected, function () {
                if (room === nextRoom) {
                    disconnectRoom(true);
                }
            });

            // Connect with autoSubscribe: false so Studio NEVER downloads Host screen share or audio
            await nextRoom.connect(wsUrl, token, { autoSubscribe: false });

            if (connectingSessionId !== sessionId) {
                nextRoom.disconnect();
                return;
            }

            room = nextRoom;
            activeSessionId = sessionId;
            connectingSessionId = null;

            nextRoom.remoteParticipants.forEach(function (p) {
                syncParticipantSubscriptions(p);
            });

            postDockStatus('studio_dock_connected');
            heartbeatTimer = window.setInterval(function () {
                postDockStatus('studio_dock_connected');
            }, 10000);
        } catch (err) {
            connectingSessionId = null;
            console.warn('[ShalaStudioDock] connection failed:', err);
        }
    }

    function requestTokenForSession(sessionId) {
        if (!channel || !sessionId) return;
        if (activeSessionId === sessionId && room) {
            postDockStatus('studio_dock_connected');
            return;
        }
        if (connectingSessionId === sessionId) return;

        connectingSessionId = sessionId;
        try {
            channel.postMessage({
                type: 'request_dock_token',
                sessionId: sessionId,
            });
        } catch (e) {
            connectingSessionId = null;
        }

        // Clear lock if Shala didn't respond within 8s so next heartbeat can retry
        if (tokenRetryTimer) window.clearTimeout(tokenRetryTimer);
        tokenRetryTimer = window.setTimeout(function () {
            if (connectingSessionId === sessionId && !room) {
                connectingSessionId = null;
            }
        }, 8000);
    }

    function checkStoredBroadcast() {
        try {
            var raw = localStorage.getItem(LS_ACTIVE_BROADCAST);
            if (!raw) return;
            var parsed = JSON.parse(raw);
            if (
                parsed &&
                parsed.sessionId &&
                parsed.mode === 'broadcast' &&
                Date.now() - Number(parsed.updatedAt || 0) < 45000
            ) {
                requestTokenForSession(parsed.sessionId);
            }
        } catch (e) {
            // ignore
        }
    }

    function setupPracticeStartObserver() {
        var playBtn = document.getElementById('studioPlayPauseBtn');
        if (!playBtn || typeof MutationObserver === 'undefined') return;

        var lastNonPauseLabel = 'Start Practice';
        var wasPracticeActive = false;

        function readState() {
            var text = String(playBtn.textContent || '').trim();
            var isNowActive = text === 'Pause Practice';

            if (
                !isNowActive &&
                text &&
                text.indexOf('Loading') !== 0 &&
                text.indexOf('Starting in') !== 0
            ) {
                lastNonPauseLabel = text;
            }

            if (isNowActive && !wasPracticeActive && channel) {
                try {
                    channel.postMessage({
                        type: 'studio_practice_started',
                        sessionId: activeSessionId || undefined,
                        startedAtMs: Date.now(),
                        label: lastNonPauseLabel || 'Start Practice',
                    });
                } catch (e) {
                    // ignore
                }
            }

            wasPracticeActive = isNowActive;
        }

        readState();

        var startObserver = new MutationObserver(readState);
        startObserver.observe(playBtn, {
            childList: true,
            characterData: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class'],
        });
    }

    function init() {
        injectStyles();
        setupObservers();

        if (typeof BroadcastChannel === 'undefined') return;
        channel = new BroadcastChannel(CHANNEL_NAME);
        setupPracticeStartObserver();

        channel.onmessage = function (event) {
            var msg = event.data;
            if (!msg || typeof msg !== 'object') return;

            if (msg.type === 'broadcast_active' && msg.sessionId) {
                if (activeSessionId && activeSessionId !== msg.sessionId) {
                    disconnectRoom(false);
                }
                requestTokenForSession(msg.sessionId);
                return;
            }

            if (msg.type === 'dock_token_response' && msg.sessionId && msg.token && msg.wsUrl) {
                connectToShalaRoom(msg.sessionId, msg.wsUrl, msg.token);
                return;
            }

            if (msg.type === 'dock_token_error') {
                connectingSessionId = null;
                return;
            }

            if (msg.type === 'broadcast_ended') {
                if (!msg.sessionId || msg.sessionId === activeSessionId || msg.sessionId === connectingSessionId) {
                    disconnectRoom(false);
                }
            }
        };

        window.addEventListener('beforeunload', function () {
            disconnectRoom(true);
        });

        // Discover any already-running Shala Broadcast tab immediately
        try {
            channel.postMessage({ type: 'studio_dock_ping' });
        } catch (e) {
            // ignore
        }
        checkStoredBroadcast();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
