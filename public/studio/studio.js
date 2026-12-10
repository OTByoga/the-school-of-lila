// ============================================================================
// FULLVINYASA STUDIO (FV STUDIO) — SEQUENCE BUILDER & BEAT-LOCKED SMART PLAYER
// Powered headlessly by looper.4.5.7.js via window.LooperBridge
// ============================================================================
//
// FULLVINYASA DAILY THEME CURRICULUM REFERENCE (6ABC – 12ABC + Unofficial D/E Tiers)
// ----------------------------------------------------------------------------
// 6ABC • Monday — Half Lotus & Hip Folding:
//   6A: Ardha Baddha Padma Paschimottanasana (26B / 3:09)
//   6B: Baddha Konasana (A & B)              (22B / 2:40)
//   6C: Marichyasana B                       (30B / 3:38)
//
// 7ABC • Tuesday — Core & Posterior Chain:
//   7A: Navasana                             (22B / 2:40)
//   7B: Salabhasana                          (18B / 2:11)
//   7C: Side Plank (Visvamitrasana in Ashtanga system) (26B / 3:09)
//
// 8ABC • Wednesday — Arm Balances & Inversions:
//   8A: Bakasana                             (14B / 1:42)
//   8B: Pincha Mayurasana                    (18B / 2:11)
//   8C: Nakrasana                            (10B / 1:13)
//
// 9ABC • Thursday — Forward Folds & Hamstrings:
//   9A: Janu Sirsasana A                     (26B / 3:09)
//   9B: Upavistha Konasana                   (22B / 2:40)
//   9C: Supta Padangusthasana                (26B / 3:09)
//
// 10ABC • Friday — Spinal Twists:
//   10A: Ardha Matsyendrasana                (26B / 3:09)
//   10B: Marichyasana C                      (26B / 3:09)
//   10C: Bharadvajasana                      (26B / 3:09)
//
// 11ABC • Saturday — Hip Opening:
//   11A: Pigeon (staying upright to open the hip flexor) (26B / 3:09)
//   11B: Swan / Sleeping Swan (external opening to the front leg hip) (26B / 3:09)
//   11C: Butterfly                           (18B / 2:10)
//
// 12ABC • Sunday — Backbends:
//   12A: Bhekasana (one leg at a time)       (22B / 2:40)
//   12B: Dhanurasana                         (14B / 1:41)
//   12C: Ustrasana                           (16B / 1:56)
//
// Note on Unofficial D & E Advanced Tiers:
//   toggleExtraPoseWithLineage() and orderSeatedPosesByStructure() automatically
//   support Tier D (requires: ["XA", "XB", "XC"]) and Tier E (requires: ["XA", "XB", "XC", "XD"])
//   whenever added to poses.json.
// ============================================================================

(function () {
    const STORAGE_OVERRIDE_KEY = 'fv_studio_poses_v1';

    let posesData = null;
    let studioTier = 'instructor'; // 'instructor' | 'technical'
    let activeViewTab = 'player';  // 'player' | 'editor' | 'media'

    // Builder State
    const STANDING_BALANCE_DEFAULT_FAMILIES = new Set(['7', '8', '12']); // Tue (7ABC), Wed (8ABC), Sun (12ABC)
    function getDefaultStandingBalanceForFamily(famKey) {
        return STANDING_BALANCE_DEFAULT_FAMILIES.has(String(famKey));
    }
    function syncStandingBalanceToggleUI() {
        const chk = document.getElementById('standingBalanceToggle');
        if (chk) chk.checked = !!includeStandingBalance;
    }

    let selectedDayFamily = String(getTodayFamilyNumber());
    let includeStandingBalance = getDefaultStandingBalanceForFamily(selectedDayFamily);
    let sequencingStructure = 'blocks'; // 'blocks' | 'chaining' | 'pairs'
    let intentFilter = 'all';           // 'all' | 'strength' | 'mobility'
    let selectedSeatedPoseIds = new Set();
    let nudgedPrepPoseIds = new Set();
    let nudgedPrepTimer = null;
    let selectedNVPoseIds = [];
    let savasanaMinutes = 3;
    let savasanaFadeSeconds = 45;

    // Compiled Playlist & Beat-Locked Playback State
    let playlist = [];
    let currentBlockIndex = 0;
    let beatInCurrentBlock = 0;
    let blockStartAudioTime = null;
    let isSessionActive = false;
    let isWaitingForSoundAssets = false;
    let isLooperSetupMode = false;
    let setupModeBeatCounter = 0;
    let currentLoopBeat = 0;          // 0..15 in Looper's 16-beat cycle
    let lastRenderedChainStage = '';  // Tracks active Flow Chain stage so Step 32 half-loop switches refresh UI immediately
    let pendingPracticeStart = false; // Armed when "2. Start Practice" is clicked while Looper is running; starts on next beatInLoop === 0
    let queuedJumpBlockIndex = null;  // Armed when Next/Prev or a playlist row is clicked while playing; jumps on next beatInLoop === 0
    let brandStyleIndex = 0;

    function getBeatsUntilNextLoop() {
        return 16 - (((currentLoopBeat % 16) + 16) % 16);
    }

    // Savasana Seconds Timer (when in RELAX scene at end of class)
    let savasanaElapsedSec = 0;
    let savasanaTicker = null;
    let savasanaFadeTriggered = false;

    // Dual Pre-Fetched Video/Audio Buffer Slots (Slot 0 & Slot 1) + Local Blob Overrides
    let activeMediaSlot = 0;
    let localBlobMap = {}; // { "Studio/Video/Sun_A_2x.mp4": "blob:..." }
    let resolvedFirebaseImageCache = {}; // { "Studio/Images/CATERPILLAR.jpg": "https://firebasestorage..." }

    function getBlockStudioPhotoSrc(block) {
        if (!block || (block.blockType !== 'nv_still' && block.blockType !== 'relax')) return '';
        const imgPath = block.imageUrl || '';
        if (imgPath && localBlobMap[imgPath]) return localBlobMap[imgPath];
        if (imgPath && /^https?:/i.test(imgPath)) return imgPath;
        if (imgPath && Object.prototype.hasOwnProperty.call(resolvedFirebaseImageCache, imgPath)) {
            return resolvedFirebaseImageCache[imgPath] || '';
        }
        return '';
    }

    function getLightVariantPath(imgPath) {
        if (!imgPath || typeof imgPath !== 'string') return '';
        if (/_light(\.[^./]+)?$/i.test(imgPath)) return imgPath;
        const slashIdx = imgPath.lastIndexOf('/');
        const dotIdx = imgPath.lastIndexOf('.');
        if (dotIdx > slashIdx) {
            return `${imgPath.slice(0, dotIdx)}_light${imgPath.slice(dotIdx)}`;
        }
        return `${imgPath}_light.jpg`;
    }

    function getNVThumbPhotoSrc(nv) {
        if (!nv) return '';
        const imgPath = nv.imageUrl || '';
        const thumbPath = nv.thumbImageUrl || getLightVariantPath(imgPath);
        if (thumbPath && localBlobMap[thumbPath]) return localBlobMap[thumbPath];
        if (thumbPath && /^https?:/i.test(thumbPath)) return thumbPath;
        if (thumbPath && resolvedFirebaseImageCache[thumbPath]) return resolvedFirebaseImageCache[thumbPath];
        if (imgPath && localBlobMap[imgPath]) return localBlobMap[imgPath];
        if (imgPath && /^https?:/i.test(imgPath)) return imgPath;
        if (imgPath && resolvedFirebaseImageCache[imgPath]) return resolvedFirebaseImageCache[imgPath];
        return '';
    }

    async function refreshAllFirebaseStudioImages(forceRefresh = false) {
        if (!posesData) return;
        if (forceRefresh) {
            resolvedFirebaseImageCache = {};
            if (window.LooperBridge && typeof window.LooperBridge.clearStorageCache === 'function') {
                window.LooperBridge.clearStorageCache('Studio/Images');
            }
        }
        const imagePaths = new Set();
        if (posesData.nullvinyasa_pool) {
            Object.values(posesData.nullvinyasa_pool).forEach(nv => {
                if (nv && !nv.hiddenFromUI && nv.imageUrl) {
                    imagePaths.add(nv.imageUrl);
                    const thumbPath = nv.thumbImageUrl || getLightVariantPath(nv.imageUrl);
                    if (thumbPath) imagePaths.add(thumbPath);
                }
            });
        }
        if (posesData.relaxation && posesData.relaxation.SAVASANA && posesData.relaxation.SAVASANA.imageUrl) {
            imagePaths.add(posesData.relaxation.SAVASANA.imageUrl);
        }

        const pathsArr = Array.from(imagePaths);
        await Promise.all(pathsArr.map(async (imgPath, idx) => {
            try {
                // First request forces directory list refresh if forceRefresh is true
                const url = await resolveMediaSource(imgPath, forceRefresh && idx === 0);
                resolvedFirebaseImageCache[imgPath] = url || '';
                if (url) {
                    const preloadImg = new Image();
                    preloadImg.src = url;
                }
            } catch (e) {
                resolvedFirebaseImageCache[imgPath] = '';
            }
        }));

        const lightPaths = pathsArr.filter(p => /_light\./i.test(p));
        const lightResolvedCount = lightPaths.filter(p => !!resolvedFirebaseImageCache[p]).length;
        if (lightPaths.length > 0 && lightResolvedCount === 0) {
            console.warn('[FV Studio] 0 light button thumbnails matched in Firebase Storage. Requested examples:', lightPaths.slice(0, 4));
        }

        renderBuilderUI();
        syncActiveVideoVisibility(false);
        renderStageHUD();
    }
    window.refreshAllFirebaseStudioImages = () => refreshAllFirebaseStudioImages(true);

    // Self-healing logo loader: loads from public/images/ (images/... or /images/...) with Firebase Storage & crisp text fallbacks
    let resolvedBrandLogoUrl = '';
    let brandLogoLookupPromise = null;

    async function lookupFirebaseBrandLogo() {
        if (resolvedBrandLogoUrl) return resolvedBrandLogoUrl;
        if (brandLogoLookupPromise) return brandLogoLookupPromise;
        brandLogoLookupPromise = (async () => {
            const candidates = [
                'Studio/Images/fullvinyasa_logo_web_white.png',
                'Studio/Logos/fullvinyasa_logo_web_white.png',
                'Studio/Images/FULLVINYASA_LOGO_WHITE.png',
                'Studio/Images/logo_white.png'
            ];
            for (const path of candidates) {
                try {
                    const url = await resolveMediaSource(path, false);
                    if (url) {
                        resolvedBrandLogoUrl = url;
                        return url;
                    }
                } catch (e) { }
            }
            return '';
        })();
        return brandLogoLookupPromise;
    }

    window.handleStudioLogoError = async function (imgEl, slot) {
        if (!imgEl) return;
        const step = parseInt(imgEl.dataset.fallbackStep || '0', 10);
        const currSrc = imgEl.getAttribute('src') || '';
        const imgFilename = currSrc.split('/').pop() || 'fullvinyasa_logo_web_white.png';
        if (step === 0) {
            imgEl.dataset.fallbackStep = '1';
            imgEl.src = '/images/' + imgFilename;
            return;
        }
        if (step === 1) {
            imgEl.dataset.fallbackStep = '2';
            imgEl.src = 'images/' + imgFilename;
            return;
        }
        if (step === 2) {
            imgEl.dataset.fallbackStep = '3';
            const fbUrl = await lookupFirebaseBrandLogo();
            if (fbUrl) {
                imgEl.src = fbUrl;
                imgEl.style.display = '';
                return;
            }
        }
        imgEl.style.display = 'none';
        if (slot === 'topbar') {
            const fb = document.getElementById('topbarBrandTextFallback');
            if (fb) fb.style.display = 'inline';
        } else if (slot === 'backdrop') {
            const fb = document.getElementById('stageBackdropTextFallback');
            if (fb) fb.style.display = 'inline';
        }
    };

    function getTodayFamilyNumber() {
        const dayIdx = new Date().getDay(); // 0=Sun .. 6=Sat
        const map = { 1: 6, 2: 7, 3: 8, 4: 9, 5: 10, 6: 11, 0: 12 };
        return map[dayIdx] || 6;
    }

    async function loadPosesDatabase() {
        try {
            const saved = localStorage.getItem(STORAGE_OVERRIDE_KEY);
            if (saved) {
                posesData = JSON.parse(saved);
                // Migrate legacy SUN_A_3X cached overrides to SUN_A_2X (2 rounds = 16 breaths)
                if (posesData && posesData.warmup && posesData.warmup.SUN_A_3X) {
                    const updatedWarmup = {
                        SUN_A_2X: {
                            id: 'SUN_A_2X',
                            title: 'Sun Salutation A (2×)',
                            subtitle: 'Surya Namaskara A • 2 Rounds (8 Breaths × 2, 2 Held in Down Dog)',
                            category: 'warmup_fixed',
                            locked: true,
                            scene: 'FV',
                            flowStage: 'A',
                            sides: 1,
                            totalBreaths: 16,
                            totalBeats: 128,
                            notes: 'No extra breaths between rounds. Exhale to Samasthitih, next inhale arms straight back up.',
                            videoUrl: 'Studio/Video/Sun_A_2x.mp4',
                            audioUrl: 'Studio/Audio/Sun_A_2x_vo.mp3'
                        }
                    };
                    Object.keys(posesData.warmup).forEach(k => {
                        if (k !== 'SUN_A_3X') updatedWarmup[k] = posesData.warmup[k];
                    });
                    posesData.warmup = updatedWarmup;
                    savePosesDatabaseOverride();
                }
                // Ensure 4-breath INTRO block exists at the very start of warmup before SUN_A_2X
                if (posesData && posesData.warmup && !posesData.warmup.INTRO) {
                    const updatedWarmup = {
                        INTRO: {
                            id: 'INTRO',
                            title: 'Intro • Breath & Locks',
                            subtitle: 'Ujjayi Breath & Bandhas (Mula & Uddiyana) • 4 Full Breaths into Sun Salutation A',
                            category: 'warmup_fixed',
                            locked: true,
                            scene: 'FV',
                            flowStage: 'A',
                            sides: 1,
                            totalBreaths: 4,
                            totalBeats: 32,
                            notes: '4 Full Breaths (32 beats = 0:29 at 66 BPM). Ground your feet, connect with breath & locks, and step into Sun Salutation A.',
                            videoUrl: '',
                            audioUrl: 'Studio/Audio/INTRO_vo.mp3'
                        }
                    };
                    Object.keys(posesData.warmup).forEach(k => {
                        updatedWarmup[k] = posesData.warmup[k];
                    });
                    posesData.warmup = updatedWarmup;
                    savePosesDatabaseOverride();
                } else if (posesData && posesData.warmup && posesData.warmup.INTRO && posesData.warmup.INTRO.videoUrl === 'Studio/Video/INTRO.mp4') {
                    // Strip legacy non-existent INTRO.mp4 placeholder from cached localStorage overrides
                    posesData.warmup.INTRO.videoUrl = '';
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.warmup && !posesData.warmup.PREP_SITTING) {
                    posesData.warmup.PREP_SITTING = {
                        id: 'PREP_SITTING',
                        title: 'Seated Preparation',
                        subtitle: 'Transition & Preparation for Seated Postures • Samasthitih to Samasthitih',
                        category: 'warmup_fixed',
                        locked: true,
                        scene: 'FV',
                        flowStage: 'C',
                        sides: 1,
                        totalBreaths: 24,
                        totalBeats: 192,
                        notes: '24 Full Breaths (192 beats = 2:54 at 66 BPM). Comes right after Standing Balance before the daily seated poses.',
                        videoUrl: 'Studio/Video/PREP_SITTING.mp4',
                        audioUrl: 'Studio/Audio/PREP_SITTING_vo.mp3'
                    };
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['6B'] && posesData.poses['6B'].totalBreaths === 26) {
                    posesData.poses['6B'].totalBreaths = 22;
                    posesData.poses['6B'].totalBeats = 176;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['6C'] && posesData.poses['6C'].totalBreaths === 26) {
                    posesData.poses['6C'].totalBreaths = 30;
                    posesData.poses['6C'].totalBeats = 240;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['7B'] && posesData.poses['7B'].totalBreaths === 22) {
                    posesData.poses['7B'].totalBreaths = 18;
                    posesData.poses['7B'].totalBeats = 144;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['8A'] && posesData.poses['8A'].totalBreaths === 22) {
                    posesData.poses['8A'].totalBreaths = 14;
                    posesData.poses['8A'].totalBeats = 112;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['8B'] && posesData.poses['8B'].totalBreaths === 26) {
                    posesData.poses['8B'].totalBreaths = 18;
                    posesData.poses['8B'].totalBeats = 144;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['8C'] && posesData.poses['8C'].totalBreaths === 26) {
                    posesData.poses['8C'].totalBreaths = 10;
                    posesData.poses['8C'].totalBeats = 80;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['9A'] && posesData.poses['9A'].totalBreaths === 22) {
                    posesData.poses['9A'].totalBreaths = 26;
                    posesData.poses['9A'].totalBeats = 208;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['9B'] && posesData.poses['9B'].totalBreaths === 26) {
                    posesData.poses['9B'].totalBreaths = 22;
                    posesData.poses['9B'].totalBeats = 176;
                    savePosesDatabaseOverride();
                }
                ['10A', '10B', '10C', '11A', '11B'].forEach(pId => {
                    if (posesData && posesData.poses && posesData.poses[pId] && posesData.poses[pId].totalBreaths !== 26) {
                        posesData.poses[pId].totalBreaths = 26;
                        posesData.poses[pId].totalBeats = 208;
                        savePosesDatabaseOverride();
                    }
                });
                if (posesData && posesData.poses && posesData.poses['11C'] && posesData.poses['11C'].totalBreaths !== 18) {
                    posesData.poses['11C'].totalBreaths = 18;
                    posesData.poses['11C'].totalBeats = 144;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['12A'] && posesData.poses['12A'].totalBreaths !== 22) {
                    posesData.poses['12A'].totalBreaths = 22;
                    posesData.poses['12A'].totalBeats = 176;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['12B'] && posesData.poses['12B'].totalBreaths !== 14) {
                    posesData.poses['12B'].totalBreaths = 14;
                    posesData.poses['12B'].totalBeats = 112;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.poses && posesData.poses['12C'] && posesData.poses['12C'].totalBreaths !== 16) {
                    posesData.poses['12C'].totalBreaths = 16;
                    posesData.poses['12C'].totalBeats = 128;
                    savePosesDatabaseOverride();
                }
                if (posesData && posesData.warmup && !posesData.warmup.WHEEL_POSE) {
                    posesData.warmup.WHEEL_POSE = {
                        id: 'WHEEL_POSE',
                        title: 'Wheel Pose & Forward Fold',
                        subtitle: 'Urdhva Dhanurasana (2×) → Paschimottanasana Entry into Nullvinyasa',
                        category: 'closing_fixed',
                        locked: true,
                        scene: 'FV',
                        flowStage: 'H',
                        sides: 1,
                        totalBreaths: 24,
                        totalBeats: 192,
                        notes: '24 Full Breaths (192 beats = 2:54 at 66 BPM). Comes after all seated poses (6ABC-12ABC) and transitions directly into Nullvinyasa Forward Fold.',
                        videoUrl: 'Studio/Video/WHEEL_POSE.mp4',
                        audioUrl: 'Studio/Audio/WHEEL_POSE_vo.mp3'
                    };
                    savePosesDatabaseOverride();
                }
                // Migrate Nullvinyasa pool to the new 16-pose pool with 8-breath factory settings + side & pose transitions
                if (posesData && (!posesData.nullvinyasa_pool || !posesData.nullvinyasa_pool.NV_SIDE_DRAGONFLY || !posesData.nullvinyasa_pool.NV_HEART_OPENING)) {
                    const freshRes = await fetch('poses.json');
                    const freshJson = await freshRes.json();
                    posesData.nullvinyasa_pool = freshJson.nullvinyasa_pool;
                    posesData.families = freshJson.families;
                    savePosesDatabaseOverride();
                }
                // Migrate 6A-12C Sanskrit/functional asana metadata and counter-balanced defaultNV recommendations
                const wedDefaultNV = posesData && posesData.families && posesData.families['8'] && posesData.families['8'].defaultNV;
                const wedHeartNotLast = Array.isArray(wedDefaultNV) && wedDefaultNV.includes('NV_HEART_OPENING') && wedDefaultNV[wedDefaultNV.length - 1] !== 'NV_HEART_OPENING';
                if (posesData && posesData.poses && (!posesData.poses['6A'] || !posesData.poses['6A'].asana || wedHeartNotLast || (posesData.families && posesData.families['11'] && Array.isArray(posesData.families['11'].defaultNV) && posesData.families['11'].defaultNV.includes('NV_SWAN')))) {
                    const freshRes = await fetch('poses.json');
                    const freshJson = await freshRes.json();
                    if (freshJson && freshJson.poses) {
                        Object.keys(freshJson.poses).forEach(pId => {
                            if (posesData.poses[pId]) {
                                posesData.poses[pId].asana = freshJson.poses[pId].asana;
                                posesData.poses[pId].subtitle = freshJson.poses[pId].subtitle;
                                posesData.poses[pId].notes = freshJson.poses[pId].notes;
                            } else {
                                posesData.poses[pId] = freshJson.poses[pId];
                            }
                        });
                    }
                    if (freshJson && freshJson.families) {
                        posesData.families = freshJson.families;
                    }
                    if (freshJson && freshJson.nullvinyasa_pool && freshJson.nullvinyasa_pool.NV_HEART_OPENING && posesData.nullvinyasa_pool && posesData.nullvinyasa_pool.NV_HEART_OPENING) {
                        posesData.nullvinyasa_pool.NV_HEART_OPENING.target = freshJson.nullvinyasa_pool.NV_HEART_OPENING.target;
                    }
                    savePosesDatabaseOverride();
                }
                // Migrate Nullvinyasa studio photos (Studio/Images/*.jpg), 2-breath pose transitions, and hiddenFromUI flags
                const catObj = posesData && posesData.nullvinyasa_pool && posesData.nullvinyasa_pool.NV_CATERPILLAR;
                const bananaHidden = posesData && posesData.nullvinyasa_pool && posesData.nullvinyasa_pool.NV_BANANA && posesData.nullvinyasa_pool.NV_BANANA.hiddenFromUI;
                if (posesData && (!catObj || catObj.imageUrl !== 'Studio/Images/CATERPILLAR.jpg' || catObj.poseTransitionBreaths !== 2 || !bananaHidden)) {
                    const freshRes = await fetch('poses.json?v=20261120_16', { cache: 'no-cache' });
                    const freshJson = await freshRes.json();
                    if (freshJson && freshJson.nullvinyasa_pool) {
                        Object.keys(freshJson.nullvinyasa_pool).forEach(nvId => {
                            const prevB = posesData.nullvinyasa_pool && posesData.nullvinyasa_pool[nvId] && posesData.nullvinyasa_pool[nvId].breathsPerSide;
                            posesData.nullvinyasa_pool[nvId] = {
                                ...freshJson.nullvinyasa_pool[nvId],
                                breathsPerSide: prevB || freshJson.nullvinyasa_pool[nvId].breathsPerSide || 8,
                                poseTransitionBreaths: 2
                            };
                        });
                    }
                    if (freshJson && freshJson.families) {
                        posesData.families = freshJson.families;
                    }
                    if (freshJson && freshJson.relaxation) {
                        posesData.relaxation = freshJson.relaxation;
                    }
                    savePosesDatabaseOverride();
                }
                // Migrate Saddle Pose (NV_SADDLE) to unified Full + One-Side-at-a-Time 12B default (5B + 2B Switch + 5B)
                const saddleObj = posesData && posesData.nullvinyasa_pool && posesData.nullvinyasa_pool.NV_SADDLE;
                if (saddleObj && !saddleObj.halfSaddleSupported) {
                    saddleObj.halfSaddleSupported = true;
                    saddleObj.factoryBreathsPerSide = 12;
                    if (!saddleObj.breathsPerSide || saddleObj.breathsPerSide === 8) {
                        saddleObj.breathsPerSide = 12;
                    }
                    saddleObj.target = 'Deep Hip Flexors, Quads & Sacrum • Full Pose or One Side at a Time if Needed';
                    savePosesDatabaseOverride();
                }
                // Migrate NV pool order (Gravity Descent), Mon-Sun defaultNV, unhidden Reclined Twist, Hindu Squat, Yin Bridge, *_light thumbnails & strip legacy localImageUrl
                const NV_SCHEMA_VERSION = 2026112016;
                const needsNVMigration = !posesData
                    || !posesData.nullvinyasa_pool
                    || posesData._nvSchemaVersion !== NV_SCHEMA_VERSION
                    || !posesData.nullvinyasa_pool.NV_YIN_BRIDGE
                    || !posesData.nullvinyasa_pool.NV_HINDU_SQUAT
                    || !!posesData.nullvinyasa_pool.NV_WINGED_DRAGON
                    || !!(posesData.nullvinyasa_pool.NV_RECLINED_TWIST && posesData.nullvinyasa_pool.NV_RECLINED_TWIST.hiddenFromUI)
                    || !!(posesData.nullvinyasa_pool.NV_CATERPILLAR && posesData.nullvinyasa_pool.NV_CATERPILLAR.localImageUrl)
                    || typeof posesData.nullvinyasa_pool.NV_CATERPILLAR?.sortOrder !== 'number';
                if (posesData && posesData.nullvinyasa_pool && needsNVMigration) {
                    const freshRes = await fetch('poses.json?v=20261120_16', { cache: 'no-cache' });
                    const freshJson = await freshRes.json();
                    if (freshJson && freshJson.nullvinyasa_pool) {
                        const mergedPool = {};
                        Object.keys(freshJson.nullvinyasa_pool).forEach(nvId => {
                            const freshItem = freshJson.nullvinyasa_pool[nvId];
                            const existing = posesData.nullvinyasa_pool[nvId];
                            if (existing) {
                                const merged = {
                                    ...freshItem,
                                    ...existing,
                                    sortOrder: freshItem.sortOrder,
                                    thumbImageUrl: freshItem.thumbImageUrl || getLightVariantPath(existing.imageUrl || freshItem.imageUrl),
                                    imageDefaultSide: freshItem.imageDefaultSide || existing.imageDefaultSide
                                };
                                delete merged.localImageUrl;
                                // Sync visibility flag from fresh schema (e.g., unhiding NV_RECLINED_TWIST)
                                if (freshItem.hiddenFromUI) {
                                    merged.hiddenFromUI = true;
                                } else {
                                    delete merged.hiddenFromUI;
                                }
                                mergedPool[nvId] = merged;
                            } else {
                                mergedPool[nvId] = freshItem;
                            }
                        });
                        posesData.nullvinyasa_pool = mergedPool;
                    }
                    if (posesData.relaxation && posesData.relaxation.SAVASANA) {
                        delete posesData.relaxation.SAVASANA.localImageUrl;
                    }
                    if (freshJson && freshJson.families && posesData.families) {
                        Object.keys(freshJson.families).forEach(famKey => {
                            if (posesData.families[famKey]) {
                                posesData.families[famKey].defaultNV = [...freshJson.families[famKey].defaultNV];
                                posesData.families[famKey].nvStrategy = freshJson.families[famKey].nvStrategy;
                            } else {
                                posesData.families[famKey] = freshJson.families[famKey];
                            }
                        });
                    }
                    posesData._nvSchemaVersion = NV_SCHEMA_VERSION;
                    savePosesDatabaseOverride();
                }
                // Auto-sync poses.json updates whenever posesRevision or storageBase changes (no studio.js edit required in future)
                try {
                    const freshRes = await fetch('poses.json', { cache: 'no-cache' });
                    if (freshRes && freshRes.ok) {
                        const freshJson = await freshRes.json();
                        const targetBucket = freshJson && freshJson.storageBase && freshJson.storageBase.bucket;
                        const needsBucketSync = !!(targetBucket && (!posesData.storageBase || posesData.storageBase.bucket !== targetBucket));
                        const freshRev = (freshJson && freshJson.posesRevision) || '';
                        const needsRevisionSync = !!(freshRev && posesData.posesRevision !== freshRev);
                        const needsLegacyFix = !(posesData.warmup && posesData.warmup.STANDING_BALANCE && Array.isArray(posesData.warmup.STANDING_BALANCE.asanaHolds))
                            || !(posesData.poses && posesData.poses['6A'] && Array.isArray(posesData.poses['6A'].asanaHolds))
                            || !(posesData.poses && posesData.poses['11A'] && Array.isArray(posesData.poses['11A'].asanaHolds))
                            || (posesData.poses && posesData.poses['9C'] && posesData.poses['9C'].totalBreaths === 26)
                            || (posesData.warmup && posesData.warmup.INTRO && posesData.warmup.INTRO.totalBreaths === 6);

                        if (needsBucketSync || needsRevisionSync || needsLegacyFix) {
                            if (needsBucketSync) {
                                posesData.storageBase = freshJson.storageBase;
                                if (window.LooperBridge && typeof window.LooperBridge.clearStorageCache === 'function') {
                                    window.LooperBridge.clearStorageCache();
                                }
                            }
                            if (freshJson && freshJson.warmup && posesData.warmup) {
                                Object.keys(freshJson.warmup).forEach(k => {
                                    if (!posesData.warmup[k]) return;
                                    if (Array.isArray(freshJson.warmup[k].asanaHolds)) {
                                        posesData.warmup[k].asanaHolds = freshJson.warmup[k].asanaHolds;
                                    }
                                    if (freshJson.warmup[k].breathCues && typeof freshJson.warmup[k].breathCues === 'object') {
                                        posesData.warmup[k].breathCues = {
                                            ...freshJson.warmup[k].breathCues,
                                            ...(posesData.warmup[k].breathCues || {})
                                        };
                                    }
                                });
                                if (freshJson.warmup.INTRO && posesData.warmup.INTRO && posesData.warmup.INTRO.totalBreaths === 6) {
                                    posesData.warmup.INTRO.totalBreaths = freshJson.warmup.INTRO.totalBreaths;
                                    posesData.warmup.INTRO.totalBeats = freshJson.warmup.INTRO.totalBeats;
                                    posesData.warmup.INTRO.subtitle = freshJson.warmup.INTRO.subtitle;
                                    posesData.warmup.INTRO.notes = freshJson.warmup.INTRO.notes;
                                }
                            }
                            if (freshJson && freshJson.poses && posesData.poses) {
                                Object.keys(freshJson.poses).forEach(k => {
                                    if (!posesData.poses[k]) return;
                                    if (Array.isArray(freshJson.poses[k].asanaHolds)) {
                                        posesData.poses[k].asanaHolds = freshJson.poses[k].asanaHolds;
                                    }
                                    if (freshJson.poses[k].breathCues && typeof freshJson.poses[k].breathCues === 'object') {
                                        posesData.poses[k].breathCues = {
                                            ...freshJson.poses[k].breathCues,
                                            ...(posesData.poses[k].breathCues || {})
                                        };
                                    }
                                });
                                if (freshJson.poses['9C'] && posesData.poses['9C'] && posesData.poses['9C'].totalBreaths === 26) {
                                    posesData.poses['9C'].totalBreaths = freshJson.poses['9C'].totalBreaths;
                                    posesData.poses['9C'].totalBeats = freshJson.poses['9C'].totalBeats;
                                }
                            }
                            if (freshRev) posesData.posesRevision = freshRev;
                            savePosesDatabaseOverride();
                        }
                    }
                } catch (syncErr) { }
            }
        } catch (e) { }

        if (!posesData) {
            const res = await fetch('poses.json', { cache: 'no-cache' });
            posesData = await res.json();
        }

        const fam = posesData.families[selectedDayFamily] || posesData.families['6'];
        // Pre-select today's theme poses and day-based Standing Balance default (Tue/Wed/Sun ON, others OFF)
        includeStandingBalance = getDefaultStandingBalanceForFamily(selectedDayFamily);
        syncStandingBalanceToggleUI();
        selectedSeatedPoseIds = new Set((fam && Array.isArray(fam.poses)) ? fam.poses : []);
        if (fam && Array.isArray(fam.defaultNV)) {
            selectedNVPoseIds = fam.defaultNV.filter(id => posesData.nullvinyasa_pool[id] && !posesData.nullvinyasa_pool[id].hiddenFromUI);
        } else {
            selectedNVPoseIds = ['NV_CATERPILLAR', 'NV_SHOELACE', 'NV_SADDLE', 'NV_HEART_OPENING'];
        }
        if (posesData.relaxation && posesData.relaxation.SAVASANA) {
            savasanaMinutes = posesData.relaxation.SAVASANA.defaultMinutes || 3;
            savasanaFadeSeconds = posesData.relaxation.SAVASANA.fadeOutSeconds || 45;
        }
    }

    function savePosesDatabaseOverride() {
        try {
            localStorage.setItem(STORAGE_OVERRIDE_KEY, JSON.stringify(posesData));
        } catch (e) { }
    }

    // Families where Tier C requires at least A or B first (Family 11 Butterfly 11C is standalone)
    const FAMILIES_C_REQUIRES_AB = new Set([6, 7, 8, 9, 10, 12]);

    function doesPoseRequireABPrep(pose) {
        if (!pose) return false;
        return String(pose.tier || '').toUpperCase() === 'C' && FAMILIES_C_REQUIRES_AB.has(Number(pose.family));
    }

    function hasABPrepSelected(familyNum) {
        const famKey = String(familyNum);
        return selectedSeatedPoseIds.has(`${famKey}A`) || selectedSeatedPoseIds.has(`${famKey}B`);
    }

    const DEFAULT_POSE_SUB_LABEL = 'Tap any pose on/off · C needs A or B (except 11C)';

    function showPoseLineageHint(message, nudgeIds = []) {
        const el = document.getElementById('poseSectionSubLabel');
        if ((!nudgeIds || nudgeIds.length === 0) && nudgedPrepTimer) {
            clearTimeout(nudgedPrepTimer);
            nudgedPrepTimer = null;
        }
        nudgedPrepPoseIds = new Set(nudgeIds);
        if (el) {
            if (message) {
                el.textContent = message;
                el.classList.add('is-hint');
            } else {
                el.textContent = DEFAULT_POSE_SUB_LABEL;
                el.classList.remove('is-hint');
            }
        }
    }

    window.clearAllSeatedPoses = function () {
        selectedSeatedPoseIds.clear();
        showPoseLineageHint('');
        rebuildPlaylist(true);
        renderBuilderUI();
    };

    // Unified seated pose toggle:
    // - Any pose (including today's theme) can be checked or unchecked freely (0 seated poses allowed)
    // - A and B are equal peers (pick either or both)
    // - C in families 6, 7, 8, 9, 10, 12 requires A or B first (shows short hint + pulses A & B instead of auto-adding)
    function toggleSeatedPoseWithLineage(poseId) {
        if (!posesData || !posesData.poses[poseId]) return;
        const pose = posesData.poses[poseId];
        const famNum = Number(pose.family);
        const famStr = String(famNum);

        if (selectedSeatedPoseIds.has(poseId)) {
            selectedSeatedPoseIds.delete(poseId);
            // If removing the last remaining A/B prep pose in a gated family, also uncheck its C pose
            const cId = `${famStr}C`;
            if (FAMILIES_C_REQUIRES_AB.has(famNum) && selectedSeatedPoseIds.has(cId) && !hasABPrepSelected(famNum)) {
                selectedSeatedPoseIds.delete(cId);
                showPoseLineageHint(`${cId} removed — needs ${famStr}A or ${famStr}B.`);
            } else {
                showPoseLineageHint('');
            }
        } else {
            if (doesPoseRequireABPrep(pose) && !hasABPrepSelected(famNum)) {
                showPoseLineageHint(`Select ${famStr}A or ${famStr}B first to unlock ${pose.id}.`, [`${famStr}A`, `${famStr}B`]);
                if (nudgedPrepTimer) {
                    clearTimeout(nudgedPrepTimer);
                    nudgedPrepTimer = null;
                }
                renderBuilderUI();
                nudgedPrepTimer = setTimeout(() => {
                    nudgedPrepPoseIds.clear();
                    nudgedPrepTimer = null;
                }, 2950);
                return;
            }
            selectedSeatedPoseIds.add(poseId);
            showPoseLineageHint('');
        }

        rebuildPlaylist(true);
        renderBuilderUI();
    }

    // Orders active seated poses in strict numerical lineage order (6 -> 7 -> 8 -> 9 -> 10 -> 11 -> 12, and A -> B -> C within each family)
    function orderSeatedPosesByStructure(poseIdsIterable) {
        const uniqueIds = Array.from(new Set(Array.from(poseIdsIterable || [])));
        return uniqueIds
            .map(id => posesData.poses[id])
            .filter(Boolean)
            .sort((a, b) => {
                if (Number(a.family) !== Number(b.family)) {
                    return Number(a.family) - Number(b.family);
                }
                return a.tier.localeCompare(b.tier);
            });
    }

    function rebuildPlaylist(preserveCurrentBlock = false) {
        if (!posesData) return;
        const prevBlockId = (preserveCurrentBlock && playlist[currentBlockIndex]) ? playlist[currentBlockIndex].id : null;
        const list = [];

        // 0. Fixed Opening Intro: Breath & Locks (INTRO) = 4 Full Breaths (32 Beats = 0:29 at 66 BPM)
        const introBlock = posesData.warmup.INTRO;
        if (introBlock) {
            const breaths = parseInt(introBlock.totalBreaths, 10) || 4;
            list.push({
                ...introBlock,
                blockType: 'active_video',
                scene: 'FV',
                flowStage: 'A',
                totalBreaths: breaths,
                beatsPerBreath: 8,
                totalBeats: breaths * 8
            });
        }

        // 1. Fixed Warmup: Sun Salutation A (2x) = 16 Full Breaths (128 Beats)
        const sunA = posesData.warmup.SUN_A_2X || posesData.warmup.SUN_A_3X;
        if (sunA) {
            const breaths = parseInt(sunA.totalBreaths, 10) || 16;
            list.push({
                ...sunA,
                blockType: 'active_video',
                scene: 'FV',
                flowStage: 'A',
                totalBreaths: breaths,
                beatsPerBreath: 8,
                totalBeats: breaths * 8
            });
        }

        // 2. Fixed Warmup: Sun Salutation B (2x) = 36 Full Breaths (288 Beats: 16B + 20B)
        const sunB = posesData.warmup.SUN_B_2X;
        if (sunB) {
            const breaths = parseInt(sunB.totalBreaths, 10) || 36;
            list.push({
                ...sunB,
                blockType: 'active_video',
                scene: 'FV',
                flowStage: 'B',
                totalBreaths: breaths,
                beatsPerBreath: 8,
                totalBeats: breaths * 8
            });
        }

        // 3. Optional Standing Balance = 50 Full Breaths (400 Beats)
        const standing = posesData.warmup.STANDING_BALANCE;
        if (includeStandingBalance && standing) {
            const breaths = parseInt(standing.totalBreaths, 10) || 50;
            list.push({
                ...standing,
                blockType: 'active_video',
                scene: 'FV',
                flowStage: 'C',
                totalBreaths: breaths,
                beatsPerBreath: 8,
                totalBeats: breaths * 8
            });
        }

        // 4. Fixed Seated Preparation (PREP_SITTING) = 24 Full Breaths (192 Beats = 2:54 at 66 BPM)
        const prepSitting = posesData.warmup.PREP_SITTING;
        if (prepSitting) {
            const breaths = parseInt(prepSitting.totalBreaths, 10) || 24;
            list.push({
                ...prepSitting,
                blockType: 'active_video',
                scene: 'FV',
                flowStage: 'C',
                totalBreaths: breaths,
                beatsPerBreath: 8,
                totalBeats: breaths * 8
            });
        }

        // 5. Active Seated Poses (0 or more; ordered 6 -> 12, A -> B -> C)
        const orderedSeated = orderSeatedPosesByStructure(selectedSeatedPoseIds);

        const stageCycle = ['D', 'E', 'F', 'G', 'H'];
        orderedSeated.forEach((pose, idx) => {
            const breaths = parseInt(pose.totalBreaths, 10) || 26;
            list.push({
                ...pose,
                blockType: 'active_video',
                scene: 'FV',
                flowStage: pose.flowStage || stageCycle[idx % stageCycle.length],
                totalBreaths: breaths,
                beatsPerBreath: 8,
                totalBeats: breaths * 8
            });
        });

        // 6. Fixed Closing Active Block: Wheel Pose & Forward Fold (WHEEL_POSE) = 24 Full Breaths (192 Beats = 2:54 at 66 BPM)
        const wheelPose = posesData.warmup.WHEEL_POSE;
        if (wheelPose) {
            const breaths = parseInt(wheelPose.totalBreaths, 10) || 24;
            list.push({
                ...wheelPose,
                blockType: 'active_video',
                scene: 'FV',
                flowStage: wheelPose.flowStage || 'H',
                totalBreaths: breaths,
                beatsPerBreath: 8,
                totalBeats: breaths * 8
            });
        }

        // 7. Nullvinyasa (NV) Pose Pool (16-Beat Double-Length Breaths, Zero Video, Zero Voiceover, 2 Breaths Between Poses)
        selectedNVPoseIds.forEach(nvId => {
            const nv = posesData.nullvinyasa_pool[nvId];
            if (!nv) return;
            const sides = parseInt(nv.sides, 10) === 2 ? 2 : 1;
            const breathsPerSide = parseInt(nv.breathsPerSide, 10) || 8;
            const transitionBreaths = sides === 2 ? (parseInt(nv.transitionBreaths, 10) ?? 1) : 0;
            const poseTransitionBreaths = parseInt(nv.poseTransitionBreaths, 10) ?? 2;
            const totalBreaths = sides === 2
                ? (breathsPerSide * 2 + transitionBreaths + poseTransitionBreaths)
                : (breathsPerSide + poseTransitionBreaths);

            list.push({
                ...nv,
                blockType: 'nv_still',
                scene: (nv.scene === 'RELAX' || nvId === 'NV_HEART_OPENING') ? 'RELAX' : 'NV',
                flowStage: 'H',
                sides,
                breathsPerSide,
                transitionBreaths,
                poseTransitionBreaths,
                totalBreaths,
                beatsPerBreath: 16,
                totalBeats: totalBreaths * 16
            });
        });

        // 6. Relaxation (SAVASANA / RELAX Scene)
        const bpm = (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const beatSec = 60 / bpm;
        const totalRelaxSec = Math.round((savasanaMinutes * 60) + savasanaFadeSeconds);
        const relaxBeats = Math.max(16, Math.round(totalRelaxSec / beatSec));
        const relaxBreaths = Math.max(1, Math.round(relaxBeats / 16));

        const savasanaObj = (posesData.relaxation && posesData.relaxation.SAVASANA) || {};
        const savasanaImageUrl = savasanaObj.imageUrl || 'Studio/Images/SAVASANA.jpg';

        list.push({
            id: 'SAVASANA',
            title: 'Savasana • Integration & Stillness',
            subtitle: `${savasanaMinutes}:00 Stillness + ${savasanaFadeSeconds}s Gentle Slow Fade-Out`,
            blockType: 'relax',
            scene: 'RELAX',
            flowStage: 'A',
            totalBreaths: relaxBreaths,
            beatsPerBreath: 16,
            totalBeats: relaxBeats,
            totalRelaxSec,
            stillnessSec: savasanaMinutes * 60,
            fadeSec: savasanaFadeSeconds,
            imageUrl: savasanaImageUrl
        });

        playlist = list;

        if (prevBlockId) {
            const foundIdx = playlist.findIndex(b => b.id === prevBlockId);
            currentBlockIndex = foundIdx >= 0 ? foundIdx : 0;
        } else {
            currentBlockIndex = Math.min(currentBlockIndex, Math.max(0, playlist.length - 1));
        }

        renderPlaylistUI();
        updateHeaderSummaryMetrics();
        if (!isSessionActive) {
            prepareBlockMedia(currentBlockIndex, true);
            renderStageHUD();
        } else {
            renderStageHUD();
        }
    }

    function formatMinutesSeconds(totalSec) {
        const s = Math.max(0, Math.round(totalSec || 0));
        const mins = Math.floor(s / 60);
        const secs = s % 60;
        return `${mins}:${String(secs).padStart(2, '0')}`;
    }

    function getTotalPlaylistBeats() {
        return playlist.reduce((acc, b) => acc + (b.totalBeats || 0), 0);
    }

    function updateHeaderSummaryMetrics() {
        const bpm = (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const beatSec = 60 / bpm;
        const totalBeats = getTotalPlaylistBeats();
        const totalSec = totalBeats * beatSec;

        const fam = posesData && posesData.families[selectedDayFamily];
        const famLabelEl = document.getElementById('contextDayThemeLabel');
        if (famLabelEl && fam) {
            famLabelEl.textContent = `${fam.dayName} (${fam.code} • ${fam.name})`;
        }

        const durEl = document.getElementById('contextTotalDuration');
        if (durEl) {
            durEl.textContent = `${Math.round(totalSec / 60)} min (${formatMinutesSeconds(totalSec)})`;
        }

        const bpmEl = document.getElementById('contextBpmReadout');
        if (bpmEl) {
            bpmEl.textContent = `${bpm} BPM`;
        }
    }

    // --- DUAL PRE-FETCHED VIDEO & VOICEOVER ENGINE ---
    async function resolveMediaSource(relPath, forceRefresh = false) {
        if (!relPath) return '';
        if (localBlobMap[relPath]) return localBlobMap[relPath];
        const lowerName = relPath.split('/').pop().toLowerCase();
        for (const k of Object.keys(localBlobMap)) {
            if (k.toLowerCase().endsWith(lowerName)) return localBlobMap[k];
        }
        if (window.LooperBridge && typeof window.LooperBridge.resolveStorageUrl === 'function') {
            return await window.LooperBridge.resolveStorageUrl(relPath, forceRefresh);
        }
        return relPath;
    }

    async function loadBlockIntoSlot(blockIndex, slotNum, autoPlayIfActive = false) {
        const block = playlist[blockIndex];
        const videoEl = document.getElementById(`studioVideoSlot_${slotNum}`);
        const audioEl = document.getElementById(`studioAudioSlot_${slotNum}`);
        if (!videoEl || !audioEl) return;

        if (!block || block.blockType !== 'active_video') {
            videoEl.pause();
            videoEl.removeAttribute('src');
            videoEl.classList.remove('active', 'fading-to-black');
            videoEl.dataset.blockId = '';
            videoEl.dataset.hasVideo = '0';
            try { videoEl.load(); } catch (e) { }
            audioEl.pause();
            audioEl.removeAttribute('src');
            audioEl.dataset.blockId = '';

            // Pre-resolve Firebase Storage image for Nullvinyasa or Relaxation block
            if (block && (block.blockType === 'nv_still' || block.blockType === 'relax') && block.imageUrl && !getBlockStudioPhotoSrc(block)) {
                resolveMediaSource(block.imageUrl, false).then(url => {
                    resolvedFirebaseImageCache[block.imageUrl] = url || '';
                    syncActiveVideoVisibility(false);
                    renderStageHUD();
                }).catch(() => { });
            }

            if (slotNum === activeMediaSlot) {
                syncActiveVideoVisibility(false);
            }
            return;
        }

        const bpm = (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const rate = bpm / 66;

        if (videoEl.dataset.blockId !== block.id) {
            videoEl.dataset.blockId = block.id;
            videoEl.dataset.hasVideo = '0';
            videoEl.dataset.retried = '0';
            const hasConfiguredVideo = typeof block.videoUrl === 'string' && block.videoUrl.trim().length > 0;
            const vUrl = hasConfiguredVideo ? await resolveMediaSource(block.videoUrl, false) : '';
            if (vUrl && videoEl.dataset.blockId === block.id) {
                const markVideoReady = () => {
                    if (videoEl.dataset.hasVideo !== '1') {
                        videoEl.dataset.hasVideo = '1';
                        if (slotNum === activeMediaSlot) {
                            syncActiveVideoVisibility();
                            if (isSessionActive && videoEl.paused) {
                                const p = videoEl.play();
                                if (p && typeof p.catch === 'function') p.catch(() => { });
                            }
                        }
                    }
                };
                videoEl.onloadedmetadata = markVideoReady;
                videoEl.onloadeddata = markVideoReady;
                videoEl.oncanplay = markVideoReady;
                videoEl.onerror = async () => {
                    if (videoEl.dataset.retried !== '1' && videoEl.dataset.blockId === block.id) {
                        videoEl.dataset.retried = '1';
                        const freshUrl = await resolveMediaSource(block.videoUrl, true);
                        if (freshUrl && freshUrl !== vUrl && videoEl.dataset.blockId === block.id) {
                            videoEl.src = freshUrl;
                            try { videoEl.load(); } catch (e) { }
                            return;
                        }
                    }
                    videoEl.dataset.hasVideo = '0';
                    if (slotNum === activeMediaSlot) {
                        syncActiveVideoVisibility();
                    }
                };
                videoEl.muted = true;
                videoEl.playsInline = true;
                videoEl.preload = 'auto';
                videoEl.src = vUrl;
                videoEl.playbackRate = rate;
                try { videoEl.load(); } catch (e) { }
            } else {
                videoEl.pause();
                videoEl.removeAttribute('src');
                videoEl.classList.remove('active', 'fading-to-black');
                try { videoEl.load(); } catch (e) { }
                if (slotNum === activeMediaSlot) {
                    syncActiveVideoVisibility();
                }
            }
        }

        if (audioEl.dataset.blockId !== block.id) {
            audioEl.dataset.blockId = block.id;
            const aUrl = await resolveMediaSource(block.audioUrl);
            if (aUrl && audioEl.dataset.blockId === block.id) {
                audioEl.preload = 'auto';
                audioEl.src = aUrl;
                audioEl.volume = audioEl.dataset.routedToBus === '1'
                    ? 1.0
                    : (window.LooperBridge ? window.LooperBridge.getInstructionVolume() : 0.85);
                audioEl.onerror = () => { };
                try { audioEl.load(); } catch (e) { }
                if (isSessionActive && slotNum === activeMediaSlot && audioEl.paused) {
                    if (window.LooperBridge && typeof window.LooperBridge.playInstructionAudio === 'function') {
                        audioEl.volume = 1.0;
                        audioEl.dataset.routedToBus = '1';
                        try {
                            window.LooperBridge.playInstructionAudio(audioEl);
                        } catch (e) {
                            const p = audioEl.play();
                            if (p && typeof p.catch === 'function') p.catch(() => { });
                        }
                    } else {
                        const p = audioEl.play();
                        if (p && typeof p.catch === 'function') p.catch(() => { });
                    }
                }
            } else {
                audioEl.removeAttribute('src');
            }
        }

        if (autoPlayIfActive && slotNum === activeMediaSlot && isSessionActive) {
            triggerActiveSlotMediaPlayback();
        }
    }

    function syncActiveVideoVisibility(animateFadeIn = false) {
        const block = playlist[currentBlockIndex];
        const v0 = document.getElementById('studioVideoSlot_0');
        const v1 = document.getElementById('studioVideoSlot_1');
        const nvImg = document.getElementById('studioNVImage');
        const canvasOverlay = document.getElementById('playerVisualCanvas');

        const activeVid = activeMediaSlot === 0 ? v0 : v1;
        const inactiveVid = activeMediaSlot === 0 ? v1 : v0;

        if (inactiveVid) {
            inactiveVid.classList.remove('active', 'fading-to-black');
        }

        const isVideoReady = block && block.blockType === 'active_video' && activeVid && activeVid.dataset.hasVideo === '1';
        if (activeVid) {
            const remBeats = block ? (block.totalBeats - beatInCurrentBlock) : 99;
            const isFadingForQueuedJump = (queuedJumpBlockIndex !== null && currentLoopBeat >= 14);
            activeVid.classList.toggle('fading-to-black', !!(isVideoReady && isSessionActive && (remBeats <= 2 || isFadingForQueuedJump)));

            if (isVideoReady) {
                if (animateFadeIn) {
                    activeVid.classList.remove('active');
                    void activeVid.offsetWidth; // Force reflow so GPU transitions opacity 0 -> 1 cleanly from black
                }
                activeVid.classList.add('active');
            } else {
                activeVid.classList.remove('active', 'fading-to-black');
            }
        }
        const studioPhotoSrc = getBlockStudioPhotoSrc(block);
        const hasStudioPhoto = !!studioPhotoSrc;

        if (canvasOverlay) {
            canvasOverlay.classList.toggle('has-live-video', !!(isVideoReady || hasStudioPhoto));
        }

        const brandBackdrop = document.getElementById('stageBrandBackdrop');
        const cornerWatermark = document.getElementById('stageCornerWatermark');
        const showBrandBackdrop = !isVideoReady && !hasStudioPhoto && (!block || (block.blockType !== 'nv_still' && block.blockType !== 'relax'));
        if (brandBackdrop) {
            brandBackdrop.classList.toggle('active', showBrandBackdrop);
        }
        if (cornerWatermark) {
            cornerWatermark.classList.toggle('is-hidden', showBrandBackdrop);
        }

        if (nvImg) {
            if (hasStudioPhoto) {
                if (nvImg.getAttribute('src') !== studioPhotoSrc) {
                    nvImg.src = studioPhotoSrc;
                }
                nvImg.classList.add('active');
            } else {
                nvImg.classList.remove('active', 'side-left', 'is-transition');
            }
        }
    }

    let lastVideoHardSeekAtMs = 0;

    function syncActiveVideoToMasterClock(currentBeatIdx) {
        if (!isSessionActive) return;
        const block = playlist[currentBlockIndex];
        if (!block || block.blockType !== 'active_video') return;

        const activeVid = document.getElementById(`studioVideoSlot_${activeMediaSlot}`);
        if (!activeVid || !activeVid.src || activeVid.dataset.hasVideo !== '1') return;

        // 1. Dip-to-Black Fade Out during the final 2 beats (~1.82s at 66 BPM) of the outgoing video or queued loop-seam jump
        const remBeats = block.totalBeats - currentBeatIdx;
        const isFadingForQueuedJump = (queuedJumpBlockIndex !== null && currentLoopBeat >= 14);
        activeVid.classList.toggle('fading-to-black', remBeats <= 2 || isFadingForQueuedJump);

        // 2. If browser suspended video playback while user was in another tab, resume it
        if (activeVid.paused) {
            const p = activeVid.play();
            if (p && typeof p.catch === 'function') p.catch(() => { });
        }

        // 3. Smooth playbackRate nudging to lock muted video frames to the authoritative 66 BPM Looper clock
        //    without flushing the hardware video decoder (avoids kSeek freeze loops during live streaming).
        const bpm = (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const baseRate = bpm / 66;
        // Videos are mastered at 66 BPM: each beat is always (60 / 66)s of video timeline regardless of nudged playbackRate
        const expectedVideoSec = currentBeatIdx * (60 / 66);

        if (activeVid.readyState >= 2 && Number.isFinite(activeVid.duration) && expectedVideoSec < activeVid.duration - 0.25) {
            const drift = expectedVideoSec - activeVid.currentTime; // > 0 = video behind clock, < 0 = video ahead
            const absDrift = Math.abs(drift);
            const nowMs = Date.now();

            if (absDrift < 0.25) {
                if (Math.abs(activeVid.playbackRate - baseRate) > 0.001) {
                    activeVid.playbackRate = baseRate;
                }
            } else if (absDrift > 3.0 && activeVid.readyState >= 3 && (nowMs - lastVideoHardSeekAtMs) >= 15000) {
                lastVideoHardSeekAtMs = nowMs;
                if (Math.abs(activeVid.playbackRate - baseRate) > 0.001) {
                    activeVid.playbackRate = baseRate;
                }
                try {
                    activeVid.currentTime = expectedVideoSec;
                } catch (e) { }
            } else {
                const nudge = absDrift > 1.0 ? 0.06 : 0.03;
                const desiredRate = baseRate * (drift > 0 ? (1 + nudge) : (1 - nudge));
                if (Math.abs(activeVid.playbackRate - desiredRate) > 0.001) {
                    activeVid.playbackRate = desiredRate;
                }
            }
        }
    }

    function triggerActiveSlotMediaPlayback(startBeatOffset = 0) {
        const block = playlist[currentBlockIndex];
        const v0 = document.getElementById('studioVideoSlot_0');
        const v1 = document.getElementById('studioVideoSlot_1');
        const a0 = document.getElementById('studioAudioSlot_0');
        const a1 = document.getElementById('studioAudioSlot_1');

        const activeVid = activeMediaSlot === 0 ? v0 : v1;
        const inactiveVid = activeMediaSlot === 0 ? v1 : v0;
        const activeAud = activeMediaSlot === 0 ? a0 : a1;
        const inactiveAud = activeMediaSlot === 0 ? a1 : a0;

        if (inactiveVid) {
            inactiveVid.classList.remove('active', 'fading-to-black');
            try { inactiveVid.pause(); } catch (e) { }
        }
        if (inactiveAud) {
            try { inactiveAud.pause(); } catch (e) { }
        }

        const bpm = (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const beatSec = 60 / bpm;
        if (window.LooperBridge && typeof window.LooperBridge.getAudioCurrentTime === 'function') {
            blockStartAudioTime = window.LooperBridge.getAudioCurrentTime() - (startBeatOffset * beatSec);
        }

        if (!block || block.blockType !== 'active_video') {
            if (activeVid) { try { activeVid.pause(); } catch (e) { } }
            if (activeAud) { try { activeAud.pause(); } catch (e) { } }
            syncActiveVideoVisibility(false);
            return;
        }

        if (activeVid && activeVid.src) {
            lastVideoHardSeekAtMs = Date.now();
            activeVid.playbackRate = bpm / 66;
            const targetStartSec = startBeatOffset * (60 / 66);
            if (Math.abs((activeVid.currentTime || 0) - targetStartSec) > 0.05) {
                try { activeVid.currentTime = targetStartSec; } catch (e) { }
            }
            const p = activeVid.play();
            if (p && typeof p.catch === 'function') p.catch(() => { });
        }
        if (activeAud && activeAud.src) {
            const targetOffsetSec = startBeatOffset * beatSec;
            let routedHandle = null;
            if (window.LooperBridge && typeof window.LooperBridge.playInstructionAudio === 'function') {
                activeAud.volume = 1.0;
                activeAud.dataset.routedToBus = '1';
                try {
                    routedHandle = window.LooperBridge.playInstructionAudio(activeAud);
                } catch (e) {
                    routedHandle = null;
                }
            }
            if (routedHandle) {
                if (targetOffsetSec > 0) {
                    try { activeAud.currentTime = targetOffsetSec; } catch (e) { }
                }
            } else {
                activeAud.dataset.routedToBus = '0';
                activeAud.currentTime = targetOffsetSec;
                activeAud.volume = window.LooperBridge ? window.LooperBridge.getInstructionVolume() : 0.85;
                const p = activeAud.play();
                if (p && typeof p.catch === 'function') p.catch(() => { });
            }
        }
        syncActiveVideoVisibility(true);
    }

    function pauseAllSlotMedia() {
        blockStartAudioTime = null;
        if (window.LooperBridge && typeof window.LooperBridge.stopInstructionAudio === 'function') {
            try { window.LooperBridge.stopInstructionAudio(0.06); } catch (e) { }
        }
        [0, 1].forEach(slot => {
            const v = document.getElementById(`studioVideoSlot_${slot}`);
            const a = document.getElementById(`studioAudioSlot_${slot}`);
            if (v) { try { v.pause(); } catch (e) { } }
            if (a) { try { a.pause(); } catch (e) { } }
        });
    }

    function prepareBlockMedia(blockIndex, resetSlot = false) {
        if (resetSlot) activeMediaSlot = 0;
        const nextSlot = activeMediaSlot === 0 ? 1 : 0;
        loadBlockIntoSlot(blockIndex, activeMediaSlot, isSessionActive);
        if (blockIndex + 1 < playlist.length) {
            loadBlockIntoSlot(blockIndex + 1, nextSlot, false);
        }
    }

    // --- ARTISTIC TRANSPARENT-BACKGROUND SVG LINE DRAWINGS FOR ALL 16 NULLVINYASA POSES + SAVASANA ---
    const NV_LINE_ART_MAP = {
        NV_CATERPILLAR: `
            <path d="M 48 164 L 272 164" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 88 86 C 124 68, 168 68, 206 88" stroke="rgba(74,124,89,0.28)" stroke-width="1.3" stroke-dasharray="3 5" stroke-linecap="round" />
            <path d="M 94 156 L 234 156 C 240 156, 242 142, 240 132" stroke="rgba(228,200,150,0.45)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 90 158 L 238 158 C 244 158, 246 144, 244 134" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 90 158 C 78 122, 114 94, 166 108 C 184 114, 198 126, 224 146" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
            <circle cx="184" cy="122" r="12" stroke="#E4C896" stroke-width="2.8" />
        `,
        NV_DRAGONFLY: `
            <path d="M 44 166 L 276 166" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 160 132 L 66 158 C 60 156, 58 146, 62 140" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 160 132 L 254 158 C 260 156, 262 146, 258 140" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 142 130 C 144 98, 176 98, 178 130" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <circle cx="160" cy="118" r="12" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 144 114 C 128 132, 128 148, 144 152 M 176 114 C 192 132, 192 148, 176 152" stroke="rgba(228,200,150,0.65)" stroke-width="2.4" stroke-linecap="round" />
        `,
        NV_SIDE_DRAGONFLY: `
            <path d="M 44 166 L 276 166" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 152 148 L 66 160 C 60 158, 58 148, 62 142" stroke="rgba(228,200,150,0.55)" stroke-width="2.8" stroke-linecap="round" />
            <path d="M 152 148 L 248 160 C 254 158, 256 146, 252 138" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <path d="M 152 148 C 156 112, 182 94, 210 108" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <circle cx="218" cy="118" r="11.5" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 168 102 C 186 70, 222 74, 242 106" stroke="#E4C896" stroke-width="2.8" stroke-linecap="round" />
            <path d="M 186 114 C 204 132, 222 146, 240 152" stroke="rgba(228,200,150,0.65)" stroke-width="2.4" stroke-linecap="round" />
        `,
        NV_BUTTERFLY: `
            <path d="M 56 166 L 264 166" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 160 144 C 118 134, 88 142, 98 154 C 108 164, 140 160, 160 158" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 160 144 C 202 134, 232 142, 222 154 C 212 164, 180 160, 160 158" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 144 140 C 142 98, 178 98, 176 140" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <circle cx="160" cy="114" r="12" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 142 110 C 132 132, 144 150, 158 156 M 178 110 C 188 132, 176 150, 162 156" stroke="rgba(228,200,150,0.68)" stroke-width="2.3" stroke-linecap="round" />
        `,
        NV_SADDLE: `
            <path d="M 44 164 L 284 164" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 146 156 L 78 156 C 72 156, 72 146, 82 144 L 146 146" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 146 146 C 174 124, 206 124, 232 150" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <circle cx="246" cy="148" r="11.5" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 224 144 C 246 136, 268 146, 284 154" stroke="rgba(228,200,150,0.7)" stroke-width="2.6" stroke-linecap="round" />
        `,
        NV_SPHINX: `
            <path d="M 44 164 L 278 164" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 60 156 L 162 156 C 190 154, 210 134, 222 104" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <circle cx="230" cy="84" r="12" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 220 106 L 222 156 L 264 156" stroke="#E4C896" stroke-width="3.0" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 212 110 L 214 154 L 254 154" stroke="rgba(228,200,150,0.48)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        `,
        NV_SEAL: `
            <path d="M 44 164 L 278 164" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 58 156 L 154 156 C 186 150, 210 118, 222 78" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <circle cx="228" cy="58" r="12" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 220 82 L 244 156 L 262 156" stroke="#E4C896" stroke-width="3.0" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 212 88 L 234 156" stroke="rgba(228,200,150,0.48)" stroke-width="2.2" stroke-linecap="round" />
        `,
        NV_SWAN: `
            <path d="M 44 164 L 282 164" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 156 150 L 58 158" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <path d="M 156 150 L 214 156 L 178 158" stroke="#E4C896" stroke-width="3.0" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 156 150 C 170 124, 202 120, 228 138" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <circle cx="240" cy="144" r="11" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 220 136 C 242 152, 260 156, 278 156" stroke="rgba(228,200,150,0.72)" stroke-width="2.6" stroke-linecap="round" />
        `,
        NV_SNAIL: `
            <path d="M 44 164 L 278 164" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="226" cy="148" r="11.5" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 206 154 L 268 156" stroke="rgba(228,200,150,0.65)" stroke-width="2.6" stroke-linecap="round" />
            <path d="M 206 154 C 194 118, 182 82, 152 80 C 128 78, 102 114, 76 156" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 148 84 C 122 108, 98 134, 82 156" stroke="rgba(228,200,150,0.45)" stroke-width="2.2" stroke-linecap="round" />
        `,
        NV_BANANA: `
            <path d="M 104 166 C 142 146, 152 122, 152 100 C 152 78, 168 54, 204 38" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <path d="M 114 168 C 150 148, 160 124, 158 100" stroke="rgba(228,200,150,0.52)" stroke-width="2.4" stroke-linecap="round" />
            <circle cx="190" cy="54" r="11" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 174 64 C 196 38, 222 32, 236 44 C 228 60, 204 66, 180 66" stroke="rgba(228,200,150,0.72)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 88 154 C 122 122, 128 78, 178 32" stroke="rgba(74,124,89,0.38)" stroke-width="1.4" stroke-dasharray="3 5" stroke-linecap="round" />
        `,
        NV_HALF_BUTTERFLY: `
            <path d="M 48 164 L 274 164" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 134 152 L 246 156 C 252 156, 254 144, 250 136" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <path d="M 134 152 C 102 140, 76 146, 88 156 C 100 164, 124 158, 146 154" stroke="rgba(228,200,150,0.68)" stroke-width="2.8" stroke-linecap="round" />
            <path d="M 134 152 C 134 114, 166 102, 198 120" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <circle cx="208" cy="128" r="11.5" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 180 116 C 198 134, 216 148, 234 152" stroke="rgba(228,200,150,0.7)" stroke-width="2.4" stroke-linecap="round" />
        `,
        NV_SQUARE: `
            <path d="M 56 166 L 264 166" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 114 146 L 206 146" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <path d="M 118 156 L 202 156" stroke="rgba(228,200,150,0.65)" stroke-width="3.0" stroke-linecap="round" />
            <path d="M 138 144 C 138 102, 182 102, 182 144" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <circle cx="160" cy="116" r="12" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 138 114 C 124 132, 126 150, 140 156 M 182 114 C 196 132, 194 150, 180 156" stroke="rgba(228,200,150,0.65)" stroke-width="2.3" stroke-linecap="round" />
        `,
        NV_SHOELACE: `
            <path d="M 56 166 L 264 166" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 160 136 C 134 140, 112 148, 98 156" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <path d="M 160 148 C 186 150, 208 152, 222 156" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <circle cx="160" cy="136" r="5" stroke="#E4C896" stroke-width="2.4" />
            <circle cx="160" cy="149" r="5" stroke="rgba(228,200,150,0.7)" stroke-width="2.4" />
            <path d="M 142 136 C 142 98, 178 98, 178 136" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <circle cx="160" cy="110" r="11.5" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 142 108 C 122 124, 108 140, 100 154 M 178 108 C 198 124, 212 140, 220 154" stroke="rgba(228,200,150,0.62)" stroke-width="2.2" stroke-linecap="round" />
        `,
        NV_HINDU_SQUAT: `
            <path d="M 56 166 L 264 166" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="160" cy="72" r="11.5" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 160 86 L 160 132" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <path d="M 160 132 C 134 114, 114 118, 124 160 M 160 132 C 186 114, 206 118, 196 160" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 148 98 C 134 110, 138 122, 160 116 C 182 122, 186 110, 172 98" stroke="rgba(228,200,150,0.72)" stroke-width="2.5" stroke-linecap="round" />
        `,
        NV_RECLINED_TWIST: `
            <path d="M 88 114 L 236 114" stroke="rgba(228,200,150,0.68)" stroke-width="2.8" stroke-linecap="round" />
            <circle cx="164" cy="92" r="11.5" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 162 104 C 162 124, 158 138, 148 146" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <path d="M 148 146 C 122 134, 96 138, 86 150 L 116 162" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M 152 152 C 126 142, 102 146, 92 156 L 122 168" stroke="rgba(228,200,150,0.55)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
        `,
        NV_YIN_BRIDGE: `
            <path d="M 44 164 L 282 164" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <rect x="134" y="136" width="28" height="22" rx="3" stroke="#C89D54" stroke-width="2.0" fill="rgba(200,157,84,0.12)" />
            <path d="M 62 156 L 138 134 C 162 128, 188 138, 224 156" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <circle cx="242" cy="150" r="11" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 192 146 L 146 156" stroke="rgba(228,200,150,0.68)" stroke-width="2.4" stroke-linecap="round" />
        `,
        NV_HEART_OPENING: `
            <path d="M 44 164 L 282 164" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <rect x="176" y="138" width="32" height="18" rx="3" stroke="#C89D54" stroke-width="2.0" fill="rgba(200,157,84,0.10)" />
            <path d="M 60 156 L 134 156 C 156 152, 174 134, 192 134 C 210 134, 226 144, 240 152" stroke="#E4C896" stroke-width="3.4" stroke-linecap="round" />
            <circle cx="252" cy="148" r="11" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 198 134 C 216 144, 238 154, 272 156" stroke="rgba(228,200,150,0.7)" stroke-width="2.5" stroke-linecap="round" />
            <path d="M 156 106 C 182 90, 210 90, 232 108" stroke="rgba(74,124,89,0.36)" stroke-width="1.4" stroke-dasharray="3 5" stroke-linecap="round" />
        `,
        SAVASANA: `
            <path d="M 44 162 L 282 162" stroke="rgba(74,124,89,0.45)" stroke-width="1.5" stroke-linecap="round" />
            <path d="M 58 154 L 142 152 C 170 152, 198 148, 224 150" stroke="#E4C896" stroke-width="3.2" stroke-linecap="round" />
            <circle cx="240" cy="146" r="11" stroke="#E4C896" stroke-width="2.8" />
            <path d="M 212 148 C 190 156, 168 158, 148 156" stroke="rgba(228,200,150,0.62)" stroke-width="2.4" stroke-linecap="round" />
            <path d="M 110 116 C 148 102, 188 102, 226 116" stroke="rgba(74,124,89,0.32)" stroke-width="1.3" stroke-dasharray="3 6" stroke-linecap="round" />
        `
    };

    function getNVPoseLineArtSVG(poseId, svgClass = 'nv-lineart-svg') {
        const inner = NV_LINE_ART_MAP[poseId] || NV_LINE_ART_MAP.NV_CATERPILLAR;
        return `<svg class="${svgClass}" viewBox="0 0 320 190" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner}</svg>`;
    }

    function formatNextPoseTransitionName(nextBlock) {
        if (!nextBlock) return 'Final Relaxation';
        if (nextBlock.id === 'SAVASANA' || nextBlock.blockType === 'relax') return 'Savasana';
        const baseName = String(nextBlock.title || '')
            .replace(/\s*\([^)]*\)/g, '')
            .replace(/\s*•.*$/, '')
            .replace(/\s+pose$/i, '')
            .trim();
        return baseName || 'Next Pose';
    }

    function getSaddleSplitConfig(holdBreaths) {
        const holdB = Math.max(2, parseInt(holdBreaths, 10) || 12);
        if (holdB < 4) {
            return { halfSideB: holdB, switchB: 0, totalHoldB: holdB };
        }
        const switchB = (holdB % 2 === 0) ? 2 : 1;
        const halfSideB = Math.floor((holdB - switchB) / 2);
        return { halfSideB, switchB, totalHoldB: holdB };
    }

    // --- NULLVINYASA (NV) SIDE, POSE TRANSITION, DUAL SADDLE CLOCK & CHIME STATE CALCULATOR ---
    function computeNVBlockState(block, currentBreathOneIndexed, safeBeatInBlock) {
        if (!block || block.blockType !== 'nv_still') return null;

        const beatsPerBreath = block.beatsPerBreath || 16;
        const safeBeat = typeof safeBeatInBlock === 'number'
            ? safeBeatInBlock
            : Math.max(0, (currentBreathOneIndexed - 1) * beatsPerBreath);

        const holdB = block.breathsPerSide || 8;
        const sideTransB = block.sides === 2 ? (block.transitionBreaths ?? 1) : 0;
        const poseTransB = block.poseTransitionBreaths ?? 2;
        const nextBlock = playlist[currentBlockIndex + 1];
        const nextPoseName = formatNextPoseTransitionName(nextBlock);
        const nextPoseLabel = `Transition to ${nextPoseName}`;

        if (block.sides === 2) {
            const rightEnd = holdB;
            const sideTransEnd = rightEnd + sideTransB;
            const leftEnd = sideTransEnd + holdB;
            const cleanTitle = String(block.title || '').replace(/\s*\([^)]*\)/g, '').trim();

            if (currentBreathOneIndexed <= rightEnd) {
                const phaseStartBeat = 0;
                const phaseTotalBeats = holdB * beatsPerBreath;
                return {
                    phase: 'RIGHT',
                    stageTitle: `${cleanTitle} · Right Side`,
                    subtitleText: '',
                    chimeOnBreathStart: null,
                    isTransition: false,
                    isNextPoseTransition: false,
                    nextPoseLabel,
                    phaseStartBeat,
                    phaseTotalBeats,
                    phaseRemBeats: Math.max(0, phaseStartBeat + phaseTotalBeats - safeBeat),
                    subClockPrefix: '',
                    subClockRemBeats: null,
                    isHalfSaddleSwitch: false
                };
            } else if (currentBreathOneIndexed <= sideTransEnd) {
                const phaseStartBeat = rightEnd * beatsPerBreath;
                const phaseTotalBeats = sideTransB * beatsPerBreath;
                return {
                    phase: 'SWITCH_SIDES',
                    stageTitle: `${cleanTitle} · Switch to Left Side`,
                    subtitleText: '',
                    chimeOnBreathStart: currentBreathOneIndexed === rightEnd + 1 ? 'single' : null,
                    isTransition: true,
                    isNextPoseTransition: false,
                    nextPoseLabel,
                    phaseStartBeat,
                    phaseTotalBeats,
                    phaseRemBeats: Math.max(0, phaseStartBeat + phaseTotalBeats - safeBeat),
                    subClockPrefix: '',
                    subClockRemBeats: null,
                    isHalfSaddleSwitch: false
                };
            } else if (currentBreathOneIndexed <= leftEnd) {
                const phaseStartBeat = sideTransEnd * beatsPerBreath;
                const phaseTotalBeats = holdB * beatsPerBreath;
                return {
                    phase: 'LEFT',
                    stageTitle: `${cleanTitle} · Left Side`,
                    subtitleText: '',
                    chimeOnBreathStart: null,
                    isTransition: false,
                    isNextPoseTransition: false,
                    nextPoseLabel,
                    phaseStartBeat,
                    phaseTotalBeats,
                    phaseRemBeats: Math.max(0, phaseStartBeat + phaseTotalBeats - safeBeat),
                    subClockPrefix: '',
                    subClockRemBeats: null,
                    isHalfSaddleSwitch: false
                };
            } else {
                const phaseStartBeat = leftEnd * beatsPerBreath;
                const phaseTotalBeats = poseTransB * beatsPerBreath;
                return {
                    phase: 'NEXT_POSE',
                    stageTitle: nextPoseLabel,
                    subtitleText: '',
                    chimeOnBreathStart: currentBreathOneIndexed === leftEnd + 1 ? 'double' : null,
                    isTransition: true,
                    isNextPoseTransition: true,
                    nextPoseLabel,
                    phaseStartBeat,
                    phaseTotalBeats,
                    phaseRemBeats: Math.max(0, phaseStartBeat + phaseTotalBeats - safeBeat),
                    subClockPrefix: '',
                    subClockRemBeats: null,
                    isHalfSaddleSwitch: false
                };
            }
        }

        // Saddle Pose (NV_SADDLE): Full Pose stays entire holdB while Half-Saddle ("One side at a time if needed")
        // splits holdB into Side 1 (halfSideB) + Change Sides (switchB) + Side 2 (halfSideB) with a live secondary clock
        const isSaddle = (block.id === 'NV_SADDLE' || !!block.halfSaddleSupported);
        if (isSaddle && currentBreathOneIndexed <= holdB) {
            const { halfSideB, switchB } = getSaddleSplitConfig(holdB);
            const side1End = halfSideB;
            const switchEnd = halfSideB + switchB;
            const phaseStartBeat = 0;
            const phaseTotalBeats = holdB * beatsPerBreath;
            const phaseRemBeats = Math.max(0, phaseTotalBeats - safeBeat);

            if (switchB > 0 && currentBreathOneIndexed <= side1End) {
                const subRemBeats = Math.max(0, (side1End * beatsPerBreath) - safeBeat);
                return {
                    phase: 'CENTER',
                    stageTitle: block.title,
                    subtitleText: 'One side at a time if needed',
                    chimeOnBreathStart: null,
                    isTransition: false,
                    isNextPoseTransition: false,
                    nextPoseLabel,
                    phaseStartBeat,
                    phaseTotalBeats,
                    phaseRemBeats,
                    subClockPrefix: 'Side 1',
                    subClockRemBeats: subRemBeats,
                    isHalfSaddleSwitch: false
                };
            } else if (switchB > 0 && currentBreathOneIndexed <= switchEnd) {
                const subRemBeats = Math.max(0, (switchEnd * beatsPerBreath) - safeBeat);
                return {
                    phase: 'SADDLE_HALF_SWITCH',
                    stageTitle: block.title,
                    subtitleText: 'One side at a time if needed',
                    chimeOnBreathStart: currentBreathOneIndexed === side1End + 1 ? 'single' : null,
                    isTransition: false,
                    isNextPoseTransition: false,
                    nextPoseLabel,
                    phaseStartBeat,
                    phaseTotalBeats,
                    phaseRemBeats,
                    subClockPrefix: 'Change Sides',
                    subClockRemBeats: subRemBeats,
                    isHalfSaddleSwitch: true
                };
            } else {
                const subRemBeats = Math.max(0, (holdB * beatsPerBreath) - safeBeat);
                return {
                    phase: 'CENTER',
                    stageTitle: block.title,
                    subtitleText: 'One side at a time if needed',
                    chimeOnBreathStart: null,
                    isTransition: false,
                    isNextPoseTransition: false,
                    nextPoseLabel,
                    phaseStartBeat,
                    phaseTotalBeats,
                    phaseRemBeats,
                    subClockPrefix: 'Side 2',
                    subClockRemBeats: subRemBeats,
                    isHalfSaddleSwitch: false
                };
            }
        }

        // Standard 1-Sided Nullvinyasa Pose (Hold + 2 Between-Pose Transition Breaths)
        if (currentBreathOneIndexed <= holdB) {
            const phaseStartBeat = 0;
            const phaseTotalBeats = holdB * beatsPerBreath;
            return {
                phase: 'CENTER',
                stageTitle: block.title,
                subtitleText: '',
                chimeOnBreathStart: null,
                isTransition: false,
                isNextPoseTransition: false,
                nextPoseLabel,
                phaseStartBeat,
                phaseTotalBeats,
                phaseRemBeats: Math.max(0, phaseStartBeat + phaseTotalBeats - safeBeat),
                subClockPrefix: '',
                subClockRemBeats: null,
                isHalfSaddleSwitch: false
            };
        }

        const phaseStartBeat = holdB * beatsPerBreath;
        const phaseTotalBeats = poseTransB * beatsPerBreath;
        return {
            phase: 'NEXT_POSE',
            stageTitle: nextPoseLabel,
            subtitleText: '',
            chimeOnBreathStart: currentBreathOneIndexed === holdB + 1 ? 'double' : null,
            isTransition: true,
            isNextPoseTransition: true,
            nextPoseLabel,
            phaseStartBeat,
            phaseTotalBeats,
            phaseRemBeats: Math.max(0, phaseStartBeat + phaseTotalBeats - safeBeat),
            subClockPrefix: '',
            subClockRemBeats: null,
            isHalfSaddleSwitch: false
        };
    }

    // --- MASTER CLOCK BEAT CALLBACK (100% DETERMINISTIC & HARDWARE-CLOCK LOCKED) ---
    function handleMasterClockBeat(pkt) {
        let block = playlist[currentBlockIndex];
        if (!block) return;

        if (pkt && typeof pkt.beatInLoop === 'number') {
            currentLoopBeat = pkt.beatInLoop;
        } else {
            currentLoopBeat = (currentLoopBeat + 1) % 16;
        }

        // Keep Flow Chain table & bottom bar stage badge in sync on BOTH Step 0 and Step 32 half-loop transitions
        if (pkt && pkt.stage && pkt.stage !== lastRenderedChainStage) {
            lastRenderedChainStage = pkt.stage;
            const bottomStatus = document.getElementById('bottomBarStatusText');
            if (bottomStatus && window.LooperBridge) {
                const stNow = window.LooperBridge.getState();
                bottomStatus.textContent = `${stNow.scene} Scene · Stage ${pkt.stage} (${stNow.carrierHz} Hz) · 66 BPM`;
            }
            renderStudioFlowChainEditor();
        }

        // If Looper is running in Pre-Class Setup Mode (before "2. Start Practice" is active),
        // pulse the stage breathing orb to the live 66 BPM beat and launch on the next loop downbeat (beatInLoop === 0) when armed
        if (!isSessionActive) {
            isLooperSetupMode = true;
            setupModeBeatCounter = currentLoopBeat;

            if (pendingPracticeStart) {
                if (currentLoopBeat === 0) {
                    // Next loop downbeat arrived: launch Block 01 (Intro) seamlessly on Beat 1
                    pendingPracticeStart = false;
                    isLooperSetupMode = false;
                    isSessionActive = true;
                    beatInCurrentBlock = 0;
                    block = playlist[currentBlockIndex];
                    blockStartAudioTime = (pkt && typeof pkt.audioTime === 'number')
                        ? pkt.audioTime
                        : ((window.LooperBridge && typeof window.LooperBridge.getAudioCurrentTime === 'function')
                            ? window.LooperBridge.getAudioCurrentTime()
                            : null);
                    if (window.LooperBridge && typeof window.LooperBridge.alignFlowChainToDownbeat === 'function') {
                        window.LooperBridge.alignFlowChainToDownbeat();
                    }
                    applyBlockLooperSceneAndStage(block);
                    triggerActiveSlotMediaPlayback(0);
                    renderPlaylistUI();
                    renderTransportButtonState();
                } else {
                    if (currentLoopBeat >= 13 && block && block.scene) {
                        if (window.LooperBridge && typeof window.LooperBridge.queueSceneForSeam === 'function') {
                            window.LooperBridge.queueSceneForSeam(block.scene);
                        }
                    }
                    renderTransportButtonState();
                    renderStageHUD();
                    return;
                }
            } else {
                renderTransportButtonState();
                renderStageHUD();
                return;
            }
        } else {
            isLooperSetupMode = false;

            // If instructor clicked Next / Prev or a section row while playing, transition on the next loop downbeat (beatInLoop === 0)
            if (queuedJumpBlockIndex !== null) {
                if (currentLoopBeat === 0) {
                    const targetIdx = queuedJumpBlockIndex;
                    queuedJumpBlockIndex = null;
                    executeLoopSeamBlockJump(targetIdx, pkt);
                    return;
                } else {
                    const queuedBlock = playlist[queuedJumpBlockIndex];
                    if (currentLoopBeat >= 13 && queuedBlock && queuedBlock.scene && queuedBlock.scene !== block.scene) {
                        if (window.LooperBridge && typeof window.LooperBridge.queueSceneForSeam === 'function') {
                            window.LooperBridge.queueSceneForSeam(queuedBlock.scene);
                        }
                    }
                }
            }
        }

        renderTransportButtonState();

        const bpm = (pkt && pkt.bpm) || (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const beatSec = 60 / bpm;
        const audioNow = (window.LooperBridge && typeof window.LooperBridge.getAudioCurrentTime === 'function')
            ? window.LooperBridge.getAudioCurrentTime()
            : null;

        if (audioNow !== null) {
            if (blockStartAudioTime === null) {
                blockStartAudioTime = audioNow - (beatInCurrentBlock * beatSec);
            } else {
                const elapsedSec = Math.max(0, audioNow - blockStartAudioTime);
                const hwBeat = Math.floor((elapsedSec / beatSec) + 0.15);
                // Reconcile if background tab timer throttling caused beatInCurrentBlock to lag or burst
                if (Math.abs(hwBeat - beatInCurrentBlock) >= 1) {
                    beatInCurrentBlock = hwBeat;
                }
            }
        }

        // Check if current block finished on this downbeat
        if (beatInCurrentBlock >= block.totalBeats) {
            advanceToNextPlaylistBlock(true);
            return;
        }

        block = playlist[currentBlockIndex];
        if (!block) return;

        // Ensure the Looper's 64-step (16-beat) bar phase is 100% locked to Studio's beatInCurrentBlock
        const expectedBeatInLoop = ((beatInCurrentBlock % 16) + 16) % 16;
        if (pkt && typeof pkt.beatInLoop === 'number' && pkt.beatInLoop !== expectedBeatInLoop) {
            if (window.LooperBridge && typeof window.LooperBridge.alignStepToBeat === 'function') {
                window.LooperBridge.alignStepToBeat(beatInCurrentBlock);
            }
        }

        // Pre-queue upcoming scene change (e.g. WHEEL_POSE -> NV) during the final 3 beats
        // so the Looper's lookahead scheduler switches scenes at Step 0 before scheduling the new bar
        if (queuedJumpBlockIndex === null && block.totalBeats - beatInCurrentBlock <= 3) {
            const nextBlock = playlist[currentBlockIndex + 1];
            if (nextBlock && nextBlock.scene && nextBlock.scene !== block.scene) {
                if (window.LooperBridge && typeof window.LooperBridge.queueSceneForSeam === 'function') {
                    window.LooperBridge.queueSceneForSeam(nextBlock.scene);
                }
            }
        }

        const beatsPerBreath = block.beatsPerBreath || (block.scene === 'NV' ? 16 : 8);
        const currentBreathIdx = Math.floor(beatInCurrentBlock / beatsPerBreath) + 1; // 1-indexed
        const beatInBreath = (beatInCurrentBlock % beatsPerBreath) + 1;               // 1..8 or 1..16

        // Trigger Nullvinyasa Root-Tuned Harmonic Chimes at exact transition breath boundaries
        if (block.blockType === 'nv_still' && beatInBreath === 1) {
            const nvState = computeNVBlockState(block, currentBreathIdx, beatInCurrentBlock);
            if (nvState && nvState.chimeOnBreathStart && window.LooperBridge) {
                window.LooperBridge.triggerNVChime(nvState.chimeOnBreathStart);
            }
        }

        syncActiveVideoToMasterClock(beatInCurrentBlock);
        if (queuedJumpBlockIndex !== null) {
            renderPlaylistUI();
        }
        renderStageHUD();
        beatInCurrentBlock++;
    }

    function applyBlockLooperSceneAndStage(block) {
        if (!block || !window.LooperBridge) return;
        if (typeof window.LooperBridge.restoreMasterOutput === 'function') {
            window.LooperBridge.restoreMasterOutput(0.25);
        }
        // Only switch the main Looper Scene (FV -> NV -> RELAX) when the scene changes.
        // The Looper's Flow Chain stages (A -> B -> C...) cycle freely on their own loop counters.
        const st = window.LooperBridge.getState();
        if (block.scene && st.scene !== block.scene) {
            window.LooperBridge.setScene(block.scene, true);
        }

        // Start/stop Savasana fade timer
        stopSavasanaTimer();
        if (block.blockType === 'relax') {
            startSavasanaTimer(block);
        }
    }

    function startSavasanaTimer(block) {
        savasanaElapsedSec = 0;
        savasanaFadeTriggered = false;
        const stillnessSec = block.stillnessSec || 180;
        const fadeSec = block.fadeSec || 45;

        savasanaTicker = setInterval(() => {
            if (!isSessionActive) return;
            savasanaElapsedSec++;

            if (savasanaElapsedSec >= stillnessSec && !savasanaFadeTriggered) {
                savasanaFadeTriggered = true;
                // Slowly fade the Looper soundscape down to silence over fadeSec (no bell)
                if (window.LooperBridge && typeof window.LooperBridge.fadeMasterOutput === 'function') {
                    window.LooperBridge.fadeMasterOutput(fadeSec);
                }
            }

            if (savasanaElapsedSec >= stillnessSec + fadeSec) {
                stopSavasanaTimer();
                if (window.LooperBridge) {
                    window.LooperBridge.stop();
                    if (typeof window.LooperBridge.restoreMasterOutput === 'function') {
                        window.LooperBridge.restoreMasterOutput(0.05);
                    }
                }
                isSessionActive = false;
                pendingPracticeStart = false;
                queuedJumpBlockIndex = null;
                renderTransportButtonState(false);
            }
        }, 1000);
    }

    function stopSavasanaTimer() {
        if (savasanaTicker) {
            clearInterval(savasanaTicker);
            savasanaTicker = null;
        }
    }

    function advanceToNextPlaylistBlock(fromClockSeam = false) {
        queuedJumpBlockIndex = null;
        if (currentBlockIndex + 1 >= playlist.length) {
            // End of entire sequence (silent stop after Savasana fade-out)
            stopSavasanaTimer();
            pauseAllSlotMedia();
            if (window.LooperBridge) {
                window.LooperBridge.stop();
                if (typeof window.LooperBridge.restoreMasterOutput === 'function') {
                    window.LooperBridge.restoreMasterOutput(0.05);
                }
            }
            isSessionActive = false;
            pendingPracticeStart = false;
            beatInCurrentBlock = 0;
            renderTransportButtonState(false);
            renderStageHUD();
            return;
        }

        currentBlockIndex++;
        beatInCurrentBlock = 0;

        // Swap to the pre-fetched slot for zero-gap video/audio playback
        activeMediaSlot = activeMediaSlot === 0 ? 1 : 0;
        const nextPreloadSlot = activeMediaSlot === 0 ? 1 : 0;

        const newBlock = playlist[currentBlockIndex];
        applyBlockLooperSceneAndStage(newBlock);
        triggerActiveSlotMediaPlayback(0);

        if (currentBlockIndex + 1 < playlist.length) {
            loadBlockIntoSlot(currentBlockIndex + 1, nextPreloadSlot, false);
        }

        renderPlaylistUI();
        renderStageHUD();

        if (fromClockSeam) {
            beatInCurrentBlock = 1;
        }
    }

    function executeLoopSeamBlockJump(targetIndex, pkt = null) {
        if (targetIndex < 0 || targetIndex >= playlist.length) return;
        currentBlockIndex = targetIndex;
        beatInCurrentBlock = 0;
        const newBlock = playlist[currentBlockIndex];

        const standbySlot = activeMediaSlot === 0 ? 1 : 0;
        const standbyVid = document.getElementById(`studioVideoSlot_${standbySlot}`);
        const standbyAud = document.getElementById(`studioAudioSlot_${standbySlot}`);
        const isPreloadedInStandby = !!(newBlock && newBlock.blockType === 'active_video' && (
            (standbyVid && standbyVid.dataset.blockId === newBlock.id) ||
            (standbyAud && standbyAud.dataset.blockId === newBlock.id)
        ));

        if (isPreloadedInStandby) {
            activeMediaSlot = standbySlot;
            const nextPreloadSlot = activeMediaSlot === 0 ? 1 : 0;
            applyBlockLooperSceneAndStage(newBlock);
            triggerActiveSlotMediaPlayback(0);
            if (currentBlockIndex + 1 < playlist.length) {
                loadBlockIntoSlot(currentBlockIndex + 1, nextPreloadSlot, false);
            }
        } else {
            if (!newBlock || newBlock.blockType !== 'active_video') {
                pauseAllSlotMedia();
            }
            applyBlockLooperSceneAndStage(newBlock);
            prepareBlockMedia(currentBlockIndex, true);
        }

        if (pkt && typeof pkt.audioTime === 'number') {
            blockStartAudioTime = pkt.audioTime;
        } else if (window.LooperBridge && typeof window.LooperBridge.getAudioCurrentTime === 'function') {
            blockStartAudioTime = window.LooperBridge.getAudioCurrentTime();
        }

        syncActiveVideoVisibility(true);
        renderPlaylistUI();
        renderTransportButtonState();
        renderStageHUD();

        if (pkt) {
            beatInCurrentBlock = 1;
        }
    }

    function executeImmediateBlockJump(targetIndex) {
        if (targetIndex < 0 || targetIndex >= playlist.length) return;
        queuedJumpBlockIndex = null;
        currentBlockIndex = targetIndex;
        beatInCurrentBlock = 0;
        blockStartAudioTime = null;

        const block = playlist[currentBlockIndex];
        if (!isSessionActive) {
            // Decoupled preview when stopped or in Looper Setup Mode:
            // never disrupt the Looper's active scene or 16-beat breath sync until Start Practice is clicked
            pauseAllSlotMedia();
            prepareBlockMedia(currentBlockIndex, true);
            syncActiveVideoVisibility(false);
            renderPlaylistUI();
            renderTransportButtonState();
            renderStageHUD();
            return;
        }

        if (!block || block.blockType !== 'active_video') {
            pauseAllSlotMedia();
        }
        applyBlockLooperSceneAndStage(block);
        if (window.LooperBridge && typeof window.LooperBridge.alignStepToBeat === 'function') {
            window.LooperBridge.alignStepToBeat(0);
        }
        prepareBlockMedia(currentBlockIndex, true);
        syncActiveVideoVisibility(false);
        renderPlaylistUI();
        renderTransportButtonState();
        renderStageHUD();
    }

    function jumpToPlaylistBlock(targetIndex, forceImmediate = false) {
        if (targetIndex < 0 || targetIndex >= playlist.length) return;
        const looperPlaying = !!(window.LooperBridge && window.LooperBridge.getState().isPlaying);

        // When practice is running with the Looper playing, queue the section jump for the next loop downbeat (beatInLoop === 0)
        // so the Looper's 16-beat groove and breath cycle never stutter mid-bar.
        // Clicking the same queued section a second time jumps immediately as an override.
        if (isSessionActive && looperPlaying && !forceImmediate) {
            if (queuedJumpBlockIndex === targetIndex) {
                executeImmediateBlockJump(targetIndex);
                return;
            }
            queuedJumpBlockIndex = targetIndex;
            const standbySlot = activeMediaSlot === 0 ? 1 : 0;
            loadBlockIntoSlot(targetIndex, standbySlot, false);

            const targetBlock = playlist[targetIndex];
            const currentBlock = playlist[currentBlockIndex];
            if (currentLoopBeat >= 13 && targetBlock && currentBlock && targetBlock.scene !== currentBlock.scene) {
                if (window.LooperBridge && typeof window.LooperBridge.queueSceneForSeam === 'function') {
                    window.LooperBridge.queueSceneForSeam(targetBlock.scene);
                }
            }
            renderPlaylistUI();
            renderTransportButtonState();
            renderStageHUD();
            return;
        }

        executeImmediateBlockJump(targetIndex);
    }

    let sideBreathMode = true;
    let lastOrbPhaseKey = '';

    window.toggleStageBreathLayout = function () {
        sideBreathMode = !sideBreathMode;
        const focusEl = document.getElementById('stageCenterFocus');
        if (focusEl) {
            focusEl.style.position = '';
            focusEl.style.left = '';
            focusEl.style.top = '';
            focusEl.style.margin = '';
            focusEl.style.padding = '';
        }
        const btn = document.getElementById('stageLayoutToggleBtn');
        if (btn) {
            btn.classList.toggle('active', sideBreathMode);
            btn.textContent = sideBreathMode ? 'Breath: Side' : 'Breath: Center';
        }
        renderStageHUD();
    };

    // Compute active State of the Asana hold breath countdown for the current beat
    function computeActiveAsanaHold(block, safeBeat) {
        if (!block || !Array.isArray(block.asanaHolds) || block.asanaHolds.length === 0) return null;
        const beatsPerBreath = block.beatsPerBreath || (block.scene === 'NV' ? 16 : 8);
        const exactBreath = (safeBeat / beatsPerBreath) + 1; // 1-indexed fractional breath

        for (let i = 0; i < block.asanaHolds.length; i++) {
            const h = block.asanaHolds[i];
            const startB = Number(h.startBreath);
            const endB = Number(h.endBreath);
            if (!Number.isFinite(startB) || !Number.isFinite(endB)) continue;
            const exclusiveEnd = Number.isInteger(endB) ? (endB + 1) : endB;
            if (exactBreath >= startB && exactBreath < exclusiveEnd) {
                const total = Math.max(1, Math.round(exclusiveEnd - startB));
                const elapsed = Math.min(total, Math.max(1, Math.floor(exactBreath - startB) + 1));
                const remaining = Math.max(1, total - elapsed + 1);
                return {
                    elapsed,
                    remaining,
                    total,
                    displayValue: `${remaining}`
                };
            }
        }
        return null;
    }

    // --- RENDER PLAYER STAGE HUD ---
    function renderStageHUD() {
        const block = playlist[currentBlockIndex];
        if (!block) return;

        const beatsPerBreath = block.beatsPerBreath || (block.scene === 'NV' ? 16 : 8);
        const halfBreathBeats = beatsPerBreath / 2; // 4 in FV, 8 in NV
        const safeBeat = Math.min(block.totalBeats - 1, Math.max(0, beatInCurrentBlock));
        const currentBreath = Math.min(block.totalBreaths, Math.floor(safeBeat / beatsPerBreath) + 1);
        const beatInBreath = (safeBeat % beatsPerBreath) + 1;
        const isInhale = beatInBreath <= halfBreathBeats;
        const phaseBeatNum = isInhale ? beatInBreath : (beatInBreath - halfBreathBeats);

        const canvasEl = document.getElementById('playerVisualCanvas');
        const titleEl = document.getElementById('stageBlockTitle');
        const subtitleEl = document.getElementById('stageBlockSubtitle');
        const phaseWordEl = document.getElementById('somaticPhaseWord');
        const orbEl = document.getElementById('looperBreathOrb');
        const nvBannerEl = document.getElementById('stageNVSideBanner');
        const nextPreviewEl = document.getElementById('stageNextBlockPreview');
        const timeRemEl = document.getElementById('stageBlockTimeRemaining');
        const subClockEl = document.getElementById('stageSubClockReadout');
        const totalTimeRemEl = document.getElementById('stageTotalTimeRemaining');

        const nvArtStageEl = document.getElementById('studioNVArtStage');
        const asanaHoldBadgeEl = document.getElementById('stageAsanaHoldBadge');
        const asanaHoldCountEl = document.getElementById('stageAsanaHoldCount');

        if (canvasEl) {
            const useSideLayout = sideBreathMode && (block.blockType === 'active_video' || block.blockType === 'nv_still' || block.blockType === 'relax');
            canvasEl.classList.toggle('side-breath-mode', useSideLayout);
        }

        const nextBlock = playlist[currentBlockIndex + 1];
        const queuedBlock = (queuedJumpBlockIndex !== null && playlist[queuedJumpBlockIndex]) ? playlist[queuedJumpBlockIndex] : null;
        const remLoopBeats = getBeatsUntilNextLoop();
        const nvState = block.blockType === 'nv_still' ? computeNVBlockState(block, currentBreath, safeBeat) : null;
        const isNVNextPosePreview = !!(nvState && nvState.isNextPoseTransition && nextBlock);

        const bpm = (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const beatSec = 60 / bpm;

        // During Nullvinyasa holds & transitions, show the clean pose/side title or "Transition to [Pose]"
        if (titleEl) {
            if (nvState && nvState.stageTitle) {
                titleEl.textContent = nvState.stageTitle;
            } else {
                titleEl.textContent = block.title;
            }
        }

        if (subtitleEl) {
            if (nvState && nvState.subtitleText) {
                subtitleEl.textContent = nvState.subtitleText;
                subtitleEl.style.display = 'block';
            } else {
                subtitleEl.textContent = '';
                subtitleEl.style.display = 'none';
            }
        }

        const nvImgEl = document.getElementById('studioNVImage');
        const visualTargetBlock = isNVNextPosePreview ? nextBlock : block;
        const studioPhotoSrc = getBlockStudioPhotoSrc(visualTargetBlock);
        const hasStudioPhoto = !!studioPhotoSrc;

        // 2-sided orientation logic:
        // - Transition into pose preview & RIGHT hold show 'R'
        // - SWITCH_SIDES transition & LEFT hold show 'L'
        // - Photos natively shot on Left (e.g. Swan) flip for 'R' and stay original for 'L'
        const isTwoSidedVisual = !!(visualTargetBlock && visualTargetBlock.sides === 2);
        const targetDisplaySide = isNVNextPosePreview
            ? 'R'
            : (nvState && (nvState.phase === 'LEFT' || nvState.phase === 'SWITCH_SIDES') ? 'L' : 'R');
        const photoDefaultSide = (visualTargetBlock && visualTargetBlock.imageDefaultSide)
            || (visualTargetBlock && visualTargetBlock.id === 'NV_SWAN' ? 'L' : 'R');
        const shouldFlipNVPhoto = isTwoSidedVisual && (targetDisplaySide !== photoDefaultSide);
        const shouldFlipNVArt = isTwoSidedVisual && (targetDisplaySide === 'L');

        if (nvImgEl) {
            if (hasStudioPhoto) {
                if (nvImgEl.getAttribute('src') !== studioPhotoSrc) {
                    nvImgEl.src = studioPhotoSrc;
                }
                nvImgEl.classList.add('active');
                nvImgEl.classList.toggle('side-left', shouldFlipNVPhoto);
                nvImgEl.classList.toggle('is-transition', !!(nvState && nvState.isTransition));
            } else {
                nvImgEl.classList.remove('active', 'side-left', 'is-transition');
            }
        }

        if (nvArtStageEl) {
            const showLineArt = (visualTargetBlock.blockType === 'nv_still' || visualTargetBlock.blockType === 'relax') && !hasStudioPhoto;
            if (showLineArt) {
                if (nvArtStageEl.dataset.poseId !== visualTargetBlock.id) {
                    nvArtStageEl.dataset.poseId = visualTargetBlock.id;
                    nvArtStageEl.innerHTML = getNVPoseLineArtSVG(visualTargetBlock.id, 'nv-lineart-svg');
                }
                nvArtStageEl.classList.add('active');
                nvArtStageEl.classList.toggle('center-layout', !sideBreathMode);
                nvArtStageEl.classList.toggle('side-left', shouldFlipNVArt);
                nvArtStageEl.classList.toggle('is-transition', !!(nvState && nvState.isTransition));
            } else {
                nvArtStageEl.classList.remove('active', 'side-left', 'is-transition');
            }
        }

        const activeBeatForBreath = (!isSessionActive && isLooperSetupMode) ? setupModeBeatCounter : safeBeat;
        const effectiveBeatInBreath = (activeBeatForBreath % beatsPerBreath) + 1;
        const effectiveIsInhale = effectiveBeatInBreath <= halfBreathBeats;
        const effectivePhaseBeatNum = effectiveIsInhale ? effectiveBeatInBreath : (effectiveBeatInBreath - halfBreathBeats);

        const preRollBadgeEl = document.getElementById('stagePreRollBadge');
        if (preRollBadgeEl) {
            preRollBadgeEl.style.display = (!isSessionActive && isLooperSetupMode) ? 'inline-flex' : 'none';
            if (!isSessionActive && isLooperSetupMode) {
                preRollBadgeEl.textContent = pendingPracticeStart
                    ? `Starting Next Loop (${remLoopBeats}b)`
                    : 'Looper Ready · Set Up Mix';
            }
        }

        const brandBackdropEl = document.getElementById('stageBrandBackdrop');
        const backdropThemeEl = document.getElementById('stageBackdropThemeLabel');
        const backdropCueEl = document.getElementById('stageBackdropCueText');
        const introBreathBarsEl = document.getElementById('stageIntroBreathBars');
        const backdropLooperBtn = document.getElementById('stageBackdropLooperBtn');
        const cornerWatermarkEl = document.getElementById('stageCornerWatermark');
        const activeVid = document.getElementById(`studioVideoSlot_${activeMediaSlot}`);
        const isVideoReady = block.blockType === 'active_video' && activeVid && activeVid.dataset.hasVideo === '1';
        const showBrandBackdrop = !isVideoReady && !hasStudioPhoto && block.blockType !== 'nv_still' && block.blockType !== 'relax';
        const isLiveIntro = showBrandBackdrop && isSessionActive && block.id === 'INTRO';
        const introRemBeats = block.totalBeats - safeBeat;
        const isIntroFadingOut = isLiveIntro && (introRemBeats <= 2 || (queuedJumpBlockIndex !== null && currentLoopBeat >= 14));

        if (brandBackdropEl) {
            brandBackdropEl.classList.toggle('active', showBrandBackdrop);
            brandBackdropEl.classList.toggle('center-layout', !sideBreathMode);
            brandBackdropEl.classList.toggle('fading-to-black', isIntroFadingOut);
            if (showBrandBackdrop) {
                brandBackdropEl.classList.toggle('is-intro-live', isLiveIntro);
                brandBackdropEl.classList.toggle('intro-inhale', isLiveIntro && effectiveIsInhale);
                brandBackdropEl.classList.toggle('intro-exhale', isLiveIntro && !effectiveIsInhale);
            }
        }
        if (cornerWatermarkEl) {
            cornerWatermarkEl.classList.toggle('is-hidden', showBrandBackdrop);
        }
        // Only update inner backdrop layout/text while backdrop is actually visible (prevents any layout jump while fading out)
        if (showBrandBackdrop) {
            if (backdropThemeEl) {
                if (isLiveIntro && posesData && posesData.families && posesData.families[selectedDayFamily]) {
                    const fam = posesData.families[selectedDayFamily];
                    backdropThemeEl.textContent = `${fam.dayName} · ${fam.code} · ${fam.name}`;
                    backdropThemeEl.style.display = 'block';
                } else {
                    backdropThemeEl.style.display = 'none';
                }
            }
            if (backdropCueEl) {
                let nextCueText = '';
                let nextCueKey = '';
                let isMantraLine = false;

                if (!isSessionActive && isLooperSetupMode) {
                    nextCueText = pendingPracticeStart
                        ? `Starting ${block.title} on the next loop...`
                        : `Looper is running. Press ${getStartPracticeLabel()} when ready, or adjust in Looper & Sound.`;
                    nextCueKey = pendingPracticeStart ? `pending_${block.id}` : `setup_${currentBlockIndex}`;
                } else if (!isSessionActive) {
                    nextCueText = `Press ${getStartPracticeLabel()} to begin, or open Looper & Sound to customize your mix.`;
                    nextCueKey = `idle_${currentBlockIndex}`;
                } else if (block.id === 'INTRO') {
                    const introCues = [
                        'Ground your feet on the mat.',
                        'Connect with your breath and engage the locks.',
                        'Enjoy the practice, and respect your body… always.',
                        '“Inhale, exhale, move.”'
                    ];
                    const stepIdx = Math.min(introCues.length - 1, Math.max(0, currentBreath - 1));
                    nextCueText = introCues[stepIdx];
                    nextCueKey = `intro_${stepIdx}`;
                    isMantraLine = stepIdx === introCues.length - 1;
                } else {
                    nextCueText = block.subtitle || '';
                    nextCueKey = `block_${block.id}`;
                }

                if (backdropCueEl.dataset.cueKey !== nextCueKey) {
                    backdropCueEl.dataset.cueKey = nextCueKey;
                    backdropCueEl.textContent = nextCueText;
                    backdropCueEl.classList.toggle('is-intro-mantra', isMantraLine);
                    if (isLiveIntro) {
                        backdropCueEl.classList.remove('is-intro-reveal');
                        void backdropCueEl.offsetWidth;
                        backdropCueEl.classList.add('is-intro-reveal');
                    } else {
                        backdropCueEl.classList.remove('is-intro-reveal');
                    }
                }
            }
            if (introBreathBarsEl) {
                if (isLiveIntro) {
                    introBreathBarsEl.style.display = 'inline-flex';
                    const totalIntroSteps = Math.max(1, block.totalBreaths || 4);
                    const clampedStep = Math.min(totalIntroSteps, Math.max(1, currentBreath));
                    introBreathBarsEl.querySelectorAll('.intro-breath-bar').forEach(bar => {
                        const stepNum = parseInt(bar.dataset.step, 10) || 1;
                        bar.style.display = stepNum <= totalIntroSteps ? '' : 'none';
                        bar.classList.toggle('is-done', stepNum < clampedStep);
                        bar.classList.toggle('is-current', stepNum === clampedStep);
                    });
                } else {
                    introBreathBarsEl.style.display = 'none';
                }
            }
        }
        if (backdropLooperBtn) {
            const showLooperShortcut = showBrandBackdrop && !isSessionActive && !pendingPracticeStart;
            backdropLooperBtn.style.display = showLooperShortcut ? 'inline-flex' : 'none';
        }

        if (phaseWordEl) {
            if (block.blockType === 'relax' && isSessionActive) {
                phaseWordEl.textContent = savasanaFadeTriggered ? 'Return' : 'Stillness';
            } else {
                phaseWordEl.textContent = effectiveIsInhale ? 'Inhale' : 'Exhale';
            }
        }

        // State of the Asana Breath Countdown (number-only during defined hold breath ranges)
        if (asanaHoldBadgeEl && asanaHoldCountEl) {
            const activeHold = (isSessionActive || beatInCurrentBlock > 0)
                ? computeActiveAsanaHold(block, safeBeat)
                : null;
            if (activeHold) {
                if (asanaHoldCountEl.textContent !== activeHold.displayValue) {
                    asanaHoldCountEl.textContent = activeHold.displayValue;
                }
                asanaHoldBadgeEl.classList.add('is-active');
            } else {
                asanaHoldBadgeEl.classList.remove('is-active');
            }
        }

        // Optional Per-Breath Visual Cue (zero DOM churn when unchanged or unused)
        const breathCueBadgeEl = document.getElementById('stageBreathCueBadge');
        if (breathCueBadgeEl) {
            const rawCue = (block.breathCues && (isSessionActive || beatInCurrentBlock > 0))
                ? (block.breathCues[String(currentBreath)] || '')
                : '';
            const nextCue = typeof rawCue === 'string' ? rawCue.trim() : '';
            if (breathCueBadgeEl.dataset.cueText !== nextCue) {
                breathCueBadgeEl.dataset.cueText = nextCue;
                breathCueBadgeEl.textContent = nextCue;
                breathCueBadgeEl.classList.toggle('is-active', nextCue.length > 0);
            }
        }

        if (orbEl) {
            if (!isSessionActive && !isLooperSetupMode) {
                lastOrbPhaseKey = 'idle';
                orbEl.style.transition = 'transform 400ms ease-out';
                orbEl.style.transform = 'scale(0.45)';
                orbEl.classList.remove('phase-inhale', 'phase-exhale');
            } else if (isSessionActive && block.blockType === 'relax') {
                const relaxPhaseKey = `${block.id}_relax_${effectiveIsInhale ? 'in' : 'out'}_${currentBreath}`;
                if (lastOrbPhaseKey !== relaxPhaseKey) {
                    lastOrbPhaseKey = relaxPhaseKey;
                    const durSec = (halfBreathBeats * beatSec).toFixed(3);
                    orbEl.style.transition = `transform ${durSec}s ease-in-out`;
                    orbEl.style.transform = effectiveIsInhale ? 'scale(0.85)' : 'scale(0.32)';
                }
            } else {
                const cycleId = isSessionActive ? `${block.id}_${currentBreath}` : `setup_${Math.floor(setupModeBeatCounter / beatsPerBreath)}`;
                const phaseKey = `${cycleId}_${effectiveIsInhale ? 'in' : 'out'}`;
                if (lastOrbPhaseKey !== phaseKey) {
                    lastOrbPhaseKey = phaseKey;
                    const remPhaseBeats = Math.max(1, halfBreathBeats - effectivePhaseBeatNum + 1);
                    const durSec = (remPhaseBeats * beatSec).toFixed(3);
                    orbEl.classList.toggle('phase-inhale', effectiveIsInhale);
                    orbEl.classList.toggle('phase-exhale', !effectiveIsInhale);
                    orbEl.style.transition = `transform ${durSec}s ease-in-out, background 350ms ease, border-color 350ms ease`;
                    orbEl.style.transform = effectiveIsInhale ? 'scale(1.0)' : 'scale(0.30)';
                }
            }
        }

        if (nextPreviewEl) {
            if (!isSessionActive && pendingPracticeStart) {
                nextPreviewEl.textContent = `Starting on Next Loop: ${block.title} (${remLoopBeats}b)`;
                nextPreviewEl.classList.add('is-nv-upcoming');
            } else if (queuedBlock) {
                nextPreviewEl.textContent = `Queued Next Loop: ${queuedBlock.title} (${remLoopBeats}b)`;
                nextPreviewEl.classList.add('is-nv-upcoming');
            } else if (isNVNextPosePreview) {
                nextPreviewEl.textContent = nvState.nextPoseLabel;
                nextPreviewEl.classList.add('is-nv-upcoming');
            } else {
                nextPreviewEl.textContent = nextBlock
                    ? `Next: ${nextBlock.title}`
                    : 'Final Section';
                nextPreviewEl.classList.remove('is-nv-upcoming');
            }
        }

        // Main Top-Right Clock: In Nullvinyasa, counts down ONLY the current pose hold time toward 0:00,
        // and then resets to the transition countdown (e.g. 0:29) during the transition phase!
        const activePhaseRemBeats = (nvState && typeof nvState.phaseRemBeats === 'number')
            ? nvState.phaseRemBeats
            : Math.max(0, block.totalBeats - safeBeat);
        const remSec = Math.max(0, activePhaseRemBeats * beatSec);
        if (timeRemEl) {
            timeRemEl.textContent = formatMinutesSeconds(remSec);
            timeRemEl.classList.toggle('is-transition-clock', !!(nvState && nvState.isTransition));
        }

        // Secondary Top-Right Sub-Clock (Used in Saddle Pose for the synchronized "One Side at a Time" countdown)
        if (subClockEl) {
            if (nvState && nvState.subClockRemBeats !== null) {
                const subSec = Math.max(0, nvState.subClockRemBeats * beatSec);
                subClockEl.textContent = `${nvState.subClockPrefix}: ${formatMinutesSeconds(subSec)}`;
                subClockEl.classList.toggle('is-switch-active', !!nvState.isHalfSaddleSwitch);
                subClockEl.style.display = 'inline-block';
            } else {
                subClockEl.textContent = '';
                subClockEl.classList.remove('is-switch-active');
                subClockEl.style.display = 'none';
            }
        }

        if (totalTimeRemEl) {
            let remainingTotalBeats = Math.max(0, block.totalBeats - safeBeat);
            for (let i = currentBlockIndex + 1; i < playlist.length; i++) {
                remainingTotalBeats += (playlist[i].totalBeats || 0);
            }
            const totalRemSec = remainingTotalBeats * beatSec;
            totalTimeRemEl.textContent = `Total ${formatMinutesSeconds(totalRemSec)}`;
        }
    }

    function getShortBlockLabel(block) {
        if (!block) return 'Practice';
        const shortMap = {
            INTRO: 'Intro',
            SUN_A_2X: 'Sun Sal A',
            SUN_B_2X: 'Sun Sal B',
            STANDING_BALANCE: 'Balance',
            PREP_SITTING: 'Seated Prep',
            WHEEL_POSE: 'Wheel Pose',
            SAVASANA: 'Savasana'
        };
        if (shortMap[block.id]) return shortMap[block.id];
        if (/^\d+[ABC]$/.test(block.id)) return block.id;
        return String(block.title || block.id).split('•')[0].split('(')[0].trim();
    }

    function getStartPracticeLabel() {
        if (currentBlockIndex > 0 && playlist[currentBlockIndex]) {
            return `Start from ${getShortBlockLabel(playlist[currentBlockIndex])}`;
        }
        return 'Start Practice';
    }

    function renderTransportButtonState() {
        const looperRunning = !!(window.LooperBridge && window.LooperBridge.getState().isPlaying);
        const mainBtn = document.getElementById('studioPlayPauseBtn');
        const bottomBtn = document.getElementById('bottomBarPlayBtn');
        const fsPlayBtn = document.getElementById('stageFsPlayBtn');
        const drawerPlayBtn = document.getElementById('drawerLooperPlayBtn');
        const remLoopBeats = getBeatsUntilNextLoop();
        const startLabel = getStartPracticeLabel();

        if (mainBtn) {
            mainBtn.classList.toggle('playing', !!(isSessionActive || pendingPracticeStart));
            if (isWaitingForSoundAssets) {
                mainBtn.textContent = 'Loading sounds…';
            } else if (pendingPracticeStart && !isSessionActive) {
                mainBtn.textContent = `Starting in ${remLoopBeats}b...`;
            } else {
                mainBtn.textContent = isSessionActive ? 'Pause Practice' : startLabel;
            }
        }
        if (bottomBtn) {
            if (isWaitingForSoundAssets) {
                bottomBtn.textContent = 'Loading sounds…';
            } else if (pendingPracticeStart && !isSessionActive) {
                bottomBtn.textContent = `Starting in ${remLoopBeats}b...`;
            } else {
                bottomBtn.textContent = isSessionActive ? 'Pause Practice' : startLabel;
            }
        }
        if (fsPlayBtn) {
            const nextState = isWaitingForSoundAssets
                ? 'loading'
                : ((pendingPracticeStart && !isSessionActive)
                    ? `pending:${remLoopBeats}`
                    : (isSessionActive ? 'pause' : `play:${startLabel}`));
            if (fsPlayBtn.dataset.iconState !== nextState) {
                fsPlayBtn.dataset.iconState = nextState;
                if (isWaitingForSoundAssets) {
                    fsPlayBtn.textContent = '…';
                    fsPlayBtn.title = 'Loading sounds…';
                    fsPlayBtn.setAttribute('aria-label', 'Loading sounds');
                } else if (pendingPracticeStart && !isSessionActive) {
                    fsPlayBtn.textContent = `${remLoopBeats}b`;
                    fsPlayBtn.title = `Starting in ${remLoopBeats} beats`;
                    fsPlayBtn.setAttribute('aria-label', `Starting in ${remLoopBeats} beats`);
                } else if (isSessionActive) {
                    fsPlayBtn.innerHTML = '<svg class="stage-btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
                    fsPlayBtn.title = 'Pause Practice';
                    fsPlayBtn.setAttribute('aria-label', 'Pause Practice');
                } else {
                    fsPlayBtn.innerHTML = '<svg class="stage-btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5-11-6.5z"/></svg>';
                    fsPlayBtn.title = startLabel;
                    fsPlayBtn.setAttribute('aria-label', startLabel);
                }
            }
        }
        if (drawerPlayBtn) {
            drawerPlayBtn.textContent = isWaitingForSoundAssets
                ? 'Loading sounds…'
                : (looperRunning ? 'Stop Looper' : 'Play Looper');
            drawerPlayBtn.classList.toggle('active', looperRunning);
        }
    }

    // --- RENDER SEQUENCE BUILDER & PLAYLIST QUEUE ---
    function renderBuilderUI() {
        if (!posesData) return;

        // 1. Render Day Theme Buttons (Mon 6ABC - Sun 12ABC)
        const dayWrap = document.getElementById('dayThemeScroller');
        if (dayWrap) {
            dayWrap.innerHTML = '';
            const orderedFamKeys = ['6', '7', '8', '9', '10', '11', '12'];
            orderedFamKeys.forEach(fKey => {
                const fam = posesData.families[fKey];
                if (!fam) return;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `day-btn ${selectedDayFamily === fKey ? 'active' : ''}`;
                btn.innerHTML = `
                    <span class="day-btn-day">${fam.dayName.slice(0, 3)}</span>
                    <span class="day-btn-code">${fam.code}</span>
                `;
                btn.onclick = () => {
                    selectedDayFamily = fKey;
                    // Load this day's theme poses and day-based Standing Balance default (Tue/Wed/Sun ON, others OFF)
                    includeStandingBalance = getDefaultStandingBalanceForFamily(fKey);
                    syncStandingBalanceToggleUI();
                    selectedSeatedPoseIds = new Set(Array.isArray(fam.poses) ? fam.poses : []);
                    showPoseLineageHint('');
                    if (Array.isArray(fam.defaultNV)) {
                        selectedNVPoseIds = fam.defaultNV.filter(id => posesData.nullvinyasa_pool[id] && !posesData.nullvinyasa_pool[id].hiddenFromUI);
                    }
                    rebuildPlaylist(false);
                    renderBuilderUI();
                };
                dayWrap.appendChild(btn);
            });
        }

        // 2. Render Seated Pose Matrix (All poses freely toggleable; A & B peers; C needs A or B in families 6,7,8,9,10,12)
        const extraMatrix = document.getElementById('extraPoseMatrix');
        if (extraMatrix) {
            extraMatrix.innerHTML = '';
            const primaryPoses = (posesData.families[selectedDayFamily] && posesData.families[selectedDayFamily].poses) || [];

            Object.values(posesData.poses).forEach(pose => {
                const fam = posesData.families[String(pose.family)];
                if (intentFilter !== 'all' && fam && fam.intent !== intentFilter) return;

                const isDayTheme = primaryPoses.includes(pose.id);
                const isSelected = selectedSeatedPoseIds.has(pose.id);
                const needsPrep = !isSelected && doesPoseRequireABPrep(pose) && !hasABPrepSelected(pose.family);
                const isNudged = nudgedPrepPoseIds.has(pose.id);

                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = [
                    'pose-chip-btn',
                    isSelected ? (isDayTheme ? 'primary-day' : 'selected') : '',
                    needsPrep ? 'requires-prep' : '',
                    isNudged ? 'prep-nudge' : ''
                ].filter(Boolean).join(' ');
                btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

                const asanaLabel = pose.asana ? `${pose.id}: ${pose.asana} — ` : '';
                const famStr = String(pose.family);
                btn.title = asanaLabel + (needsPrep
                    ? `Select ${famStr}A or ${famStr}B first to unlock ${pose.id}`
                    : (isSelected ? 'Click to remove from class' : 'Click to add to class'));

                btn.innerHTML = `
                    <span><strong>${pose.id}</strong> · ${fam ? fam.name : ''}</span>
                `;
                btn.onclick = () => toggleSeatedPoseWithLineage(pose.id);
                extraMatrix.appendChild(btn);
            });
        }

        // 3. Render Nullvinyasa (NV) Yin Pose Pool Selector as Visual Image Thumbnail Cards (Gravity Descent Order)
        const getNVPoseMasterRank = (nvId) => {
            const pool = posesData && posesData.nullvinyasa_pool;
            if (!pool) return 999;
            const item = pool[nvId];
            if (item && typeof item.sortOrder === 'number') return item.sortOrder;
            const idx = Object.keys(pool).indexOf(nvId);
            return idx >= 0 ? (idx + 1) * 10 : 999;
        };

        const nvMatrix = document.getElementById('nvPoseSelectorGrid');
        if (nvMatrix) {
            nvMatrix.innerHTML = '';
            const orderedNVList = Object.values(posesData.nullvinyasa_pool)
                .filter(nv => nv && nv.id && !nv.hiddenFromUI)
                .sort((a, b) => getNVPoseMasterRank(a.id) - getNVPoseMasterRank(b.id));

            orderedNVList.forEach(nv => {
                const nvOrderIdx = selectedNVPoseIds.indexOf(nv.id);
                const isSel = nvOrderIdx !== -1;
                const bPerSide = parseInt(nv.breathsPerSide, 10) || 8;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `nv-pose-card ${isSel ? 'selected' : ''}`;
                btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
                const isSaddle = (nv.id === 'NV_SADDLE' || !!nv.halfSaddleSupported);
                const saddleSplit = isSaddle ? getSaddleSplitConfig(bPerSide) : null;
                const breathTag = nv.sides === 2 ? `${bPerSide}B×2` : `${bPerSide}B`;
                btn.title = isSaddle
                    ? `${nv.title} · ${bPerSide}B Full (or ${saddleSplit.halfSideB}+${saddleSplit.switchB}+${saddleSplit.halfSideB} One Side)`
                    : `${nv.title} · ${nv.sides === 2 ? `${bPerSide} breaths per side` : `${bPerSide} breaths`}`;

                const photoSrc = getNVThumbPhotoSrc(nv);
                const fallbackSvg = getNVPoseLineArtSVG(nv.id, '');
                const orderBadgeHtml = isSel
                    ? `<span class="nv-pose-card-order">#${nvOrderIdx + 1}</span>`
                    : '';

                btn.innerHTML = `
                    <span class="nv-pose-card-fallback" style="${photoSrc ? 'display:none;' : ''}">${fallbackSvg}</span>
                    ${photoSrc ? `<img class="nv-pose-card-img" src="${photoSrc}" alt="${nv.title}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />` : ''}
                    <span class="nv-pose-card-scrim" aria-hidden="true"></span>
                    ${orderBadgeHtml}
                    <span class="nv-pose-card-footer">
                        <span class="nv-pose-card-title">${nv.title}</span>
                        <span class="nv-pose-card-breaths tabular-nums">${breathTag}</span>
                    </span>
                `;

                const imgEl = btn.querySelector('.nv-pose-card-img');
                const fbEl = btn.querySelector('.nv-pose-card-fallback');
                if (imgEl && fbEl) {
                    imgEl.onerror = () => {
                        imgEl.style.display = 'none';
                        fbEl.style.display = 'flex';
                    };
                }

                btn.onclick = () => {
                    if (selectedNVPoseIds.includes(nv.id)) {
                        if (selectedNVPoseIds.length > 1) {
                            selectedNVPoseIds = selectedNVPoseIds.filter(id => id !== nv.id);
                        }
                    } else {
                        // Auto-slot into the Gravity Descent order (while keeping manual drag/arrow reorders free afterward)
                        const newRank = getNVPoseMasterRank(nv.id);
                        const insertIdx = selectedNVPoseIds.findIndex(existingId => getNVPoseMasterRank(existingId) > newRank);
                        if (insertIdx !== -1) {
                            selectedNVPoseIds.splice(insertIdx, 0, nv.id);
                        } else {
                            selectedNVPoseIds.push(nv.id);
                        }
                    }
                    rebuildPlaylist(true);
                    renderBuilderUI();
                };
                nvMatrix.appendChild(btn);
            });
        }
    }

    function adjustNVPoseBreaths(nvId, delta) {
        if (!posesData || !posesData.nullvinyasa_pool || !posesData.nullvinyasa_pool[nvId]) return;
        const nv = posesData.nullvinyasa_pool[nvId];
        const isSaddle = (nv.id === 'NV_SADDLE' || !!nv.halfSaddleSupported);
        const cur = parseInt(nv.breathsPerSide, 10) || (isSaddle ? 12 : 8);
        const step = isSaddle ? (delta * 2) : delta;
        const minB = isSaddle ? 6 : 2;
        const next = Math.max(minB, Math.min(30, cur + step));
        if (next === cur) return;
        nv.breathsPerSide = next;
        savePosesDatabaseOverride();
        rebuildPlaylist(true);
        renderBuilderUI();
    }

    window.resetNVBreathsToFactory = function () {
        if (!posesData || !posesData.nullvinyasa_pool) return;
        Object.values(posesData.nullvinyasa_pool).forEach(nv => {
            if (!nv) return;
            nv.breathsPerSide = nv.factoryBreathsPerSide || (nv.id === 'NV_SADDLE' ? 12 : 8);
            nv.transitionBreaths = nv.sides === 2 ? 1 : 0;
            nv.poseTransitionBreaths = 2;
        });
        savePosesDatabaseOverride();
        rebuildPlaylist(true);
        renderBuilderUI();
        renderPoseConfigEditor();
    };

    function moveNVPoseInOrder(nvId, delta) {
        const idx = selectedNVPoseIds.indexOf(nvId);
        if (idx === -1) return;
        const targetIdx = idx + delta;
        if (targetIdx < 0 || targetIdx >= selectedNVPoseIds.length) return;
        const copy = [...selectedNVPoseIds];
        const [moved] = copy.splice(idx, 1);
        copy.splice(targetIdx, 0, moved);
        selectedNVPoseIds = copy;
        rebuildPlaylist(true);
        renderBuilderUI();
    }

    let draggedNVPoseId = null;

    function renderPlaylistUI() {
        const container = document.getElementById('playlistQueueContainer');
        if (!container) return;
        container.innerHTML = '';

        const bpm = (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const beatSec = 60 / bpm;

        const remLoopBeats = getBeatsUntilNextLoop();

        playlist.forEach((block, idx) => {
            const isNV = block.blockType === 'nv_still';
            const isSaddle = isNV && (block.id === 'NV_SADDLE' || !!block.halfSaddleSupported);
            const saddleSplit = isSaddle ? getSaddleSplitConfig(block.breathsPerSide) : null;
            const isQueuedNext = idx === queuedJumpBlockIndex;
            const nvIdx = isNV ? selectedNVPoseIds.indexOf(block.id) : -1;
            const row = document.createElement('div');
            row.className = `playlist-row ${idx === currentBlockIndex ? 'active' : ''} ${isQueuedNext ? 'queued-next' : ''} ${isNV ? 'nv-reorderable' : ''}`;
            const durSec = block.totalBeats * beatSec;

            const typeLabel = isNV
                ? (isSaddle
                    ? `Nullvinyasa · ${block.breathsPerSide}B Full (or ${saddleSplit.halfSideB}+${saddleSplit.switchB}+${saddleSplit.halfSideB} One Side) + 2B transition`
                    : `Nullvinyasa · ${block.sides === 2 ? `${block.breathsPerSide}B/side` : `${block.breathsPerSide}B hold`} + 2B transition`)
                : (block.blockType === 'relax' ? `${savasanaMinutes} min stillness + ${savasanaFadeSeconds}s fade` : (block.asana || 'Fullvinyasa'));

            const queuedBadgeHtml = isQueuedNext
                ? `<span class="playlist-queued-badge" title="Click row again to jump immediately">Next Loop · ${remLoopBeats}b</span>`
                : '';

            const nvStepperHtml = isNV ? `
                <div class="nv-breath-stepper" title="${isSaddle ? `Adjust Saddle breaths (${saddleSplit.halfSideB}B Side 1 + ${saddleSplit.switchB}B Change + ${saddleSplit.halfSideB}B Side 2)` : `Adjust hold breaths (${block.sides === 2 ? 'per side' : 'total hold'})`}">
                    <button type="button" class="nv-step-btn" data-nv-breath-step="-1" aria-label="Decrease breaths">−</button>
                    <span class="nv-step-val">${block.breathsPerSide}B${block.sides === 2 ? '/s' : ''}</span>
                    <button type="button" class="nv-step-btn" data-nv-breath-step="1" aria-label="Increase breaths">+</button>
                </div>
            ` : '';

            const reorderBtnsHtml = isNV ? `
                <div class="nv-order-controls" title="Reorder Nullvinyasa pose">
                    <button type="button" class="nv-move-btn" data-nv-move="-1" ${nvIdx <= 0 ? 'disabled' : ''} aria-label="Move NV pose up">▲</button>
                    <button type="button" class="nv-move-btn" data-nv-move="1" ${nvIdx >= selectedNVPoseIds.length - 1 ? 'disabled' : ''} aria-label="Move NV pose down">▼</button>
                </div>
            ` : '';

            row.innerHTML = `
                <div class="playlist-row-left">
                    ${isNV ? '<span class="nv-drag-handle" title="Drag to reorder NV pose">⋮⋮</span>' : ''}
                    <span class="playlist-index">${String(idx + 1).padStart(2, '0')}</span>
                    <div class="playlist-info">
                        <div class="playlist-title">${block.title} ${queuedBadgeHtml}</div>
                        <div class="playlist-meta">${typeLabel}</div>
                    </div>
                </div>
                <div class="playlist-right">
                    ${nvStepperHtml}
                    <div class="tabular-nums">${formatMinutesSeconds(durSec)}</div>
                    ${reorderBtnsHtml}
                </div>
            `;

            if (isNV) {
                row.draggable = true;
                row.addEventListener('dragstart', (e) => {
                    draggedNVPoseId = block.id;
                    row.classList.add('dragging');
                    if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                        try { e.dataTransfer.setData('text/plain', block.id); } catch (err) { }
                    }
                });
                row.addEventListener('dragend', () => {
                    draggedNVPoseId = null;
                    row.classList.remove('dragging');
                    container.querySelectorAll('.playlist-row.drag-over').forEach(el => el.classList.remove('drag-over'));
                });
                row.addEventListener('dragover', (e) => {
                    if (!draggedNVPoseId || draggedNVPoseId === block.id) return;
                    e.preventDefault();
                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                    row.classList.add('drag-over');
                });
                row.addEventListener('dragleave', () => {
                    row.classList.remove('drag-over');
                });
                row.addEventListener('drop', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    row.classList.remove('drag-over');
                    const fromId = draggedNVPoseId || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
                    draggedNVPoseId = null;
                    if (!fromId || fromId === block.id) return;
                    const fromIdx = selectedNVPoseIds.indexOf(fromId);
                    const toIdx = selectedNVPoseIds.indexOf(block.id);
                    if (fromIdx === -1 || toIdx === -1) return;
                    const nextOrder = [...selectedNVPoseIds];
                    const [item] = nextOrder.splice(fromIdx, 1);
                    nextOrder.splice(toIdx, 0, item);
                    selectedNVPoseIds = nextOrder;
                    rebuildPlaylist(true);
                    renderBuilderUI();
                });

                row.querySelectorAll('button[data-nv-breath-step]').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const delta = parseInt(btn.getAttribute('data-nv-breath-step'), 10);
                        adjustNVPoseBreaths(block.id, delta);
                    });
                });

                row.querySelectorAll('button[data-nv-move]').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const delta = parseInt(btn.getAttribute('data-nv-move'), 10);
                        moveNVPoseInOrder(block.id, delta);
                    });
                });
            }

            row.onclick = () => jumpToPlaylistBlock(idx);
            container.appendChild(row);
        });
    }

    // --- ADMIN VISUAL 8-BREATH HOLD & CUE GRID (2-BREATH LOOPER RHYTHM) + SYNCED VIDEO PREVIEW ---
    let activeBreathGridPoseId = 'SUN_A_2X';
    let lastClickedBreathGridNum = null;
    let selectedCueEditorBreathNum = null;
    let breathGridClickMode = 'seek'; // 'seek' (click seeks video, dblclick toggles hold) | 'mark' (click seeks + toggles hold)
    let breathPreviewPlayheadBreath = 1;
    let breathPreviewRate = 1;
    let breathPreviewBound = false;
    let breathPreviewLoadToken = 0;
    let poseMetadataUnlocked = false;
    let resetDefaultsConfirmTimer = null;
    let resetDefaultsArmed = false;
    const VIDEO_NATIVE_BREATH_SEC = 8 * (60 / 66); // Exact 66 BPM video breath length (7.272727s)

    function getEditableFVBlocks() {
        if (!posesData) return [];
        const warmupList = posesData.warmup ? Object.values(posesData.warmup) : [];
        const seatedList = posesData.poses ? Object.values(posesData.poses) : [];
        return [...warmupList, ...seatedList].filter(item => item && item.id);
    }

    function getBreathGridPoseObj(poseId) {
        if (!posesData || !poseId) return null;
        return (posesData.warmup && posesData.warmup[poseId])
            || (posesData.poses && posesData.poses[poseId])
            || null;
    }

    function holdsArrayToBreathSet(asanaHolds, totalBreaths) {
        const set = new Set();
        if (!Array.isArray(asanaHolds)) return set;
        asanaHolds.forEach(h => {
            if (!h) return;
            const startB = Math.max(1, Math.floor(Number(h.startBreath)));
            const endB = Math.min(totalBreaths, Math.floor(Number(h.endBreath)));
            if (!Number.isFinite(startB) || !Number.isFinite(endB) || endB < startB) return;
            for (let b = startB; b <= endB; b++) {
                set.add(b);
            }
        });
        return set;
    }

    function breathSetToHoldsArray(breathSet, totalBreaths) {
        const sorted = Array.from(breathSet)
            .map(n => parseInt(n, 10))
            .filter(n => Number.isFinite(n) && n >= 1 && n <= totalBreaths)
            .sort((a, b) => a - b);
        if (sorted.length === 0) return [];
        const ranges = [];
        let start = sorted[0];
        let prev = sorted[0];
        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i] === prev + 1) {
                prev = sorted[i];
            } else {
                ranges.push({ startBreath: start, endBreath: prev });
                start = sorted[i];
                prev = sorted[i];
            }
        }
        ranges.push({ startBreath: start, endBreath: prev });
        return ranges;
    }

    function getHoldCountdownMap(asanaHolds, totalBreaths) {
        const map = {};
        if (!Array.isArray(asanaHolds)) return map;
        asanaHolds.forEach(h => {
            if (!h) return;
            const startB = Math.max(1, Math.floor(Number(h.startBreath)));
            const endB = Math.min(totalBreaths, Math.floor(Number(h.endBreath)));
            if (!Number.isFinite(startB) || !Number.isFinite(endB) || endB < startB) return;
            const count = endB - startB + 1;
            for (let b = startB; b <= endB; b++) {
                map[b] = count - (b - startB);
            }
        });
        return map;
    }

    function formatBreathTimestamp(breathNum, bpm) {
        const safeBpm = bpm || 66;
        const sec = Math.max(0, (breathNum - 1) * 8 * (60 / safeBpm));
        return formatMinutesSeconds(sec);
    }

    function syncBreathGridMutation() {
        savePosesDatabaseOverride();
        rebuildPlaylist(true);
        renderStageHUD();
        renderBreathGridEditor();
        renderPoseConfigTableOnly();
    }

    function bindBreathPreviewEventsOnce() {
        if (breathPreviewBound) return;
        const vid = document.getElementById('breathGridPreviewVideo');
        if (!vid) return;
        breathPreviewBound = true;

        vid.addEventListener('timeupdate', () => updateBreathPreviewPlayheadUI(false));
        vid.addEventListener('seeked', () => updateBreathPreviewPlayheadUI(true));
        vid.addEventListener('play', () => updateBreathPreviewPlayButton());
        vid.addEventListener('pause', () => updateBreathPreviewPlayButton());
        vid.addEventListener('ended', () => updateBreathPreviewPlayButton());
        vid.addEventListener('click', () => window.toggleBreathPreviewPlay());
        vid.addEventListener('loadedmetadata', () => {
            vid.playbackRate = breathPreviewRate;
            updateBreathPreviewPlayheadUI(true);
        });
    }

    function updateBreathPreviewPlayButton() {
        const vid = document.getElementById('breathGridPreviewVideo');
        const btn = document.getElementById('breathPreviewPlayBtn');
        if (!btn) return;
        const isPlaying = !!(vid && !vid.paused && !vid.ended);
        btn.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
    }

    function stopBreathGridPreviewVideo() {
        const vid = document.getElementById('breathGridPreviewVideo');
        if (!vid) return;
        try { vid.pause(); } catch (e) { }
        updateBreathPreviewPlayButton();
    }

    async function loadBreathGridPreviewVideo(pose, forceReload = false) {
        if (activeViewTab !== 'editor') return;
        const vid = document.getElementById('breathGridPreviewVideo');
        const emptyEl = document.getElementById('breathPreviewEmptyMsg');
        if (!vid || !pose) return;

        bindBreathPreviewEventsOnce();

        if (!forceReload && vid.dataset.loadedPoseId === pose.id && vid.dataset.hasVideo === '1') {
            updateBreathPreviewPlayheadUI(true);
            return;
        }

        const myToken = ++breathPreviewLoadToken;
        try { vid.pause(); } catch (e) { }
        vid.dataset.loadedPoseId = pose.id;
        vid.dataset.hasVideo = '0';
        breathPreviewPlayheadBreath = 1;
        updateBreathPreviewPlayButton();

        if (!pose.videoUrl) {
            vid.removeAttribute('src');
            try { vid.load(); } catch (e) { }
            if (emptyEl) {
                emptyEl.textContent = `No video file configured for ${pose.id}.`;
                emptyEl.style.display = 'flex';
            }
            updateBreathPreviewPlayheadUI(true);
            return;
        }

        if (emptyEl) {
            emptyEl.textContent = `Loading ${pose.id} preview...`;
            emptyEl.style.display = 'flex';
        }

        try {
            const resolvedUrl = await resolveMediaSource(pose.videoUrl, false);
            if (myToken !== breathPreviewLoadToken || activeViewTab !== 'editor') return;

            if (!resolvedUrl) {
                if (emptyEl) {
                    emptyEl.textContent = `Video not found for ${pose.id} (${pose.videoUrl}).`;
                    emptyEl.style.display = 'flex';
                }
                updateBreathPreviewPlayheadUI(true);
                return;
            }

            vid.onerror = () => {
                if (myToken !== breathPreviewLoadToken) return;
                vid.dataset.hasVideo = '0';
                if (emptyEl) {
                    emptyEl.textContent = `No video available for ${pose.id} (${pose.videoUrl}).`;
                    emptyEl.style.display = 'flex';
                }
            };
            vid.onloadeddata = () => {
                if (myToken !== breathPreviewLoadToken) return;
                vid.dataset.hasVideo = '1';
                vid.playbackRate = breathPreviewRate;
                if (emptyEl) emptyEl.style.display = 'none';
                updateBreathPreviewPlayheadUI(true);
            };

            vid.src = resolvedUrl;
            vid.playbackRate = breathPreviewRate;
            vid.load();
        } catch (e) {
            if (myToken !== breathPreviewLoadToken) return;
            if (emptyEl) {
                emptyEl.textContent = `Could not load video preview for ${pose.id}.`;
                emptyEl.style.display = 'flex';
            }
        }
        updateBreathPreviewPlayheadUI(true);
    }

    function seekBreathPreviewToBreath(breathNum) {
        const pose = getBreathGridPoseObj(activeBreathGridPoseId);
        if (!pose) return;
        const totalBreaths = Math.max(1, parseInt(pose.totalBreaths, 10) || 16);
        const clampedB = Math.min(totalBreaths, Math.max(1, parseInt(breathNum, 10) || 1));
        breathPreviewPlayheadBreath = clampedB;

        const vid = document.getElementById('breathGridPreviewVideo');
        if (vid && vid.dataset.hasVideo === '1') {
            const targetSec = Math.max(0, (clampedB - 1) * VIDEO_NATIVE_BREATH_SEC + 0.08);
            const maxDur = Number.isFinite(vid.duration) && vid.duration > 0 ? Math.max(0, vid.duration - 0.1) : targetSec;
            try {
                vid.currentTime = Math.min(maxDur, targetSec);
            } catch (e) { }
        }
        updateBreathPreviewPlayheadUI(true);
    }

    function updateBreathPreviewPlayheadUI(forceCellSync = false) {
        const pose = getBreathGridPoseObj(activeBreathGridPoseId);
        if (!pose) return;

        const totalBreaths = Math.max(1, parseInt(pose.totalBreaths, 10) || 16);
        const vid = document.getElementById('breathGridPreviewVideo');
        const hasVideo = !!(vid && vid.dataset.hasVideo === '1');
        const curTime = hasVideo ? (vid.currentTime || 0) : ((breathPreviewPlayheadBreath - 1) * VIDEO_NATIVE_BREATH_SEC);
        const totalSec = totalBreaths * VIDEO_NATIVE_BREATH_SEC;

        const computedBreath = hasVideo
            ? Math.min(totalBreaths, Math.max(1, Math.floor((curTime + 0.03) / VIDEO_NATIVE_BREATH_SEC) + 1))
            : Math.min(totalBreaths, Math.max(1, breathPreviewPlayheadBreath));
        const phaseFrac = (curTime % VIDEO_NATIVE_BREATH_SEC) / VIDEO_NATIVE_BREATH_SEC;
        const phaseWord = phaseFrac < 0.5 ? 'Inhale' : 'Exhale';
        const barNum = Math.ceil(computedBreath / 2);

        const prevBreath = breathPreviewPlayheadBreath;
        breathPreviewPlayheadBreath = computedBreath;

        // Lightweight playhead class toggle without rebuilding the grid DOM
        if (forceCellSync || prevBreath !== computedBreath) {
            const rowsEl = document.getElementById('breathGridRows');
            if (rowsEl) {
                rowsEl.querySelectorAll('.breath-cell.is-playhead').forEach(el => {
                    if (parseInt(el.dataset.breathNum, 10) !== computedBreath) {
                        el.classList.remove('is-playhead');
                    }
                });
                const activeCell = rowsEl.querySelector(`.breath-cell[data-breath-num="${computedBreath}"]`);
                if (activeCell) activeCell.classList.add('is-playhead');
            }
        }

        const countdownMap = getHoldCountdownMap(pose.asanaHolds, totalBreaths);
        const countdownVal = countdownMap[computedBreath];
        const isHold = typeof countdownVal === 'number';
        const cueText = (pose.breathCues && typeof pose.breathCues[String(computedBreath)] === 'string')
            ? pose.breathCues[String(computedBreath)].trim()
            : '';

        const phaseBadge = document.getElementById('breathPreviewPhaseBadge');
        if (phaseBadge) {
            phaseBadge.textContent = `B${computedBreath} · Bar ${barNum} · ${phaseWord}`;
        }

        const holdBadge = document.getElementById('breathPreviewHoldBadge');
        if (holdBadge) {
            if (isHold) {
                holdBadge.textContent = String(countdownVal);
                holdBadge.style.display = 'inline-block';
            } else {
                holdBadge.style.display = 'none';
            }
        }

        const cueOverlay = document.getElementById('breathPreviewCueOverlay');
        if (cueOverlay) {
            if (cueText) {
                cueOverlay.textContent = cueText;
                cueOverlay.style.display = 'block';
            } else {
                cueOverlay.style.display = 'none';
            }
        }

        const posLabel = document.getElementById('breathPreviewPosLabel');
        if (posLabel) {
            posLabel.textContent = `Breath ${computedBreath} / ${totalBreaths} · Bar ${barNum} · ${phaseWord}`;
        }

        const timeLabel = document.getElementById('breathPreviewTimeLabel');
        if (timeLabel) {
            timeLabel.textContent = `${formatMinutesSeconds(curTime)} / ${formatMinutesSeconds(totalSec)}`;
        }

        const quickHoldBtn = document.getElementById('breathQuickHoldBtn');
        if (quickHoldBtn) {
            quickHoldBtn.textContent = isHold ? `✓ Hold on B${computedBreath} (Remove)` : `+ Mark Hold on B${computedBreath}`;
            quickHoldBtn.classList.toggle('is-marked', isHold);
        }

        const quickCueBtn = document.getElementById('breathQuickCueBtn');
        if (quickCueBtn) {
            quickCueBtn.textContent = cueText ? `✎ Edit Cue B${computedBreath}` : `✎ Cue B${computedBreath}`;
        }
    }

    window.toggleBreathPreviewPlay = function () {
        const vid = document.getElementById('breathGridPreviewVideo');
        if (!vid || vid.dataset.hasVideo !== '1') return;
        if (vid.paused || vid.ended) {
            vid.playbackRate = breathPreviewRate;
            vid.play().catch(() => { });
        } else {
            vid.pause();
        }
        updateBreathPreviewPlayButton();
    };

    window.stepBreathPreview = function (deltaBreaths) {
        const pose = getBreathGridPoseObj(activeBreathGridPoseId);
        if (!pose) return;
        const totalBreaths = Math.max(1, parseInt(pose.totalBreaths, 10) || 16);
        const target = Math.min(totalBreaths, Math.max(1, breathPreviewPlayheadBreath + deltaBreaths));
        seekBreathPreviewToBreath(target);
    };

    window.setBreathPreviewRate = function (rate) {
        const num = Number(rate) || 1;
        breathPreviewRate = num;
        const vid = document.getElementById('breathGridPreviewVideo');
        if (vid) vid.playbackRate = num;
        document.querySelectorAll('.breath-speed-btn').forEach(btn => {
            btn.classList.toggle('active', Number(btn.dataset.rate) === num);
        });
    };

    window.toggleBreathPreviewMute = function () {
        const vid = document.getElementById('breathGridPreviewVideo');
        const btn = document.getElementById('breathPreviewMuteBtn');
        if (!vid) return;
        vid.muted = !vid.muted;
        if (btn) {
            btn.textContent = vid.muted ? 'Muted' : 'Audio On';
            btn.classList.toggle('active', !vid.muted);
        }
    };

    window.setBreathGridClickMode = function (mode) {
        breathGridClickMode = mode === 'mark' ? 'mark' : 'seek';
        const seekBtn = document.getElementById('breathModeSeekBtn');
        const markBtn = document.getElementById('breathModeMarkBtn');
        const hintEl = document.getElementById('breathGridModeHint');
        if (seekBtn) seekBtn.classList.toggle('active', breathGridClickMode === 'seek');
        if (markBtn) markBtn.classList.toggle('active', breathGridClickMode === 'mark');
        if (hintEl) {
            hintEl.innerHTML = breathGridClickMode === 'mark'
                ? 'Rows of 8 breaths grouped in <strong>2-breath Looper pairs</strong>. <strong>Click any cell</strong> to seek video &amp; toggle its hold (<strong>Shift+Click</strong> for a range). Click <strong>✎</strong> for an optional cue.'
                : 'Rows of 8 breaths grouped in <strong>2-breath Looper pairs</strong>. <strong>Click any cell</strong> to jump the video there; <strong>double-click</strong> (or switch to <em>Mark Holds</em>) to toggle countdown holds. Click <strong>✎</strong> for an optional cue.';
        }
    };

    window.toggleHoldAtPreviewBreath = function () {
        toggleBreathHold(breathPreviewPlayheadBreath, false);
    };

    window.openCueEditorAtPreviewBreath = function () {
        openBreathCueEditor(breathPreviewPlayheadBreath);
    };

    function openBreathCueEditor(breathNum) {
        const pose = getBreathGridPoseObj(activeBreathGridPoseId);
        if (!pose) return;
        const totalBreaths = Math.max(1, parseInt(pose.totalBreaths, 10) || 16);
        if (breathNum < 1 || breathNum > totalBreaths) return;

        seekBreathPreviewToBreath(breathNum);
        selectedCueEditorBreathNum = breathNum;
        const bar = document.getElementById('breathCueEditorBar');
        const titleEl = document.getElementById('breathCueEditorTitle');
        const timeEl = document.getElementById('breathCueEditorTime');
        const inputEl = document.getElementById('breathCueTextInput');

        if (titleEl) titleEl.textContent = `${pose.id} · Breath ${breathNum}`;
        if (timeEl) timeEl.textContent = `@ ${formatBreathTimestamp(breathNum, 66)} (Bar ${Math.ceil(breathNum / 2)})`;
        if (inputEl) {
            const existing = (pose.breathCues && pose.breathCues[String(breathNum)]) || '';
            inputEl.value = existing;
            inputEl.onkeydown = (ev) => {
                if (ev.key === 'Enter') {
                    ev.preventDefault();
                    window.saveSelectedBreathCue();
                } else if (ev.key === 'Escape') {
                    ev.preventDefault();
                    window.closeBreathCueEditor();
                }
            };
        }
        if (bar) bar.style.display = 'flex';
        renderBreathGridEditor();
        if (inputEl) {
            inputEl.focus();
            inputEl.select();
        }
    }

    window.selectBreathGridPose = function (poseId, shouldScroll = false) {
        if (!poseId) return;
        activeBreathGridPoseId = poseId;
        lastClickedBreathGridNum = null;
        selectedCueEditorBreathNum = null;
        breathPreviewPlayheadBreath = 1;
        const bar = document.getElementById('breathCueEditorBar');
        if (bar) bar.style.display = 'none';
        renderBreathGridEditor();
        const pose = getBreathGridPoseObj(poseId);
        if (pose) loadBreathGridPreviewVideo(pose, true);
        if (shouldScroll) {
            const wb = document.getElementById('breathGridWorkbench');
            if (wb && wb.scrollIntoView) {
                wb.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    };

    window.stepBreathGridPose = function (delta) {
        const blocks = getEditableFVBlocks();
        if (blocks.length === 0) return;
        const curIdx = Math.max(0, blocks.findIndex(b => b.id === activeBreathGridPoseId));
        const nextIdx = (curIdx + delta + blocks.length) % blocks.length;
        window.selectBreathGridPose(blocks[nextIdx].id, false);
    };

    window.clearBreathGridPoseHolds = function () {
        const pose = getBreathGridPoseObj(activeBreathGridPoseId);
        if (!pose) return;
        delete pose.asanaHolds;
        lastClickedBreathGridNum = null;
        syncBreathGridMutation();
    };

    window.clearBreathGridPoseCues = function () {
        const pose = getBreathGridPoseObj(activeBreathGridPoseId);
        if (!pose) return;
        delete pose.breathCues;
        selectedCueEditorBreathNum = null;
        const bar = document.getElementById('breathCueEditorBar');
        if (bar) bar.style.display = 'none';
        syncBreathGridMutation();
    };

    window.saveSelectedBreathCue = function () {
        const pose = getBreathGridPoseObj(activeBreathGridPoseId);
        const inputEl = document.getElementById('breathCueTextInput');
        if (!pose || !selectedCueEditorBreathNum || !inputEl) return;

        const cleanText = inputEl.value.trim();
        if (!pose.breathCues || typeof pose.breathCues !== 'object') {
            pose.breathCues = {};
        }
        if (cleanText.length > 0) {
            pose.breathCues[String(selectedCueEditorBreathNum)] = cleanText;
        } else {
            delete pose.breathCues[String(selectedCueEditorBreathNum)];
            if (Object.keys(pose.breathCues).length === 0) {
                delete pose.breathCues;
            }
        }
        window.closeBreathCueEditor();
        syncBreathGridMutation();
    };

    window.clearSelectedBreathCue = function () {
        const inputEl = document.getElementById('breathCueTextInput');
        if (inputEl) inputEl.value = '';
        window.saveSelectedBreathCue();
    };

    window.closeBreathCueEditor = function () {
        selectedCueEditorBreathNum = null;
        const bar = document.getElementById('breathCueEditorBar');
        if (bar) bar.style.display = 'none';
        renderBreathGridEditor();
    };

    function toggleBreathHold(breathNum, shiftKey) {
        const pose = getBreathGridPoseObj(activeBreathGridPoseId);
        if (!pose) return;
        const totalBreaths = Math.max(1, parseInt(pose.totalBreaths, 10) || 16);
        const breathSet = holdsArrayToBreathSet(pose.asanaHolds, totalBreaths);
        const targetState = !breathSet.has(breathNum);

        if (shiftKey && lastClickedBreathGridNum !== null && lastClickedBreathGridNum >= 1 && lastClickedBreathGridNum <= totalBreaths) {
            const from = Math.min(lastClickedBreathGridNum, breathNum);
            const to = Math.max(lastClickedBreathGridNum, breathNum);
            for (let b = from; b <= to; b++) {
                if (targetState) breathSet.add(b);
                else breathSet.delete(b);
            }
        } else {
            if (targetState) breathSet.add(breathNum);
            else breathSet.delete(breathNum);
        }

        lastClickedBreathGridNum = breathNum;
        const nextRanges = breathSetToHoldsArray(breathSet, totalBreaths);
        if (nextRanges.length > 0) {
            pose.asanaHolds = nextRanges;
        } else {
            delete pose.asanaHolds;
        }
        syncBreathGridMutation();
    }

    function handleBreathCellClick(breathNum, shiftKey) {
        seekBreathPreviewToBreath(breathNum);
        if (breathGridClickMode === 'mark' || shiftKey) {
            toggleBreathHold(breathNum, shiftKey);
        } else {
            lastClickedBreathGridNum = breathNum;
        }
    }

    window.togglePoseMetadataLock = function () {
        poseMetadataUnlocked = !poseMetadataUnlocked;
        const btn = document.getElementById('toggleMetadataUnlockBtn');
        const tag = document.getElementById('metadataLockStatusTag');
        if (btn) {
            btn.textContent = poseMetadataUnlocked ? '🔒 Lock Metadata Fields' : '🔓 Unlock Metadata Fields';
            btn.classList.toggle('active', poseMetadataUnlocked);
        }
        if (tag) {
            tag.textContent = poseMetadataUnlocked ? 'Unlocked' : 'Read-Only';
            tag.classList.toggle('is-unlocked', poseMetadataUnlocked);
        }
        renderPoseConfigTableOnly();
    };

    function renderBreathGridEditor() {
        if (!posesData) return;
        const selectEl = document.getElementById('breathGridPoseSelect');
        const summaryEl = document.getElementById('breathGridSummary');
        const rowsEl = document.getElementById('breathGridRows');
        if (!selectEl || !rowsEl) return;

        const fvBlocks = getEditableFVBlocks();
        if (fvBlocks.length === 0) return;

        if (!fvBlocks.some(b => b.id === activeBreathGridPoseId)) {
            activeBreathGridPoseId = fvBlocks[0].id;
        }

        // Populate pose selector dropdown with live hold/cue counts
        selectEl.innerHTML = '';
        fvBlocks.forEach(item => {
            const opt = document.createElement('option');
            opt.value = item.id;
            const bCount = parseInt(item.totalBreaths, 10) || 16;
            const holdCount = Array.isArray(item.asanaHolds) ? item.asanaHolds.length : 0;
            const cueCount = (item.breathCues && typeof item.breathCues === 'object') ? Object.keys(item.breathCues).length : 0;
            const metaParts = [`${bCount}B`];
            if (holdCount > 0) metaParts.push(`${holdCount} hold${holdCount === 1 ? '' : 's'}`);
            if (cueCount > 0) metaParts.push(`${cueCount} cue${cueCount === 1 ? '' : 's'}`);
            opt.textContent = `${item.id} · ${item.title || item.id} (${metaParts.join(' · ')})`;
            if (item.id === activeBreathGridPoseId) opt.selected = true;
            selectEl.appendChild(opt);
        });

        const pose = getBreathGridPoseObj(activeBreathGridPoseId);
        if (!pose) return;

        const bpm = (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const totalBreaths = Math.max(1, parseInt(pose.totalBreaths, 10) || 16);
        const totalBars = totalBreaths / 2;
        const barsLabel = Number.isInteger(totalBars) ? `${totalBars}` : totalBars.toFixed(1);
        const totalDur = formatMinutesSeconds(totalBreaths * 8 * (60 / bpm));
        const countdownMap = getHoldCountdownMap(pose.asanaHolds, totalBreaths);
        const cuesObj = (pose.breathCues && typeof pose.breathCues === 'object') ? pose.breathCues : {};

        if (summaryEl) {
            summaryEl.innerHTML = '';
            const infoSpan = document.createElement('span');
            infoSpan.innerHTML = `<strong>${totalBreaths} Breaths</strong> (${barsLabel} Looper bars · ${totalDur} @ ${bpm} BPM)`;
            summaryEl.appendChild(infoSpan);

            const holds = Array.isArray(pose.asanaHolds) ? pose.asanaHolds : [];
            if (holds.length > 0) {
                holds.forEach(h => {
                    const chip = document.createElement('span');
                    chip.className = 'hold-chip';
                    const len = Math.max(1, (h.endBreath - h.startBreath) + 1);
                    chip.textContent = h.startBreath === h.endBreath
                        ? `B${h.startBreath} (1B)`
                        : `B${h.startBreath}–${h.endBreath} (${len}B)`;
                    summaryEl.appendChild(chip);
                });
            } else {
                const noneSpan = document.createElement('span');
                noneSpan.textContent = 'No countdown holds marked';
                summaryEl.appendChild(noneSpan);
            }
        }

        // Build rows of 8 breaths grouped into 4 clear 2-breath Looper pairs
        rowsEl.innerHTML = '';
        const totalRows = Math.ceil(totalBreaths / 8);

        for (let r = 0; r < totalRows; r++) {
            const rowStart = r * 8 + 1;
            const rowEnd = Math.min(totalBreaths, rowStart + 7);

            const rowEl = document.createElement('div');
            rowEl.className = 'breath-grid-row';

            const labelEl = document.createElement('div');
            labelEl.className = 'breath-grid-row-label tabular-nums';
            const rowTitle = document.createElement('strong');
            rowTitle.textContent = `B${rowStart}–${rowEnd}`;
            const rowTime = document.createElement('span');
            rowTime.textContent = formatBreathTimestamp(rowStart, bpm);
            labelEl.appendChild(rowTitle);
            labelEl.appendChild(rowTime);
            rowEl.appendChild(labelEl);

            const pairsWrap = document.createElement('div');
            pairsWrap.className = 'breath-grid-pairs';

            for (let p = 0; p < 4; p++) {
                const pairFirst = rowStart + (p * 2);
                const pairSecond = pairFirst + 1;
                const barNum = Math.ceil(pairFirst / 2);

                const pairEl = document.createElement('div');
                pairEl.className = `breath-pair-group${(barNum % 2 === 0) ? ' is-alt-bar' : ''}`;
                if (pairFirst > totalBreaths) {
                    pairEl.style.visibility = 'hidden';
                    pairEl.style.pointerEvents = 'none';
                }

                const barTag = document.createElement('div');
                barTag.className = 'breath-pair-bar-tag tabular-nums';
                const barName = document.createElement('span');
                barName.textContent = `Bar ${barNum}`;
                const barBeats = document.createElement('span');
                barBeats.textContent = '2B';
                barTag.appendChild(barName);
                barTag.appendChild(barBeats);
                pairEl.appendChild(barTag);

                const cellsWrap = document.createElement('div');
                cellsWrap.className = 'breath-pair-cells';

                [pairFirst, pairSecond].forEach(bNum => {
                    const cell = document.createElement('div');
                    if (bNum > totalBreaths) {
                        cell.className = 'breath-cell is-empty-slot';
                        cellsWrap.appendChild(cell);
                        return;
                    }

                    const countdownVal = countdownMap[bNum];
                    const isHold = typeof countdownVal === 'number';
                    const cueText = typeof cuesObj[String(bNum)] === 'string' ? cuesObj[String(bNum)].trim() : '';
                    const hasCue = cueText.length > 0;

                    cell.dataset.breathNum = String(bNum);
                    cell.className = 'breath-cell'
                        + (isHold ? ' is-hold' : '')
                        + (hasCue ? ' has-cue' : '')
                        + (breathPreviewPlayheadBreath === bNum ? ' is-playhead' : '')
                        + (selectedCueEditorBreathNum === bNum ? ' is-cue-selected' : '');
                    cell.title = `Breath ${bNum} (${formatBreathTimestamp(bNum, 66)} · Bar ${barNum})${isHold ? ` · Countdown: ${countdownVal}` : ''}${hasCue ? ` · Cue: ${cueText}` : ''} — Click to ${breathGridClickMode === 'mark' ? 'seek & toggle hold' : 'seek video (double-click to toggle hold)'}`;
                    cell.onclick = (ev) => handleBreathCellClick(bNum, ev.shiftKey);
                    cell.ondblclick = (ev) => {
                        ev.preventDefault();
                        if (breathGridClickMode === 'seek') {
                            toggleBreathHold(bNum, false);
                        }
                    };

                    // Top row: breath number + video timestamp
                    const topRow = document.createElement('div');
                    topRow.className = 'breath-cell-top';
                    const numEl = document.createElement('span');
                    numEl.className = 'breath-cell-num';
                    numEl.textContent = `B${bNum}`;
                    const tsEl = document.createElement('span');
                    tsEl.className = 'breath-cell-time';
                    tsEl.textContent = formatBreathTimestamp(bNum, 66);
                    topRow.appendChild(numEl);
                    topRow.appendChild(tsEl);

                    // Mid row: live countdown preview or quiet dot
                    const midRow = document.createElement('div');
                    midRow.className = 'breath-cell-mid';
                    if (isHold) {
                        const cdEl = document.createElement('span');
                        cdEl.className = 'breath-cell-countdown';
                        cdEl.textContent = String(countdownVal);
                        midRow.appendChild(cdEl);
                    } else {
                        const dotEl = document.createElement('span');
                        dotEl.className = 'breath-cell-dot';
                        midRow.appendChild(dotEl);
                    }

                    // Bottom row: optional cue text preview + edit cue trigger
                    const footRow = document.createElement('div');
                    footRow.className = 'breath-cell-foot';
                    const cuePreview = document.createElement('span');
                    cuePreview.className = 'breath-cell-cue-preview';
                    cuePreview.textContent = cueText;
                    const cueBtn = document.createElement('button');
                    cueBtn.type = 'button';
                    cueBtn.className = 'breath-cell-cue-btn';
                    cueBtn.textContent = '✎';
                    cueBtn.title = hasCue ? `Edit cue: "${cueText}"` : `Add optional visual cue on Breath ${bNum}`;
                    cueBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        openBreathCueEditor(bNum);
                    };
                    footRow.appendChild(cuePreview);
                    footRow.appendChild(cueBtn);

                    cell.appendChild(topRow);
                    cell.appendChild(midRow);
                    cell.appendChild(footRow);
                    cellsWrap.appendChild(cell);
                });

                pairEl.appendChild(cellsWrap);
                pairsWrap.appendChild(pairEl);
            }

            rowEl.appendChild(pairsWrap);
            rowsEl.appendChild(rowEl);
        }

        // Sync preview video & live playhead overlays
        loadBreathGridPreviewVideo(pose, false);
        updateBreathPreviewPlayheadUI(true);
    }

    // --- POSE CONFIG EDITOR & LOCAL MEDIA DROP TESTER (FOR JOCKE) ---
    function renderPoseConfigTableOnly() {
        if (!posesData) return;
        const tbody = document.getElementById('poseConfigTableBody');
        if (!tbody) return;
        tbody.innerHTML = '';

        const bpm = (window.LooperBridge && window.LooperBridge.getState().bpm) || 66;
        const beatSec = 60 / bpm;

        // 1. Warmup + Seated Poses (FV 8-beat breath)
        const fvBlocks = getEditableFVBlocks();

        fvBlocks.forEach(item => {
            const tr = document.createElement('tr');
            const breaths = parseInt(item.totalBreaths, 10) || 24;
            const beats = breaths * 8;
            const durStr = formatMinutesSeconds(beats * beatSec);
            const holdCount = Array.isArray(item.asanaHolds) ? item.asanaHolds.length : 0;
            const cueCount = (item.breathCues && typeof item.breathCues === 'object') ? Object.keys(item.breathCues).length : 0;
            let gridBtnLabel = 'Mark Grid';
            if (holdCount > 0 && cueCount > 0) gridBtnLabel = `${holdCount}H · ${cueCount}C`;
            else if (holdCount > 0) gridBtnLabel = `${holdCount} hold${holdCount === 1 ? '' : 's'}`;
            else if (cueCount > 0) gridBtnLabel = `${cueCount} cue${cueCount === 1 ? '' : 's'}`;

            const disAttr = poseMetadataUnlocked ? '' : 'disabled';

            tr.innerHTML = `
                <td class="tabular-nums"><strong>${item.id}</strong></td>
                <td><input type="text" value="${item.title || ''}" data-id="${item.id}" data-field="title" style="width:100%;min-width:170px;" ${disAttr} /></td>
                <td>
                    <select data-id="${item.id}" data-field="sides" ${disAttr}>
                        <option value="1" ${item.sides === 1 ? 'selected' : ''}>1-Sided</option>
                        <option value="2" ${item.sides === 2 ? 'selected' : ''}>2-Sided (R/L)</option>
                    </select>
                </td>
                <td><input type="number" min="1" max="200" value="${breaths}" data-id="${item.id}" data-field="totalBreaths" class="tabular-nums" style="width:74px;" ${disAttr} /></td>
                <td class="tabular-nums">${beats} beats · ${durStr}</td>
                <td>
                    <button type="button" class="btn-icon-step pose-grid-jump-btn ${holdCount > 0 || cueCount > 0 ? 'has-holds' : ''}" onclick="window.selectBreathGridPose('${item.id}', true)" title="Open ${item.id} in the 8-breath visual grid above">
                        ${gridBtnLabel}
                    </button>
                </td>
                <td><input type="text" value="${item.videoUrl || ''}" data-id="${item.id}" data-field="videoUrl" style="width:100%;min-width:165px;" ${disAttr} /></td>
                <td><input type="text" value="${item.audioUrl || ''}" data-id="${item.id}" data-field="audioUrl" style="width:100%;min-width:165px;" ${disAttr} /></td>
            `;
            tbody.appendChild(tr);
        });

        // 2. Nullvinyasa Poses (NV 16-beat breath — Excludes hiddenFromUI poses from UI table)
        Object.values(posesData.nullvinyasa_pool).forEach(nv => {
            if (!nv || !nv.id || nv.hiddenFromUI) return;
            const tr = document.createElement('tr');
            const bPerSide = parseInt(nv.breathsPerSide, 10) || 8;
            const sides = parseInt(nv.sides, 10) === 2 ? 2 : 1;
            const sideTrans = sides === 2 ? (parseInt(nv.transitionBreaths, 10) ?? 1) : 0;
            const poseTrans = parseInt(nv.poseTransitionBreaths, 10) ?? 2;
            const totalB = sides === 2 ? (bPerSide * 2 + sideTrans + poseTrans) : (bPerSide + poseTrans);
            const beats = totalB * 16;
            const durStr = formatMinutesSeconds(beats * beatSec);
            const disAttr = poseMetadataUnlocked ? '' : 'disabled';

            tr.innerHTML = `
                <td class="tabular-nums"><strong>${nv.id}</strong></td>
                <td><input type="text" value="${nv.title || ''}" data-id="${nv.id}" data-nv="1" data-field="title" style="width:100%;min-width:170px;" ${disAttr} /></td>
                <td>
                    <select data-id="${nv.id}" data-nv="1" data-field="sides" ${disAttr}>
                        <option value="1" ${sides === 1 ? 'selected' : ''}>1-Sided</option>
                        <option value="2" ${sides === 2 ? 'selected' : ''}>2-Sided (R/L)</option>
                    </select>
                </td>
                <td><input type="number" min="1" max="30" value="${bPerSide}" data-id="${nv.id}" data-nv="1" data-field="breathsPerSide" class="tabular-nums" style="width:74px;" ${disAttr} /></td>
                <td class="tabular-nums">${beats} beats · ${durStr} (NV)</td>
                <td style="color:var(--text-secondary);font-size:0.74rem;">NV Auto</td>
                <td colspan="2"><input type="text" value="${nv.imageUrl || ''}" data-id="${nv.id}" data-nv="1" data-field="imageUrl" style="width:100%;" placeholder="Studio/Images/..." ${disAttr} /></td>
            `;
            tbody.appendChild(tr);
        });

        tbody.querySelectorAll('input, select').forEach(inp => {
            inp.onchange = (e) => {
                if (!poseMetadataUnlocked) return;
                const el = e.target;
                const id = el.dataset.id;
                const field = el.dataset.field;
                const isNV = el.dataset.nv === '1';

                let targetObj = null;
                if (isNV) {
                    targetObj = posesData.nullvinyasa_pool[id];
                } else {
                    targetObj = posesData.warmup[id] || posesData.poses[id];
                }
                if (!targetObj) return;

                if (field === 'totalBreaths' || field === 'breathsPerSide' || field === 'sides') {
                    targetObj[field] = Math.max(1, parseInt(el.value, 10) || 1);
                    if (field === 'totalBreaths') {
                        targetObj.totalBeats = targetObj.totalBreaths * 8;
                        // Clamp any holds or cues that exceed the new breath count
                        if (Array.isArray(targetObj.asanaHolds)) {
                            const clamped = breathSetToHoldsArray(holdsArrayToBreathSet(targetObj.asanaHolds, targetObj.totalBreaths), targetObj.totalBreaths);
                            if (clamped.length > 0) targetObj.asanaHolds = clamped;
                            else delete targetObj.asanaHolds;
                        }
                        if (targetObj.breathCues && typeof targetObj.breathCues === 'object') {
                            Object.keys(targetObj.breathCues).forEach(k => {
                                if (parseInt(k, 10) > targetObj.totalBreaths) delete targetObj.breathCues[k];
                            });
                            if (Object.keys(targetObj.breathCues).length === 0) delete targetObj.breathCues;
                        }
                    }
                } else {
                    targetObj[field] = el.value.trim();
                }

                savePosesDatabaseOverride();
                [0, 1].forEach(s => {
                    const v = document.getElementById(`studioVideoSlot_${s}`);
                    const a = document.getElementById(`studioAudioSlot_${s}`);
                    if (v) v.dataset.blockId = '';
                    if (a) a.dataset.blockId = '';
                });
                rebuildPlaylist(true);
                renderBuilderUI();
                renderPoseConfigEditor();
            };
        });
    }

    function renderPoseConfigEditor() {
        if (!posesData) return;
        renderBreathGridEditor();
        renderPoseConfigTableOnly();
    }

    // Allows Jocke to drop local .mp4 / .mp3 / .jpg files from computer to test immediately before uploading to Firebase Storage
    function handleLocalFilesSelected(fileList) {
        if (!fileList || !fileList.length) return;
        const statusEl = document.getElementById('localMediaDropStatus');
        let matchedCount = 0;

        Array.from(fileList).forEach(file => {
            const blobUrl = URL.createObjectURL(file);
            const cleanName = file.name.toLowerCase();

            // Match against any videoUrl, audioUrl, or imageUrl ending with this filename
            const allItems = [
                ...Object.values(posesData.warmup),
                ...Object.values(posesData.poses),
                ...Object.values(posesData.nullvinyasa_pool)
            ];

            allItems.forEach(item => {
                ['videoUrl', 'audioUrl', 'imageUrl'].forEach(key => {
                    if (item[key] && item[key].toLowerCase().endsWith(cleanName)) {
                        localBlobMap[item[key]] = blobUrl;
                        matchedCount++;
                    }
                });
            });

            // Also index by Studio/Video/<name>, Studio/Audio/<name>, Studio/Images/<name>
            localBlobMap[`Studio/Video/${file.name}`] = blobUrl;
            localBlobMap[`Studio/Audio/${file.name}`] = blobUrl;
            localBlobMap[`Studio/Images/${file.name}`] = blobUrl;
        });

        if (statusEl) {
            statusEl.textContent = `Loaded ${fileList.length} local file(s) (${matchedCount} block path matches ready for instant playback).`;
        }
        [0, 1].forEach(s => {
            const v = document.getElementById(`studioVideoSlot_${s}`);
            const a = document.getElementById(`studioAudioSlot_${s}`);
            if (v) v.dataset.blockId = '';
            if (a) a.dataset.blockId = '';
        });
        const previewVid = document.getElementById('breathGridPreviewVideo');
        if (previewVid) previewVid.dataset.loadedPoseId = '';
        prepareBlockMedia(currentBlockIndex, true);
    }

    // --- UI NAVIGATION, TIER SWITCHING & SLIDE-UP DRAWER ---
    window.setStudioViewTab = function (tabName) {
        activeViewTab = tabName;
        ['player', 'editor', 'media'].forEach(t => {
            const navBtn = document.getElementById(`topNav_${t}`);
            if (navBtn) navBtn.classList.toggle('active', t === tabName);
        });

        const playerSec = document.getElementById('studioWorkspaceSection');
        const editorSec = document.getElementById('poseEditorSection');
        const mediaSec = document.getElementById('mediaStorageSection');

        if (playerSec) playerSec.style.display = tabName === 'player' ? 'grid' : 'none';
        if (editorSec) editorSec.style.display = tabName === 'editor' ? 'block' : 'none';
        if (mediaSec) mediaSec.style.display = tabName === 'media' ? 'block' : 'none';

        if (tabName === 'editor') {
            renderPoseConfigEditor();
        } else {
            stopBreathGridPreviewVideo();
        }
    };

    let adminTabsVisible = false;
    let webcamStream = null;
    let webcamMirrored = true;
    let webcamLayoutMode = 'docked'; // 'docked' (seamless #000 right side) | 'float' (draggable PiP)
    try {
        const savedMode = localStorage.getItem('fv_studio_webcam_layout');
        if (savedMode === 'docked' || savedMode === 'float') {
            webcamLayoutMode = savedMode;
        }
    } catch (e) { }
    let webcamWidthPct = 28;
    try {
        const savedPct = parseFloat(localStorage.getItem('fv_studio_webcam_width_pct'));
        if (Number.isFinite(savedPct) && savedPct >= 14 && savedPct <= 75) {
            webcamWidthPct = savedPct;
        }
    } catch (e) { }
    let selectedWebcamDeviceId = '';
    try {
        selectedWebcamDeviceId = localStorage.getItem('fv_studio_webcam_device_id') || '';
    } catch (e) { }
    let availableWebcamDevices = [];
    let webcamDeviceChangeBound = false;

    function applyWebcamLayoutMode() {
        const viewport = document.getElementById('playerViewport');
        const overlay = document.getElementById('studioWebcamOverlay');
        const modeBtn = document.getElementById('webcamLayoutModeBtn');
        const isDockedActive = !!(webcamStream && webcamLayoutMode === 'docked');

        if (viewport) {
            viewport.classList.toggle('has-docked-cam', isDockedActive);
        }
        if (overlay) {
            overlay.classList.toggle('is-docked', isDockedActive);
            if (isDockedActive) {
                overlay.style.left = '';
                overlay.style.top = '';
                overlay.style.right = '';
                overlay.style.bottom = '';
                overlay.style.width = '';
            } else {
                overlay.style.width = `${webcamWidthPct}%`;
            }
        }
        if (modeBtn) {
            modeBtn.textContent = webcamLayoutMode === 'docked' ? 'Float' : 'Dock';
            modeBtn.title = webcamLayoutMode === 'docked'
                ? 'Switch to floating draggable camera over full-width video'
                : 'Dock camera in seamless black side space so it never covers video';
        }
    }

    window.toggleWebcamLayoutMode = function () {
        webcamLayoutMode = webcamLayoutMode === 'docked' ? 'float' : 'docked';
        try { localStorage.setItem('fv_studio_webcam_layout', webcamLayoutMode); } catch (e) { }
        applyWebcamLayoutMode();
    };

    window.toggleAdminTabs = function (forceState) {
        adminTabsVisible = typeof forceState === 'boolean' ? forceState : !adminTabsVisible;
        document.querySelectorAll('.admin-only-tab').forEach(el => {
            el.style.display = adminTabsVisible ? '' : 'none';
        });
        const adminBtn = document.getElementById('adminUnlockBtn');
        if (adminBtn) {
            adminBtn.classList.toggle('active', adminTabsVisible);
            adminBtn.style.borderColor = adminTabsVisible ? 'var(--accent-amber)' : '';
            adminBtn.style.color = adminTabsVisible ? 'var(--accent-amber)' : '';
        }
        if (!adminTabsVisible && activeViewTab !== 'player') {
            window.setStudioViewTab('player');
        }
    };

    function syncFullscreenButtonLabels() {
        const viewport = document.getElementById('playerViewport');
        const isNativeFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
        const isCssFs = !!(viewport && viewport.classList.contains('is-fullscreen-stage'));
        const isFs = isNativeFs || isCssFs;

        const stageBtn = document.getElementById('stageFullscreenBtn');
        if (stageBtn) {
            const fsKey = isFs ? 'exit' : 'enter';
            if (stageBtn.dataset.iconState !== fsKey) {
                stageBtn.dataset.iconState = fsKey;
                stageBtn.innerHTML = isFs
                    ? '<svg class="stage-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>'
                    : '<svg class="stage-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
                stageBtn.title = isFs ? 'Exit Fullscreen (F)' : 'Fullscreen (F)';
                stageBtn.setAttribute('aria-label', isFs ? 'Exit Fullscreen' : 'Fullscreen');
            }
        }
        const topBtn = document.getElementById('tierBtnFullscreen');
        if (topBtn) {
            topBtn.textContent = isFs ? '✕ Exit Fullscreen' : '⛶ Fullscreen Video';
        }
    }

    window.togglePlayerFullscreen = async function (forceState) {
        const viewport = document.getElementById('playerViewport');
        if (!viewport) return;

        const isNativeFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
        const isCssFs = viewport.classList.contains('is-fullscreen-stage');
        const currentlyFs = isNativeFs || isCssFs;
        const shouldEnter = typeof forceState === 'boolean' ? forceState : !currentlyFs;

        if (shouldEnter) {
            if (activeViewTab !== 'player') {
                window.setStudioViewTab('player');
            }
            viewport.classList.add('is-fullscreen-stage');
            try {
                if (viewport.requestFullscreen) {
                    await viewport.requestFullscreen();
                } else if (viewport.webkitRequestFullscreen) {
                    viewport.webkitRequestFullscreen();
                }
            } catch (e) {
                // Iframe may block native OS fullscreen; .is-fullscreen-stage keeps it 100vw x 100vh edge-to-edge
            }
        } else {
            viewport.classList.remove('is-fullscreen-stage');
            try {
                if (document.fullscreenElement && document.exitFullscreen) {
                    await document.exitFullscreen();
                } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
                    document.webkitExitFullscreen();
                }
            } catch (e) { }
        }
        syncFullscreenButtonLabels();
    };

    document.addEventListener('fullscreenchange', () => {
        const viewport = document.getElementById('playerViewport');
        if (!document.fullscreenElement && viewport) {
            viewport.classList.remove('is-fullscreen-stage');
        }
        syncFullscreenButtonLabels();
    });

    document.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
        if (e.key === 'Escape') {
            const viewport = document.getElementById('playerViewport');
            if (viewport && viewport.classList.contains('is-fullscreen-stage')) {
                window.togglePlayerFullscreen(false);
            }
        } else if (e.key === 'f' || e.key === 'F') {
            e.preventDefault();
            window.togglePlayerFullscreen();
        }
    });

    window.setStudioTierMode = function () {
        // Legacy no-op shim; replaced by Builder View + YouTube-style Fullscreen
    };

    function formatWebcamLabel(rawLabel, index) {
        const cleaned = String(rawLabel || '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim();
        return cleaned || `Camera ${index + 1}`;
    }

    async function refreshWebcamDeviceList(activeDeviceId = '') {
        const selectEl = document.getElementById('webcamDeviceSelect');
        const liveTextEl = document.getElementById('webcamLiveText');
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
            if (selectEl) selectEl.style.display = 'none';
            if (liveTextEl) liveTextEl.style.display = 'inline';
            return [];
        }
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            availableWebcamDevices = devices.filter(d => d.kind === 'videoinput');
            if (selectEl) {
                selectEl.innerHTML = '';
                availableWebcamDevices.forEach((dev, idx) => {
                    const opt = document.createElement('option');
                    opt.value = dev.deviceId;
                    opt.textContent = formatWebcamLabel(dev.label, idx);
                    selectEl.appendChild(opt);
                });
                const chosenId = activeDeviceId || selectedWebcamDeviceId;
                if (chosenId && availableWebcamDevices.some(d => d.deviceId === chosenId)) {
                    selectEl.value = chosenId;
                }
                const showPicker = availableWebcamDevices.length > 1;
                selectEl.style.display = showPicker ? 'inline-block' : 'none';
                if (liveTextEl) liveTextEl.style.display = showPicker ? 'none' : 'inline';
            }
            return availableWebcamDevices;
        } catch (err) {
            console.warn('[FV Studio] Unable to enumerate video devices:', err);
            return [];
        }
    }

    async function openWebcamStream(preferredDeviceId = '') {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('Camera API not available');
        }
        // Always stop the previous stream first so Windows / DirectShow / OBS Virtual Camera releases cleanly
        if (webcamStream) {
            webcamStream.getTracks().forEach(t => t.stop());
            webcamStream = null;
        }

        const attempts = [];
        if (preferredDeviceId) {
            attempts.push({ video: { deviceId: { exact: preferredDeviceId }, width: { ideal: 640 }, height: { ideal: 360 } }, audio: false });
            attempts.push({ video: { deviceId: { exact: preferredDeviceId } }, audio: false });
        }
        attempts.push({ video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' }, audio: false });
        attempts.push({ video: true, audio: false });

        let lastErr = null;
        for (const constraints of attempts) {
            try {
                return await navigator.mediaDevices.getUserMedia(constraints);
            } catch (err) {
                lastErr = err;
                if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
                    throw err;
                }
            }
        }
        throw lastErr || new Error('Unable to open camera');
    }

    function applyAutoMirrorForCameraLabel(label) {
        const videoEl = document.getElementById('studioWebcamVideo');
        if (!videoEl || !label) return;
        const shouldUnmirror = /obs|virtual|back|rear|environment/i.test(label);
        webcamMirrored = !shouldUnmirror;
        videoEl.classList.toggle('mirrored', webcamMirrored);
    }

    window.toggleStudioWebcam = async function (forceState) {
        const overlay = document.getElementById('studioWebcamOverlay');
        const videoEl = document.getElementById('studioWebcamVideo');
        const btn = document.getElementById('studioWebcamToggleBtn');
        if (!overlay || !videoEl) return;

        const shouldEnable = typeof forceState === 'boolean' ? forceState : !webcamStream;

        if (!shouldEnable) {
            if (webcamStream) {
                webcamStream.getTracks().forEach(t => t.stop());
                webcamStream = null;
            }
            videoEl.srcObject = null;
            overlay.style.display = 'none';
            applyWebcamLayoutMode();
            if (btn) {
                btn.classList.remove('active');
                btn.textContent = 'Live Cam';
            }
            return;
        }

        try {
            webcamStream = await openWebcamStream(selectedWebcamDeviceId);
            const activeTrack = webcamStream.getVideoTracks()[0];
            const activeSettings = activeTrack && typeof activeTrack.getSettings === 'function' ? activeTrack.getSettings() : {};
            const activeId = activeSettings.deviceId || selectedWebcamDeviceId || '';
            if (activeId) {
                selectedWebcamDeviceId = activeId;
                try { localStorage.setItem('fv_studio_webcam_device_id', activeId); } catch (e) { }
            }
            if (activeTrack && activeTrack.label) {
                applyAutoMirrorForCameraLabel(activeTrack.label);
            }

            videoEl.srcObject = webcamStream;
            overlay.style.display = 'block';
            applyWebcamLayoutMode();
            await videoEl.play().catch(() => { });
            await refreshWebcamDeviceList(activeId);

            if (!webcamDeviceChangeBound && navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
                webcamDeviceChangeBound = true;
                navigator.mediaDevices.addEventListener('devicechange', () => {
                    if (webcamStream) {
                        const track = webcamStream.getVideoTracks()[0];
                        const curId = (track && typeof track.getSettings === 'function' && track.getSettings().deviceId) || selectedWebcamDeviceId;
                        refreshWebcamDeviceList(curId);
                    }
                });
            }

            if (btn) {
                btn.classList.add('active');
                btn.textContent = 'Live Cam: ON';
            }
        } catch (err) {
            console.warn('[FV Studio] Webcam access error:', err);
            if (btn) {
                const prev = btn.textContent;
                btn.textContent = 'Cam Blocked';
                setTimeout(() => { btn.textContent = prev; }, 2200);
            }
        }
    };

    window.switchStudioWebcamDevice = async function (deviceId) {
        if (!deviceId) return;
        const videoEl = document.getElementById('studioWebcamVideo');
        if (!videoEl) return;
        selectedWebcamDeviceId = deviceId;
        try { localStorage.setItem('fv_studio_webcam_device_id', deviceId); } catch (e) { }
        try {
            webcamStream = await openWebcamStream(deviceId);
            const activeTrack = webcamStream.getVideoTracks()[0];
            const activeSettings = activeTrack && typeof activeTrack.getSettings === 'function' ? activeTrack.getSettings() : {};
            const activeId = activeSettings.deviceId || deviceId;
            if (activeTrack && activeTrack.label) {
                applyAutoMirrorForCameraLabel(activeTrack.label);
            }
            videoEl.srcObject = webcamStream;
            await videoEl.play().catch(() => { });
            await refreshWebcamDeviceList(activeId);
        } catch (err) {
            console.warn('[FV Studio] Unable to switch camera:', err);
        }
    };

    window.toggleWebcamMirror = function () {
        webcamMirrored = !webcamMirrored;
        const videoEl = document.getElementById('studioWebcamVideo');
        if (videoEl) {
            videoEl.classList.toggle('mirrored', webcamMirrored);
        }
    };

    function initWebcamDrag() {
        const overlay = document.getElementById('studioWebcamOverlay');
        const viewport = document.getElementById('playerViewport');
        if (!overlay || !viewport) return;

        overlay.style.width = `${webcamWidthPct}%`;

        let mode = null; // 'move' | 'resize-se' | 'resize-sw'
        let startX = 0;
        let startY = 0;
        let startLeft = 0;
        let startTop = 0;
        let startWidth = 0;
        let startRightEdge = 0;

        const getPoint = (e) => {
            if (e.touches && e.touches.length) {
                return { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }
            return { x: e.clientX || 0, y: e.clientY || 0 };
        };

        const onStart = (e) => {
            if (webcamLayoutMode === 'docked') return;
            if (e.target.closest('button, select, option')) return;
            const handle = e.target.closest('.webcam-resize-handle');
            const pt = getPoint(e);
            const vRect = viewport.getBoundingClientRect();
            const oRect = overlay.getBoundingClientRect();
            if (vRect.width <= 0 || vRect.height <= 0) return;

            startX = pt.x;
            startY = pt.y;
            startLeft = oRect.left - vRect.left;
            startTop = oRect.top - vRect.top;
            startWidth = oRect.width;
            startRightEdge = startLeft + startWidth;

            overlay.style.right = 'auto';
            overlay.style.bottom = 'auto';
            overlay.style.left = `${(startLeft / vRect.width) * 100}%`;
            overlay.style.top = `${(startTop / vRect.height) * 100}%`;

            if (handle) {
                const dir = handle.getAttribute('data-resize-dir') || 'se';
                mode = dir === 'sw' ? 'resize-sw' : 'resize-se';
                overlay.classList.add('resizing');
            } else {
                mode = 'move';
            }
            e.preventDefault();
        };

        const onMove = (e) => {
            if (!mode) return;
            const pt = getPoint(e);
            const vRect = viewport.getBoundingClientRect();
            if (vRect.width <= 0 || vRect.height <= 0) return;

            if (mode === 'move') {
                const oRect = overlay.getBoundingClientRect();
                const maxLeft = Math.max(0, vRect.width - oRect.width);
                const maxTop = Math.max(0, vRect.height - oRect.height);
                const nextLeft = Math.min(maxLeft, Math.max(0, startLeft + (pt.x - startX)));
                const nextTop = Math.min(maxTop, Math.max(0, startTop + (pt.y - startY)));
                overlay.style.left = `${(nextLeft / vRect.width) * 100}%`;
                overlay.style.top = `${(nextTop / vRect.height) * 100}%`;
                return;
            }

            const dx = pt.x - startX;
            const dy = pt.y - startY;
            const minWidthPx = Math.max(150, vRect.width * 0.14);
            const maxByViewportHeight = Math.max(minWidthPx, (vRect.height - startTop) * (16 / 9));

            if (mode === 'resize-se') {
                const delta = Math.abs(dx) >= Math.abs(dy * (16 / 9)) ? dx : dy * (16 / 9);
                const maxWidthPx = Math.min(vRect.width * 0.75, vRect.width - startLeft, maxByViewportHeight);
                const nextWidth = Math.min(maxWidthPx, Math.max(minWidthPx, startWidth + delta));
                webcamWidthPct = Math.round(((nextWidth / vRect.width) * 100) * 10) / 10;
                overlay.style.width = `${webcamWidthPct}%`;
            } else if (mode === 'resize-sw') {
                const delta = Math.abs(dx) >= Math.abs(dy * (16 / 9)) ? -dx : dy * (16 / 9);
                const maxWidthPx = Math.min(vRect.width * 0.75, startRightEdge, maxByViewportHeight);
                const nextWidth = Math.min(maxWidthPx, Math.max(minWidthPx, startWidth + delta));
                const nextLeft = Math.max(0, startRightEdge - nextWidth);
                webcamWidthPct = Math.round(((nextWidth / vRect.width) * 100) * 10) / 10;
                overlay.style.width = `${webcamWidthPct}%`;
                overlay.style.left = `${(nextLeft / vRect.width) * 100}%`;
            }
        };

        const onEnd = () => {
            if (!mode) return;
            if (mode.startsWith('resize')) {
                overlay.classList.remove('resizing');
                try {
                    localStorage.setItem('fv_studio_webcam_width_pct', String(webcamWidthPct));
                } catch (e) { }
            }
            mode = null;
        };

        overlay.addEventListener('mousedown', onStart);
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onEnd);
        overlay.addEventListener('touchstart', onStart, { passive: false });
        window.addEventListener('touchmove', onMove, { passive: false });
        window.addEventListener('touchend', onEnd);

        // Also make the Inhale/Exhale Breathing Circle directly draggable on the 16:9 canvas
        const breathFocus = document.getElementById('stageCenterFocus');
        const breathFrame = breathFocus ? breathFocus.querySelector('.looper-breath-frame') : null;
        if (breathFocus && breathFrame) {
            let bDragging = false;
            let bStartX = 0;
            let bStartY = 0;
            let bStartLeft = 0;
            let bStartTop = 0;

            const onBreathDown = (e) => {
                bDragging = true;
                const vRect = viewport.getBoundingClientRect();
                const fRect = breathFrame.getBoundingClientRect();
                bStartX = e.clientX ?? (e.touches && e.touches[0].clientX) ?? 0;
                bStartY = e.clientY ?? (e.touches && e.touches[0].clientY) ?? 0;
                bStartLeft = fRect.left - vRect.left;
                bStartTop = fRect.top - vRect.top;
                breathFocus.style.position = 'absolute';
                breathFocus.style.margin = '0';
                breathFocus.style.padding = '0';
                breathFocus.style.left = `${bStartLeft}px`;
                breathFocus.style.top = `${bStartTop}px`;
                const btn = document.getElementById('stageLayoutToggleBtn');
                if (btn) btn.textContent = 'Breath: Custom';
                e.preventDefault();
            };

            const onBreathMove = (e) => {
                if (!bDragging) return;
                const clientX = e.clientX ?? (e.touches && e.touches[0].clientX) ?? 0;
                const clientY = e.clientY ?? (e.touches && e.touches[0].clientY) ?? 0;
                const vRect = viewport.getBoundingClientRect();
                const fRect = breathFrame.getBoundingClientRect();
                const maxLeft = Math.max(0, vRect.width - fRect.width);
                const maxTop = Math.max(0, vRect.height - fRect.height);
                const nextLeft = Math.min(maxLeft, Math.max(0, bStartLeft + (clientX - bStartX)));
                const nextTop = Math.min(maxTop, Math.max(0, bStartTop + (clientY - bStartY)));
                breathFocus.style.left = `${nextLeft}px`;
                breathFocus.style.top = `${nextTop}px`;
            };

            const onBreathUp = () => {
                bDragging = false;
            };

            breathFrame.addEventListener('mousedown', onBreathDown);
            window.addEventListener('mousemove', onBreathMove);
            window.addEventListener('mouseup', onBreathUp);
            breathFrame.addEventListener('touchstart', onBreathDown, { passive: false });
            window.addEventListener('touchmove', onBreathMove, { passive: false });
            window.addEventListener('touchend', onBreathUp);
        }
    }

    window.toggleLooperDrawer = async function (forceState) {
        const sheet = document.getElementById('looperDrawerSheet');
        const backdrop = document.getElementById('looperDrawerBackdrop');
        if (!sheet || !backdrop) return;
        const willOpen = typeof forceState === 'boolean' ? forceState : !sheet.classList.contains('open');
        if (willOpen) {
            const viewport = document.getElementById('playerViewport');
            const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || (viewport && viewport.classList.contains('is-fullscreen-stage')));
            if (isFs && typeof window.togglePlayerFullscreen === 'function') {
                window.togglePlayerFullscreen(false);
            }
        }
        sheet.classList.toggle('open', willOpen);
        backdrop.classList.toggle('open', willOpen);

        if (willOpen) {
            // Auto-start the Looper in setup mode when opening Looper & Sound before practice starts
            if (window.LooperBridge && !isSessionActive && !isWaitingForSoundAssets && !window.LooperBridge.getState().isPlaying) {
                const st = window.LooperBridge.getState();
                if (!st.assetsReady && typeof window.LooperBridge.waitForAssetsReady === 'function') {
                    isWaitingForSoundAssets = true;
                    renderTransportButtonState();
                    await window.LooperBridge.waitForAssetsReady(15000);
                    isWaitingForSoundAssets = false;
                }
                if (sheet.classList.contains('open') && !isSessionActive && !window.LooperBridge.getState().isPlaying) {
                    isLooperSetupMode = true;
                    pendingPracticeStart = false;
                    queuedJumpBlockIndex = null;
                    setupModeBeatCounter = 0;
                    currentLoopBeat = 0;
                    const block = playlist[currentBlockIndex] || playlist[0];
                    applyBlockLooperSceneAndStage(block);
                    await window.LooperBridge.start();
                }
                renderTransportButtonState();
                renderStageHUD();
            }
            syncQuickLooperControlsUI();
            renderStudioFlowChainEditor();
        } else {
            // When closing the drawer, return the Looper to the current class block's scene
            // while keeping any FV / NV / RELAX session tweaks safely saved for when the class reaches them.
            // Queue the scene switch to the next Step 0 loop seam if playing so the Flow Chain never shifts mid-loop.
            if (window.LooperBridge) {
                const curBlock = playlist[currentBlockIndex] || playlist[0];
                const stNow = window.LooperBridge.getState();
                if (curBlock && curBlock.scene && stNow.scene !== curBlock.scene) {
                    if (stNow.isPlaying && typeof window.LooperBridge.queueSceneForSeam === 'function') {
                        window.LooperBridge.queueSceneForSeam(curBlock.scene);
                    } else {
                        window.LooperBridge.setScene(curBlock.scene, true);
                    }
                }
            }
            renderTransportButtonState();
            renderStageHUD();
        }
    };

    window.selectDrawerLooperScene = function (sceneKey) {
        if (!window.LooperBridge) return;
        window.LooperBridge.setScene(sceneKey, true);
        syncQuickLooperControlsUI();
        renderStudioFlowChainEditor();
    };

    window.resetCurrentDrawerScene = function () {
        if (!window.LooperBridge || typeof window.LooperBridge.resetSceneToFactory !== 'function') return;
        const st = window.LooperBridge.getState();
        window.LooperBridge.resetSceneToFactory(st.scene);
        syncQuickLooperControlsUI();
        renderStudioFlowChainEditor();
    };

    window.toggleDrawerLooperPlay = async function () {
        if (!window.LooperBridge || isWaitingForSoundAssets) return;
        const st = window.LooperBridge.getState();
        if (st.isPlaying) {
            if (isSessionActive) {
                document.getElementById('studioPlayPauseBtn')?.click();
                return;
            }
            isLooperSetupMode = false;
            pendingPracticeStart = false;
            queuedJumpBlockIndex = null;
            await window.LooperBridge.stop();
        } else {
            if (!st.assetsReady && typeof window.LooperBridge.waitForAssetsReady === 'function') {
                isWaitingForSoundAssets = true;
                renderTransportButtonState();
                await window.LooperBridge.waitForAssetsReady(15000);
                isWaitingForSoundAssets = false;
            }
            isLooperSetupMode = !isSessionActive;
            pendingPracticeStart = false;
            setupModeBeatCounter = 0;
            currentLoopBeat = 0;
            await window.LooperBridge.start();
        }
        renderTransportButtonState();
        renderStageHUD();
    };

    function getCleanPosesJsonString() {
        if (!posesData) return '{}';
        const cleanCopy = JSON.parse(JSON.stringify(posesData));
        delete cleanCopy._nvSchemaVersion;
        delete cleanCopy._asanaHoldsVersion;
        return JSON.stringify(cleanCopy, null, 2);
    }

    window.copyPosesJsonToClipboard = function () {
        if (!posesData) return;
        const str = getCleanPosesJsonString();
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(str).then(() => {
                const btn = document.getElementById('copyPosesJsonBtn');
                if (btn) {
                    const orig = btn.textContent;
                    btn.textContent = 'Copied poses.json!';
                    setTimeout(() => { btn.textContent = orig; }, 2000);
                }
            });
        }
    };

    window.downloadPosesJsonFile = function () {
        if (!posesData) return;
        const blob = new Blob([getCleanPosesJsonString()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'poses.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    window.resetPosesJsonToDefaults = async function () {
        const btn = document.getElementById('resetPosesDefaultsBtn');
        if (!resetDefaultsArmed) {
            resetDefaultsArmed = true;
            if (btn) {
                btn.textContent = 'Click Again to Confirm Reset';
                btn.style.borderColor = 'rgba(200, 157, 84, 0.75)';
                btn.style.color = '#F4D599';
            }
            if (resetDefaultsConfirmTimer) clearTimeout(resetDefaultsConfirmTimer);
            resetDefaultsConfirmTimer = setTimeout(() => {
                resetDefaultsArmed = false;
                if (btn) {
                    btn.textContent = 'Reset All to Factory poses.json';
                    btn.style.borderColor = '';
                    btn.style.color = '';
                }
            }, 4000);
            return;
        }

        resetDefaultsArmed = false;
        if (resetDefaultsConfirmTimer) {
            clearTimeout(resetDefaultsConfirmTimer);
            resetDefaultsConfirmTimer = null;
        }
        if (btn) {
            btn.textContent = 'Reset All to Factory poses.json';
            btn.style.borderColor = '';
            btn.style.color = '';
        }

        localStorage.removeItem(STORAGE_OVERRIDE_KEY);
        posesData = null;
        await loadPosesDatabase();
        rebuildPlaylist(false);
        renderBuilderUI();
        renderPoseConfigEditor();
    };

    window.applyDronePreset = function (presetLabel) {
        if (!window.LooperBridge) return;
        const qm = window.LooperBridge.setDroneQuickMix(presetLabel);
        if (!qm) return;

        const droneSlider = document.getElementById('quickDroneSlider');
        const droneLbl = document.getElementById('quickDroneVal');
        if (droneSlider) droneSlider.value = String(qm.droneVol);
        if (droneLbl) droneLbl.textContent = `${qm.droneVol}%`;

        document.querySelectorAll('.drone-preset-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.preset === presetLabel);
        });
    };

    window.copyFlowChainCodeToClipboard = function () {
        if (!window.LooperBridge) return;
        const code = window.LooperBridge.exportFlowChainCode();
        if (!code) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(code).then(() => {
                const btn = document.getElementById('copyFlowChainBtn');
                if (btn) {
                    const orig = btn.textContent;
                    btn.textContent = 'Copied Chain JS Code!';
                    setTimeout(() => { btn.textContent = orig; }, 2000);
                }
            });
        }
    };

    function renderStudioFlowChainEditor() {
        const container = document.getElementById('studioFlowChainTableBody');
        if (!container || !window.LooperBridge) return;
        const cfg = window.LooperBridge.getFlowChainConfig();
        if (!cfg || !cfg.stages) return;

        const enChk = document.getElementById('flowChainEnabledToggle');
        const syncChk = document.getElementById('flowChainSyncDrumsToggle');
        if (enChk) enChk.checked = !!cfg.enabled;
        if (syncChk) syncChk.checked = !!cfg.syncDrums;

        container.innerHTML = '';
        Object.keys(cfg.stages).forEach(stageKey => {
            const stg = cfg.stages[stageKey];
            const isAct = cfg.activeStage === stageKey;
            const tr = document.createElement('tr');
            if (isAct) tr.style.background = 'rgba(200, 157, 84, 0.12)';

            const carrierOptions = Object.keys(cfg.carriers).map(hz => {
                const sel = String(stg.freq) === String(hz) ? 'selected' : '';
                return `<option value="${hz}" ${sel}>${cfg.carriers[hz]}</option>`;
            }).join('');

            const feelOptions = Object.keys(cfg.feels).map(fKey => {
                const sel = stg.feel === fKey ? 'selected' : '';
                return `<option value="${fKey}" ${sel}>${cfg.feels[fKey]}</option>`;
            }).join('');

            tr.innerHTML = `
                <td>
                    <button type="button" class="btn-icon-step" style="min-height:32px;padding:0 0.6rem;${isAct ? 'border-color:var(--accent-amber);color:var(--accent-amber);' : ''}" data-jump-stage="${stageKey}">
                        Stage ${stageKey} ${isAct ? '●' : ''}
                    </button>
                </td>
                <td>
                    <select data-stage="${stageKey}" data-field="freq" style="width:100%;min-width:165px;">
                        ${carrierOptions}
                    </select>
                </td>
                <td>
                    <select data-stage="${stageKey}" data-field="feel" style="width:100%;min-width:130px;">
                        ${feelOptions}
                    </select>
                </td>
                <td>
                    <select data-stage="${stageKey}" data-field="loops" class="tabular-nums">
                        ${[0.5, 1, 1.5, 2, 3, 4, 6, 8].map(l => `<option value="${l}" ${Number(stg.loops) === l ? 'selected' : ''}>${l} ${l === 1 ? 'Loop' : 'Loops'}</option>`).join('')}
                    </select>
                </td>
            `;
            container.appendChild(tr);
        });

        container.querySelectorAll('button[data-jump-stage]').forEach(btn => {
            btn.onclick = () => {
                const sKey = btn.dataset.jumpStage;
                window.LooperBridge.setFlowStage(sKey);
                renderStudioFlowChainEditor();
            };
        });

        container.querySelectorAll('select[data-stage]').forEach(sel => {
            sel.onchange = () => {
                window.LooperBridge.updateFlowChainStageConfig(sel.dataset.stage, sel.dataset.field, sel.value);
                renderStudioFlowChainEditor();
            };
        });
    }

    const BRAND_STYLE_PRESETS = [
        {
            key: 'classic_lila',
            btnLabel: 'Logo: Classic + Lila',
            primarySrc: '../images/fullvinyasa_logo_web_white.png',
            primaryInvert: false,
            showSecondary: true,
            secondarySrc: '../images/the_school_of_lila_logo_black_no_background.png',
            stageMainSrc: '../images/fullvinyasa_logo_web_white.png',
            stageMainInvert: false,
            showStageSub: true,
            cornerSrc: '../images/fullvinyasa_logo_web_white.png',
            cornerInvert: false
        },
        {
            key: 'classic_solo',
            btnLabel: 'Logo: Classic FV Solo',
            primarySrc: '../images/fullvinyasa_logo_web_white.png',
            primaryInvert: false,
            showSecondary: false,
            secondarySrc: '../images/the_school_of_lila_logo_black_no_background.png',
            stageMainSrc: '../images/fullvinyasa_logo_web_white.png',
            stageMainInvert: false,
            showStageSub: false,
            cornerSrc: '../images/fullvinyasa_logo_web_white.png',
            cornerInvert: false
        },
        {
            key: 'fv2025_lila',
            btnLabel: 'Logo: 2025 Line-Art + Lila',
            primarySrc: '../images/FV_logo_2025.png',
            primaryInvert: true,
            showSecondary: true,
            secondarySrc: '../images/the_school_of_lila_logo_black_no_background.png',
            stageMainSrc: '../images/FV_logo_2025.png',
            stageMainInvert: true,
            showStageSub: true,
            cornerSrc: '../images/fullvinyasa_logo_web_white.png',
            cornerInvert: false
        },
        {
            key: 'lila_primary',
            btnLabel: 'Logo: School of Lila',
            primarySrc: '../images/the_school_of_lila_logo_black_no_background.png',
            primaryInvert: true,
            showSecondary: true,
            secondarySrc: '../images/fullvinyasa_logo_web_white.png',
            stageMainSrc: '../images/the_school_of_lila_logo_black_no_background.png',
            stageMainInvert: true,
            showStageSub: true,
            cornerSrc: '../images/fullvinyasa_logo_web_white.png',
            cornerInvert: false
        }
    ];

    window.cycleStudioBrandStyle = function () {
        brandStyleIndex = (brandStyleIndex + 1) % BRAND_STYLE_PRESETS.length;
        const preset = BRAND_STYLE_PRESETS[brandStyleIndex];

        const btn = document.getElementById('brandLogoCycleBtn');
        const topPrimary = document.getElementById('topbarPrimaryLogo');
        const topDivider = document.getElementById('topbarLilaDivider');
        const topSecondary = document.getElementById('topbarSecondaryLogo');
        const stageMain = document.getElementById('stageBackdropMainLogo');
        const stageSub = document.getElementById('stageBackdropSubLogo');
        const corner = document.getElementById('stageCornerWatermark');

        if (btn) btn.textContent = preset.btnLabel;
        if (topPrimary) {
            topPrimary.src = preset.primarySrc;
            topPrimary.style.filter = (preset.key === 'lila_primary') ? 'brightness(0) invert(1)' : '';
            topPrimary.classList.toggle('invert-dark-to-light', preset.key === 'fv2025_lila');
        }
        if (topDivider) {
            topDivider.style.display = preset.showSecondary ? '' : 'none';
        }
        if (topSecondary) {
            topSecondary.style.display = preset.showSecondary ? '' : 'none';
            topSecondary.src = preset.secondarySrc;
            topSecondary.style.filter = (preset.key === 'lila_primary') ? 'none' : 'brightness(0) invert(1)';
        }
        if (stageMain) {
            stageMain.src = preset.stageMainSrc;
            stageMain.style.filter = (preset.key === 'lila_primary') ? 'brightness(0) invert(1)' : '';
            stageMain.classList.toggle('invert-dark-to-light', preset.key === 'fv2025_lila');
        }
        if (stageSub) {
            stageSub.style.display = preset.showStageSub ? '' : 'none';
            stageSub.src = (preset.key === 'lila_primary')
                ? '../images/fullvinyasa_logo_web_white.png'
                : '../images/the_school_of_lila_logo_black_no_background.png';
            stageSub.style.filter = (preset.key === 'lila_primary') ? 'none' : 'brightness(0) invert(1)';
        }
        if (corner) {
            corner.src = preset.cornerSrc;
            corner.classList.toggle('invert-dark-to-light', !!preset.cornerInvert);
        }
    };

    // --- INITIALIZE FV STUDIO ---
    async function initFVStudio() {
        [
            ['topbarPrimaryLogo', 'topbar'],
            ['stageBackdropMainLogo', 'backdrop'],
            ['stageCornerWatermark', 'watermark']
        ].forEach(([id, slot]) => {
            const img = document.getElementById(id);
            if (img && img.complete && img.naturalWidth === 0) {
                window.handleStudioLogoError(img, slot);
            }
        });

        await loadPosesDatabase();
        refreshAllFirebaseStudioImages(true);

        if (window.LooperBridge) {
            window.LooperBridge.init();
            window.LooperBridge.onBeat(handleMasterClockBeat);
            window.LooperBridge.onStateChange(st => {
                if (!st.isPlaying) {
                    isLooperSetupMode = false;
                    isSessionActive = false;
                    pendingPracticeStart = false;
                    queuedJumpBlockIndex = null;
                }
                renderTransportButtonState();
                updateHeaderSummaryMetrics();
                const bottomStatus = document.getElementById('bottomBarStatusText');
                if (bottomStatus) {
                    bottomStatus.textContent = `${st.scene} Scene · Stage ${st.stage} (${st.carrierHz} Hz) · 66 BPM`;
                }
                syncQuickLooperControlsUI();
                renderStudioFlowChainEditor();
                renderStageHUD();
            });
            if (typeof window.LooperBridge.onSceneApplied === 'function') {
                window.LooperBridge.onSceneApplied(({ scene, mixer }) => {
                    syncQuickLooperControlsUI(mixer, scene);
                    renderStudioFlowChainEditor();
                    renderStageHUD();
                });
            }
        }

        rebuildPlaylist(false);
        renderBuilderUI();
        setTimeout(renderStudioFlowChainEditor, 250);
        window.setStudioTierMode('builder');
        initWebcamDrag();

        // Start Practice (When Looper is already running from Looper & Sound, launches cleanly on Beat 1 of the next loop;
        // clicking a second time while queued launches immediately; from idle, cold-starts Looper + Intro in 1 click)
        const playPauseAction = async () => {
            if (!window.LooperBridge || isWaitingForSoundAssets) return;
            const st = window.LooperBridge.getState();

            if (!isSessionActive) {
                const looperAlreadyRunning = isLooperSetupMode || st.isPlaying;

                if (looperAlreadyRunning && !pendingPracticeStart) {
                    // Queue practice start for Beat 1 (beatInLoop === 0) of the upcoming loop
                    pendingPracticeStart = true;
                    isLooperSetupMode = true;
                    prepareBlockMedia(currentBlockIndex, true);
                    const block = playlist[currentBlockIndex];
                    if (currentLoopBeat >= 13 && block && block.scene) {
                        if (typeof window.LooperBridge.queueSceneForSeam === 'function') {
                            window.LooperBridge.queueSceneForSeam(block.scene);
                        }
                    }
                    renderTransportButtonState();
                    renderStageHUD();
                    return;
                }

                // Wait briefly for real Firebase Storage audio samples before cold-starting
                if (!st.isPlaying && !st.assetsReady && typeof window.LooperBridge.waitForAssetsReady === 'function') {
                    isWaitingForSoundAssets = true;
                    renderTransportButtonState();
                    await window.LooperBridge.waitForAssetsReady(15000);
                    isWaitingForSoundAssets = false;
                }

                // Cold start (Looper wasn't running yet) OR second-click immediate start override
                pendingPracticeStart = false;
                isLooperSetupMode = false;
                isSessionActive = true;
                beatInCurrentBlock = 0;
                blockStartAudioTime = (typeof window.LooperBridge.getAudioCurrentTime === 'function')
                    ? window.LooperBridge.getAudioCurrentTime()
                    : null;

                const block = playlist[currentBlockIndex];
                applyBlockLooperSceneAndStage(block);
                if (!window.LooperBridge.getState().isPlaying) {
                    await window.LooperBridge.start();
                }
                if (typeof window.LooperBridge.alignStepToBeat === 'function') {
                    window.LooperBridge.alignStepToBeat(0);
                }
                triggerActiveSlotMediaPlayback(0);
            } else {
                await window.LooperBridge.stop();
                isSessionActive = false;
                isLooperSetupMode = false;
                pendingPracticeStart = false;
                queuedJumpBlockIndex = null;
                stopSavasanaTimer();
                pauseAllSlotMedia();
                renderPlaylistUI();
            }
            renderTransportButtonState();
            renderStageHUD();
        };

        // Immediately resync video & beat clock when returning from another browser tab
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && isSessionActive && window.LooperBridge) {
                const audioNow = typeof window.LooperBridge.getAudioCurrentTime === 'function'
                    ? window.LooperBridge.getAudioCurrentTime()
                    : null;
                const bpm = window.LooperBridge.getState().bpm || 66;
                const beatSec = 60 / bpm;
                if (audioNow !== null && blockStartAudioTime !== null) {
                    const elapsedSec = Math.max(0, audioNow - blockStartAudioTime);
                    beatInCurrentBlock = Math.floor((elapsedSec / beatSec) + 0.15);
                }
                if (typeof window.LooperBridge.alignStepToBeat === 'function') {
                    window.LooperBridge.alignStepToBeat(beatInCurrentBlock);
                }
                syncActiveVideoToMasterClock(beatInCurrentBlock);
                renderStageHUD();
            }
        });

        document.getElementById('studioPlayPauseBtn')?.addEventListener('click', playPauseAction);
        document.getElementById('bottomBarPlayBtn')?.addEventListener('click', playPauseAction);

        document.getElementById('studioPrevBlockBtn')?.addEventListener('click', () => {
            const baseIdx = (isSessionActive && queuedJumpBlockIndex !== null) ? queuedJumpBlockIndex : currentBlockIndex;
            jumpToPlaylistBlock(Math.max(0, baseIdx - 1));
        });
        document.getElementById('studioNextBlockBtn')?.addEventListener('click', () => {
            const baseIdx = (isSessionActive && queuedJumpBlockIndex !== null) ? queuedJumpBlockIndex : currentBlockIndex;
            jumpToPlaylistBlock(Math.min(playlist.length - 1, baseIdx + 1));
        });

        // Instruction Voice Volume Slider
        const voiceSlider = document.getElementById('instructionVoiceSlider');
        const voiceValLbl = document.getElementById('instructionVoiceValue');
        if (voiceSlider) {
            voiceSlider.addEventListener('input', (e) => {
                const pct = parseInt(e.target.value, 10) || 0;
                const norm = pct / 100;
                if (voiceValLbl) voiceValLbl.textContent = `${pct}%`;
                if (window.LooperBridge) {
                    if (typeof window.LooperBridge.setChannelPercent === 'function') {
                        window.LooperBridge.setChannelPercent('Instruction', pct);
                    } else {
                        window.LooperBridge.setInstructionVolume(norm);
                    }
                }
                [0, 1].forEach(slot => {
                    const a = document.getElementById(`studioAudioSlot_${slot}`);
                    if (a && a.dataset.routedToBus !== '1') a.volume = norm;
                });
            });
        }

        // Builder Controls
        document.getElementById('standingBalanceToggle')?.addEventListener('change', (e) => {
            includeStandingBalance = !!e.target.checked;
            rebuildPlaylist(true);
        });

        document.getElementById('sequencingStructureSelect')?.addEventListener('change', (e) => {
            sequencingStructure = e.target.value;
            rebuildPlaylist(true);
        });

        document.getElementById('intentFilterSelect')?.addEventListener('change', (e) => {
            intentFilter = e.target.value;
            renderBuilderUI();
        });

        document.getElementById('savasanaMinutesSelect')?.addEventListener('change', (e) => {
            savasanaMinutes = parseInt(e.target.value, 10) || 3;
            rebuildPlaylist(true);
        });

        // Slide-Up Looper Drawer Quick Sliders (Locked at 66 BPM)
        document.getElementById('quickGrooveSelect')?.addEventListener('change', (e) => {
            if (window.LooperBridge) {
                window.LooperBridge.setMasterGroove(e.target.value);
                renderStudioFlowChainEditor();
                syncDrumSlotsQuickUI();
            }
        });
        document.getElementById('quickDroneWaveSelect')?.addEventListener('change', (e) => {
            if (window.LooperBridge) window.LooperBridge.setDroneWave(e.target.value);
        });
        document.getElementById('quickDrumSlider')?.addEventListener('input', (e) => {
            const pct = parseInt(e.target.value, 10) || 0;
            const lbl = document.getElementById('quickDrumVal');
            if (lbl) lbl.textContent = `${pct}%`;
            if (window.LooperBridge) window.LooperBridge.setQuickDrumLevel(pct / 100);
        });

        ['Kick', 'Clack', 'Perc'].forEach(slot => {
            const echoSlider = document.getElementById(`quickEcho_${slot}`);
            if (echoSlider) {
                echoSlider.addEventListener('input', (e) => {
                    const pct = parseInt(e.target.value, 10) || 0;
                    const lbl = document.getElementById(`quickEchoVal_${slot}`);
                    if (lbl) lbl.textContent = `${pct}%`;
                    if (window.LooperBridge) window.LooperBridge.setDrumSlotEcho(slot, pct / 100);
                });
            }
        });

        document.getElementById('quickBreathSlider')?.addEventListener('input', (e) => {
            const pct = parseInt(e.target.value, 10) || 0;
            const lbl = document.getElementById('quickBreathVal');
            if (lbl) lbl.textContent = `${pct}%`;
            if (window.LooperBridge) window.LooperBridge.setChannelPercent('Breath', pct);
        });
        document.getElementById('quickBinauralSlider')?.addEventListener('input', (e) => {
            const pct = parseInt(e.target.value, 10) || 0;
            const lbl = document.getElementById('quickBinauralVal');
            if (lbl) lbl.textContent = `${pct}%`;
            if (window.LooperBridge) window.LooperBridge.setChannelPercent('Binaural', pct);
        });
        document.getElementById('quickDroneSlider')?.addEventListener('input', (e) => {
            const pct = parseInt(e.target.value, 10) || 0;
            const lbl = document.getElementById('quickDroneVal');
            if (lbl) lbl.textContent = `${pct}%`;
            if (window.LooperBridge) window.LooperBridge.setChannelPercent('Drone', pct);
            document.querySelectorAll('.drone-preset-btn').forEach(btn => btn.classList.remove('active'));
        });
        document.getElementById('quickNatureSlider')?.addEventListener('input', (e) => {
            const pct = parseInt(e.target.value, 10) || 0;
            const lbl = document.getElementById('quickNatureVal');
            if (lbl) lbl.textContent = `${pct}%`;
            if (window.LooperBridge) window.LooperBridge.setChannelPercent('Nature', pct);
        });

        document.getElementById('flowChainEnabledToggle')?.addEventListener('change', (e) => {
            const syncChk = document.getElementById('flowChainSyncDrumsToggle');
            if (window.LooperBridge) window.LooperBridge.setFlowChainMeta(!!e.target.checked, syncChk ? !!syncChk.checked : true);
        });
        document.getElementById('flowChainSyncDrumsToggle')?.addEventListener('change', (e) => {
            const enChk = document.getElementById('flowChainEnabledToggle');
            if (window.LooperBridge) window.LooperBridge.setFlowChainMeta(enChk ? !!enChk.checked : true, !!e.target.checked);
        });

        // Local file input for testing videos/audios before Firebase upload
        document.getElementById('localMediaFileInput')?.addEventListener('change', (e) => {
            handleLocalFilesSelected(e.target.files);
        });

        setTimeout(() => syncQuickLooperControlsUI(), 350);
    }

    function syncQuickLooperControlsUI(mixerOverride = null, sceneOverride = null) {
        if (!window.LooperBridge) return;
        const st = window.LooperBridge.getState();
        const activeSceneKey = sceneOverride || st.scene;
        const modMap = st.modifiedScenes || {};
        const m = mixerOverride || (typeof window.LooperBridge.getMixerPercent === 'function' ? window.LooperBridge.getMixerPercent() : null);
        const mutes = (m && m.mutes) || {};

        ['FV', 'NV', 'RELAX'].forEach(sceneKey => {
            const tab = document.getElementById(`drawerSceneTab_${sceneKey}`);
            if (tab) {
                tab.classList.toggle('active', activeSceneKey === sceneKey);
                tab.classList.toggle('modified', !!modMap[sceneKey]);
            }
        });

        const resetBtn = document.getElementById('drawerResetSceneBtn');
        if (resetBtn) {
            const isMod = !!modMap[activeSceneKey];
            resetBtn.disabled = !isMod;
            resetBtn.style.opacity = isMod ? '1' : '0.45';
            resetBtn.textContent = isMod ? `Reset ${activeSceneKey}` : `${activeSceneKey}: Factory`;
        }

        const grooveSel = document.getElementById('quickGrooveSelect');
        if (grooveSel && st.groove) grooveSel.value = st.groove;

        const droneWaveSel = document.getElementById('quickDroneWaveSelect');
        if (droneWaveSel && st.droneWaveKey) droneWaveSel.value = st.droneWaveKey;

        const setSliderPct = (sldId, lblId, pctVal) => {
            const pct = Math.max(0, Math.min(100, Math.round(pctVal ?? 0)));
            const sld = document.getElementById(sldId);
            const lbl = document.getElementById(lblId);
            if (sld && document.activeElement !== sld) sld.value = String(pct);
            if (lbl) lbl.textContent = `${pct}%`;
        };

        if (m) {
            const rhythmPct = typeof window.LooperBridge.getQuickDrumLevelPercent === 'function'
                ? window.LooperBridge.getQuickDrumLevelPercent(m)
                : Math.max(m.Kick ?? 0, m.Clack ?? 0, m.Perc ?? 0);
            setSliderPct('quickDrumSlider', 'quickDrumVal', rhythmPct);
            setSliderPct('quickBreathSlider', 'quickBreathVal', mutes.Breath ? 0 : m.Breath);
            setSliderPct('quickBinauralSlider', 'quickBinauralVal', mutes.Binaural ? 0 : m.Binaural);
            setSliderPct('quickDroneSlider', 'quickDroneVal', mutes.Drone ? 0 : m.Drone);
            setSliderPct('quickNatureSlider', 'quickNatureVal', mutes.Nature ? 0 : m.Nature);
            if (typeof m.Instruction === 'number') {
                setSliderPct('instructionVoiceSlider', 'instructionVoiceValue', m.Instruction);
            }
        } else {
            setSliderPct('quickDrumSlider', 'quickDrumVal', (st.drumVol ?? 0) * 100);
            setSliderPct('quickBreathSlider', 'quickBreathVal', (st.breathVol ?? 0) * 100);
            setSliderPct('quickBinauralSlider', 'quickBinauralVal', (st.binauralVol ?? 0) * 100);
            setSliderPct('quickDroneSlider', 'quickDroneVal', (st.droneVol ?? 0) * 100);
            setSliderPct('quickNatureSlider', 'quickNatureVal', (st.natureVol ?? 0) * 100);
        }

        syncDrumSlotsQuickUI(m);
    }

    function syncDrumSlotsQuickUI(mixerOverride = null) {
        if (!window.LooperBridge) return;
        const m = mixerOverride || (typeof window.LooperBridge.getMixerPercent === 'function' ? window.LooperBridge.getMixerPercent() : null);
        const mutes = (m && m.mutes) || {};
        const st = typeof window.LooperBridge.getDrumSlotsState === 'function' ? window.LooperBridge.getDrumSlotsState() : {};
        ['Kick', 'Clack', 'Perc'].forEach(slot => {
            const info = st[slot] || { muted: false, echo: 0 };
            const isMuted = Object.prototype.hasOwnProperty.call(mutes, slot) ? !!mutes[slot] : !!info.muted;
            const btn = document.getElementById(`quickMuteBtn_${slot}`);
            if (btn) {
                btn.classList.toggle('active', !isMuted);
                btn.textContent = isMuted ? `${slot} (Muted)` : `${slot} ●`;
            }
            const sld = document.getElementById(`quickEcho_${slot}`);
            const lbl = document.getElementById(`quickEchoVal_${slot}`);
            if (sld && document.activeElement !== sld) sld.value = String(info.echo);
            if (lbl) lbl.textContent = `${info.echo}%`;
        });
    }

    window.toggleStudioDrumMute = function (slot) {
        if (!window.LooperBridge) return;
        if (typeof window.LooperBridge.getMixerPercent === 'function' && typeof window.LooperBridge.setChannelMuted === 'function') {
            const m = window.LooperBridge.getMixerPercent();
            const isMuted = !!(m && m.mutes && m.mutes[slot]);
            window.LooperBridge.setChannelMuted(slot, !isMuted);
        } else {
            window.LooperBridge.toggleDrumSlotMute(slot);
        }
        syncQuickLooperControlsUI();
    };

    // --- PWA INSTALLABILITY (DESKTOP TASKBAR / MOBILE HOME SCREEN) & OFFLINE INDICATOR ---
    let deferredPWAInstallPrompt = null;
    let isPWAStandalone = false;
    let isIOSDevice = false;

    function updatePWAInstallButtonVisibility() {
        const btn = document.getElementById('pwaInstallBtn');
        if (!btn) return;
        if (isPWAStandalone) {
            btn.style.display = 'none';
            return;
        }
        if (deferredPWAInstallPrompt || isIOSDevice) {
            btn.style.display = 'inline-flex';
        } else {
            btn.style.display = 'none';
        }
    }

    function updateStudioOfflineBanner() {
        const banner = document.getElementById('studioOfflineBanner');
        if (!banner) return;
        banner.style.display = navigator.onLine ? 'none' : 'inline-flex';
    }

    window.triggerStudioPWAInstall = async function () {
        if (isPWAStandalone) return;
        if (deferredPWAInstallPrompt) {
            try {
                await deferredPWAInstallPrompt.prompt();
                const choice = await deferredPWAInstallPrompt.userChoice;
                if (choice && choice.outcome === 'accepted') {
                    isPWAStandalone = true;
                    deferredPWAInstallPrompt = null;
                    updatePWAInstallButtonVisibility();
                }
            } catch (e) { }
            return;
        }
        if (isIOSDevice) {
            const modal = document.getElementById('iosInstallModal');
            if (modal) modal.style.display = 'flex';
        }
    };

    window.closeIOSInstallGuide = function () {
        const modal = document.getElementById('iosInstallModal');
        if (modal) modal.style.display = 'none';
    };

    function initStudioPWA() {
        isPWAStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
            || window.navigator.standalone === true;
        isIOSDevice = /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');

        if (isPWAStandalone) {
            document.title = 'Fullvinyasa Studio';
        }

        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            deferredPWAInstallPrompt = e;
            updatePWAInstallButtonVisibility();
        });

        window.addEventListener('appinstalled', () => {
            isPWAStandalone = true;
            deferredPWAInstallPrompt = null;
            document.title = 'Fullvinyasa Studio';
            updatePWAInstallButtonVisibility();
        });

        window.addEventListener('online', updateStudioOfflineBanner);
        window.addEventListener('offline', updateStudioOfflineBanner);

        updatePWAInstallButtonVisibility();
        updateStudioOfflineBanner();

        // Register Studio's scoped sw.js if not already registered
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => { });
        }
    }

    let pendingLilaNavHref = null;

    function isStudioPlaybackActive() {
        const looperPlaying = !!(window.LooperBridge && typeof window.LooperBridge.getState === 'function' && window.LooperBridge.getState().isPlaying);
        return !!(isSessionActive || looperPlaying);
    }

    function sanitizeLilaNavHref(rawHref) {
        if (typeof rawHref !== 'string' || !rawHref.trim()) return null;
        try {
            const parsed = new URL(rawHref.trim(), window.location.href);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
            return parsed.href;
        } catch (e) {
            return null;
        }
    }

    window.cancelLilaNavigation = function () {
        pendingLilaNavHref = null;
        const modal = document.getElementById('lilaNavConfirmModal');
        if (modal) modal.style.display = 'none';
    };

    window.confirmLilaNavigation = function () {
        const targetHref = pendingLilaNavHref;
        pendingLilaNavHref = null;
        const modal = document.getElementById('lilaNavConfirmModal');
        if (modal) modal.style.display = 'none';
        if (window.LooperBridge && typeof window.LooperBridge.stop === 'function') {
            try { window.LooperBridge.stop(); } catch (e) { }
        }
        if (targetHref) {
            window.location.assign(targetHref);
        }
    };

    function initLilaHeaderGuard() {
        const headerEl = document.getElementById('studioLilaHeader') || document.querySelector('lila-header');
        if (!headerEl) return;

        headerEl.addEventListener('lila-navigate', (event) => {
            if (!isStudioPlaybackActive()) return;
            const detail = event && event.detail;
            const rawHref = typeof detail === 'string'
                ? detail
                : (detail && (detail.href || detail.url || detail.path || detail.to)) || '';
            const safeHref = sanitizeLilaNavHref(rawHref);
            if (!safeHref) return;

            event.preventDefault();
            pendingLilaNavHref = safeHref;
            const modal = document.getElementById('lilaNavConfirmModal');
            if (modal) modal.style.display = 'flex';
        });

        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && pendingLilaNavHref) {
                window.cancelLilaNavigation();
            }
        });
    }

    initStudioPWA();

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => {
            initFVStudio();
            initLilaHeaderGuard();
        });
    } else {
        initFVStudio();
        initLilaHeaderGuard();
    }
})();
