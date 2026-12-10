// ============================================================================
// FULLVINYASA LOOPER v4.2 - UNIFIED ENGINE, 3-STAGE FLOW CHAIN & BINAURAL DRIFT
// Grid: Dynamic 60–72 BPM Master Clock (Default 66 BPM = 16 Beats / 64 Steps)
// Updates in v4.2:
//   - Single Unified Engine: Removed multi-project folders ("Self-Led_01" etc.).
//     All drums, breath cues, and nature/ambient textures load from Samples/
//   - Simplified Grooves: Stripped out busy "Active" patterns. Pure Main, Simple & Custom.
//   - 3-Stage Flow Chain (A -> B -> C): Model:Samples style pattern & harmonic
//     chaining (Feel + Root Hz + Loop Repeats) with 3.5s Cloud Glide portamento.
//   - Binaural & Harmonic Drone Synth active (unmuted) by default across FV, NV, BOX & RELAX.
// ============================================================================

// --- 0. SCHOOL OF LILA ACCESS CONFIGURATION ---
const BETA_OPEN_ACCESS = true;

// --- 1. FIREBASE CONFIGURATION (v8 SDK) ---
const firebaseConfig = {
    apiKey: "AIzaSyDV8vMiT0ObOg2MuIL9zRmeFO5N7L2SNf8",
    authDomain: "the-school-of-lila.firebaseapp.com",
    projectId: "the-school-of-lila",
    storageBucket: "the-school-of-lila.firebasestorage.app",
    messagingSenderId: "650704390791",
    appId: "1:650704390791:web:de7c451c7b2103cb218622"
};
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();

// --- 2. DYNAMIC TEMPO (60–72 BPM) & 64-STEP (16TH-NOTE) RHYTHM ARCHITECTURE ---
const TOTAL_STEPS = 64;                            // 4 Bars x 16 Steps (16th-Note Grid)
let currentBPM = 66;

let BEAT_SEC = 60 / currentBPM;                    // ~0.90909s at 66 BPM (Quarter Note)
let STEP_SEC = BEAT_SEC / 4;                       // ~0.22727s (1/16th Note Step)
let SUBSTEP_SEC = STEP_SEC / 2;                    // ~0.11363s (1/32nd Micro-Step)
let LOOP_SEC = BEAT_SEC * 16;                      // ~14.54545s (64 Steps / 16 Beats)

let T4_SEC = (BEAT_SEC * 4).toFixed(3);
let T8_SEC = (BEAT_SEC * 8).toFixed(3);
let T16_SEC = LOOP_SEC.toFixed(3);

const MUTE_FADE_RHYTHM_SEC = 1.4;
const MUTE_FADE_AMBIENT_SEC = 1.4;
const BINAURAL_GLIDE_TC = 0.15;                    // ~3.5s smooth analog Cloud Glide between stages

let BEAT_MS = BEAT_SEC * 1000;
let T4_MS = Math.round(BEAT_MS * 4);
let T8_MS = Math.round(BEAT_MS * 8);
let T16_MS = Math.round(BEAT_MS * 16);

const LOOKAHEAD_INTERVAL_MS = 80;                  // Mobile-friendly 80ms clock check (12.5x/sec)
const SCHEDULE_AHEAD_SEC = 0.25;                   // Schedule steps 250ms ahead
const AMBIENT_LOOKAHEAD_SEC = 1.5;                 // Schedule ambient crossfades 1.5s ahead

// Pre-computed Equal-Power Cosine Curves for Seamless Nature/Ambient Looping
const CURVE_LEN = 256;
const AMBIENT_FADE_IN_CURVE = new Float32Array(CURVE_LEN);
const AMBIENT_FADE_OUT_CURVE = new Float32Array(CURVE_LEN);
for (let i = 0; i < CURVE_LEN; i++) {
    const normalized = i / (CURVE_LEN - 1);
    AMBIENT_FADE_IN_CURVE[i] = Math.sin(normalized * 0.5 * Math.PI);
    AMBIENT_FADE_OUT_CURVE[i] = Math.cos(normalized * 0.5 * Math.PI);
}

let DELAY_DIVISIONS = {};
let LFO_RATES = {};

function recalculateTempoConstants(newBpm) {
    currentBPM = Math.min(72, Math.max(60, Math.round(parseFloat(newBpm) || 66)));

    BEAT_SEC = 60 / currentBPM;
    STEP_SEC = BEAT_SEC / 4;                       // True 16th-note step duration
    SUBSTEP_SEC = STEP_SEC / 2;
    LOOP_SEC = BEAT_SEC * 16;

    T4_SEC = (BEAT_SEC * 4).toFixed(3);
    T8_SEC = (BEAT_SEC * 8).toFixed(3);
    T16_SEC = LOOP_SEC.toFixed(3);

    BEAT_MS = BEAT_SEC * 1000;
    T4_MS = Math.round(BEAT_MS * 4);
    T8_MS = Math.round(BEAT_MS * 8);
    T16_MS = Math.round(BEAT_MS * 16);

    DELAY_DIVISIONS = {
        "dotted1/8": BEAT_SEC * 0.75,
        "1/8": BEAT_SEC * 0.5,
        "1/16": BEAT_SEC * 0.25,
        "triplet": BEAT_SEC / 3
    };

    LFO_RATES = {
        "16b": 1 / (BEAT_SEC * 16),
        "8b": 1 / (BEAT_SEC * 8),
        "4b": 1 / (BEAT_SEC * 4),
        "2b": 1 / (BEAT_SEC * 2),
        "1b": 1 / BEAT_SEC
    };
}
recalculateTempoConstants(66);

const SUPPORTED_EXTENSIONS = ['.wav', '.mp3', '.m4a', '.aac'];
const SCENE_KEYS = ['FV', 'NV', 'BOX', 'RELAX', 'NADI', 'KUMBHAKA'];
const FLOW_SCENE_KEYS = ['FV', 'NV', 'BOX', 'RELAX'];
const PRANAYAMA_SCENE_KEYS = ['NADI', 'KUMBHAKA'];
const SCENE_DISPLAY_NAMES = {
    FV: 'FV (8-Beat Flow)',
    NV: 'NV (16-Beat Flow)',
    BOX: 'BOX Breathing',
    RELAX: 'RELAX (Stillness)',
    NADI: 'Ida • Pingala (1:2)',
    KUMBHAKA: 'Kumbhaka Pranayama'
};
const SCENE_DEFAULT_SUBTITLES = {
    FV: '8B Flow',
    NV: '16B Flow',
    BOX: 'Box Breath',
    RELAX: 'Stillness',
    NADI: '1:2 Alternate Nostril',
    KUMBHAKA: '2:3 Ratio Holds'
};
function isPranayamaScene(sceneKey) {
    return sceneKey === 'NADI' || sceneKey === 'KUMBHAKA';
}
const DRUM_SLOTS = ['Kick', 'Clack', 'Perc'];
const CHAIN_STAGE_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];  // Flow Chain Stages (add as many letters as you want!)
// Both Clack and Perc pull from the unified 'Perc' library in Samples/Perc
const SLOT_SAMPLE_CATEGORY = {
    Kick: 'Kick',
    Clack: 'Perc',
    Perc: 'Perc',
    Breath: 'Breath'
};

const SLOT_SUBTITLES = {
    Kick: "Rhythm 1 • Low Pulse",
    Clack: "Rhythm 2 • Structure",
    Perc: "Rhythm 3 • Texture / Echo",
    Breath: "Somatic Cues"
};

// Simplified Groove Feel Options (Main, Simple, Custom, Off)
const FEEL_LABELS = {
    main: "Main Groove (Paired)",
    simple: "Simple",
    custom: "Custom (Edited Grid)",
    off: "Off (Silent)"
};

// Stage Feel Options for the 3-Stage Chain (A -> B -> C)
const CHAIN_FEEL_LABELS = {
    main: "Main Groove",
    simple: "Simple",
    custom: "Custom Grid",
    skip: "Skip Stage"
};

// --- 3. PAIRED 64-STEP MASTER GROOVES (MAIN & SIMPLE ONLY) ---
const MASTER_GROOVES = {
    "heartbeat_nod": {
        name: "1. Heartbeat & Nod (Teardrop Trip-Hop)",
        Kick: {
            defaultSound: "Massive Attack Kick",
            main: [
                { s: 0, v: 1.0 }, { s: 1, v: 0.62 }, { s: 3, v: 0.95 },
                { s: 27, v: 1.0 },
                { s: 32, v: 1.0 }, { s: 33, v: 0.62 }, { s: 35, v: 0.95 },
                { s: 59, v: 1.0 }
            ]
        },
        Clack: {
            defaultSound: "Massive Attack Clack",
            level: 0.30, echo: 0.00, space: 0.00,
            main: [
                { s: 4, v: 1.0 }, { s: 12, v: 1.0 },
                { s: 20, v: 1.0 }, { s: 28, v: 1.0 },
                { s: 36, v: 1.0 }, { s: 44, v: 1.0 },
                { s: 52, v: 1.0 }, { s: 60, v: 1.0 }
            ]
        },
        Perc: {
            defaultSound: "Wood",
            main: [
                { s: 2, v: 0.82 },
                { s: 34, v: 0.82 }
            ]
        }
    },




    "jocke_break": {
        name: "2. Breakbeat",
        Kick: {
            defaultSound: "Log Kick",
            level: 0.76, echo: 0.00, space: 0.00,
            simple: [
                { s: 0, v: 1.0 },
                { s: 16, v: 1.0 }, { s: 26, v: 0.92 },
                { s: 32, v: 1.0 },
                { s: 48, v: 1.0 }, { s: 58, v: 0.92 }
            ],
            main: [
                { s: 0, v: 1.0 }, { s: 10, v: 0.92 },
                { s: 16, v: 1.0 }, { s: 26, v: 0.92 },
                { s: 32, v: 1.0 }, { s: 42, v: 0.92 },
                { s: 48, v: 1.0 }, { s: 58, v: 0.92 }
            ],
            "Jocke": [
                { s: 0, v: 1.0 }, { s: 10, v: 0.92 },
                { s: 16, v: 1.0 }, { s: 26, v: 0.92 },
                { s: 32, v: 1.0 }, { s: 42, v: 0.92 },
                { s: 48, v: 1.0 }, { s: 58, v: 0.92 }
            ]
        },
        Clack: {
            defaultSound: "Wood",
            level: 0.26, echo: 0.00, space: 0.00,
            simple: [
                { s: 12, v: 1.0 },
                { s: 28, v: 1.0 },
                { s: 44, v: 1.0 },
                { s: 60, v: 1.0 }
            ],
            main: [
                { s: 4, v: 1.0 }, { s: 12, v: 1.0 },
                { s: 20, v: 1.0 }, { s: 28, v: 1.0 },
                { s: 36, v: 1.0 }, { s: 44, v: 1.0 },
                { s: 52, v: 1.0 }, { s: 60, v: 1.0 }
            ],
            "Jocke": [
                { s: 4, v: 1.0 }, { s: 12, v: 1.0 },
                { s: 20, v: 1.0 }, { s: 28, v: 1.0 },
                { s: 36, v: 1.0 }, { s: 44, v: 1.0 },
                { s: 52, v: 1.0 }, { s: 60, v: 1.0 }
            ]
        },
        Perc: {
            defaultSound: "Cowbell",
            level: 0.50, echo: 0.29, space: 0.00,
            tone: 0, lfoRate: "8b", lfoDepth: 0.29, chance: 100,
            simple: [
                { s: 2, v: 1.0 },
                { s: 18, v: 1.0 },
                { s: 34, v: 1.0 },
                { s: 50, v: 1.0 }, { s: 59, v: 0.23, pitch: -3, tone: -30, echo: 0.22, space: 0.10 }
            ],
            main: [
                { s: 2, v: 0.78 }, { s: 14, v: 0.72 },
                { s: 18, v: 0.78 },
                { s: 34, v: 0.78 }, { s: 46, v: 0.72 },
                { s: 50, v: 0.78 }
            ],
            "Jocke": [
                { s: 2, v: 0.78 }, { s: 14, v: 0.72 },
                { s: 18, v: 0.78 },
                { s: 34, v: 0.78 }, { s: 46, v: 0.72 },
                { s: 50, v: 0.78 }
            ]
        },

        // Self-contained creator variation (overrides sounds, levels, echo, space, filter & steps!)
        // Self-contained creator variation (overrides sounds, levels, echo, space, filter & steps!)
        // Self-contained creator variations (override sounds, levels, echo, space, filter & steps!)
        "Argon Ghost": {
            Kick: {
                defaultSound: "Massive Attack Kick",
                level: 0.76, echo: 0.00, space: 0.00,
                main: [
                    { s: 0, v: 1.0 }, { s: 7, v: 0.60 }, { s: 10, v: 0.94 },
                    { s: 16, v: 1.0 }, { s: 26, v: 0.92 }, { s: 30, v: 0.58 },
                    { s: 32, v: 1.0 }, { s: 39, v: 0.60 }, { s: 42, v: 0.94 },
                    { s: 48, v: 1.0 }, { s: 58, v: 0.92 }, { s: 62, v: 0.64 }
                ]
            },
            Clack: {
                defaultSound: "Massive Attack Clack",
                level: 0.36, echo: 0.00, space: 0.06,
                main: [
                    { s: 4, v: 0.92 }, { s: 9, v: 0.34, pitch: -2, tone: -28 }, { s: 12, v: 0.96 },
                    { s: 20, v: 0.92 }, { s: 28, v: 1.0, echo: 0.42, space: 0.18 },
                    { s: 36, v: 0.92 }, { s: 41, v: 0.34, pitch: -2, tone: -28 }, { s: 44, v: 0.96 },
                    { s: 52, v: 0.92 }, { s: 60, v: 1.0, pitch: -2, echo: 0.50, space: 0.24 }
                ]
            },
            Perc: {
                defaultSound: "Cowbell",
                level: 0.40, echo: 0.30, space: 0.10,
                tone: -16, lfoRate: "8b", lfoDepth: 0.28, chance: 100,
                main: [
                    { s: 2, v: 0.72, pitch: -2 }, { s: 8, v: 0.78 }, { s: 14, v: 0.64, pitch: -3 },
                    { s: 18, v: 0.72, pitch: -2 }, { s: 24, v: 0.78 },
                    { s: 34, v: 0.72, pitch: -2 }, { s: 40, v: 0.78 }, { s: 46, v: 0.68, pitch: -4, echo: 0.48 },
                    { s: 50, v: 0.72, pitch: -2 }, { s: 56, v: 0.78 }, { s: 59, v: 0.44, pitch: -5, tone: -32, echo: 0.55, space: 0.24 }
                ]
            }
        },

        "Argon Simple": {
            Kick: {
                defaultSound: "Massive Attack Kick",
                level: 0.76, echo: 0.00, space: 0.00,
                main: [
                    { s: 0, v: 1.0 }, { s: 10, v: 0.90 },
                    { s: 16, v: 1.0 }, { s: 26, v: 0.90 },
                    { s: 32, v: 1.0 }, { s: 42, v: 0.90 },
                    { s: 48, v: 1.0 }, { s: 58, v: 0.90 }
                ]
            },
            Clack: {
                defaultSound: "Massive Attack Clack",
                level: 0.34, echo: 0.00, space: 0.06,
                main: [
                    { s: 4, v: 0.90 }, { s: 12, v: 0.95 },
                    { s: 20, v: 0.90 }, { s: 28, v: 0.95 },
                    { s: 36, v: 0.90 }, { s: 44, v: 0.95 },
                    { s: 52, v: 0.90 }, { s: 60, v: 0.95, echo: 0.42, space: 0.20 }
                ]
            },
            Perc: {
                defaultSound: "Cowbell",
                level: 0.36, echo: 0.30, space: 0.12,
                tone: -18, lfoRate: "8b", lfoDepth: 0.24, chance: 100,
                main: [
                    { s: 2, v: 0.70, pitch: -2 },
                    { s: 18, v: 0.70, pitch: -2 },
                    { s: 34, v: 0.70, pitch: -2 },
                    { s: 50, v: 0.70, pitch: -2 }, { s: 59, v: 0.38, pitch: -4, tone: -30, echo: 0.45, space: 0.20 }
                ]
            }
        }
    },

    "reggae_onedrop": {
        name: "3. Reggae One-Drop Dub (Meditative)",
        Kick: {
            defaultSound: "Log Kick",
            level: 0.78, echo: 0.00, space: 0.00,
            simple: [
                { s: 8, v: 1.0 },
                { s: 24, v: 1.0 },
                { s: 40, v: 1.0 },
                { s: 56, v: 1.0 }
            ],
            main: [
                { s: 6, v: 0.54 }, { s: 8, v: 1.0 },
                { s: 24, v: 1.0 }, { s: 30, v: 0.66 },
                { s: 38, v: 0.54 }, { s: 40, v: 1.0 },
                { s: 56, v: 1.0 }, { s: 60, v: 0.72 }
            ]
        },
        Clack: {
            defaultSound: "Skank guitar",
            level: 0.42, echo: 0.00, space: 0.10,
            simple: [
                { s: 6, v: 0.92 }, { s: 14, v: 0.92 },
                { s: 22, v: 0.92 }, { s: 30, v: 0.92 },
                { s: 38, v: 0.92 }, { s: 46, v: 0.92 },
                { s: 54, v: 0.92 }, { s: 62, v: 0.92 }
            ],
            main: [
                { s: 2, v: 0.78 }, { s: 6, v: 0.95 }, { s: 10, v: 0.78 }, { s: 14, v: 0.95 },
                { s: 18, v: 0.78 }, { s: 22, v: 0.95 }, { s: 26, v: 0.78 }, { s: 30, v: 0.95 },
                { s: 34, v: 0.78 }, { s: 38, v: 0.95 }, { s: 42, v: 0.78 }, { s: 46, v: 0.95 },
                { s: 50, v: 0.78 }, { s: 54, v: 0.95 }, { s: 58, v: 0.78 }, { s: 62, v: 0.95 }
            ]
        },
        Perc: {
            defaultSound: "Wood",
            level: 0.40, echo: 0.42, space: 0.14,
            tone: -12, lfoRate: "16b", lfoDepth: 0.22, chance: 100,
            simple: [
                { s: 8, v: 0.65 },
                { s: 40, v: 0.65 },
                { s: 58, v: 0.85, pitch: -4, tone: -20, echo: 0.55, space: 0.28 }
            ],
            main: [
                { s: 8, v: 0.68 },
                { s: 24, v: 0.68 }, { s: 29, v: 0.52, pitch: -2, tone: -18, echo: 0.55, space: 0.24 },
                { s: 40, v: 0.68 },
                { s: 56, v: 0.68 }, { s: 58, v: 0.88, pitch: -4, tone: -24, echo: 0.62, space: 0.30 }
            ]
        }
    },

    "dub_stepper": {
        name: "4. Midnight Dub (Lazy Bounce)",
        Kick: {
            defaultSound: "Log Kick",
            level: 0.76, echo: 0.00, space: 0.00,
            simple: [
                { s: 0, v: 1.0 }, { s: 6, v: 0.88 },
                { s: 16, v: 1.0 }, { s: 22, v: 0.88 },
                { s: 32, v: 1.0 }, { s: 38, v: 0.88 },
                { s: 48, v: 1.0 }, { s: 54, v: 0.88 }
            ],
            main: [
                { s: 0, v: 1.0 }, { s: 6, v: 0.88 }, { s: 14, v: 0.62 },
                { s: 16, v: 1.0 }, { s: 22, v: 0.88 },
                { s: 32, v: 1.0 }, { s: 38, v: 0.88 }, { s: 46, v: 0.62 },
                { s: 48, v: 1.0 }, { s: 54, v: 0.88 }, { s: 62, v: 0.68 }
            ]
        },
        Clack: {
            defaultSound: "Wood",
            level: 0.45, echo: 0.00, space: 0.06,
            simple: [
                { s: 12, v: 0.95 },
                { s: 28, v: 0.95, echo: 0.42, space: 0.20 },
                { s: 44, v: 0.95 },
                { s: 60, v: 0.95, echo: 0.48, space: 0.24 }
            ],
            main: [
                { s: 4, v: 0.90 }, { s: 12, v: 0.95 },
                { s: 20, v: 0.90 }, { s: 28, v: 1.0, echo: 0.48, space: 0.22 },
                { s: 36, v: 0.90 }, { s: 44, v: 0.95 },
                { s: 52, v: 0.90 }, { s: 60, v: 1.0, pitch: -2, echo: 0.55, space: 0.26 }
            ]
        },
        Perc: {
            defaultSound: "Cowbell",
            level: 0.40, echo: 0.32, space: 0.12,
            tone: -20, lfoRate: "8b", lfoDepth: 0.30, chance: 100,
            simple: [
                { s: 8, v: 0.72, pitch: -3 },
                { s: 24, v: 0.72, pitch: -3 },
                { s: 40, v: 0.72, pitch: -3 },
                { s: 56, v: 0.78, pitch: -5, echo: 0.48, space: 0.22 }
            ],
            main: [
                { s: 2, v: 0.65, pitch: -3 }, { s: 8, v: 0.82, pitch: -2 },
                { s: 18, v: 0.65, pitch: -3 }, { s: 24, v: 0.82, pitch: -2 }, { s: 30, v: 0.58, pitch: -5, echo: 0.50 },
                { s: 34, v: 0.65, pitch: -3 }, { s: 40, v: 0.82, pitch: -2 },
                { s: 50, v: 0.65, pitch: -3 }, { s: 56, v: 0.82, pitch: -2 }, { s: 59, v: 0.48, pitch: -5, tone: -30, echo: 0.55, space: 0.25 }
            ]
        }
    },

    "deep_meditative": {
        name: "5. Shamanic Heartbeat (Earth Ceremony)",
        Kick: {
            defaultSound: "Log Kick",
            level: 0.78, echo: 0.00, space: 0.06,
            simple: [
                { s: 0, v: 1.0 }, { s: 3, v: 0.52 },
                { s: 16, v: 1.0 }, { s: 19, v: 0.52 },
                { s: 32, v: 1.0 }, { s: 35, v: 0.52 },
                { s: 48, v: 1.0 }, { s: 51, v: 0.52 }
            ],
            main: [
                { s: 0, v: 1.0 }, { s: 3, v: 0.56 }, { s: 8, v: 0.84 }, { s: 11, v: 0.44 },
                { s: 16, v: 1.0 }, { s: 19, v: 0.56 }, { s: 24, v: 0.84 },
                { s: 32, v: 1.0 }, { s: 35, v: 0.56 }, { s: 40, v: 0.84 }, { s: 43, v: 0.44 },
                { s: 48, v: 1.0 }, { s: 51, v: 0.56 }, { s: 56, v: 0.84 }, { s: 59, v: 0.48 }
            ]
        },
        Clack: {
            defaultSound: "Wood",
            level: 0.38, echo: 0.18, space: 0.22,
            simple: [
                { s: 12, v: 0.78, pitch: -2, tone: -20 },
                { s: 44, v: 0.78, pitch: -2, tone: -20 }
            ],
            main: [
                { s: 12, v: 0.80, pitch: -2, tone: -18 },
                { s: 28, v: 0.72, pitch: -4, tone: -25, echo: 0.35, space: 0.28 },
                { s: 44, v: 0.80, pitch: -2, tone: -18 },
                { s: 60, v: 0.76, pitch: -5, tone: -30, echo: 0.45, space: 0.32 }
            ]
        },
        Perc: {
            defaultSound: "Cowbell",
            level: 0.36, echo: 0.44, space: 0.28,
            tone: -28, lfoRate: "16b", lfoDepth: 0.24, chance: 100,
            simple: [
                { s: 26, v: 0.62, pitch: -5, tone: -35, echo: 0.50, space: 0.35 },
                { s: 58, v: 0.68, pitch: -7, tone: -40, echo: 0.58, space: 0.40 }
            ],
            main: [
                { s: 6, v: 0.50, pitch: -5, tone: -32 },
                { s: 22, v: 0.50, pitch: -5, tone: -32 }, { s: 27, v: 0.64, pitch: -7, tone: -38, echo: 0.55, space: 0.36 },
                { s: 38, v: 0.50, pitch: -5, tone: -32 },
                { s: 54, v: 0.50, pitch: -5, tone: -32 }, { s: 62, v: 0.72, pitch: -7, tone: -42, echo: 0.62, space: 0.42 }
            ]
        }
    }
};

// Compiles a slot's active 64-step pattern (or custom user grid) into a step lookup map
// Automatically discovers "main", "simple", plus ANY custom named pattern arrays OR full creator blocks inside MASTER_GROOVES!
function getDynamicFeelOptions(grooveKey, slotName = null, forChainStage = false) {
    const groove = MASTER_GROOVES[grooveKey] || MASTER_GROOVES["heartbeat_nod"] || {};
    const options = {
        main: "Main (Factory)",
        simple: "Simple (Factory)"
    };
    const formatLabel = (k) => k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

    // 1. Scan for per-slot arrays or variation objects inside Kick / Clack / Perc
    const slotsToScan = slotName ? [slotName] : DRUM_SLOTS;
    slotsToScan.forEach(s => {
        const slotObj = groove[s];
        if (!slotObj) return;
        Object.keys(slotObj).forEach(k => {
            if (k === "main" || k === "simple") return;
            const val = slotObj[k];
            if (Array.isArray(val) || (val && typeof val === 'object' && (Array.isArray(val.steps) || Array.isArray(val.main)))) {
                options[k] = formatLabel(k);
            }
        });
    });

    // 2. Scan for top-level creator blocks inside the groove (e.g. "Argon Ghost": { Kick: {...}, Clack: {...}, Perc: {...} })
    Object.keys(groove).forEach(k => {
        if (k === "name" || DRUM_SLOTS.includes(k)) return;
        const val = groove[k];
        if (val && typeof val === 'object' && (val.Kick || val.Clack || val.Perc)) {
            if (!slotName || val[slotName]) {
                options[k] = val.name || formatLabel(k);
            }
        }
    });

    if (forChainStage) {
        options.custom = "Custom Grid";
        options.skip = "Skip Stage";
    } else {
        options.custom = "Custom (Edited Grid)";
        options.off = "Off (Silent)";
    }
    return options;
}

// Resolves a variation's specific slot definition (sound, level, echo, space, tone, lfo, steps) if present
function resolveSlotVariationDef(grooveKey, slotName, feelKey) {
    const groove = MASTER_GROOVES[grooveKey] || MASTER_GROOVES["heartbeat_nod"] || {};
    const baseSlot = groove[slotName] || {};

    // Check if feelKey is a full creator block on the groove (e.g. groove["Argon Ghost"].Perc)
    if (groove[feelKey] && typeof groove[feelKey] === 'object' && groove[feelKey][slotName]) {
        const varSlot = groove[feelKey][slotName];
        const steps = Array.isArray(varSlot)
            ? varSlot
            : (varSlot.steps || varSlot.main || varSlot.simple || baseSlot.main || []);
        return { ...baseSlot, ...(Array.isArray(varSlot) ? {} : varSlot), steps };
    }

    // Check if feelKey is inside baseSlot (either an array or an object { defaultSound, level, steps/main })
    const slotEntry = baseSlot[feelKey];
    if (Array.isArray(slotEntry)) {
        return { ...baseSlot, steps: slotEntry };
    }
    if (slotEntry && typeof slotEntry === 'object') {
        const steps = slotEntry.steps || slotEntry.main || slotEntry.simple || baseSlot.main || [];
        return { ...baseSlot, ...slotEntry, steps };
    }

    return { ...baseSlot, steps: baseSlot.main || [] };
}

// Applies any sound sample & mix overrides (level, echo, space, tone, LFO, chance) defined by a selected variation
function applySlotVariationMixOverrides(grooveKey, slotName, feelKey, fadeSec = 0.08) {
    const fx = seqTracks[slotName];
    if (!fx || feelKey === "custom" || feelKey === "off") return;

    const varDef = resolveSlotVariationDef(grooveKey, slotName, feelKey);
    const masterDef = (SOUND.master && SOUND.master.drums && SOUND.master.drums[slotName]) || { level: 0.18, echo: 0.0, space: 0.0 };
    const cat = SLOT_SAMPLE_CATEGORY[slotName];

    const targetSound = varDef.defaultSound || varDef.sound;
    if (targetSound && sampleLibrary[cat] && sampleLibrary[cat][targetSound]) {
        fx.selectedSound = targetSound;
    }

    fx.storedVolume = typeof varDef.level === 'number' ? varDef.level : masterDef.level;
    fx.storedSend = typeof varDef.echo === 'number' ? varDef.echo : masterDef.echo;
    fx.storedReverb = typeof varDef.space === 'number' ? varDef.space : masterDef.space;
    fx.chance = typeof varDef.chance === 'number' ? varDef.chance : 100;

    const tone = typeof varDef.tone === 'number' ? varDef.tone : 0;
    const lfoRate = varDef.lfoRate || "off";
    const lfoDepth = typeof varDef.lfoDepth === 'number' ? varDef.lfoDepth : 0;

    smoothAudioParamFade(fx.trackOutput.gain, fx.isMuted ? 0 : fx.storedVolume, fadeSec);
    smoothAudioParamFade(fx.sendGain.gain, fx.isMuted ? 0 : fx.storedSend, fadeSec);
    smoothAudioParamFade(fx.reverbSendGain.gain, fx.isMuted ? 0 : fx.storedReverb, fadeSec);
    updateTrackFilterAndLFO(fx, tone, lfoRate, lfoDepth * 100);
}

function compileSlotGrooveEventsMap(grooveKey, slotName, feelKey, customPattern = null) {
    const map = {};
    if (feelKey === "off") return map;

    let stepsArray = [];
    if (feelKey === "custom" && Array.isArray(customPattern) && customPattern.length > 0) {
        stepsArray = customPattern;
    } else {
        const varDef = resolveSlotVariationDef(grooveKey, slotName, feelKey);
        stepsArray = varDef.steps || [];
    }

    stepsArray.forEach(entry => {
        const isObj = (typeof entry === 'object' && entry !== null);
        const rawStep = isObj ? entry.s : entry;
        const velocity = (isObj && typeof entry.v === 'number') ? entry.v : 1.0;
        const pitch = (isObj && typeof entry.pitch === 'number' && entry.pitch !== 0) ? Math.round(entry.pitch) : null;
        const tone = (isObj && typeof entry.tone === 'number' && entry.tone !== 0) ? Math.round(entry.tone) : null;
        const echo = (isObj && typeof entry.echo === 'number') ? entry.echo : null;
        const space = (isObj && typeof entry.space === 'number') ? entry.space : null;

        const baseStep = Math.floor(rawStep) % TOTAL_STEPS;
        const fraction = rawStep - Math.floor(rawStep);
        const offsetSec = fraction * STEP_SEC;

        if (!map[baseStep]) map[baseStep] = [];
        map[baseStep].push({ offsetSec, velocity, fraction, pitch, tone, echo, space });
    });

    return map;
}

// Extracts a clean 64-step array [{ s, v, pitch?, tone?, echo?, space? }, ...] from a track's live patternEventsMap
function extractPatternArrayFromMap(patternEventsMap) {
    const arr = [];
    if (!patternEventsMap) return arr;
    for (let i = 0; i < TOTAL_STEPS; i++) {
        const evs = patternEventsMap[i];
        if (evs && evs.length > 0) {
            evs.forEach(ev => {
                const stepNum = i + (ev.fraction || 0);
                const vel = Math.round((ev.velocity ?? 1.0) * 100) / 100;
                const item = { s: stepNum, v: vel };
                if (typeof ev.pitch === 'number' && ev.pitch !== 0) {
                    item.pitch = Math.round(ev.pitch);
                }
                if (typeof ev.tone === 'number' && ev.tone !== 0) {
                    item.tone = Math.round(ev.tone);
                }
                if (typeof ev.echo === 'number') {
                    item.echo = Math.round(ev.echo * 100) / 100;
                }
                if (typeof ev.space === 'number') {
                    item.space = Math.round(ev.space * 100) / 100;
                }
                arr.push(item);
            });
        }
    }
    return arr;
}

function formatStepsAsJSCode(steps, indent = "                ") {
    if (!steps || steps.length === 0) return "[]";
    const bars = [[], [], [], []];
    steps.forEach(item => {
        const isObj = (typeof item === 'object' && item !== null);
        const s = isObj ? item.s : item;
        const v = (isObj && typeof item.v === 'number') ? item.v : 1.0;
        const barIdx = Math.min(3, Math.max(0, Math.floor(s / 16)));
        const vStr = Number.isInteger(v) ? v.toFixed(1) : String(v);
        const extras = [];
        if (isObj && typeof item.pitch === 'number' && item.pitch !== 0) {
            extras.push(`pitch: ${Math.round(item.pitch)}`);
        }
        if (isObj && typeof item.tone === 'number' && item.tone !== 0) {
            extras.push(`tone: ${Math.round(item.tone)}`);
        }
        if (isObj && typeof item.echo === 'number') {
            extras.push(`echo: ${Number(item.echo).toFixed(2)}`);
        }
        if (isObj && typeof item.space === 'number') {
            extras.push(`space: ${Number(item.space).toFixed(2)}`);
        }
        const extraStr = extras.length > 0 ? `, ${extras.join(", ")}` : "";
        bars[barIdx].push(`{ s: ${s}, v: ${vStr}${extraStr} }`);
    });
    const nonEmptyBars = bars.filter(b => b.length > 0).map(b => `${indent}${b.join(", ")}`);
    return `[\n${nonEmptyBars.join(",\n")}\n            ]`;
}

// Copies the active 64-step Kick, Clack & Perc patterns + per-groove mix (level, echo, space, sound & FX) as ready-to-paste MASTER_GROOVES JS code
window.exportCurrentGrooveToClipboard = function () {
    const grooveObj = MASTER_GROOVES[currentMasterGroove] || { name: currentMasterGroove };
    const lines = [];

    lines.push(`    "${currentMasterGroove}": {`);
    lines.push(`        name: "${grooveObj.name || currentMasterGroove}",`);

    DRUM_SLOTS.forEach((slot, idx) => {
        const fx = seqTracks[slot];
        if (!fx) return;
        const existingSlotDef = (grooveObj && grooveObj[slot]) || {};
        const liveSteps = extractPatternArrayFromMap(fx.patternEventsMap);
        const targetFeel = (fx.feelKey === "simple" || (fx.feelKey === "custom" && fx.editedFromFeel === "simple"))
            ? "simple"
            : "main";
        const comma = idx < DRUM_SLOTS.length - 1 ? "," : "";

        const lvl = (typeof fx.storedVolume === 'number' ? fx.storedVolume : 0.45).toFixed(2);
        const echo = (typeof fx.storedSend === 'number' ? fx.storedSend : 0.0).toFixed(2);
        const space = (typeof fx.storedReverb === 'number' ? fx.storedReverb : 0.0).toFixed(2);

        lines.push(`        ${slot}: {`);
        if (fx.selectedSound) {
            lines.push(`            defaultSound: "${fx.selectedSound}",`);
        }
        lines.push(`            level: ${lvl}, echo: ${echo}, space: ${space},`);

        const tone = Math.round(fx.currentSliderPos || 0);
        const lfoRate = fx.currentLfoRateKey || "off";
        const lfoDepth = Math.round((fx.currentLfoDepth || 0) * 100) / 100;
        const chance = Math.round(fx.chance ?? 100);
        if (tone !== 0 || (lfoRate !== "off" && lfoDepth > 0) || chance < 100) {
            lines.push(`            tone: ${tone}, lfoRate: "${lfoRate}", lfoDepth: ${lfoDepth}, chance: ${chance},`);
        }

        if (targetFeel === "main") {
            if (Array.isArray(existingSlotDef.simple) && existingSlotDef.simple.length > 0) {
                lines.push(`            simple: ${formatStepsAsJSCode(existingSlotDef.simple)},`);
            }
            lines.push(`            main: ${formatStepsAsJSCode(liveSteps)}`);
        } else {
            lines.push(`            simple: ${formatStepsAsJSCode(liveSteps)},`);
            const mainSteps = Array.isArray(existingSlotDef.main) ? existingSlotDef.main : liveSteps;
            lines.push(`            main: ${formatStepsAsJSCode(mainSteps)}`);
        }

        lines.push(`        }${comma}`);
    });

    lines.push(`    },`);
    const codeStr = lines.join("\n");

    console.log("=== FULLVINYASA READY-TO-PASTE GROOVE CODE ===\n" + codeStr);

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(codeStr).then(() => {
            setSceneStatus("📋 Copied beat pattern + levels/echo/space to clipboard!");
        }).catch(() => {
            setSceneStatus("Groove JS code logged to browser console (F12).");
        });
    } else {
        setSceneStatus("Groove JS code logged to browser console (F12).");
    }
};

// --- 4. GLOBAL ENGINE STATE & 3-STAGE FLOW CHAIN ---
let audioContext = null;
const noSleep = (typeof NoSleep !== 'undefined') ? new NoSleep() : { enable: () => { }, disable: () => { } };

const UNIFIED_PROJECT_KEY = "Fullvinyasa_Unified";
let activeProject = UNIFIED_PROJECT_KEY;
let isEngineRunning = false;
let assetsReady = false;
window.isLabMode = false;

window.setUIMode = function (mode) {
    const isLab = (mode === 'lab');
    window.isLabMode = isLab;

    document.documentElement.classList.toggle('mode-lab-root', isLab);
    document.body.classList.toggle('mode-lab', isLab);
    document.body.classList.toggle('mode-practice', !isLab);

    const btnPractice = document.getElementById('modeBtnPractice');
    const btnLab = document.getElementById('modeBtnLab');
    if (btnPractice) btnPractice.classList.toggle('active', !isLab);
    if (btnLab) btnLab.classList.toggle('active', isLab);

    const hintEl = document.getElementById('modeSwitcherHint');
    if (hintEl) {
        hintEl.textContent = isLab
            ? '64-step sequencer grids, per-step FX, synth wave lab & analyzer'
            : 'Session flow, breath pacer & mix levels';
    }

    const rhythmTitle = document.getElementById('rhythmSectionTitle');
    if (rhythmTitle) {
        rhythmTitle.textContent = isLab ? '64-Step Rhythm & Flow' : 'Class Flow & Rhythm';
    }

    if (!isLab) {
        DRUM_SLOTS.forEach(slot => {
            if (seqTracks[slot] && seqTracks[slot].ui) {
                seqTracks[slot].ui.highlightStep(-1);
            }
        });
        if (masterAnalyserL && masterAnalyserR && masterAnalyserL.fftSize !== 256) {
            masterAnalyserL.fftSize = 256;
            masterAnalyserR.fftSize = 256;
        }
    } else {
        // Ensure all segments are open when entering Lab Mode
        [1, 2, 3].forEach(n => {
            const seg = document.getElementById(`practiceSegment_${n}`);
            const ind = document.getElementById(`segIndicator_${n}`);
            if (seg) seg.classList.remove('collapsed');
            if (ind) ind.textContent = 'Hide ▴';
        });
        if (isSpectrumAnalyzerOpen && masterAnalyserL && masterAnalyserR) {
            masterAnalyserL.fftSize = 2048;
            masterAnalyserR.fftSize = 2048;
        }
    }

    if (window.remoteRole === 'controller' && !window.isApplyingRemoteState && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'SET_UI_MODE', mode: isLab ? 'lab' : 'practice' });
    }
};

let currentActiveSegmentNav = 1;
let scrollSpySuppressUntil = 0;
let scrollSpyTicking = false;

function setActiveSegmentNavUI(segNum) {
    if (currentActiveSegmentNav === segNum) return;
    currentActiveSegmentNav = segNum;
    for (let n = 1; n <= 3; n++) {
        const navBtn = document.getElementById(`segNav_${n}`);
        if (navBtn) navBtn.classList.toggle('active', n === segNum);
    }
}

function updateActiveSegmentOnScroll() {
    scrollSpyTicking = false;
    if (typeof currentUiMode !== 'undefined' && currentUiMode !== 'practice') return;
    if (performance.now() < scrollSpySuppressUntil) return;

    const scrollY = window.scrollY || window.pageYOffset || 0;
    if (scrollY < 60) {
        setActiveSegmentNavUI(1);
        return;
    }

    // Threshold just below the sticky top navigation card (~165px from viewport top)
    const threshold = 180;
    let activeSeg = 1;

    for (let n = 1; n <= 3; n++) {
        const seg = document.getElementById(`practiceSegment_${n}`);
        if (!seg || seg.offsetParent === null) continue; // Skip hidden segments (e.g. Pranayama mode)
        const rect = seg.getBoundingClientRect();
        if (rect.top <= threshold) {
            activeSeg = n;
        }
    }

    // If scrolled right to the bottom of the page, highlight the last visible open segment
    if ((window.innerHeight + scrollY) >= (document.documentElement.scrollHeight - 24)) {
        for (let n = 3; n >= 1; n--) {
            const seg = document.getElementById(`practiceSegment_${n}`);
            if (seg && seg.offsetParent !== null && !seg.classList.contains('collapsed')) {
                activeSeg = n;
                break;
            }
        }
    }

    setActiveSegmentNavUI(activeSeg);
}

window.addEventListener('scroll', function () {
    if (!scrollSpyTicking) {
        scrollSpyTicking = true;
        window.requestAnimationFrame(updateActiveSegmentOnScroll);
    }
    if (window.remoteRole === 'controller' && !window.isApplyingRemoteState && typeof window.scheduleRemoteScrollSync === 'function') {
        window.scheduleRemoteScrollSync();
    }
}, { passive: true });

window.togglePracticeSegment = function (segNum) {
    const seg = document.getElementById(`practiceSegment_${segNum}`);
    const ind = document.getElementById(`segIndicator_${segNum}`);
    if (!seg) return;
    const isCollapsed = seg.classList.toggle('collapsed');
    if (ind) {
        ind.textContent = isCollapsed ? 'Open ▾' : 'Hide ▴';
    }
    if (!isCollapsed) {
        setActiveSegmentNavUI(segNum);
    } else {
        window.requestAnimationFrame(updateActiveSegmentOnScroll);
    }
    if (window.remoteRole === 'controller' && !window.isApplyingRemoteState && typeof window.scheduleRemoteScrollSync === 'function') {
        window.scheduleRemoteScrollSync(true);
    }
};

window.goToSegment = function (segNum) {
    scrollSpySuppressUntil = performance.now() + 550;
    setActiveSegmentNavUI(segNum);

    const targetSeg = document.getElementById(`practiceSegment_${segNum}`);
    const targetInd = document.getElementById(`segIndicator_${segNum}`);
    if (targetSeg) {
        targetSeg.classList.remove('collapsed');
        if (targetInd) targetInd.textContent = 'Hide ▴';
        if (segNum === 1) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
            targetSeg.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }
    if (window.remoteRole === 'controller' && !window.isApplyingRemoteState && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'GO_TO_SEGMENT', segNum });
    }
};

// Global Master Groove State
let currentMasterGroove = "heartbeat_nod";

// Per-Scene 8-Stage Flow Chain Defaults (FV, NV, RELAX each carry their own harmonic arc)
function createDefaultFlowChain(sceneKey = 'FV') {
    if (sceneKey === 'NV') {
        return {
            enabled: true,
            syncDrums: true,
            stages: {
                A: { feel: "main", freq: 81, loops: 1 },
                B: { feel: "main", freq: 96, loops: 1 },
                C: { feel: "main", freq: 81, loops: 1 },
                D: { feel: "main", freq: 81, loops: 1 },
                E: { feel: "main", freq: 96, loops: 1 },
                F: { feel: "simple", freq: 81, loops: 1 },
                G: { feel: "main", freq: 81, loops: 1 },
                H: { feel: "simple", freq: 81, loops: 1 }
            }
        };
    }

    if (sceneKey === 'RELAX') {
        return {
            enabled: true,
            syncDrums: true,
            stages: {
                A: { feel: "main", freq: 81, loops: 2 },
                B: { feel: "main", freq: 81, loops: 2 },
                C: { feel: "skip", freq: 81, loops: 1 },
                D: { feel: "skip", freq: 81, loops: 1 },
                E: { feel: "skip", freq: 96, loops: 1 },
                F: { feel: "skip", freq: 81, loops: 1 },
                G: { feel: "skip", freq: 81, loops: 1 },
                H: { feel: "skip", freq: 81, loops: 1 }
            }
        };
    }

    // Default / FV Flow Chain
    return {
        enabled: true,
        syncDrums: true,
        stages: {
            A: { feel: "main", freq: 81, loops: 1 },
            B: { feel: "main", freq: 108, loops: 1 },
            C: { feel: "main", freq: 81, loops: 1 },
            D: { feel: "main", freq: 96, loops: 1 },
            E: { feel: "main", freq: 81, loops: 1 },
            F: { feel: "main", freq: 96, loops: 1 },
            G: { feel: "main", freq: 81, loops: 1 },
            H: { feel: "simple", freq: 81, loops: 1 }
        }
    };
}
let flowChain = createDefaultFlowChain('FV');
let activeChainStage = 'A';
let chainLoopsElapsedInStage = 0;

// Lookahead Step & Loop Scheduler State
let schedulerTimer = null;
let nextStepTime = 0;
let currentStepIndex = 0;
let currentLoopCounter = 0;
let uiStepTimers = [];

// Shared Sample Library: { Kick: {}, Perc: {}, Breath: {} }
let sampleLibrary = { Kick: {}, Perc: {}, Breath: {} };
let sampleLibraryLoaded = false;

// 3 Drum Sequencer Strips + 1 Breath Cue Strip + 1 Hardcoded Binaural Stereo Synth
let seqTracks = {};
let breathCueTrack = null;
let binauralTrack = null;

const BINAURAL_CARRIERS = {
    "81": "81 Hz • Deep Earth (Home)",
    "96": "96 Hz • Warm Shadow (Step 1)",
    "108": "108 Hz • Sacred Om (Step 2 / High Home)",
    "120": "120 Hz • Open Fifth (Step 3)",
    "128": "128 Hz • Somatic Lift (For 108 Home)",
    "136.1": "136.1 Hz • Earth Year (Heart Solo)",
    "144": "144 Hz • High Canopy (Step 4)",
    "174": "174 Hz • Tension Release",
    "216": "216 Hz • Upper Om (Earbuds)"
};

// Silently locked to live BPM under the hood; displays clean Brainwave State + Effect
const BINAURAL_BEATS = {
    "2": { mult: 2, label: "Delta • Deep Rest & Yin" },
    "3": { mult: 3, label: "Delta-Theta • Nervous System Reset" },
    "4": { mult: 4, label: "Low Theta • Deep Meditation" },
    "5": { mult: 5, label: "Core Theta • Inner Stillness" },
    "6": { mult: 6, label: "High Theta • Somatic Trance" },
    "8": { mult: 8, label: "Low Alpha • Effortless Flow" },
    "10": { mult: 10, label: "Calm Alpha • Alert Presence" }
};

function getTempoLockedBinauralHz(multKey) {
    const mult = parseFloat(multKey) || 4;
    const quarterNoteHz = currentBPM / 60;
    return quarterNoteHz * mult;
}

// Shared Nature / Ambient Soundscape Storage & Crossfader State (Fire, Wind, Rain, Ice, etc.)
let ambientBuffers = {};
let ambientFX = {};
let ambientTrackNames = [];
let ambientStates = {};

// Master Dub Delay Bus (Band-Pass Filtered) & Hold Stillness Bus
let masterDelayInputHPF = null;
let masterDelayNode = null;
let masterTapeFilter = null;
let masterFeedbackGain = null;
let masterDelayReturn = null;
let holdDuckFilter = null;
let holdDuckGain = null;
let currentMasterDivision = "dotted1/8";
let currentMasterFeedback = 35;

// Somatic Quantization State
let currentVisualMode = '8Beats';
let queuedVisualMode = null;
let loopsRemainingInCycle = 0;
let visualTimeouts = [];

// Macro Scene & Pranayama Practice State (FV / NV / BOX / RELAX / NADI / KUMBHAKA)
let activeScene = 'FV';
let queuedScene = null;
let projectScenes = { FV: null, NV: null, BOX: null, RELAX: null, NADI: null, KUMBHAKA: null };
let isSceneDirty = false;
let currentSessionAmbientTouched = false;
let currentUser = null;

// --- 5. HARDWARE AUDIO CONTEXT, IOS SILENT/BACKGROUND BRIDGE & TEMPO HANDLERS ---
let iosKeepAliveAudioEl = null;
let iosKeepAliveWavUrl = null;

function setIOSPlaybackAudioSession() {
    try {
        if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'playback') {
            navigator.audioSession.type = 'playback';
        }
    } catch (e) { }
}

function createSilentWavBlobUrl(durationSec = 2, sampleRate = 8000) {
    if (iosKeepAliveWavUrl) return iosKeepAliveWavUrl;
    try {
        const numSamples = sampleRate * durationSec;
        const buffer = new ArrayBuffer(44 + numSamples * 2);
        const view = new DataView(buffer);
        const writeStr = (offset, str) => {
            for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
        };
        writeStr(0, 'RIFF');
        view.setUint32(4, 36 + numSamples * 2, true);
        writeStr(8, 'WAVE');
        writeStr(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true); // PCM
        view.setUint16(22, 1, true); // Mono
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * 2, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        writeStr(36, 'data');
        view.setUint32(40, numSamples * 2, true);
        // Sub-audible +-1 LSB dither (-90 dBFS) so iOS hardware never flags the stream as digital-zero silence
        for (let i = 0; i < numSamples; i++) {
            view.setInt16(44 + i * 2, (i & 1) ? 1 : -1, true);
        }
        const blob = new Blob([buffer], { type: 'audio/wav' });
        iosKeepAliveWavUrl = URL.createObjectURL(blob);
        return iosKeepAliveWavUrl;
    } catch (e) {
        return null;
    }
}

function ensureIOSKeepAliveAudioElement() {
    if (iosKeepAliveAudioEl) return iosKeepAliveAudioEl;
    try {
        const url = createSilentWavBlobUrl(2, 8000);
        if (!url) return null;
        const el = document.createElement('audio');
        el.src = url;
        el.loop = true;
        el.preload = 'auto';
        el.volume = 0.01;
        el.setAttribute('playsinline', 'true');
        el.setAttribute('webkit-playsinline', 'true');
        el.style.display = 'none';
        document.body.appendChild(el);

        // When iPhone screen is off, HTML5 <audio> timeupdate continues firing and keeps the Web Audio scheduler fed
        el.addEventListener('timeupdate', () => {
            if (!isEngineRunning || window.remoteRole === 'controller') return;
            if (audioContext && (audioContext.state === 'suspended' || audioContext.state === 'interrupted')) {
                audioContext.resume().catch(() => { });
            }
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
                schedulerTick();
            }
        });

        iosKeepAliveAudioEl = el;
        return el;
    } catch (e) {
        return null;
    }
}

function updateIOSMediaSessionState(playing) {
    try {
        if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
        if (typeof window.MediaMetadata === 'function') {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: SCENE_DISPLAY_NAMES[activeScene] || 'Fullvinyasa Looper',
                artist: 'Fullvinyasa Flow & Pranayama',
                album: `${currentBPM} BPM Sanctuary`
            });
        }
        navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
        navigator.mediaSession.setActionHandler('play', () => {
            if (!isEngineRunning) combinedTogglePlayStop();
        });
        navigator.mediaSession.setActionHandler('pause', () => {
            if (isEngineRunning) combinedTogglePlayStop();
        });
        navigator.mediaSession.setActionHandler('stop', () => {
            if (isEngineRunning) combinedTogglePlayStop();
        });
    } catch (e) { }
}

function startIOSKeepAliveAudio() {
    if (window.remoteRole === 'controller') return;
    setIOSPlaybackAudioSession();
    const el = ensureIOSKeepAliveAudioElement();
    if (el) {
        const playPromise = el.play();
        if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => { });
        }
    }
    updateIOSMediaSessionState(true);
}

function stopIOSKeepAliveAudio() {
    if (iosKeepAliveAudioEl) {
        try {
            iosKeepAliveAudioEl.pause();
        } catch (e) { }
    }
    updateIOSMediaSessionState(false);
}

function ensureAudioContext() {
    setIOSPlaybackAudioSession();
    if (!audioContext) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        try {
            // Mobile CPU Optimization: Request a deep "playback" hardware buffer (~25-40ms)
            // instead of the tiny 2.6ms "interactive" gaming buffer that crackles on phones!
            audioContext = new AudioCtx({ latencyHint: "playback" });
        } catch (e) {
            audioContext = new AudioCtx();
        }
        if (audioContext) {
            audioContext.onstatechange = () => {
                if (isEngineRunning && window.remoteRole !== 'controller' &&
                    (audioContext.state === 'suspended' || audioContext.state === 'interrupted')) {
                    audioContext.resume().catch(() => { });
                }
            };
        }
    }
    return audioContext;
}

function smoothAudioParamFade(param, targetValue, durationSec) {
    const ctx = ensureAudioContext();
    const now = ctx.currentTime;
    const safeTarget = Math.max(0, targetValue);

    if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(now);
    } else {
        param.cancelScheduledValues(now);
        param.setValueAtTime(param.value, now);
    }

    if (durationSec <= 0.005) {
        param.setValueAtTime(safeTarget, now);
    } else {
        const timeConstant = durationSec / 4;
        param.setTargetAtTime(safeTarget, now, timeConstant);
        if (safeTarget === 0) {
            param.setValueAtTime(0, now + durationSec + 0.05);
        }
    }
}

window.nudgeBPM = function (delta) {
    window.updateMasterBPM(currentBPM + delta, true);
};

window.updateMasterBPM = function (val, userTriggered = false) {
    recalculateTempoConstants(val);

    const lbl = document.getElementById('bpmValueDisplay');
    if (lbl) lbl.textContent = currentBPM;
    const sld = document.getElementById('bpmSlider');
    if (sld && parseFloat(sld.value) !== currentBPM) sld.value = currentBPM;

    // 1. Recompile sub-step timing offsets for the new tempo
    DRUM_SLOTS.forEach(slot => {
        const fx = seqTracks[slot];
        if (fx) {
            const effCustom = getEffectiveCustomPatternForSlot(fx, activeChainStage);
            fx.patternEventsMap = compileSlotGrooveEventsMap(currentMasterGroove, slot, fx.feelKey || "main", effCustom);
        }
    });

    // 2. Retune Master Dub Echo delay time to stay locked to the new BPM
    if (masterDelayNode && audioContext) {
        const targetDelay = DELAY_DIVISIONS[currentMasterDivision] || DELAY_DIVISIONS["dotted1/8"];
        masterDelayNode.delayTime.setTargetAtTime(targetDelay, audioContext.currentTime, 0.05);
    }

    // 3. Retune any active LFOs (including Binaural Breath Swell) to the new BPM
    const allFx = [...Object.values(seqTracks), ...Object.values(ambientFX)];
    if (breathCueTrack) allFx.push(breathCueTrack);
    allFx.forEach(fx => {
        if (fx && fx.currentLfoRateKey && LFO_RATES[fx.currentLfoRateKey]) {
            fx.currentLfoRate = LFO_RATES[fx.currentLfoRateKey];
            if (fx.lfo && audioContext) {
                fx.lfo.frequency.setTargetAtTime(fx.currentLfoRate, audioContext.currentTime, 0.05);
            }
        }
    });

    if (binauralTrack && audioContext) {
        updateBinauralParameters(binauralTrack, false);
        if (binauralTrack.ui) binauralTrack.ui.refreshUI();
    }

    // 4. Store BPM globally across scenes
    SCENE_KEYS.forEach(k => {
        if (projectScenes[k]) projectScenes[k].bpm = currentBPM;
    });

    if (userTriggered) {
        if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
            window.sendRemoteCommand({ action: 'SET_BPM', bpm: currentBPM });
        }
        markSceneModified(false);
        setSceneStatus(`Tempo set to ${currentBPM} BPM (Zero pitch shift).`);
    }
};

function unlockHardwareAudio() {
    setIOSPlaybackAudioSession();
    ensureIOSKeepAliveAudioElement();
    const ctx = ensureAudioContext();
    if (ctx && (ctx.state === "suspended" || ctx.state === "interrupted")) {
        ctx.resume().catch(() => { });
    }
    ['touchstart', 'touchend', 'click', 'keydown'].forEach(evt => {
        document.removeEventListener(evt, unlockHardwareAudio, true);
    });
}
['touchstart', 'touchend', 'click', 'keydown'].forEach(evt => {
    document.addEventListener(evt, unlockHardwareAudio, { capture: true, passive: true });
});

// --- 6. ANALOG DUB ECHO BUS, ZERO-CPU STEREO REVERB (SPACE) & HOLD STILLNESS BUS ---
let masterReverbInputHPF = null;
let masterReverbToneFilter = null;
let masterReverbReturn = null;
let reverbCombGains = [];
let currentMasterReverbSize = "hall";

const REVERB_PRESETS = {
    studio: { feedback: 0.70, dampFreq: 3400, wet: 0.32 },
    hall: { feedback: 0.81, dampFreq: 2600, wet: 0.40 },
    temple: { feedback: 0.88, dampFreq: 1900, wet: 0.46 }
};

let masterTrimGain = null;
let masterMeterSplitter = null;
let masterAnalyserL = null;
let masterAnalyserR = null;
let masterMeterDataL = null;
let masterMeterDataR = null;
let masterFreqDataL = null;
let masterFreqDataR = null;
let masterMeterTimer = null;
let isSpectrumAnalyzerOpen = false;
let currentMasterTrim = 0.85; // Clean Master Output Fader (85% default)
let isHoldDuckActive = false;

// High-Resolution 96-Point Logarithmic Full-Spectrum Analyzer (20 Hz – 20 kHz, 0% CPU when closed!)
const SPECTRUM_NUM_POINTS = 96;
const SPECTRUM_MIN_HZ = 20;
const SPECTRUM_MAX_HZ = 20000;
const SPECTRUM_AXIS_TICKS = ['25', '50', '108', '250', '500', '1k', '2.5k', '6k', '12k', '20k'];
let smoothedSpectrumBands = new Float32Array(SPECTRUM_NUM_POINTS);
let smoothedSpectrumLeft = new Float32Array(SPECTRUM_NUM_POINTS);
let smoothedSpectrumRight = new Float32Array(SPECTRUM_NUM_POINTS);
let heldSpectrumPeaks = new Float32Array(SPECTRUM_NUM_POINTS);
let spectrumInspectNormX = null;

function ensureMasterBuses() {
    const ctx = ensureAudioContext();
    if (masterDelayNode && masterReverbInputHPF && holdDuckFilter && masterTrimGain) return;

    // 0. Pure Stereo Master Trim Gain -> Direct to ctx.destination
    masterTrimGain = ctx.createGain();
    masterTrimGain.channelCount = 2;
    masterTrimGain.channelCountMode = "explicit";
    masterTrimGain.channelInterpretation = "speakers";
    masterTrimGain.gain.value = currentMasterTrim;
    masterTrimGain.connect(ctx.destination);

    // 1. Box Hold Stillness Bus -> Submerges Rhythm, Nature & Harmonic Drone Pad during Box Hold (Kumbhaka)
    holdDuckFilter = ctx.createBiquadFilter();
    holdDuckFilter.type = "lowpass";
    holdDuckFilter.frequency.value = 20000;
    holdDuckFilter.Q.value = 0.707;

    holdDuckGain = ctx.createGain();
    holdDuckGain.gain.value = 1.0;

    holdDuckFilter.connect(holdDuckGain);
    holdDuckGain.connect(masterTrimGain);

    // True Stereo 32-Bit Float Parallel Side-Tap Analysers on masterTrimGain (exact output sent to headphones!)
    // Mobile CPU Optimization: fftSize = 256 by default; switches to 2048 ONLY when Spectrum Analyzer is open!
    masterMeterSplitter = ctx.createChannelSplitter(2);
    masterAnalyserL = ctx.createAnalyser();
    masterAnalyserR = ctx.createAnalyser();
    masterAnalyserL.fftSize = isSpectrumAnalyzerOpen ? 2048 : 256;
    masterAnalyserR.fftSize = isSpectrumAnalyzerOpen ? 2048 : 256;
    masterAnalyserL.minDecibels = -92;
    masterAnalyserL.maxDecibels = -6;
    masterAnalyserR.minDecibels = -92;
    masterAnalyserR.maxDecibels = -6;
    masterAnalyserL.smoothingTimeConstant = 0.70;
    masterAnalyserR.smoothingTimeConstant = 0.70;
    masterMeterDataL = new Float32Array(256);
    masterMeterDataR = new Float32Array(256);
    masterFreqDataL = new Uint8Array(1024);
    masterFreqDataR = new Uint8Array(1024);
    masterTrimGain.connect(masterMeterSplitter);
    masterMeterSplitter.connect(masterAnalyserL, 0);
    masterMeterSplitter.connect(masterAnalyserR, 1);

    // Pre-warm the 10-second pink-noise breath buffer so the first breath never blocks the mobile audio thread!
    getOrCreateBreathNoiseBuffer(ctx);

    // 2. Ultra-Light Mobile TRUE STEREO Reverb ("Temple Space") Network
    // Combs 0 & 2 pan Left (-0.82), Combs 1 & 3 pan Right (+0.82) for wide 3D binaural space at zero extra comb cost!
    const revCfg = REVERB_PRESETS[currentMasterReverbSize] || REVERB_PRESETS.hall;

    masterReverbInputHPF = ctx.createBiquadFilter();
    masterReverbInputHPF.type = "highpass";
    masterReverbInputHPF.frequency.value = 320;
    masterReverbInputHPF.Q.value = 0.75;

    const ap1 = ctx.createDelay(0.1);
    ap1.delayTime.value = 0.0047;
    const ap2 = ctx.createDelay(0.1);
    ap2.delayTime.value = 0.0113;
    masterReverbInputHPF.connect(ap1);
    ap1.connect(ap2);

    masterReverbToneFilter = ctx.createBiquadFilter();
    masterReverbToneFilter.channelCount = 2;
    masterReverbToneFilter.channelCountMode = "explicit";
    masterReverbToneFilter.channelInterpretation = "speakers";
    masterReverbToneFilter.type = "lowpass";
    masterReverbToneFilter.frequency.value = revCfg.dampFreq;
    masterReverbToneFilter.Q.value = 0.707;

    masterReverbReturn = ctx.createGain();
    masterReverbReturn.channelCount = 2;
    masterReverbReturn.channelCountMode = "explicit";
    masterReverbReturn.channelInterpretation = "speakers";
    masterReverbReturn.gain.value = revCfg.wet;

    const revPanL = ctx.createStereoPanner();
    revPanL.pan.value = -0.84;
    const revPanR = ctx.createStereoPanner();
    revPanR.pan.value = 0.84;
    revPanL.connect(masterReverbToneFilter);
    revPanR.connect(masterReverbToneFilter);

    const combTimes = [0.0297, 0.0371, 0.0411, 0.0437];
    reverbCombGains = [];

    combTimes.forEach((t, idx) => {
        const dly = ctx.createDelay(0.1);
        dly.delayTime.value = t;

        const fb = ctx.createGain();
        fb.gain.value = revCfg.feedback;
        reverbCombGains.push(fb);

        ap2.connect(dly);
        masterReverbInputHPF.connect(dly);
        dly.connect(fb);
        fb.connect(dly);
        // Alternate combs Left and Right for rich stereo decorrelation
        dly.connect((idx % 2 === 0) ? revPanL : revPanR);
    });

    masterReverbToneFilter.connect(masterReverbReturn);
    // Kumbhaka Temple Space: Reverb Return connects directly to masterTrimGain (bypassing holdDuckFilter!)
    // so the reverb tail hangs weightlessly in the air when the drums & drone submerge during Box Hold!
    masterReverbReturn.connect(masterTrimGain);

    // 3. Analog Band-Pass Master Dub Echo Bus
    masterDelayInputHPF = ctx.createBiquadFilter();
    masterDelayInputHPF.type = "highpass";
    masterDelayInputHPF.frequency.value = 220;
    masterDelayInputHPF.Q.value = 0.707;

    masterDelayNode = ctx.createDelay(5.0);
    masterDelayNode.delayTime.value = DELAY_DIVISIONS["dotted1/8"];

    masterTapeFilter = ctx.createBiquadFilter();
    masterTapeFilter.type = "lowpass";
    masterTapeFilter.frequency.value = 1900;
    masterTapeFilter.Q.value = 0.7;

    masterFeedbackGain = ctx.createGain();
    masterFeedbackGain.gain.value = 0.35;

    masterDelayReturn = ctx.createGain();
    masterDelayReturn.gain.value = 0.85;

    const echoToReverbBleed = ctx.createGain();
    echoToReverbBleed.gain.value = 0.15;

    masterDelayInputHPF.connect(masterDelayNode);
    masterDelayNode.connect(masterTapeFilter);
    masterTapeFilter.connect(masterFeedbackGain);
    masterFeedbackGain.connect(masterDelayInputHPF);

    masterTapeFilter.connect(masterDelayReturn);
    masterDelayReturn.connect(holdDuckFilter);

    masterTapeFilter.connect(echoToReverbBleed);
    echoToReverbBleed.connect(masterReverbInputHPF);
}

// True OBS Studio Style Output Meter (-60 dB to 0 dB scale + Static 3-Zone Reveal + Clip Red Background)
// + Toggleable Zero-Idle-CPU 16-Band Frequency Spectrum Analyzer
let lastAuditionTimestamp = 0;

function attachMasterMeterToElement(targetContainer) {
    if (masterMeterTimer) {
        clearInterval(masterMeterTimer);
        masterMeterTimer = null;
    }
    const old = document.getElementById('fvMasterMeterBox');
    if (old) old.remove();
    if (!targetContainer) return;

    const box = document.createElement('div');
    box.id = 'fvMasterMeterBox';
    box.style.cssText = 'padding:7px 9px;margin:4px 0 8px 0;background:#18171c;border-radius:7px;border:1px solid #32303b;transition:background 0.12s ease, border-color 0.12s ease;';

    const meterRow = document.createElement('div');
    meterRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-bottom:6px;';

    const lbl = document.createElement('span');
    lbl.textContent = 'OUTPUT PEAK';
    lbl.style.cssText = 'font-size:10px;font-weight:700;letter-spacing:0.5px;color:#b8afd0;min-width:72px;';

    // OBS Full-Width Track:
    // Layer 1 (Always visible across full width): Bright Green (0-67% / -60 to -20dB), Yellow (67-85% / -20 to -9dB), Red (85-100% / -9 to 0dB)
    // Layer 2 (Right-side dimmer mask): Covers the inactive right portion with dark translucent tint so the darker static Green-Yellow-Red shows underneath, and sliding left reveals the bright color!
    const NORMAL_TRACK_GRADIENT = 'linear-gradient(90deg, #26d947 0%, #26d947 67%, #f5b82e 67%, #f5b82e 85%, #ff2a38 85%, #ff2a38 100%)';
    const CLIP_TRACK_BG = '#e01b24'; // Entire background turns red on clip (OBS style)

    const track = document.createElement('div');
    track.id = 'fvMasterMeterTrack';
    track.style.cssText = `flex:1;height:11px;border-radius:3px;overflow:hidden;position:relative;border:1px solid #2b2933;background:${NORMAL_TRACK_GRADIENT};cursor:pointer;`;

    // Right-hand dimming overlay that dims the unlit portion to OBS's darker static green-yellow-red
    // Mobile GPU Optimization: Uses transform: scaleX(...) with transform-origin: right center (zero layout recalculation!)
    const unlitMask = document.createElement('div');
    unlitMask.id = 'fvMasterMeterMask';
    unlitMask.style.cssText = 'position:absolute;top:0;bottom:0;right:0;width:100%;background:rgba(16, 16, 20, 0.72);pointer-events:none;transform-origin:right center;transform:scaleX(1);transition:transform 0.08s linear;will-change:transform;';
    track.appendChild(unlitMask);

    // Floating Peak-Hold Marker Line (OBS style)
    const peakLine = document.createElement('div');
    peakLine.id = 'fvMasterPeakHoldLine';
    peakLine.style.cssText = 'position:absolute;top:0;bottom:0;left:0%;width:2px;background:#ffffff;pointer-events:none;opacity:0.9;';
    track.appendChild(peakLine);

    const clipBadge = document.createElement('span');
    clipBadge.id = 'fvMasterClipBadge';
    clipBadge.textContent = '-∞ dB';
    clipBadge.title = 'Tap to clear clip / peak hold';
    clipBadge.style.cssText = 'padding:1px 6px;border-radius:4px;font-size:9.5px;font-weight:700;background:#26242e;color:#a59ec0;min-width:44px;text-align:center;cursor:pointer;';

    // Toggleable Full-Spectrum Analyzer Button (0% CPU when closed!)
    const specBtn = document.createElement('button');
    specBtn.type = 'button';
    specBtn.id = 'fvSpectrumToggleBtn';
    specBtn.textContent = isSpectrumAnalyzerOpen ? '📊 EQ ▴' : '📊 EQ ▾';
    specBtn.title = 'Toggle Full-Spectrum Frequency Analyzer (20 Hz – 20 kHz)';
    specBtn.style.cssText = `padding:2px 7px;border-radius:4px;font-size:9.5px;font-weight:700;border:1px solid ${isSpectrumAnalyzerOpen ? '#74c69d' : '#3a3646'};background:${isSpectrumAnalyzerOpen ? '#1e3a2f' : '#26242e'};color:${isSpectrumAnalyzerOpen ? '#b7f0d1' : '#c9c2df'};cursor:pointer;`;

    // Collapsible Full-Spectrum (20 Hz – 20 kHz) Drawer
    const specWrap = document.createElement('div');
    specWrap.id = 'fvSpectrumWrap';
    specWrap.style.cssText = `display:${isSpectrumAnalyzerOpen ? 'block' : 'none'};margin:6px 0 8px 0;padding:6px 6px 4px 6px;background:#121116;border:1px solid #2b2935;border-radius:6px;`;

    const specHeader = document.createElement('div');
    specHeader.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-size:8.5px;font-weight:700;color:#8e86a8;letter-spacing:0.3px;margin-bottom:3px;';
    specHeader.innerHTML = `<span style="color:#a99fd0;">FULL SPECTRUM (20Hz–20kHz) • <span style="color:#4dd0e1;">L</span> / <span style="color:#ce93d8;">R</span></span><span id="fvSpectrumReadout" style="color:#b7f0d1;font-family:monospace;font-size:9px;">Tap/Hover to inspect Hz</span>`;
    specWrap.appendChild(specHeader);

    const specCanvas = document.createElement('canvas');
    specCanvas.id = 'fvSpectrumCanvas';
    specCanvas.width = 320;
    specCanvas.height = 76;
    specCanvas.style.cssText = 'width:100%;height:76px;display:block;border-radius:3px;background:#0b0a0e;cursor:crosshair;';
    specCanvas.title = 'Move/Tap to inspect frequency (Hz & dB) • Double-click to clear peak hold';

    const updateInspectPos = (clientX) => {
        const rect = specCanvas.getBoundingClientRect();
        if (rect.width > 0) {
            spectrumInspectNormX = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        }
    };
    specCanvas.addEventListener('mousemove', (e) => updateInspectPos(e.clientX));
    specCanvas.addEventListener('mouseleave', () => { spectrumInspectNormX = null; });
    specCanvas.addEventListener('click', (e) => updateInspectPos(e.clientX));
    specCanvas.addEventListener('dblclick', () => {
        heldSpectrumPeaks.fill(0);
        spectrumInspectNormX = null;
    });
    specWrap.appendChild(specCanvas);

    const specLabels = document.createElement('div');
    specLabels.style.cssText = 'display:flex;justify-content:space-between;font-size:7.5px;color:#7c7594;margin-top:2px;user-select:none;padding:0 2px;';
    SPECTRUM_AXIS_TICKS.forEach(lblTxt => {
        const sp = document.createElement('span');
        sp.textContent = lblTxt;
        if (lblTxt === '108') {
            sp.style.color = '#d0b3ff';
            sp.style.fontWeight = '700';
        }
        specLabels.appendChild(sp);
    });
    specWrap.appendChild(specLabels);

    specBtn.onclick = () => {
        isSpectrumAnalyzerOpen = !isSpectrumAnalyzerOpen;
        specWrap.style.display = isSpectrumAnalyzerOpen ? 'block' : 'none';
        specBtn.textContent = isSpectrumAnalyzerOpen ? '📊 EQ ▴' : '📊 EQ ▾';
        specBtn.style.borderColor = isSpectrumAnalyzerOpen ? '#74c69d' : '#3a3646';
        specBtn.style.background = isSpectrumAnalyzerOpen ? '#1e3a2f' : '#26242e';
        specBtn.style.color = isSpectrumAnalyzerOpen ? '#b7f0d1' : '#c9c2df';

        // Switch FFT resolution to 2048 only while open for sharp sub-bass resolution, and back to 256 when closed!
        if (masterAnalyserL && masterAnalyserR) {
            masterAnalyserL.fftSize = isSpectrumAnalyzerOpen ? 2048 : 256;
            masterAnalyserR.fftSize = isSpectrumAnalyzerOpen ? 2048 : 256;
        }
        if (isSpectrumAnalyzerOpen) {
            smoothedSpectrumBands.fill(0);
            smoothedSpectrumLeft.fill(0);
            smoothedSpectrumRight.fill(0);
            heldSpectrumPeaks.fill(0);
        }
    };

    let smoothedPct = 0;
    let heldPeakPct = 0;
    let peakHoldUntil = 0;
    let clipBgUntil = 0;
    let isClipLatched = false;

    const resetPeakHold = () => {
        heldPeakPct = 0;
        peakHoldUntil = 0;
        clipBgUntil = 0;
        isClipLatched = false;
        heldSpectrumPeaks.fill(0);
        peakLine.style.left = '0%';
        track.style.background = NORMAL_TRACK_GRADIENT;
        unlitMask.style.background = 'rgba(16, 16, 20, 0.72)';
        box.style.background = '#18171c';
        box.style.borderColor = '#32303b';
        clipBadge.textContent = 'OK';
        clipBadge.style.background = '#26242e';
        clipBadge.style.color = '#a59ec0';
    };
    clipBadge.onclick = resetPeakHold;
    track.onclick = resetPeakHold;

    meterRow.appendChild(lbl);
    meterRow.appendChild(track);
    meterRow.appendChild(clipBadge);
    meterRow.appendChild(specBtn);
    box.appendChild(meterRow);
    box.appendChild(specWrap);

    // Master Output Slider right below the meter bar
    const trimRow = document.createElement('div');
    trimRow.className = 'sliderRow';
    trimRow.style.margin = '0';
    const trimLbl = document.createElement('label');
    trimLbl.style.color = '#d5cee6';
    trimLbl.style.fontSize = '11px';
    trimLbl.textContent = `Master Out ${Math.round(currentMasterTrim * 100)}%`;

    const trimSlider = createRelativeSlider({
        min: 0.1,
        max: 1.2,
        initialValue: currentMasterTrim,
        onDoubleClick: () => {
            currentMasterTrim = 0.85;
            trimSlider.setValue(0.85);
            trimLbl.textContent = 'Master Out 85%';
            if (masterTrimGain) smoothAudioParamFade(masterTrimGain.gain, 0.85, 0.04);
        },
        onChange: (val) => {
            currentMasterTrim = Math.round(val * 100) / 100;
            trimLbl.textContent = `Master Out ${Math.round(currentMasterTrim * 100)}%`;
            if (masterTrimGain) smoothAudioParamFade(masterTrimGain.gain, currentMasterTrim, 0.03);
        }
    });
    trimRow.appendChild(trimLbl);
    trimRow.appendChild(trimSlider.element);
    box.appendChild(trimRow);

    targetContainer.appendChild(box);

    if (masterMeterTimer) clearInterval(masterMeterTimer);
    masterMeterTimer = setInterval(() => {
        if (!window.isLabMode) return;
        const activeMask = document.getElementById('fvMasterMeterMask');
        const activeTrack = document.getElementById('fvMasterMeterTrack');
        const activePeakLine = document.getElementById('fvMasterPeakHoldLine');
        const activeBadge = document.getElementById('fvMasterClipBadge');
        const activeBox = document.getElementById('fvMasterMeterBox');

        const nowMs = performance.now();
        const isAuditionActive = (nowMs - lastAuditionTimestamp) < 4200;

        if ((!isEngineRunning && !isAuditionActive) || !masterAnalyserL || !masterAnalyserR || !masterMeterDataL || !masterMeterDataR || !activeMask) {
            if (activeMask && activeMask.style.transform !== 'scaleX(1)') activeMask.style.transform = 'scaleX(1)';
            return;
        }

        masterAnalyserL.getFloatTimeDomainData(masterMeterDataL);
        masterAnalyserR.getFloatTimeDomainData(masterMeterDataR);
        let maxPeak = 0;
        const len = masterMeterDataL.length;
        for (let i = 0; i < len; i++) {
            const absL = Math.abs(masterMeterDataL[i]);
            const absR = Math.abs(masterMeterDataR[i]);
            if (absL > maxPeak) maxPeak = absL;
            if (absR > maxPeak) maxPeak = absR;
        }

        // Factual True-Peak dBFS (-48 dB to 0 dB range so the active zone is easy to read)
        const DB_FLOOR = -48;
        const peakDb = maxPeak > 0.0001 ? Math.max(DB_FLOOR, 20 * Math.log10(maxPeak)) : -100;
        const rawPeakPct = peakDb <= DB_FLOOR ? 0 : Math.min(100, Math.max(0, ((peakDb - DB_FLOOR) / (-DB_FLOOR)) * 100));

        // Instant Attack + Smooth Decay: The bar ALWAYS reaches the exact peak and physically pushes the white line up!
        if (rawPeakPct >= smoothedPct) {
            smoothedPct = rawPeakPct;
        } else {
            smoothedPct = Math.max(rawPeakPct, smoothedPct - 1.8);
        }

        const unlitScale = Math.max(0, (100 - smoothedPct) / 100);
        activeMask.style.transform = `scaleX(${unlitScale.toFixed(3)})`;

        // White Peak-Hold Line is pushed directly by smoothedPct (so bar & line always match 100%!)
        if (smoothedPct >= heldPeakPct) {
            heldPeakPct = smoothedPct;
            peakHoldUntil = nowMs + 1800;
        } else if (nowMs > peakHoldUntil) {
            heldPeakPct = Math.max(smoothedPct, heldPeakPct - 1.2);
        }
        activePeakLine.style.left = `${Math.min(99.2, heldPeakPct).toFixed(1)}%`;

        // Trigger CLIP at -0.8 dBFS (maxPeak >= 0.91), where Windows / Bluetooth headphone DACs begin saturating on sub-bass
        if (maxPeak >= 0.91) {
            clipBgUntil = nowMs + 2200;
            if (!isClipLatched) {
                isClipLatched = true;
                activeTrack.style.background = CLIP_TRACK_BG;
                activeMask.style.background = 'rgba(90, 0, 10, 0.55)';
                activeBox.style.borderColor = '#ff2a38';
                activeBadge.textContent = 'CLIP!';
                activeBadge.style.background = '#e01b24';
                activeBadge.style.color = '#ffffff';
            }
        } else if (nowMs > clipBgUntil) {
            if (isClipLatched) {
                isClipLatched = false;
                activeTrack.style.background = NORMAL_TRACK_GRADIENT;
                activeMask.style.background = 'rgba(16, 16, 20, 0.72)';
                activeBox.style.borderColor = '#32303b';
                activeBadge.style.background = '#26242e';
                activeBadge.style.color = '#a59ec0';
            }
            const shownDb = smoothedPct <= 0.5 ? -100 : (DB_FLOOR + (smoothedPct / 100) * (-DB_FLOOR));
            activeBadge.textContent = shownDb <= -47 ? '-∞ dB' : `${Math.round(shownDb)} dB`;
        }

        // Draw Continuous 96-Point Full-Spectrum Curve (20 Hz – 20 kHz) ONLY when toggled open (0% CPU when closed!)
        if (isSpectrumAnalyzerOpen && masterFreqDataL && masterFreqDataR) {
            const cvs = document.getElementById('fvSpectrumCanvas');
            if (cvs) {
                if (masterAnalyserL.fftSize !== 2048) {
                    masterAnalyserL.fftSize = 2048;
                    masterAnalyserR.fftSize = 2048;
                }
                masterAnalyserL.getByteFrequencyData(masterFreqDataL);
                masterAnalyserR.getByteFrequencyData(masterFreqDataR);

                const cCtx = cvs.getContext('2d');
                const W = cvs.width;
                const H = cvs.height;
                cCtx.clearRect(0, 0, W, H);

                // Subtle dB horizontal grid lines (-24dB, -48dB, -72dB) and decade vertical grid lines (100Hz, 1kHz, 10kHz)
                cCtx.fillStyle = 'rgba(255, 255, 255, 0.05)';
                cCtx.fillRect(0, Math.round(H * 0.25), W, 1);
                cCtx.fillRect(0, Math.round(H * 0.50), W, 1);
                cCtx.fillRect(0, Math.round(H * 0.75), W, 1);

                const logRatio = Math.log(SPECTRUM_MAX_HZ / SPECTRUM_MIN_HZ);
                [108, 1000, 10000].forEach(gridHz => {
                    const gx = Math.round((Math.log(gridHz / SPECTRUM_MIN_HZ) / logRatio) * W);
                    cCtx.fillStyle = gridHz === 108 ? 'rgba(179, 136, 255, 0.14)' : 'rgba(255, 255, 255, 0.04)';
                    cCtx.fillRect(gx, 0, 1, H);
                });

                const sampleRate = (audioContext && audioContext.sampleRate) ? audioContext.sampleRate : 48000;
                const binCount = masterAnalyserL.frequencyBinCount; // 1024
                const nyquist = sampleRate / 2;
                const N = SPECTRUM_NUM_POINTS;

                let dominantIdx = 0;
                let dominantVal = 0;

                for (let i = 0; i < N; i++) {
                    const f0 = SPECTRUM_MIN_HZ * Math.exp((i / N) * logRatio);
                    const f1 = SPECTRUM_MIN_HZ * Math.exp(((i + 1) / N) * logRatio);
                    const exactBin = (f0 / nyquist) * binCount;
                    const startBin = Math.max(1, Math.floor(exactBin));
                    const endBin = Math.min(binCount - 1, Math.max(startBin, Math.ceil((f1 / nyquist) * binCount)));

                    let maxL = 0;
                    let maxR = 0;
                    if (startBin === endBin && startBin < binCount - 1) {
                        // Linear interpolation between adjacent FFT bins at low frequencies for smooth sub/bass curve
                        const frac = exactBin - startBin;
                        maxL = masterFreqDataL[startBin] * (1 - frac) + masterFreqDataL[startBin + 1] * frac;
                        maxR = masterFreqDataR[startBin] * (1 - frac) + masterFreqDataR[startBin + 1] * frac;
                    } else {
                        for (let k = startBin; k <= endBin; k++) {
                            if (masterFreqDataL[k] > maxL) maxL = masterFreqDataL[k];
                            if (masterFreqDataR[k] > maxR) maxR = masterFreqDataR[k];
                        }
                    }

                    const normL = maxL / 255;
                    const normR = maxR / 255;
                    const normMax = Math.max(normL, normR);

                    smoothedSpectrumLeft[i] = normL >= smoothedSpectrumLeft[i] ? normL : Math.max(normL, smoothedSpectrumLeft[i] - 0.035);
                    smoothedSpectrumRight[i] = normR >= smoothedSpectrumRight[i] ? normR : Math.max(normR, smoothedSpectrumRight[i] - 0.035);
                    smoothedSpectrumBands[i] = normMax >= smoothedSpectrumBands[i] ? normMax : Math.max(normMax, smoothedSpectrumBands[i] - 0.035);

                    if (smoothedSpectrumBands[i] >= heldSpectrumPeaks[i]) {
                        heldSpectrumPeaks[i] = smoothedSpectrumBands[i];
                    } else {
                        heldSpectrumPeaks[i] = Math.max(smoothedSpectrumBands[i], heldSpectrumPeaks[i] - 0.004);
                    }

                    if (smoothedSpectrumBands[i] > dominantVal) {
                        dominantVal = smoothedSpectrumBands[i];
                        dominantIdx = i;
                    }
                }

                // 1. Filled Full-Spectrum Area (20 Hz – 20 kHz)
                const grad = cCtx.createLinearGradient(0, 0, W, 0);
                grad.addColorStop(0.0, 'rgba(179, 136, 255, 0.42)');
                grad.addColorStop(0.35, 'rgba(77, 208, 225, 0.38)');
                grad.addColorStop(0.70, 'rgba(129, 199, 132, 0.38)');
                grad.addColorStop(1.0, 'rgba(255, 213, 79, 0.42)');

                cCtx.beginPath();
                cCtx.moveTo(0, H);
                for (let i = 0; i < N; i++) {
                    const x = (i / (N - 1)) * W;
                    const y = H - (smoothedSpectrumBands[i] * (H - 5)) - 1;
                    cCtx.lineTo(x, y);
                }
                cCtx.lineTo(W, H);
                cCtx.closePath();
                cCtx.fillStyle = grad;
                cCtx.fill();

                // 2. Left (Cyan) and Right (Lavender/Rose) Stereo Channel Traces
                cCtx.beginPath();
                for (let i = 0; i < N; i++) {
                    const x = (i / (N - 1)) * W;
                    const y = H - (smoothedSpectrumLeft[i] * (H - 5)) - 1;
                    if (i === 0) cCtx.moveTo(x, y);
                    else cCtx.lineTo(x, y);
                }
                cCtx.strokeStyle = 'rgba(77, 208, 225, 0.85)';
                cCtx.lineWidth = 1.2;
                cCtx.stroke();

                cCtx.beginPath();
                for (let i = 0; i < N; i++) {
                    const x = (i / (N - 1)) * W;
                    const y = H - (smoothedSpectrumRight[i] * (H - 5)) - 1;
                    if (i === 0) cCtx.moveTo(x, y);
                    else cCtx.lineTo(x, y);
                }
                cCtx.strokeStyle = 'rgba(206, 147, 216, 0.85)';
                cCtx.lineWidth = 1.2;
                cCtx.stroke();

                // 3. Floating Peak-Hold Envelope Trace (catches any hidden noise floor, hum, or spike)
                cCtx.beginPath();
                for (let i = 0; i < N; i++) {
                    const x = (i / (N - 1)) * W;
                    const y = H - (heldSpectrumPeaks[i] * (H - 5)) - 1.5;
                    if (i === 0) cCtx.moveTo(x, y);
                    else cCtx.lineTo(x, y);
                }
                cCtx.strokeStyle = 'rgba(255, 235, 150, 0.55)';
                cCtx.lineWidth = 1.0;
                cCtx.stroke();

                // 4. Interactive Cursor or Dominant Peak Readout (Hz & dB)
                const readoutEl = document.getElementById('fvSpectrumReadout');
                const targetIdx = (spectrumInspectNormX !== null)
                    ? Math.min(N - 1, Math.max(0, Math.round(spectrumInspectNormX * (N - 1))))
                    : dominantIdx;
                const targetHz = SPECTRUM_MIN_HZ * Math.exp((targetIdx / (N - 1)) * logRatio);
                const targetNorm = (spectrumInspectNormX !== null)
                    ? Math.max(smoothedSpectrumBands[targetIdx], heldSpectrumPeaks[targetIdx])
                    : dominantVal;
                const estDb = Math.round(-92 + targetNorm * 86);
                const hzText = targetHz >= 1000 ? `${(targetHz / 1000).toFixed(2)}kHz` : `${Math.round(targetHz)}Hz`;

                if (spectrumInspectNormX !== null) {
                    const cx = (targetIdx / (N - 1)) * W;
                    cCtx.fillStyle = 'rgba(255, 255, 255, 0.45)';
                    cCtx.fillRect(Math.round(cx), 0, 1, H);
                    if (readoutEl) readoutEl.textContent = `Cursor: ${hzText} (${estDb} dB)`;
                } else if (readoutEl) {
                    readoutEl.textContent = dominantVal > 0.02 ? `Peak: ${hzText} (${estDb} dB)` : 'Tap/Hover to inspect Hz';
                }
            }
        }
    }, 80);
}

// Kumbhaka (Box & Pranayama Breathing Hold Stillness):
// 1. Progressively submerges Drums, Nature & Harmonic Drone Pad deeper and deeper into a womb-like low-pass heartbeat as retention continues (Zero extra CPU — uses native C++ AudioParam ramps!)
// 2. Leaves the Pure Binaural Sine (L/R) untouched so brainwave entrainment steps gently forward in the silence
// 3. Progressively blooms the Stereo Reverb ("Temple Space") decay & wet return so resonance hangs weightlessly in the air!
function scheduleHoldStillnessEnvelope(isHoldPhase, startTime, holdDurationSec = null) {
    ensureMasterBuses();
    const ctx = ensureAudioContext();
    const t = Math.max(ctx.currentTime, startTime);

    const stillnessPct = (breathCueTrack && !breathCueTrack.isMuted) ? (breathCueTrack.holdStillness ?? 60) : 0;
    const revCfg = REVERB_PRESETS[currentMasterReverbSize] || REVERB_PRESETS.hall;

    if (!isHoldPhase || stillnessPct <= 0) {
        if (!isHoldDuckActive) return;
        isHoldDuckActive = false;

        // Smoothly bloom back out of stillness as the next breath begins
        const releaseSec = 1.45;
        holdDuckFilter.frequency.cancelScheduledValues(t);
        holdDuckFilter.frequency.setValueAtTime(Math.max(70, holdDuckFilter.frequency.value), t);
        holdDuckFilter.frequency.exponentialRampToValueAtTime(20000, t + releaseSec);

        holdDuckGain.gain.cancelScheduledValues(t);
        holdDuckGain.gain.setValueAtTime(holdDuckGain.gain.value, t);
        holdDuckGain.gain.linearRampToValueAtTime(1.0, t + releaseSec);

        // Restore Temple Space Reverb to normal scene settings
        if (masterReverbReturn && masterReverbToneFilter) {
            masterReverbReturn.gain.cancelScheduledValues(t);
            masterReverbReturn.gain.setTargetAtTime(revCfg.wet, t, 0.45);
            masterReverbToneFilter.frequency.cancelScheduledValues(t);
            masterReverbToneFilter.frequency.setTargetAtTime(revCfg.dampFreq, t, 0.45);
            reverbCombGains.forEach(fb => {
                fb.gain.cancelScheduledValues(t);
                fb.gain.setTargetAtTime(revCfg.feedback, t, 0.45);
            });
        }
    } else {
        isHoldDuckActive = true;
        const depth = stillnessPct / 100;
        const totalHoldSec = (typeof holdDurationSec === 'number' && holdDurationSec > 1.5)
            ? holdDurationSec
            : Math.max(3.5, BEAT_SEC * getBreathPhaseBeats(currentVisualMode));

        // Two-stage progressive immersion (0% extra CPU — native WebAudio parameter automation):
        // Stage 1 (Soft entry over first ~22% of hold): settles gently into initial stillness (~520Hz at 60% duck)
        // Stage 2 (Progressive deepening over remaining ~78% of hold): sinks continuously deeper down to ~95–115Hz womb stillness!
        const entrySec = Math.min(2.2, Math.max(1.0, totalHoldSec * 0.22));
        const deepEndSec = Math.max(entrySec + 0.5, totalHoldSec * 0.94);

        const entryCutoff = Math.max(240, 20000 * Math.pow(380 / 20000, depth));
        const deepCutoff = Math.max(85, 20000 * Math.pow(95 / 20000, depth));

        const entryGain = Math.max(0.28, 1.0 - (depth * 0.52));
        const deepGain = Math.max(0.12, 1.0 - (depth * 0.82));

        holdDuckFilter.frequency.cancelScheduledValues(t);
        holdDuckFilter.frequency.setValueAtTime(Math.max(85, holdDuckFilter.frequency.value), t);
        holdDuckFilter.frequency.exponentialRampToValueAtTime(entryCutoff, t + entrySec);
        holdDuckFilter.frequency.exponentialRampToValueAtTime(deepCutoff, t + deepEndSec);

        holdDuckGain.gain.cancelScheduledValues(t);
        holdDuckGain.gain.setValueAtTime(holdDuckGain.gain.value, t);
        holdDuckGain.gain.linearRampToValueAtTime(entryGain, t + entrySec);
        holdDuckGain.gain.linearRampToValueAtTime(deepGain, t + deepEndSec);

        // Progressively bloom the Temple Space Reverb deeper across the hold
        if (masterReverbReturn && masterReverbToneFilter) {
            const entryWet = Math.min(0.62, revCfg.wet * (1.0 + 0.25 * depth));
            const deepWet = Math.min(0.74, revCfg.wet * (1.0 + 0.55 * depth));
            const holdFeedback = Math.min(0.92, revCfg.feedback + (0.09 * depth));
            const holdDamp = Math.max(1050, revCfg.dampFreq * (1.0 - 0.35 * depth));

            masterReverbReturn.gain.cancelScheduledValues(t);
            masterReverbReturn.gain.setValueAtTime(masterReverbReturn.gain.value, t);
            masterReverbReturn.gain.linearRampToValueAtTime(entryWet, t + entrySec);
            masterReverbReturn.gain.linearRampToValueAtTime(deepWet, t + deepEndSec);

            masterReverbToneFilter.frequency.cancelScheduledValues(t);
            masterReverbToneFilter.frequency.setValueAtTime(masterReverbToneFilter.frequency.value, t);
            masterReverbToneFilter.frequency.exponentialRampToValueAtTime(holdDamp, t + deepEndSec);

            reverbCombGains.forEach(fb => {
                fb.gain.cancelScheduledValues(t);
                fb.gain.setTargetAtTime(holdFeedback, t, 0.65);
            });
        }
    }
}

window.updateMasterDelayRate = function (divKey, markDirty = false) {
    currentMasterDivision = divKey;
    const selectEl = document.getElementById('masterDelayDivision');
    if (selectEl && selectEl.value !== divKey) selectEl.value = divKey;

    if (masterDelayNode) {
        const ctx = ensureAudioContext();
        const target = DELAY_DIVISIONS[divKey] || DELAY_DIVISIONS["dotted1/8"];
        masterDelayNode.delayTime.setTargetAtTime(target, ctx.currentTime, 0.05);
    }
    if (markDirty) markSceneModified(false);
};

window.updateMasterFeedback = function (val, markDirty = false) {
    currentMasterFeedback = parseFloat(val);
    const sliderEl = document.getElementById('masterDelayFeedback');
    if (sliderEl && parseFloat(sliderEl.value) !== currentMasterFeedback) {
        sliderEl.value = currentMasterFeedback;
    }

    if (masterFeedbackGain) {
        const ctx = ensureAudioContext();
        masterFeedbackGain.gain.setTargetAtTime(currentMasterFeedback / 100, ctx.currentTime, 0.03);
    }
    if (markDirty) markSceneModified(false);
};

window.updateMasterReverbSize = function (sizeKey, markDirty = false) {
    if (!REVERB_PRESETS[sizeKey]) sizeKey = 'hall';
    currentMasterReverbSize = sizeKey;
    const selectEl = document.getElementById('masterReverbSize');
    if (selectEl && selectEl.value !== sizeKey) selectEl.value = sizeKey;

    if (masterReverbToneFilter && masterReverbReturn) {
        const ctx = ensureAudioContext();
        const cfg = REVERB_PRESETS[sizeKey];
        masterReverbToneFilter.frequency.setTargetAtTime(cfg.dampFreq, ctx.currentTime, 0.05);
        masterReverbReturn.gain.setTargetAtTime(cfg.wet, ctx.currentTime, 0.05);
        reverbCombGains.forEach(fb => {
            fb.gain.setTargetAtTime(cfg.feedback, ctx.currentTime, 0.05);
        });
    }
    if (markDirty) markSceneModified(false);
};

// ============================================================================
// MASTER SOUND CONFIGURATION (SINGLE SOURCE OF TRUTH FOR LOOPER v4.4)
// Edit any default volume, tone, echo throw, or wave character right here!
// ============================================================================
const SOUND = {
    master: {
        defaultBPM: 66,
        delayDivision: "dotted1/8",
        delayFeedback: 35,
        delayHPF: 300,
        delayLPF: 1800,
        delayReturnGain: 0.85,
        echoToReverbBleed: 0.15,
        reverbSize: "studio",
        reverbHPF: 360, // Keeps 108Hz fundamental out of mono reverb so Right ear never pulses!
        reverbPresets: {
            studio: { feedback: 0.70, dampFreq: 3400, wet: 0.32 },
            hall: { feedback: 0.81, dampFreq: 2600, wet: 0.40 },
            temple: { feedback: 0.88, dampFreq: 1900, wet: 0.46 }
        },
        drums: {
            Kick: { level: 0.76, echo: 0.00, space: 0.00, droneSidechainDuck: 0.45 },
            Clack: { level: 0.45, echo: 0.00, space: 0.00 },
            Perc: { level: 0.40, echo: 0.45, space: 0.00 }
        },
        breath: {
            level: 0.75,
            echo: 0.04,
            echoBox: 0.08,
            space: 0.00,
            spaceBox: 0.00,
            defaultVoice: "synth_ujjayi",
            inhaleTone: 35,
            exhaleTone: 0,
            exhaleToneBox: -25,
            holdStillnessBox: 60
        },
        ambient: {
            level: 0.20,
            sceneLevels: {
                FV: 0.20,
                NV: 0.50,
                BOX: 0.50,
                RELAX: 0.75,
                NADI: 0.50,
                KUMBHAKA: 0.50
            },
            echo: 0.00,
            space: 0.00
        }
    },

    binaural: {
        // 1. Starting Slider Defaults
        defaults: {
            isMuted: false,
            binauralVol: 0.42,      // Slider 1: Pure Binaural Sine Volume (70% of 0..0.6 slider)
            droneVol: 50,           // Slider 2: Drone Pad Volume % (50%)
            roomSend: 0.00,         // Slider 3: Room / Space & Echo Send (0.0 .. 1.0)
            brightness: 38,         // FX Slider 1: Filter Brightness % (38% warm & mellow)
            baseFreq: 81,
            beatHz: "4",
            waveKey: "harmonium",
            swellRateKey: "8b",
            swellRateKeySlow: "16b",// Used in NV & RELAX scenes
            swellDepth: 40,
            textureRateKey: "16b",
            textureDepth: 30
        },

        // 2. Output Ceilings (Bumped up Binaural + minimal Drone together while keeping the 1.65x proportional lock)
        levels: {
            sineScale: 0.22,          // Bumped up ~45% from 0.15 so Binaural sits fuller against Drums
            minDroneToSineRatio: 1.65,// Proportional minimal Drone rises with Binaural Vol so it never plucks at 0% Drone
            padMax: 0.62              // Full, warm Drone ceiling when Drone Vol is turned up
        },

        // 3. Oscillator Voice Balance Inside the Drone Pad (Restored to exact v4.3 DRONE_TUNE)
        voices: {
            subGain: 0.40,          // 0.5x Sine Sub
            rootGain: 0.22,         // 1.0x Triangle Root (Left ear only, low-passed)
            fifthLGain: 0.16,       // 1.5x Fifth (Left ear)
            fifthRGain: 0.22,       // 1.5x Fifth (Right ear)
            octaveGain: 0.18,       // 2.0x Octave Body (Both ears)
            twelfthGain: 0.05       // 3.0x Sine 12th Air (Both ears)
        },

        // 4. Filter & Resonance (Restored to exact v4.3 DRONE_TUNE)
        filter: {
            minRatio: 1.05,         // Cutoff at Brightness 0% (x fLeft)
            maxRatio: 3.4,          // Cutoff at Brightness 100% (x fLeft - v4.3 = 3.4)
            qBase: 0.85,            // Resonance at Brightness 0% (v4.3 = 0.85)
            qTone: 0.50,            // Extra resonance at Brightness 100% (v4.3 = 0.50)
            silkHz: 1150,           // Post-saturator low-pass ceiling (v4.3 = 1150)
            silkQ: 0.5,
            leftRootLPF: 1.8,       // Low-pass on Left 1.0x Root (x fLeft)
            rightBlockerHPF: 1.32,  // High-pass on Right Drone (x fLeft)
            rightBlockerQ: 0.707
        },

        // 5. Analog Tube / Tape Saturation (Restored to exact v4.3 DRONE_TUNE)
        // Mobile CPU Optimization: oversample = "none" eliminates 96kHz FIR filters on mobile (postWarmthL/R already low-passes at 1150Hz!)
        saturation: {
            drive: 1.85,
            asymmetry: 0.09,
            oversample: "none",
            preDriveBase: 0.75,     // Pre-drive at Brightness 0%
            preDriveTone: 0.70,     // Extra pre-drive at Brightness 100%
            preDriveLfo: 0.55       // Extra harmonic bloom at peak of LFO 2
        },

        // 6. Stereo Panning
        pan: {
            sineL: -1.0,
            sineR: 1.0,
            droneWidth: 0.52,       // -0.52 Left / +0.52 Right (glues center without bleeding 1.0x)
            leftRootPan: -1.0       // Strictly hard-left so 1.0x never enters Right ear
        },

        // 7. Room (Reverb) & Dub Echo Sends + Stage-Change Dub Throw
        sends: {
            reverbRatio: 1.0,            // Scales Room / Echo slider -> Reverb bus
            steadyEchoRatio: 0.35,       // Steady tape echo send (compensated for post-fader level)
            stageAttackMinHz: 620,       // Ensures Stage Pluck clears the 220Hz Delay HPF even when Brightness is low!
            stageAttackCutoffMult: 1.85, // Gentle filter opening when Stage A->B->C switches
            stageAttackEchoBoost: 0.48,  // Tasteful post-fader dub echo throw ONLY on automatic Stage A->B->C step!
            stageAttackHoldSec: 0.16,    // Short, musical grain into the delay
            stageAttackDecayTC: 0.22,    // Smooth decay back to steady drone
            waveCrossfadeSec: 1.4
        },

        // 8. Dual LFO Depths & Rates (LFO 1 = Breath Swell, LFO 2 = Wide 2-Octave Brightness Filter Sweep)
        lfo: {
            swellAmpDepth: 0.26,       // LFO 1 volume swell depth
            swellFilterCents: 550,     // LFO 1 gentle breath filter opening (cents)
            textureFilterCentsL: 2200, // LFO 2 Brightness Filter Sweep Left (±2200 cents / ~2 octaves!)
            textureFilterCentsR: 2200, // LFO 2 Brightness Filter Sweep Right (locked in-phase for pure binaural)
            textureRates: {
                "off": 0,
                "32b": 0.5,
                "16b": 1.0,
                "12b": 1.333,
                "8b": 2.0,
                "4b": 4.0,
                "2b": 8.0,
                "1b": 16.0
            }
        },

        // 9. Single-Cycle Wavetable Presets (Restored to exact v4.3 DRONE_WAVE_PRESETS + Iconic Vintage Synths)
        waves: {
            harmonium: {
                name: "Warm Harmonium (Wood Reed)",
                harmonics: [1.0, 0.45, 0.22, 0.08, 0.0, 0.0],
                satDrive: 1.9,
                silkHz: 1250,
                filterMinRatio: 1.2,
                filterMaxRatio: 4.0,
                detuneCents: 3,
                voiceMix: { sub: 0.90, root: 1.0, fifth: 1.0, oct: 0.95, color: 0.0, colorRatio: 3.0 }
            },
            velvet_organ: {
                name: "Velvet Drawbar Organ (Deep & Smooth)",
                harmonics: [1.0, 0.30, 0.08, 0.02, 0.0, 0.0],
                satDrive: 1.35,
                silkHz: 950,
                filterMinRatio: 1.05,
                filterMaxRatio: 2.8,
                detuneCents: 2,
                voiceMix: { sub: 1.15, root: 1.1, fifth: 0.85, oct: 0.80, color: 0.25, colorRatio: 3.0 }
            },
            bamboo_hollow: {
                name: "Hollow Bamboo Tube (Odd Harmonics)",
                harmonics: [1.0, 0.04, 0.48, 0.02, 0.22, 0.0],
                satDrive: 1.75,
                silkHz: 1450,
                filterMinRatio: 1.5,
                filterMaxRatio: 4.8,
                qBoost: 0.90,
                detuneCents: 4,
                voiceMix: { sub: 0.45, root: 0.9, fifth: 1.15, oct: 0.85, color: 0.40, colorRatio: 3.0 }
            },
            tampura_bloom: {
                name: "Tampura Overtone Shimmer",
                harmonics: [1.0, 0.65, 0.50, 0.35, 0.22, 0.14],
                satDrive: 2.45,
                silkHz: 2100,
                filterMinRatio: 2.0,
                filterMaxRatio: 6.8,
                qBoost: 0.75,
                detuneCents: 7,
                voiceMix: { sub: 0.40, root: 0.85, fifth: 1.35, oct: 1.15, color: 0.65, colorRatio: 3.0 }
            },
            analog_tape: {
                name: "Dirty Tape Synth (Saturated)",
                harmonics: [1.0, 0.60, 0.28, 0.15, 0.05, 0.0],
                satDrive: 2.85,
                silkHz: 1350,
                filterMinRatio: 1.3,
                filterMaxRatio: 4.4,
                detuneCents: 8,
                tapeFlutterCents: 6,
                voiceMix: { sub: 1.05, root: 1.0, fifth: 1.0, oct: 1.0, color: 0.30, colorRatio: 3.0 }
            },
            moog_model_d: {
                name: "🎹 Minimoog '70 (Fat Analog Ladder)",
                harmonics: [1.0, 0.68, 0.46, 0.34, 0.25, 0.18],
                satDrive: 2.85,
                silkHz: 1450,
                filterMinRatio: 1.35,
                filterMaxRatio: 5.2,
                qBoost: 2.35,
                attackMult: 2.4,
                detuneCents: 13,
                voiceMix: { sub: 1.55, root: 1.35, fifth: 0.55, oct: 1.25, color: 0.20, colorRatio: 2.0 }
            },
            rhodes_71: {
                name: "🌧️ Rhodes '71 (\"Riders\" Warm Tine & Bell)",
                // Pure octave (H2) + 2nd-octave bell (H4) + 19th chime (H6) with zero dissonant H5!
                harmonics: [1.0, 0.56, 0.10, 0.32, 0.0, 0.22],
                satDrive: 1.55,
                silkHz: 2400,
                filterMinRatio: 2.5,
                filterMaxRatio: 8.5,
                qBoost: 0.65,
                attackMult: 2.6,
                detuneCents: 2,
                stereoSuitcase: false,
                suitcasePanDepth: 0,
                voiceMix: { sub: 0.35, root: 0.95, fifth: 0.90, oct: 1.25, color: 0.85, colorRatio: 3.0 }
            },
            cs80_vangelis: {
                name: "🌌 Yamaha CS-80 (Floating Silk Pad)",
                harmonics: [1.0, 0.58, 0.42, 0.30, 0.08, 0.16],
                satDrive: 1.70,
                silkHz: 2400,
                filterMinRatio: 2.2,
                filterMaxRatio: 8.5,
                qBoost: 1.05,
                attackMult: 2.2,
                detuneCents: 11,
                stereoSuitcase: false,
                suitcasePanDepth: 0,
                voiceMix: { sub: 0.75, root: 1.0, fifth: 1.15, oct: 1.25, color: 0.75, colorRatio: 3.0 }
            },
            mellotron_tape: {
                name: "📼 Mellotron '63 (Tape Flute & Cello)",
                harmonics: [1.0, 0.14, 0.58, 0.06, 0.0, 0.12],
                satDrive: 2.45,
                silkHz: 920,
                filterMinRatio: 1.6,
                filterMaxRatio: 3.4,
                qBoost: 0.65,
                detuneCents: 5,
                tapeFlutterCents: 3,
                // Authentic 1963 tape flute/cello: almost no sub-bass, hollow woody midrange
                voiceMix: { sub: 0.10, root: 0.85, fifth: 1.25, oct: 1.15, color: 0.55, colorRatio: 3.0 }
            },
            custom: {
                name: "🧪 Custom Wave (Sculpt in FX Drawer)",
                harmonics: [1.0, 0.45, 0.22, 0.08, 0.0, 0.0],
                satDrive: 1.9,
                silkHz: 1350,
                filterMinRatio: 1.3,
                filterMaxRatio: 4.5,
                detuneCents: 4,
                voiceMix: { sub: 0.90, root: 1.0, fifth: 1.0, oct: 1.0, color: 0.30, colorRatio: 3.0 }
            }
        },

        // 10. One-Click Quick Mix Presets (Gentle Drone levels; Deep Sub matches starting default)
        quickMixes: [
            { label: "Pure Sine", droneVol: 0, bright: 32, room: 0.00 },
            { label: "Deep Sub", droneVol: 25, bright: 38, room: 0.22 },
            { label: "Warm Pad", droneVol: 45, bright: 52, room: 0.26 },
            { label: "Full Shimmer", droneVol: 70, bright: 78, room: 0.40 }
        ]
    }
};

// Alias so any existing references to REVERB_PRESETS or DRONE_WAVE_PRESETS continue to work seamlessly
const DRONE_WAVE_PRESETS = SOUND.binaural.waves;

function createWarmHarmonicSaturatorCurve(driveAmount = SOUND.binaural.saturation.drive) {
    const samples = 8192;
    const curve = new Float32Array(samples);
    const d = Math.max(0.5, parseFloat(driveAmount) || SOUND.binaural.saturation.drive);
    const asym = SOUND.binaural.saturation.asymmetry;
    for (let i = 0; i < samples; i++) {
        const x = (i * 2) / samples - 1;
        const shifted = x + (asym * x * x);
        curve[i] = Math.tanh(shifted * d) / Math.tanh(d);
    }
    return curve;
}

function buildPeriodicWaveFromHarmonics(ctx, harmonicsArray) {
    const defaultH = SOUND.binaural.waves.harmonium.harmonics;
    const h = Array.isArray(harmonicsArray) ? harmonicsArray : defaultH;
    const real = new Float32Array(h.length + 1);
    const imag = new Float32Array(h.length + 1);
    for (let i = 0; i < h.length; i++) {
        imag[i + 1] = Math.max(0, parseFloat(h[i]) || 0);
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function getTextureLfoRateHz(rateKey) {
    if (!rateKey || rateKey === "off") return 0;
    const baseLoopHz = 1 / (BEAT_SEC * 16);
    const mult = SOUND.binaural.lfo.textureRates[rateKey] || 2.0;
    return baseLoopHz * mult;
}

// Single unified helper for Reverb + Dub Echo sends (used by Mute, Sliders, Start & Stage Throws)
function syncBinauralSends(bObj, fadeSec = 0.06, triggerStageThrow = false, targetTime = null) {
    if (!bObj) return;
    const ctx = ensureAudioContext();
    const now = targetTime ? Math.max(ctx.currentTime, targetTime) : ctx.currentTime;
    const sndCfg = SOUND.binaural.sends;

    const isAudible = isEngineRunning && !bObj.isMuted && ((bObj.warmth ?? 45) > 0);
    const roomAmt = Math.max(0, parseFloat(bObj.storedReverb) || 0);

    const targetRev = isAudible ? (roomAmt * sndCfg.reverbRatio) : 0;
    const steadyEcho = isAudible ? (roomAmt * sndCfg.steadyEchoRatio) : 0;

    if (bObj.reverbSendGain) {
        smoothAudioParamFade(bObj.reverbSendGain.gain, targetRev, fadeSec);
    }

    if (bObj.droneTapeEchoSend) {
        const echoParam = bObj.droneTapeEchoSend.gain;
        if (triggerStageThrow && isAudible) {
            // Since droneTapeEchoSend is post-droneLevelGain (which is ~0.25), we boost to ~1.1
            // so the Master Dub Delay receives a true, audible dub chord throw on every stage change!
            const throwLevel = Math.min(1.4, steadyEcho + sndCfg.stageAttackEchoBoost);
            if (typeof echoParam.cancelAndHoldAtTime === 'function') {
                echoParam.cancelAndHoldAtTime(now);
            } else {
                echoParam.cancelScheduledValues(now);
                echoParam.setValueAtTime(echoParam.value, now);
            }
            echoParam.setTargetAtTime(throwLevel, now, 0.015);
            echoParam.setTargetAtTime(steadyEcho, now + sndCfg.stageAttackHoldSec, sndCfg.stageAttackDecayTC);
        } else {
            smoothAudioParamFade(echoParam, steadyEcho, fadeSec);
        }
    }
}

// Note the 4th parameter: triggerStageAttack (true when Stage A->B->C->D transitions!)
function updateBinauralParameters(bObj, useCloudGlide = false, targetTime = null, triggerStageAttack = false) {
    if (!bObj) return;
    const ctx = ensureAudioContext();
    const now = targetTime ? Math.max(ctx.currentTime, targetTime) : ctx.currentTime;
    const cfg = SOUND.binaural;
    const pitchTC = useCloudGlide ? BINAURAL_GLIDE_TC : 0.06;

    bObj.beatHz = resolveBinauralMultiplierKey(bObj.beatHz);
    const fLeft = parseFloat(bObj.baseFreq) || cfg.defaults.baseFreq;
    const offsetHz = getTempoLockedBinauralHz(bObj.beatHz);
    const fRight = fLeft + offsetHz;

    const waveKey = bObj.droneWaveKey || cfg.defaults.waveKey;
    const preset = cfg.waves[waveKey] || cfg.waves.harmonium;

    // 1. Update Pure Binaural Left/Right Sine frequencies
    if (bObj.oscLeft && bObj.oscRight) {
        bObj.oscLeft.frequency.setTargetAtTime(fLeft, now, pitchTC);
        bObj.oscRight.frequency.setTargetAtTime(fRight, now, pitchTC);
    }

    if (bObj.droneRightRootBlocker) {
        bObj.droneRightRootBlocker.frequency.setTargetAtTime(fLeft * cfg.filter.rightBlockerHPF, now, pitchTC);
    }
    if (bObj.droneRootOnlyFilterL) {
        bObj.droneRootOnlyFilterL.frequency.setTargetAtTime(fLeft * cfg.filter.leftRootLPF, now, pitchTC);
    }

    // 2. Update Pure Harmonic Drone Voices
    const vMix = preset.voiceMix || { sub: 1.0, root: 1.0, fifth: 1.0, oct: 1.0, color: 0.3, colorRatio: 3.0 };
    const colorRatio = vMix.colorRatio || 3.0;
    const subMult = (typeof bObj.droneSubMix === 'number')
        ? (bObj.droneSubMix / 100)
        : (vMix.sub ?? 1.0);
    if (bObj.droneSub && bObj.droneBodyL && bObj.droneBodyR && bObj.droneFifthL && bObj.droneFifthR && bObj.droneOct) {
        bObj.droneSub.frequency.setTargetAtTime(fLeft * 0.5, now, pitchTC);
        bObj.droneBodyL.frequency.setTargetAtTime(fLeft, now, pitchTC);
        bObj.droneBodyR.frequency.setTargetAtTime(fLeft * 2.0, now, pitchTC);
        bObj.droneFifthL.frequency.setTargetAtTime(fLeft * 1.5, now, pitchTC);
        bObj.droneFifthR.frequency.setTargetAtTime(fLeft * 1.5, now, pitchTC);
        bObj.droneOct.frequency.setTargetAtTime(fLeft * colorRatio, now, pitchTC);
        bObj.droneFifthL.detune.setValueAtTime(0, now);
        bObj.droneFifthR.detune.setValueAtTime(0, now);
        bObj.droneBodyR.detune.setValueAtTime(0, now);
        bObj.droneOct.detune.setValueAtTime(0, now);
    }
    if (bObj.subVoiceGain) {
        bObj.subVoiceGain.gain.setTargetAtTime(cfg.voices.subGain * subMult, now, 0.12);
    }
    if (bObj.rootVoiceGain) {
        bObj.rootVoiceGain.gain.setTargetAtTime(cfg.voices.rootGain * (vMix.root ?? 1.0), now, 0.25);
    }

    // 3. Independent Binaural Sine Vol (storedVolume) & Drone Vol (warmth)
    // Locks Sine to safe v4.2 ceiling (<= 0.09) and ensures Drone padGain is always >= 1.5x sineGain!
    const rawSineVol = typeof bObj.storedVolume === 'number' ? bObj.storedVolume : cfg.defaults.binauralVol;
    const sineGain = rawSineVol * (cfg.levels.sineScale ?? 0.15);
    const droneMix = Math.min(1, Math.max(0, (bObj.warmth ?? cfg.defaults.droneVol) / 100));
    const userPadGain = droneMix * cfg.levels.padMax;
    const safeMinPadGain = sineGain * (cfg.levels.minDroneToSineRatio ?? 1.5);
    const padGain = Math.max(safeMinPadGain, userPadGain);

    const levelTC = useCloudGlide ? 0.42 : 0.04;
    bObj.sineLevelGain.gain.setTargetAtTime(sineGain, now, levelTC);

    // 4. Filter Cutoff + Ladder Resonance + Stage-Change Attack Pluck & Echo Throw
    const toneNorm = Math.min(1, Math.max(0, (bObj.droneTone ?? cfg.defaults.brightness) / 100));
    const minRatio = preset.filterMinRatio || cfg.filter.minRatio;
    const minFreq = Math.max(85, fLeft * minRatio);
    const maxRatio = preset.filterMaxRatio || cfg.filter.maxRatio;
    const maxFreq = fLeft * maxRatio;
    const cutoff = minFreq * Math.pow(maxFreq / minFreq, toneNorm);
    const userQBoost = (typeof bObj.droneResonance === 'number')
        ? ((bObj.droneResonance / 100) * 3.8)
        : (preset.qBoost || 0);
    const targetQ = cfg.filter.qBase + userQBoost + (toneNorm * cfg.filter.qTone);

    if (bObj.satDriveL && bObj.satDriveR) {
        const baseDrive = cfg.saturation.preDriveBase + (toneNorm * cfg.saturation.preDriveTone);
        bObj.satDriveL.gain.setTargetAtTime(baseDrive, now, 0.06);
        bObj.satDriveR.gain.setTargetAtTime(baseDrive, now, 0.06);
    }

    const isAudible = isEngineRunning && !bObj.isMuted && (droneMix > 0);

    if (triggerStageAttack && isAudible) {
        // Ensure the filter opens high enough so the stage transition note speaks into the Dub Echo
        const minAttackHz = cfg.sends.stageAttackMinHz || 620;
        const attackMult = preset.attackMult || cfg.sends.stageAttackCutoffMult;
        const attackCutoff = Math.min(1650, Math.max(minAttackHz, cutoff * attackMult));

        [bObj.droneFilterL.frequency, bObj.droneFilterR.frequency].forEach(fParam => {
            if (typeof fParam.cancelAndHoldAtTime === 'function') {
                fParam.cancelAndHoldAtTime(now);
            } else {
                fParam.cancelScheduledValues(now);
                fParam.setValueAtTime(fParam.value, now);
            }
            fParam.setTargetAtTime(attackCutoff, now, 0.025);
            fParam.setTargetAtTime(cutoff, now + cfg.sends.stageAttackHoldSec, cfg.sends.stageAttackDecayTC);
        });

        // Subtle volume accent (+15%) on automatic stage transition
        const accentGain = Math.min(0.75, padGain * 1.15);
        bObj.droneLevelGain.gain.setTargetAtTime(accentGain, now, 0.025);
        bObj.droneLevelGain.gain.setTargetAtTime(padGain, now + cfg.sends.stageAttackHoldSec, 0.30);
    } else {
        const filterTC = useCloudGlide ? 0.35 : 0.06;
        bObj.droneFilterL.frequency.setTargetAtTime(cutoff, now, filterTC);
        bObj.droneFilterR.frequency.setTargetAtTime(cutoff, now, filterTC);
        bObj.droneLevelGain.gain.setTargetAtTime(padGain, now, levelTC);
    }

    bObj.droneFilterL.Q.setTargetAtTime(targetQ, now, 0.08);
    bObj.droneFilterR.Q.setTargetAtTime(targetQ, now, 0.08);

    // Sync Reverb & Dub Echo Sends (fires Dub Throw envelope if triggerStageAttack is true!)
    syncBinauralSends(bObj, 0.08, triggerStageAttack, now);

    // 5. LFO 1 (Breath Swell) & LFO 2 (Texture Drift):
    // Mobile CPU Optimization: Instead of connecting audio-rate OscillatorNodes directly to BiquadFilterNode.detune
    // (which forces 48,000/sec trigonometric filter coefficient recalculations on mobile!),
    // we step the slow LFOs smoothly at block-rate inside tickBinauralAndTrackLFOs()!
    tickBinauralAndTrackLFOs(now);
}

// Ultra-Light Block-Rate LFO Stepper (Eliminates 48kHz per-sample BiquadFilter coefficient thrashing on mobile!)
function tickBinauralAndTrackLFOs(nowTime) {
    const ctx = ensureAudioContext();
    const now = nowTime || ctx.currentTime;

    // 1. Binaural Drone Dual LFOs (Swell LFO 1 + Texture LFO 2)
    if (binauralTrack && isEngineRunning && !binauralTrack.isMuted) {
        const bObj = binauralTrack;
        const cfg = SOUND.binaural;
        const tElapsed = Math.max(0, now - (bObj.lfoStartTime || 0));

        const sDepth = Math.min(1, Math.max(0, (bObj.swellDepth ?? cfg.defaults.swellDepth) / 100));
        const isSwellActive = (bObj.swellRateKey !== "off") && (sDepth > 0);
        const swellRateHz = LFO_RATES[bObj.swellRateKey] || LFO_RATES["8b"];
        const swellSin = isSwellActive ? Math.sin(2 * Math.PI * swellRateHz * tElapsed) : 0;

        // Swell Amplitude Modulation (matches previous 1.0 - depth + depth*sin)
        const targetSwellGain = isSwellActive
            ? (1.0 - (sDepth * cfg.lfo.swellAmpDepth) + (sDepth * cfg.lfo.swellAmpDepth * swellSin))
            : 1.0;
        if (bObj.swellModNode) {
            bObj.swellModNode.gain.setTargetAtTime(targetSwellGain, now, 0.05);
        }

        const tDepth = Math.min(1, Math.max(0, (bObj.textureDepth ?? cfg.defaults.textureDepth) / 100));
        const isTexActive = (bObj.textureRateKey && bObj.textureRateKey !== "off") && (tDepth > 0);
        const texRateHz = getTextureLfoRateHz(bObj.textureRateKey || cfg.defaults.textureRateKey);
        const texSin = (isTexActive && texRateHz > 0) ? Math.sin(2 * Math.PI * texRateHz * tElapsed) : 0;

        // Combined Filter Cutoff Sweep (Cents) for Left and Right Drone Low-Pass Filters (100% locked in-phase)
        const swellCents = isSwellActive ? (sDepth * cfg.lfo.swellFilterCents * swellSin) : 0;
        const texCentsL = isTexActive ? (tDepth * cfg.lfo.textureFilterCentsL * texSin) : 0;
        const texCentsR = isTexActive ? (tDepth * cfg.lfo.textureFilterCentsR * texSin) : 0;

        if (bObj.droneFilterL && bObj.droneFilterR) {
            bObj.droneFilterL.detune.setTargetAtTime(swellCents + texCentsL, now, 0.05);
            bObj.droneFilterR.detune.setTargetAtTime(swellCents + texCentsR, now, 0.05);
        }

        // Saturation Pre-Drive LFO 2 Modulation
        if (bObj.satDriveL && bObj.satDriveR) {
            const toneNorm = Math.min(1, Math.max(0, (bObj.droneTone ?? cfg.defaults.brightness) / 100));
            const baseDrive = cfg.saturation.preDriveBase + (toneNorm * cfg.saturation.preDriveTone);
            const lfoDrive = isTexActive ? (tDepth * cfg.saturation.preDriveLfo * texSin) : 0;
            const totalDrive = Math.max(0.2, baseDrive + lfoDrive);
            bObj.satDriveL.gain.setTargetAtTime(totalDrive, now, 0.05);
            bObj.satDriveR.gain.setTargetAtTime(totalDrive, now, 0.05);
        }
    }

    // 2. Track Strip DJ Filter LFOs
    const allFx = [...Object.values(seqTracks), ...Object.values(ambientFX)];
    if (breathCueTrack) allFx.push(breathCueTrack);
    allFx.forEach(fx => {
        if (!fx || !fx.djFilter) return;
        const isAudibleTrack = isEngineRunning && !fx.isMuted && ((fx.storedVolume ?? 0) > 0.001);
        const isLFOActive = isAudibleTrack && (fx.currentLfoRateKey !== "off") && (fx.currentLfoDepth > 0);

        if (isLFOActive) {
            fx._lfoWasActive = true;
            const rateHz = fx.currentLfoRate || LFO_RATES[fx.currentLfoRateKey] || LFO_RATES["8b"];
            const tPhase = Math.max(0, now - (fx.lfoPhaseStart || 0));
            const detuneCents = 3000 * fx.currentLfoDepth * Math.sin(2 * Math.PI * rateHz * tPhase);
            fx.djFilter.detune.setTargetAtTime(detuneCents, now, 0.05);
        } else if (fx._lfoWasActive) {
            fx.djFilter.detune.setTargetAtTime(0, now, 0.05);
            fx._lfoWasActive = false;
        }
    });
}

function createBinauralSynthGraph() {
    const ctx = ensureAudioContext();
    ensureMasterBuses();

    const cfg = SOUND.binaural;

    if (holdDuckFilter && holdDuckGain) {
        holdDuckFilter.channelCount = 2;
        holdDuckFilter.channelCountMode = "explicit";
        holdDuckFilter.channelInterpretation = "speakers";
        holdDuckGain.channelCount = 2;
        holdDuckGain.channelCountMode = "explicit";
        holdDuckGain.channelInterpretation = "speakers";
    }

    // 1. Hard-Panned Left (-1.0) & Right (+1.0) Binaural Sine Channels
    const sinePanL = ctx.createStereoPanner();
    sinePanL.pan.value = cfg.pan.sineL;

    const sinePanR = ctx.createStereoPanner();
    sinePanR.pan.value = cfg.pan.sineR;

    const sineLevelGain = ctx.createGain();
    sineLevelGain.channelCount = 2;
    sineLevelGain.channelCountMode = "explicit";
    sineLevelGain.channelInterpretation = "speakers";
    sineLevelGain.gain.value = cfg.defaults.binauralVol * (cfg.levels.sineScale ?? 0.28);

    sinePanL.connect(sineLevelGain);
    sinePanR.connect(sineLevelGain);

    // 2. Single-Cycle Wavetable Drone Pad with Dual LFOs
    const droneRightRootBlocker = ctx.createBiquadFilter();
    droneRightRootBlocker.type = "highpass";
    droneRightRootBlocker.frequency.value = cfg.defaults.baseFreq * cfg.filter.rightBlockerHPF;
    droneRightRootBlocker.Q.value = cfg.filter.rightBlockerQ;

    const droneFilterL = ctx.createBiquadFilter();
    droneFilterL.type = "lowpass";
    droneFilterL.frequency.value = 240;
    droneFilterL.Q.value = cfg.filter.qBase;

    const droneFilterR = ctx.createBiquadFilter();
    droneFilterR.type = "lowpass";
    droneFilterR.frequency.value = 240;
    droneFilterR.Q.value = cfg.filter.qBase;

    const satDriveL = ctx.createGain();
    satDriveL.gain.value = cfg.saturation.preDriveBase;
    const satDriveR = ctx.createGain();
    satDriveR.gain.value = cfg.saturation.preDriveBase;

    const driveLfoGain = null;

    const satCurve = createWarmHarmonicSaturatorCurve(cfg.saturation.drive);
    const droneSaturatorL = ctx.createWaveShaper();
    droneSaturatorL.curve = satCurve;
    droneSaturatorL.oversample = cfg.saturation.oversample;

    const droneSaturatorR = ctx.createWaveShaper();
    droneSaturatorR.curve = satCurve;
    droneSaturatorR.oversample = cfg.saturation.oversample;

    const postWarmthL = ctx.createBiquadFilter();
    postWarmthL.type = "lowpass";
    postWarmthL.frequency.value = cfg.filter.silkHz;
    postWarmthL.Q.value = cfg.filter.silkQ;

    const postWarmthR = ctx.createBiquadFilter();
    postWarmthR.type = "lowpass";
    postWarmthR.frequency.value = cfg.filter.silkHz;
    postWarmthR.Q.value = cfg.filter.silkQ;

    const dronePanL = ctx.createStereoPanner();
    dronePanL.pan.value = -cfg.pan.droneWidth;

    const dronePanR = ctx.createStereoPanner();
    dronePanR.pan.value = cfg.pan.droneWidth;

    droneFilterL.connect(satDriveL);
    satDriveL.connect(droneSaturatorL);
    droneSaturatorL.connect(postWarmthL);
    postWarmthL.connect(dronePanL);

    droneRightRootBlocker.connect(droneFilterR);
    droneFilterR.connect(satDriveR);
    satDriveR.connect(droneSaturatorR);
    droneSaturatorR.connect(postWarmthR);
    postWarmthR.connect(dronePanR);

    // Filtered Hard-Left Root Anchor
    const droneRootOnlyFilterL = ctx.createBiquadFilter();
    droneRootOnlyFilterL.type = "lowpass";
    droneRootOnlyFilterL.frequency.value = cfg.defaults.baseFreq * cfg.filter.leftRootLPF;
    droneRootOnlyFilterL.Q.value = 0.707;

    const droneRootOnlyPanL = ctx.createStereoPanner();
    droneRootOnlyPanL.pan.value = cfg.pan.leftRootPan;
    droneRootOnlyFilterL.connect(droneRootOnlyPanL);

    // LFO 1 & LFO 2 Filter Modulators (Handled at block-rate in tickBinauralAndTrackLFOs for mobile CPU efficiency)
    const filterSwellGainL = null;
    const filterSwellGainR = null;
    const textureFilterGainL = null;
    const textureFilterGainR = null;

    const waveMorphGain = ctx.createGain();
    waveMorphGain.channelCount = 2;
    waveMorphGain.channelCountMode = "explicit";
    waveMorphGain.channelInterpretation = "speakers";
    waveMorphGain.gain.value = 1.0;

    // LFO 1 Amplitude Swell
    const swellModNode = ctx.createGain();
    swellModNode.channelCount = 2;
    swellModNode.channelCountMode = "explicit";
    swellModNode.channelInterpretation = "speakers";
    swellModNode.gain.value = 1.0;

    const swellDepthGain = null;

    // Post-Pan, Post-Swell Drone Fader ("Drone Vol")
    const droneLevelGain = ctx.createGain();
    droneLevelGain.channelCount = 2;
    droneLevelGain.channelCountMode = "explicit";
    droneLevelGain.channelInterpretation = "speakers";
    droneLevelGain.gain.value = (cfg.defaults.droneVol / 100) * cfg.levels.padMax;

    dronePanL.connect(waveMorphGain);
    dronePanR.connect(waveMorphGain);
    droneRootOnlyPanL.connect(waveMorphGain);
    waveMorphGain.connect(swellModNode);
    swellModNode.connect(droneLevelGain);

    // 3. Stereo Track Mute Gates (1.0 when unmuted, 0.0 when muted)
    // Kumbhaka Stillness Routing:
    // - Harmonic Drone Pad routes through trackOutput -> holdDuckFilter (submerges into warm stillness during Box Hold!)
    // - Pure Left/Right Binaural Sine routes through sineTrackOutput -> masterTrimGain (stays clear & present in the Hold silence!)
    const trackOutput = ctx.createGain();
    trackOutput.channelCount = 2;
    trackOutput.channelCountMode = "explicit";
    trackOutput.channelInterpretation = "speakers";
    trackOutput.gain.value = 0.0;

    const sineTrackOutput = ctx.createGain();
    sineTrackOutput.channelCount = 2;
    sineTrackOutput.channelCountMode = "explicit";
    sineTrackOutput.channelInterpretation = "speakers";
    sineTrackOutput.gain.value = 0.0;

    sineLevelGain.connect(sineTrackOutput);
    sineTrackOutput.connect(masterTrimGain);

    droneLevelGain.connect(trackOutput);
    trackOutput.connect(holdDuckFilter);

    // 4. Unified Post-Drone-Fader Sends (Both Reverb & Tape Echo tap droneLevelGain!)
    // Turning down Drone Vol now naturally turns down the Drone's Echo & Reverb proportionally!
    const reverbSendGain = ctx.createGain();
    reverbSendGain.gain.value = 0.0;
    droneLevelGain.connect(reverbSendGain);
    reverbSendGain.connect(masterReverbInputHPF);

    const droneTapeEchoSend = ctx.createGain();
    droneTapeEchoSend.gain.value = 0.0;
    droneLevelGain.connect(droneTapeEchoSend);
    droneTapeEchoSend.connect(masterDelayInputHPF);

    const defWave = cfg.waves[cfg.defaults.waveKey] || cfg.waves.harmonium;

    return {
        name: "Binaural",
        isMuted: cfg.defaults.isMuted,
        storedVolume: cfg.defaults.binauralVol, // Slider 1: Binaural Vol
        storedReverb: cfg.defaults.roomSend,    // Slider 3: Room / Echo
        baseFreq: cfg.defaults.baseFreq,
        beatHz: cfg.defaults.beatHz,
        warmth: cfg.defaults.droneVol,          // Slider 2: Drone Vol (0..100%)
        droneTone: cfg.defaults.brightness,     // FX Slider 1: Brightness (0..100%)
        droneWaveKey: cfg.defaults.waveKey,
        lastNonCustomPreset: cfg.defaults.waveKey,
        customHarmonics: [...defWave.harmonics],
        customDirt: defWave.satDrive,
        swellRateKey: cfg.defaults.swellRateKey,
        swellDepth: cfg.defaults.swellDepth,
        textureRateKey: cfg.defaults.textureRateKey,
        textureDepth: cfg.defaults.textureDepth,
        currentOvertoneLayer: null,
        sinePanL,
        sinePanR,
        sineLevelGain,
        droneRightRootBlocker,
        droneRootOnlyFilterL,
        droneRootOnlyPanL,
        dronePanL,
        dronePanR,
        droneFilterL,
        droneFilterR,
        droneSaturatorL,
        droneSaturatorR,
        postWarmthL,
        postWarmthR,
        satDriveL,
        satDriveR,
        driveLfoGain,
        droneTapeEchoSend,
        filterSwellGainL,
        filterSwellGainR,
        textureFilterGainL,
        textureFilterGainR,
        waveMorphGain,
        droneLevelGain,
        swellModNode,
        swellDepthGain,
        trackOutput,
        sineTrackOutput,
        reverbSendGain,
        activeOscs: [],
        swellOsc: null,
        textureOsc: null,
        ui: null
    };
}

function resolveBinauralMultiplierKey(rawVal) {
    const str = String(rawVal);
    if (BINAURAL_BEATS[str]) return str;
    const num = parseFloat(rawVal) || 4;
    const approxMult = String(Math.round(num / 1.1));
    return BINAURAL_BEATS[approxMult] ? approxMult : "4";
}

function spawnDroneOvertoneLayer(bObj, periodicWave, fLeft, startTime, initialGain = 1.0) {
    const ctx = ensureAudioContext();
    const t = Math.max(ctx.currentTime, startTime || ctx.currentTime);
    const cfg = SOUND.binaural;
    const vCfg = cfg.voices;
    const waveKey = bObj.droneWaveKey || cfg.defaults.waveKey;
    const preset = cfg.waves[waveKey] || cfg.waves.harmonium;
    const vMix = preset.voiceMix || { sub: 1.0, root: 1.0, fifth: 1.0, oct: 1.0, color: 0.3, colorRatio: 3.0 };
    const detune = 0;
    const colorRatio = vMix.colorRatio || 3.0;

    const layerGainL = ctx.createGain();
    layerGainL.gain.setValueAtTime(initialGain, t);
    layerGainL.connect(bObj.droneFilterL);

    const layerGainR = ctx.createGain();
    layerGainR.gain.setValueAtTime(initialGain, t);
    layerGainR.connect(bObj.droneRightRootBlocker);

    const droneFifthL = ctx.createOscillator();
    droneFifthL.setPeriodicWave(periodicWave);
    droneFifthL.frequency.setValueAtTime(fLeft * 1.5, t);
    droneFifthL.detune.setValueAtTime(-detune, t);
    const gFifthL = ctx.createGain();
    gFifthL.gain.value = vCfg.fifthLGain * (vMix.fifth ?? 1.0);
    droneFifthL.connect(gFifthL);
    gFifthL.connect(layerGainL);

    const droneFifthR = ctx.createOscillator();
    droneFifthR.setPeriodicWave(periodicWave);
    droneFifthR.frequency.setValueAtTime(fLeft * 1.5, t);
    droneFifthR.detune.setValueAtTime(detune, t);
    const gFifthR = ctx.createGain();
    gFifthR.gain.value = vCfg.fifthRGain * (vMix.fifth ?? 1.0);
    droneFifthR.connect(gFifthR);
    gFifthR.connect(layerGainR);

    const droneBodyR = ctx.createOscillator();
    droneBodyR.setPeriodicWave(periodicWave);
    droneBodyR.frequency.setValueAtTime(fLeft * 2.0, t);
    droneBodyR.detune.setValueAtTime(detune * 0.6, t);
    const gBodyR = ctx.createGain();
    gBodyR.gain.value = vCfg.octaveGain * (vMix.oct ?? 1.0);
    droneBodyR.connect(gBodyR);
    gBodyR.connect(layerGainR);
    gBodyR.connect(layerGainL);

    const droneOct = ctx.createOscillator();
    droneOct.setPeriodicWave(periodicWave);
    droneOct.frequency.setValueAtTime(fLeft * colorRatio, t);
    droneOct.detune.setValueAtTime(-detune * 0.8, t);
    const gOct = ctx.createGain();
    gOct.gain.value = (vCfg.twelfthGain * 2.2) * (vMix.color ?? 0.3);
    droneOct.connect(gOct);
    gOct.connect(layerGainL);
    gOct.connect(layerGainR);

    droneFifthL.start(t);
    droneFifthR.start(t);
    droneBodyR.start(t);
    droneOct.start(t);

    bObj.activeOscs.push(droneFifthL, droneFifthR, droneBodyR, droneOct);

    return {
        droneFifthL,
        droneFifthR,
        droneBodyR,
        droneOct,
        layerGainL,
        layerGainR,
        stopAndCleanup: () => {
            [droneFifthL, droneFifthR, droneBodyR, droneOct].forEach(osc => {
                try { osc.stop(); osc.disconnect(); } catch (e) { }
                const idx = bObj.activeOscs.indexOf(osc);
                if (idx !== -1) bObj.activeOscs.splice(idx, 1);
            });
            try {
                layerGainL.disconnect();
                layerGainR.disconnect();
            } catch (e) { }
        }
    };
}

function applyBinauralWaveShape(bObj, smoothTransition = false) {
    if (!bObj) return;
    const ctx = ensureAudioContext();
    const now = ctx.currentTime;
    const cfg = SOUND.binaural;
    const waveKey = bObj.droneWaveKey || cfg.defaults.waveKey;
    const preset = cfg.waves[waveKey] || cfg.waves.harmonium;

    const harmonics = (waveKey === "custom" && Array.isArray(bObj.customHarmonics))
        ? bObj.customHarmonics
        : preset.harmonics;
    const driveAmt = (waveKey === "custom" && typeof bObj.customDirt === "number")
        ? bObj.customDirt
        : preset.satDrive;

    const waveSig = JSON.stringify({ waveKey, harmonics, driveAmt });
    if (bObj.appliedWaveSignature === waveSig && bObj.warmOrganWave) {
        return;
    }
    bObj.appliedWaveSignature = waveSig;

    const periodicWave = buildPeriodicWaveFromHarmonics(ctx, harmonics);
    bObj.warmOrganWave = periodicWave;

    const newCurve = createWarmHarmonicSaturatorCurve(driveAmt);
    if (bObj.droneSaturatorL && bObj.droneSaturatorR) {
        bObj.droneSaturatorL.curve = newCurve;
        bObj.droneSaturatorR.curve = newCurve;
    }

    if (bObj.postWarmthL && bObj.postWarmthR) {
        const silkHz = preset.silkHz || cfg.filter.silkHz;
        bObj.postWarmthL.frequency.setTargetAtTime(silkHz, now, 0.35);
        bObj.postWarmthR.frequency.setTargetAtTime(silkHz, now, 0.35);
    }

    if (bObj.waveMorphGain) {
        bObj.waveMorphGain.gain.setValueAtTime(1.0, now);
    }

    if (bObj.droneBodyL) {
        try { bObj.droneBodyL.setPeriodicWave(periodicWave); } catch (e) { }
    }

    if (smoothTransition && isEngineRunning && bObj.currentOvertoneLayer) {
        const oldLayer = bObj.currentOvertoneLayer;
        const fLeft = parseFloat(bObj.baseFreq) || cfg.defaults.baseFreq;
        const xfadeSec = cfg.sends.waveCrossfadeSec;

        const newLayer = spawnDroneOvertoneLayer(bObj, periodicWave, fLeft, now, 0.0001);
        bObj.currentOvertoneLayer = newLayer;
        bObj.droneFifthL = newLayer.droneFifthL;
        bObj.droneFifthR = newLayer.droneFifthR;
        bObj.droneBodyR = newLayer.droneBodyR;
        bObj.droneOct = newLayer.droneOct;

        smoothAudioParamFade(oldLayer.layerGainL.gain, 0, xfadeSec);
        smoothAudioParamFade(oldLayer.layerGainR.gain, 0, xfadeSec);
        smoothAudioParamFade(newLayer.layerGainL.gain, 1.0, xfadeSec);
        smoothAudioParamFade(newLayer.layerGainR.gain, 1.0, xfadeSec);

        setTimeout(() => {
            oldLayer.stopAndCleanup();
        }, (xfadeSec * 1000) + 150);
    } else if (bObj.droneFifthL && bObj.droneFifthR && bObj.droneBodyR) {
        try {
            bObj.droneFifthL.setPeriodicWave(periodicWave);
            bObj.droneFifthR.setPeriodicWave(periodicWave);
            bObj.droneBodyR.setPeriodicWave(periodicWave);
            if (bObj.droneOct) bObj.droneOct.setPeriodicWave(periodicWave);
        } catch (e) { }
    }
}


function startBinauralOscillators(startTime) {
    if (!binauralTrack) return;
    stopBinauralOscillators();

    const ctx = ensureAudioContext();
    const t = Math.max(ctx.currentTime, startTime || ctx.currentTime);
    const cfg = SOUND.binaural;
    binauralTrack.beatHz = resolveBinauralMultiplierKey(binauralTrack.beatHz);

    const fLeft = parseFloat(binauralTrack.baseFreq) || cfg.defaults.baseFreq;
    const offsetHz = getTempoLockedBinauralHz(binauralTrack.beatHz);
    const fRight = fLeft + offsetHz;

    applyBinauralWaveShape(binauralTrack, false);
    const organWave = binauralTrack.warmOrganWave;
    const waveKey = binauralTrack.droneWaveKey || cfg.defaults.waveKey;
    const preset = cfg.waves[waveKey] || cfg.waves.harmonium;
    const vMix = preset.voiceMix || { sub: 1.0, root: 1.0, fifth: 1.0, oct: 1.0, color: 0.3, colorRatio: 3.0 };

    // A. Pure Left (-1.0) & Right (+1.0) Binaural Sine Oscillators (100% isolated from Drone modulation!)
    const oscL = ctx.createOscillator();
    oscL.type = "sine";
    oscL.frequency.setValueAtTime(fLeft, t);

    const oscR = ctx.createOscillator();
    oscR.type = "sine";
    oscR.frequency.setValueAtTime(fRight, t);

    oscL.connect(binauralTrack.sinePanL);
    oscR.connect(binauralTrack.sinePanR);

    // B. Base Sub (0.5x) + Left Root (1.0x using the preset's PeriodicWave)
    const droneSub = ctx.createOscillator();
    droneSub.type = "sine";
    droneSub.frequency.setValueAtTime(fLeft * 0.5, t);
    const gSub = ctx.createGain();
    gSub.gain.setValueAtTime(cfg.voices.subGain * (vMix.sub ?? 1.0), t);
    droneSub.connect(gSub);
    gSub.connect(binauralTrack.droneFilterL);
    binauralTrack.subVoiceGain = gSub;

    const droneBodyL = ctx.createOscillator();
    droneBodyL.setPeriodicWave(organWave);
    droneBodyL.frequency.setValueAtTime(fLeft, t);
    const gBodyL = ctx.createGain();
    gBodyL.gain.setValueAtTime(cfg.voices.rootGain * (vMix.root ?? 1.0), t);
    droneBodyL.connect(gBodyL);
    gBodyL.connect(binauralTrack.droneRootOnlyFilterL);
    binauralTrack.rootVoiceGain = gBodyL;

    // C. Dual Independent LFOs (Block-rate phase locked to startTime t for mobile CPU efficiency)
    binauralTrack.lfoStartTime = t;

    const baseOscs = [oscL, oscR, droneSub, droneBodyL];
    baseOscs.forEach(o => o.start(t));
    binauralTrack.activeOscs = [...baseOscs];

    const overtoneLayer = spawnDroneOvertoneLayer(binauralTrack, organWave, fLeft, t, 1.0);
    binauralTrack.currentOvertoneLayer = overtoneLayer;

    binauralTrack.oscLeft = oscL;
    binauralTrack.oscRight = oscR;
    binauralTrack.droneSub = droneSub;
    binauralTrack.droneBodyL = droneBodyL;
    binauralTrack.droneBodyR = overtoneLayer.droneBodyR;
    binauralTrack.droneFifthL = overtoneLayer.droneFifthL;
    binauralTrack.droneFifthR = overtoneLayer.droneFifthR;
    binauralTrack.droneOct = overtoneLayer.droneOct;
    binauralTrack.swellOsc = null;
    binauralTrack.textureOsc = null;

    updateBinauralParameters(binauralTrack, false, t, false);

    // Always start from 0.0 and bloom in softly over 2.4s so Play never has a sudden Drone attack!
    const targetGate = binauralTrack.isMuted ? 0 : 1.0;
    [binauralTrack.trackOutput.gain, binauralTrack.sineTrackOutput && binauralTrack.sineTrackOutput.gain].forEach(gParam => {
        if (!gParam) return;
        gParam.cancelScheduledValues(t);
        gParam.setValueAtTime(0.0, t);
        gParam.linearRampToValueAtTime(targetGate, t + 2.4);
    });
    syncBinauralSends(binauralTrack, 2.4, false, t);
}

function stopBinauralOscillators() {
    if (!binauralTrack) return;
    if (Array.isArray(binauralTrack.activeOscs)) {
        binauralTrack.activeOscs.forEach(node => {
            try { node.stop(); node.disconnect(); } catch (e) { }
        });
        binauralTrack.activeOscs = [];
    }
    binauralTrack.currentOvertoneLayer = null;
    binauralTrack.appliedWaveSignature = null;
    binauralTrack.oscLeft = null;
    binauralTrack.oscRight = null;
    binauralTrack.droneSub = null;
    binauralTrack.droneBodyL = null;
    binauralTrack.droneBodyR = null;
    binauralTrack.droneFifthL = null; binauralTrack.droneFifthR = null;
    binauralTrack.droneOct = null;
    binauralTrack.swellOsc = null;
    binauralTrack.textureOsc = null;
}

function createTrackFXGraph(name, defaultGain = 0.20, isAmbient = false) {
    const ctx = ensureAudioContext();
    ensureMasterBuses();

    const djFilter = ctx.createBiquadFilter();
    djFilter.type = "lowpass";
    djFilter.frequency.value = 20000;
    djFilter.Q.value = 0.7;

    const lfoGain = null;

    const stereoPanner = ctx.createStereoPanner();
    stereoPanner.pan.value = 0.0;

    const trackOutput = ctx.createGain();
    trackOutput.gain.value = defaultGain;
    djFilter.connect(stereoPanner);
    stereoPanner.connect(trackOutput);

    if (name === 'Breath') {
        trackOutput.connect(masterTrimGain);
    } else {
        trackOutput.connect(holdDuckFilter);
    }

    const sendGain = ctx.createGain();
    sendGain.gain.value = 0.0;
    stereoPanner.connect(sendGain);
    sendGain.connect(masterDelayInputHPF);

    const reverbSendGain = ctx.createGain();
    reverbSendGain.gain.value = 0.0;
    stereoPanner.connect(reverbSendGain);
    reverbSendGain.connect(masterReverbInputHPF);

    return {
        name,
        isAmbient,
        djFilter,
        stereoPanner,
        lfo: null,
        lfoGain,
        currentLfoRate: LFO_RATES["8b"],
        currentLfoRateKey: "off",
        currentLfoDepth: 0,
        currentSliderPos: 0,
        trackOutput,
        storedVolume: defaultGain,
        isMuted: false,
        sendGain,
        storedSend: 0.0,
        reverbSendGain,
        storedReverb: 0.0,
        chance: 100,
        selectedSound: "",
        feelKey: "main",
        customPattern: null,
        stagePatterns: {},
        patternEventsMap: {},
        breathSoundSelection: "synth_ujjayi",
        inhaleTone: 35,
        exhaleTone: -25,
        holdStillness: 60,
        ui: null
    };
}

function syncAllLFOsToDownbeat(startTime) {
    const allFx = [...Object.values(seqTracks), ...Object.values(ambientFX)];
    if (breathCueTrack) allFx.push(breathCueTrack);

    allFx.forEach(fx => {
        if (!fx) return;
        fx.lfoPhaseStart = startTime;
    });
}

function updateTrackFilterAndLFO(fxObj, djSliderVal, lfoRateVal, lfoDepthVal) {
    const ctx = ensureAudioContext();
    const now = ctx.currentTime;
    const P = parseFloat(djSliderVal);
    const depth = parseFloat(lfoDepthVal) / 100;
    const isLFOActive = (lfoRateVal !== "off") && (depth > 0);

    fxObj.currentSliderPos = P;
    fxObj.currentLfoRateKey = lfoRateVal;
    fxObj.currentLfoDepth = depth;

    const rateHz = LFO_RATES[lfoRateVal] || LFO_RATES["8b"];
    fxObj.currentLfoRate = rateHz;
    if (typeof fxObj.lfoPhaseStart !== 'number') {
        fxObj.lfoPhaseStart = now;
    }

    if (!isLFOActive) {
        fxObj.djFilter.detune.setTargetAtTime(0, now, 0.05);
        fxObj.djFilter.Q.setTargetAtTime(0.7, now, 0.04);

        if (P <= 0) {
            fxObj.djFilter.type = "lowpass";
            const ratio = (P + 100) / 100;
            const freq = 60 * Math.pow(20000 / 60, ratio);
            fxObj.djFilter.frequency.setTargetAtTime(freq, now, 0.04);
        } else {
            fxObj.djFilter.type = "highpass";
            const ratio = P / 100;
            const freq = 20 * Math.pow(4000 / 20, ratio);
            fxObj.djFilter.frequency.setTargetAtTime(freq, now, 0.04);
        }
    } else {
        const resonance = 2.6 + (1.2 * depth);
        fxObj.djFilter.Q.setTargetAtTime(resonance, now, 0.04);

        if (P <= 0) {
            fxObj.djFilter.type = "lowpass";
            const ratio = (P + 100) / 100;
            const baseFreq = 140 * Math.pow(500 / 140, ratio);
            fxObj.djFilter.frequency.setTargetAtTime(baseFreq, now, 0.04);
        } else {
            fxObj.djFilter.type = "highpass";
            const ratio = P / 100;
            const baseFreq = 300 * Math.pow(2000 / 300, ratio);
            fxObj.djFilter.frequency.setTargetAtTime(baseFreq, now, 0.04);
        }
        tickBinauralAndTrackLFOs(now);
    }
}

// --- PROGRAMMATIC VOCAL-TRACT BREATH SYNTHESIS ENGINE (Zero-Idle CPU) ---
const BREATH_SYNTH_PRESETS = {
    synth_ujjayi: {
        label: "🌊 Synth: Ocean Ujjayi (Warm)",
        inhale: { f1Start: 310, f1End: 510, q1: 1.75, f2Start: 920, f2End: 1420, q2: 2.1, lpfHz: 2100, gain: 0.90, harmonicMix: 0.0 },
        exhale: { f1Start: 460, f1End: 245, q1: 1.55, f2Start: 1180, f2End: 620, q2: 1.85, lpfHz: 1620, gain: 0.95, harmonicMix: 0.0 }
    },
    synth_soft: {
        label: "🌬️ Synth: Soft Nasal Air (Gentle)",
        inhale: { f1Start: 420, f1End: 640, q1: 1.35, f2Start: 1220, f2End: 1820, q2: 1.70, lpfHz: 2550, gain: 0.74, harmonicMix: 0.0 },
        exhale: { f1Start: 540, f1End: 320, q1: 1.25, f2Start: 1400, f2End: 840, q2: 1.60, lpfHz: 1980, gain: 0.78, harmonicMix: 0.0 }
    },
    synth_zen: {
        label: "🎐 Synth: Zen Wind (Harmonic)",
        inhale: { f1Start: 320, f1End: 490, q1: 1.85, f2Start: 880, f2End: 1360, q2: 2.2, lpfHz: 1950, gain: 0.85, harmonicMix: 0.12 },
        exhale: { f1Start: 440, f1End: 240, q1: 1.65, f2Start: 1100, f2End: 610, q2: 1.95, lpfHz: 1550, gain: 0.88, harmonicMix: 0.11 }
    }
};

let sharedBreathNoiseBuffer = null;
let activeBreathVoices = [];

function getOrCreateBreathNoiseBuffer(ctx) {
    if (sharedBreathNoiseBuffer && sharedBreathNoiseBuffer.sampleRate === ctx.sampleRate) {
        return sharedBreathNoiseBuffer;
    }
    const durationSec = 10;
    const len = ctx.sampleRate * durationSec;
    // 1-channel (mono) noise buffer ensures StereoPannerNode uses true equal-power cos/sin panning
    // with 100% mathematical symmetry between Left (-1) and Right (+1)!
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);

    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let smooth = 0;
    for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.042;
        b6 = white * 0.115926;
        // Warm velvet smoothing removes any harsh high-frequency crackle
        smooth = (smooth * 0.82) + (pink * 0.18);
        data[i] = smooth * 2.2;
    }
    sharedBreathNoiseBuffer = buf;
    return buf;
}

function createOrganicBreathCurve(phaseType, peakLevel = 1.0, isNadiLongExhale = false) {
    const N = 64;
    const curve = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const x = i / (N - 1);
        let val = 0;
        if (phaseType === 'Inhale') {
            // Smooth chest expansion peaking around 60% of the phase, rounding gently at the top
            if (x < 0.62) {
                val = Math.pow(Math.sin((x / 0.62) * (Math.PI * 0.5)), 1.35);
            } else {
                const tail = (x - 0.62) / 0.38;
                val = Math.pow(Math.cos(tail * (Math.PI * 0.5)), 1.5);
            }
        } else if (isNadiLongExhale) {
            // Long 1:2 alternate-nostril exhale: stays present across the outward movement so Right/Left exhale is clearly heard
            if (x < 0.28) {
                val = Math.pow(Math.sin((x / 0.28) * (Math.PI * 0.5)), 1.15);
            } else {
                const rel = (x - 0.28) / 0.72;
                val = Math.pow(1.0 - rel, 1.25);
            }
        } else {
            // Exhale: gentle ocean crest in the first 22%, followed by a long soothing release sigh
            if (x < 0.22) {
                val = Math.pow(Math.sin((x / 0.22) * (Math.PI * 0.5)), 1.2);
            } else {
                const rel = (x - 0.22) / 0.78;
                val = Math.pow(1.0 - rel, 1.75);
            }
        }
        curve[i] = Math.max(0.0001, val * peakLevel);
    }
    curve[0] = 0.0001;
    curve[N - 1] = 0.0001;
    return curve;
}

function stopActiveBreathCues(fadeSec = 0.08) {
    if (!activeBreathVoices.length) return;
    const ctx = ensureAudioContext();
    const now = ctx.currentTime;
    const voices = activeBreathVoices.slice();
    activeBreathVoices = [];
    voices.forEach(v => {
        try {
            v.env.gain.cancelScheduledValues(now);
            v.env.gain.setValueAtTime(Math.max(0.0001, v.env.gain.value), now);
            v.env.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
            v.sources.forEach(s => {
                try { s.stop(now + fadeSec + 0.02); } catch (e) { }
            });
        } catch (e) { }
    });
}

function getBreathPhaseBeats(visualMode) {
    if (visualMode === '32Beats' || visualMode === '64Box') return 16;
    if (visualMode === '16Beats' || visualMode === '32Box') return 8;
    return 4; // '8Beats', '16Box', or 'Relax' preview
}

// Symmetric Left <-> Right Stereo Pan Curve for Ida / Pingala (Alternate Nostril Breathing)
// - Inhale Left (side = -1): starts clearly at Left nostril (-0.92) and travels inward toward brow (-0.22)
// - Exhale Right (side = +1): starts on Right side (+0.32) and glides quickly out to full Right nostril (+0.92) while the exhale is loud
// - Inhale Right (side = +1): starts clearly at Right nostril (+0.92) and travels inward toward brow (+0.22)
// - Exhale Left (side = -1): starts on Left side (-0.32) and glides quickly out to full Left nostril (-0.92) while the exhale is loud
function createNadiNostrilPanCurve(phaseType, nostrilSide) {
    const N = 64;
    const panCurve = new Float32Array(N);
    const side = (nostrilSide < 0) ? -1 : 1;

    for (let i = 0; i < N; i++) {
        const x = i / (N - 1);
        if (phaseType === 'Inhale') {
            const outerPan = side * 0.92;
            const innerPan = side * 0.22;
            const blend = 0.5 - 0.5 * Math.cos(x * Math.PI);
            panCurve[i] = outerPan + (innerPan - outerPan) * blend;
        } else {
            const innerPan = side * 0.32;
            const outerPan = side * 0.92;
            // Reach full outer nostril within the first 55% of the exhale while the breath envelope is full
            const fastX = Math.min(1.0, x / 0.55);
            const blend = 0.5 - 0.5 * Math.cos(fastX * Math.PI);
            panCurve[i] = innerPan + (outerPan - innerPan) * blend;
        }
    }
    return panCurve;
}

// Mobile-Safe Multi-Point Linear Ramp Helper:
// Replaces setValueCurveAtTime (which randomly fails or drops on mobile iOS/Android when startTime lands inside the active audio block or collides with setValueAtTime!)
function scheduleParamCurveRamps(param, curveArray, startTime, duration) {
    if (!param || !curveArray || !curveArray.length) return;
    const len = curveArray.length;
    param.setValueAtTime(curveArray[0], startTime);
    const numSegments = 16;
    for (let s = 1; s <= numSegments; s++) {
        const frac = s / numSegments;
        const idx = Math.min(len - 1, Math.round(frac * (len - 1)));
        param.linearRampToValueAtTime(curveArray[idx], startTime + (frac * duration));
    }
}

function triggerSynthesizedBreath(phaseType, startTime, synthKey, isAudition = false, customDurationSec = null, overrideNostrilSide = null) {
    ensureMasterBuses();
    const ctx = ensureAudioContext();
    if (ctx.state === "suspended") {
        ctx.resume().catch(() => { });
    }
    const preset = BREATH_SYNTH_PRESETS[synthKey] || BREATH_SYNTH_PRESETS.synth_ujjayi;
    const p = (phaseType === 'Inhale') ? preset.inhale : preset.exhale;

    stopActiveBreathCues(0.06);

    const activeMode = isAudition ? (queuedVisualMode || currentVisualMode) : currentVisualMode;
    const phaseBeats = getBreathPhaseBeats(activeMode);
    const phaseDurationSec = (typeof customDurationSec === 'number' && customDurationSec > 0)
        ? customDurationSec
        : (BEAT_SEC * phaseBeats);
    const playDuration = isAudition ? Math.min(3.8, Math.max(3.0, phaseDurationSec * 0.92)) : (phaseDurationSec * 0.92);

    const isNadiMode = (activeMode === 'Nadi' || (typeof overrideNostrilSide === 'number' && overrideNostrilSide !== 0));
    const isBoxOrKumbhaka = activeMode.includes('Box') || activeMode === 'Kumbhaka';
    const toneVal = (phaseType === 'Inhale')
        ? (breathCueTrack.inhaleTone ?? 35)
        : (isNadiMode ? Math.max(-10, breathCueTrack.exhaleTone ?? -10) : (isBoxOrKumbhaka ? (breathCueTrack.exhaleTone ?? -25) : (breathCueTrack.exhaleTone ?? 0)));
    const toneShift = Math.pow(2, (toneVal / 100) * 0.62);

    const noiseBuf = getOrCreateBreathNoiseBuffer(ctx);
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;
    noiseSrc.loopStart = 0;
    noiseSrc.loopEnd = noiseBuf.duration;

    // Capture schedule timestamp t AFTER buffer lookup & fade-out of old voices, with a 35ms mobile-safe lookahead
    // so t is ALWAYS ahead of ctx.currentTime even on mobile 512/1024-sample hardware audio blocks!
    const t = Math.max(ctx.currentTime + 0.035, typeof startTime === 'number' ? startTime : 0);

    // Throat / Chest Formant (F1)
    const formant1 = ctx.createBiquadFilter();
    formant1.type = "bandpass";
    formant1.Q.setValueAtTime(p.q1, t);
    const f1Start = Math.max(120, Math.min(4000, p.f1Start * toneShift));
    const f1End = Math.max(120, Math.min(4000, p.f1End * toneShift));
    formant1.frequency.setValueAtTime(f1Start, t);
    formant1.frequency.exponentialRampToValueAtTime(f1End, t + (playDuration * 0.86));

    const f1Gain = ctx.createGain();
    f1Gain.gain.value = 0.72;

    // Soft Palate / Ocean Air Formant (F2)
    const formant2 = ctx.createBiquadFilter();
    formant2.type = "bandpass";
    formant2.Q.setValueAtTime(p.q2, t);
    const f2Start = Math.max(240, Math.min(6500, p.f2Start * toneShift));
    const f2End = Math.max(240, Math.min(6500, p.f2End * toneShift));
    formant2.frequency.setValueAtTime(f2Start, t);
    formant2.frequency.exponentialRampToValueAtTime(f2End, t + (playDuration * 0.86));

    const f2Gain = ctx.createGain();
    f2Gain.gain.value = 0.48;

    // Warmth Silk Lowpass
    const warmthLPF = ctx.createBiquadFilter();
    warmthLPF.type = "lowpass";
    warmthLPF.Q.setValueAtTime(0.65, t);
    const lpfTarget = Math.max(400, Math.min(7500, p.lpfHz * toneShift));
    warmthLPF.frequency.setValueAtTime(lpfTarget, t);

    const env = ctx.createGain();
    env.gain.value = 0.0001;
    const envCurve = createOrganicBreathCurve(phaseType, p.gain, isNadiMode && phaseType === 'Exhale');
    scheduleParamCurveRamps(env.gain, envCurve, t, playDuration);

    // StereoPanner: Centered (0) for normal practices; automatic Left <-> Right movement for Ida / Pingala
    const voicePanner = ctx.createStereoPanner();
    if (typeof overrideNostrilSide === 'number' && overrideNostrilSide !== 0) {
        const panCurve = createNadiNostrilPanCurve(phaseType, overrideNostrilSide);
        voicePanner.pan.value = panCurve[0];
        scheduleParamCurveRamps(voicePanner.pan, panCurve, t, playDuration);
    } else {
        voicePanner.pan.value = 0;
        voicePanner.pan.setValueAtTime(0, t);
    }

    const sources = [noiseSrc];
    const extraNodes = [formant1, f1Gain, formant2, f2Gain, warmthLPF, voicePanner];

    noiseSrc.connect(formant1);
    formant1.connect(f1Gain);
    f1Gain.connect(warmthLPF);

    noiseSrc.connect(formant2);
    formant2.connect(f2Gain);
    f2Gain.connect(warmthLPF);

    // Optional Harmonic Wind Whisper (Zen Wind preset) tuned to Binaural Root & Fifth
    if (p.harmonicMix > 0) {
        const rootHz = (binauralTrack && binauralTrack.baseFreq) ? parseFloat(binauralTrack.baseFreq) : 108;
        const harmOsc1 = ctx.createOscillator();
        const harmOsc2 = ctx.createOscillator();
        harmOsc1.type = "sine";
        harmOsc2.type = "sine";
        const basePitch = (phaseType === 'Inhale') ? (rootHz * 2) : (rootHz * 1.5);
        harmOsc1.frequency.setValueAtTime(basePitch, t);
        harmOsc2.frequency.setValueAtTime(basePitch * 1.5, t);

        const harmGain = ctx.createGain();
        harmGain.gain.value = p.harmonicMix;
        harmOsc1.connect(harmGain);
        harmOsc2.connect(harmGain);
        harmGain.connect(warmthLPF);

        harmOsc1.start(t);
        harmOsc2.start(t);
        harmOsc1.stop(t + playDuration + 0.03);
        harmOsc2.stop(t + playDuration + 0.03);
        sources.push(harmOsc1, harmOsc2);
        extraNodes.push(harmGain);
    }

    warmthLPF.connect(env);
    env.connect(voicePanner);

    // If auditioning while the Breath track is muted, route through a preview gain so the user hears it
    let auditionBypassGain = null;
    if (isAudition && breathCueTrack.isMuted && masterTrimGain) {
        auditionBypassGain = ctx.createGain();
        auditionBypassGain.gain.value = breathCueTrack.storedVolume || 0.28;
        voicePanner.connect(auditionBypassGain);
        auditionBypassGain.connect(masterTrimGain);
        extraNodes.push(auditionBypassGain);
    } else {
        voicePanner.connect(breathCueTrack.djFilter);
    }

    const voiceRecord = { env, sources };
    activeBreathVoices.push(voiceRecord);

    const randomOffset = Math.random() * 4.0;
    noiseSrc.start(t, randomOffset);
    noiseSrc.stop(t + playDuration + 0.03);

    noiseSrc.onended = () => {
        const idx = activeBreathVoices.indexOf(voiceRecord);
        if (idx !== -1) activeBreathVoices.splice(idx, 1);
        try {
            sources.forEach(s => { try { s.disconnect(); } catch (e) { } });
            extraNodes.forEach(n => { try { n.disconnect(); } catch (e) { } });
            env.disconnect();
        } catch (e) { }
    };
}

function triggerShapedBreathSample(phaseType, startTime, isAudition = false, customDurationSec = null, overrideNostrilSide = null) {
    if (!breathCueTrack) return;
    if (breathCueTrack.isMuted && !isAudition) return;

    const sel = (breathCueTrack.breathSoundSelection && BREATH_SYNTH_PRESETS[breathCueTrack.breathSoundSelection])
        ? breathCueTrack.breathSoundSelection
        : "synth_ujjayi";

    let nostrilSide = overrideNostrilSide;
    if (nostrilSide === null && activeScene === 'NADI') {
        nostrilSide = (phaseType === 'Inhale') ? -1 : 1;
    }
    triggerSynthesizedBreath(phaseType, startTime, sel, isAudition, customDurationSec, nostrilSide);
}

function auditionTrackSample(slotName, breathPhase = 'Exhale') {
    if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'AUDITION', slotName, breathPhase });
        return;
    }
    const ctx = ensureAudioContext();
    if (ctx.state === "suspended") ctx.resume();
    lastAuditionTimestamp = performance.now();

    if (slotName === 'Breath') {
        triggerShapedBreathSample(breathPhase, ctx.currentTime, true);
    } else {
        const fx = seqTracks[slotName];
        if (!fx) return;
        const cat = SLOT_SAMPLE_CATEGORY[slotName];
        const buffer = sampleLibrary[cat] && sampleLibrary[cat][fx.selectedSound];
        if (!buffer) return;
        const src = ctx.createBufferSource();
        src.buffer = buffer;

        if (fx.isMuted && masterTrimGain) {
            const audGain = ctx.createGain();
            audGain.gain.value = fx.storedVolume || 0.5;
            src.connect(audGain);
            audGain.connect(masterTrimGain);
            src.onended = () => {
                try { src.disconnect(); audGain.disconnect(); } catch (e) { }
            };
        } else {
            src.connect(fx.djFilter);
            src.onended = () => { try { src.disconnect(); } catch (e) { } };
        }
        src.start(ctx.currentTime);
    }
}

window.changeMasterGroove = function (grooveKey, userTriggered = true) {
    if (!MASTER_GROOVES[grooveKey]) grooveKey = "heartbeat_nod";
    currentMasterGroove = grooveKey;

    const grooveSelect = document.getElementById('masterGrooveSelect');
    if (grooveSelect && grooveSelect.value !== grooveKey) {
        grooveSelect.value = grooveKey;
    }

    const grooveDef = MASTER_GROOVES[grooveKey];
    const fadeSec = isEngineRunning ? 0.12 : 0.02;

    DRUM_SLOTS.forEach(slot => {
        const fx = seqTracks[slot];
        if (!fx) return;

        const cat = SLOT_SAMPLE_CATEGORY[slot];
        fx.manualSoundOverride = false;
        const presetSound = getDefaultSampleForSlot(slot);
        if (presetSound && sampleLibrary[cat] && sampleLibrary[cat][presetSound]) {
            fx.selectedSound = presetSound;
            syncGlobalSoundAndFeelAcrossAllScenes(slot, presetSound, null);
        }

        // Apply per-groove mix preset (level, echo, space, tone, LFO & chance) with fallback to SOUND.master.drums
        const mixPreset = getGrooveSlotMixPreset(grooveKey, slot);
        fx.storedVolume = mixPreset.level;
        fx.storedSend = mixPreset.echo;
        fx.storedReverb = mixPreset.space;
        fx.chance = mixPreset.chance;

        smoothAudioParamFade(fx.trackOutput.gain, fx.isMuted ? 0 : fx.storedVolume, fadeSec);
        smoothAudioParamFade(fx.sendGain.gain, fx.isMuted ? 0 : fx.storedSend, fadeSec);
        smoothAudioParamFade(fx.reverbSendGain.gain, fx.isMuted ? 0 : fx.storedReverb, fadeSec);
        updateTrackFilterAndLFO(fx, mixPreset.tone, mixPreset.lfoRate, mixPreset.lfoDepth * 100);

        if (userTriggered) {
            fx.stagePatterns = {};
            fx.customPattern = null;
            if (fx.feelKey === "custom") {
                fx.feelKey = "main";
            }
        }
        const effCustom = getEffectiveCustomPatternForSlot(fx, activeChainStage);
        fx.patternEventsMap = compileSlotGrooveEventsMap(currentMasterGroove, slot, fx.feelKey || "main", effCustom);
        if (fx.ui) fx.ui.refreshUI();
    });

    SCENE_KEYS.forEach(k => {
        if (projectScenes[k]) projectScenes[k].masterGroove = currentMasterGroove;
    });

    if (binauralTrack && binauralTrack.ui) {
        binauralTrack.ui.refreshUI();
    }
    window.refreshLabSequencerToolbarUI();

    if (userTriggered) {
        if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
            window.sendRemoteCommand({ action: 'CHANGE_GROOVE', grooveKey: currentMasterGroove });
        }
        markSceneModified(false);
        setSceneStatus(`Master Groove set to "${grooveDef.name}".`);
        if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
            window.broadcastHostFullState();
        }
    }
};

function getEffectiveCustomPatternForSlot(fx, stageKey = activeChainStage) {
    if (!fx) return null;
    if (fx.stagePatterns && Array.isArray(fx.stagePatterns[stageKey]) && fx.stagePatterns[stageKey].length > 0) {
        return fx.stagePatterns[stageKey];
    }
    if (fx.feelKey === "custom" && Array.isArray(fx.customPattern) && fx.customPattern.length > 0) {
        return fx.customPattern;
    }
    return null;
}

let isInsideSchedulerSeam = false;

function getInitialChainLoopsElapsed(seamTime = null) {
    // Scheduler-driven seams (Step 0 / Step 32) or stopped engine always start a stage cleanly at 0.
    if (seamTime !== null || isInsideSchedulerSeam || !isEngineRunning) {
        return 0;
    }
    // Live mid-loop switch after Step 32 has already been scheduled (currentStepIndex > 32,
    // or wrapped to Step 0 right before the upcoming Step 0 seam with currentLoopCounter > 0):
    // next seam is Step 0, so initializing to -0.5 ensures the upcoming Step 0 seam brings elapsed
    // to 0.0 and keeps integer-loop transitions locked to Step 0 rather than shifting onto Step 32.
    if (currentStepIndex > 32 || (currentStepIndex === 0 && currentLoopCounter > 0)) {
        return -0.5;
    }
    return 0;
}

// Applies a specific Stage ('A' .. 'H') from the Flow Chain
// Note: triggerStageAttack defaults to false so clicking "Chain: ON" or switching Scenes never fires an echo throw!
function applyFlowChainStage(stageKey, useCloudGlide = true, seamTime = null, triggerStageAttack = false) {
    if (!flowChain || !flowChain.stages || !flowChain.stages[stageKey]) return;
    const stg = flowChain.stages[stageKey];
    if (stg.feel === 'skip') return;

    activeChainStage = stageKey;
    chainLoopsElapsedInStage = getInitialChainLoopsElapsed(seamTime);

    // 1. Glide Binaural Root Pitch to Stage Frequency (+ Stage Attack Echo Throw on every automatic stage step, including 81Hz -> 81Hz)
    if (binauralTrack && stg.freq) {
        const nextFreq = parseFloat(stg.freq) || SOUND.binaural.defaults.baseFreq;
        binauralTrack.baseFreq = nextFreq;
        updateBinauralParameters(binauralTrack, useCloudGlide, seamTime, triggerStageAttack);
    }

    // 2. Switch Drum Groove Feel (if Sync Drums is enabled — respects per-stage edited patterns without wiping live Level/Echo/Space!)
    if (flowChain.syncDrums && stg.feel && stg.feel !== 'skip') {
        DRUM_SLOTS.forEach(slot => {
            const fx = seqTracks[slot];
            if (!fx || fx.feelKey === 'off') return;
            const stageCustomPat = (fx.stagePatterns && Array.isArray(fx.stagePatterns[stageKey]) && fx.stagePatterns[stageKey].length > 0)
                ? fx.stagePatterns[stageKey]
                : null;
            fx.feelKey = stageCustomPat ? 'custom' : stg.feel;
            if (stageCustomPat) {
                fx.editedFromFeel = (stg.feel === 'simple') ? 'simple' : 'main';
                fx.customPattern = stageCustomPat.map(e => ({ ...e }));
            }
            if (!fx.manualSoundOverride) {
                const baseFeelKey = (stg.feel && stg.feel !== 'custom' && stg.feel !== 'skip') ? stg.feel : 'main';
                const varDef = resolveSlotVariationDef(currentMasterGroove, slot, baseFeelKey);
                const cat = SLOT_SAMPLE_CATEGORY[slot];
                const targetSound = varDef.defaultSound || varDef.sound;
                if (targetSound && sampleLibrary[cat] && sampleLibrary[cat][targetSound]) {
                    fx.selectedSound = targetSound;
                }
            }
            const effCustom = getEffectiveCustomPatternForSlot(fx, stageKey);
            fx.patternEventsMap = compileSlotGrooveEventsMap(currentMasterGroove, slot, fx.feelKey, effCustom);
            if (fx.ui) fx.ui.refreshUI();
        });
    }

    if (binauralTrack && binauralTrack.ui) {
        binauralTrack.ui.refreshUI();
    }
    window.refreshLabSequencerToolbarUI();
}

window.refreshLabSequencerToolbarUI = function () {
    const chainBtn = document.getElementById('labChainToggleBtn');
    const stageLbl = document.getElementById('labStageStatusLabel');
    const labSaveBtn = document.getElementById('labSaveSceneBtn');

    if (chainBtn && flowChain) {
        if (flowChain.enabled) {
            chainBtn.textContent = '⛓ Chain: ON';
            chainBtn.classList.add('active');
            chainBtn.classList.remove('paused-edit');
        } else {
            chainBtn.textContent = `⛓ Chain: OFF (Stage ${activeChainStage} Locked)`;
            chainBtn.classList.remove('active');
            chainBtn.classList.add('paused-edit');
        }
    }

    const curStg = (flowChain && flowChain.stages && flowChain.stages[activeChainStage])
        ? flowChain.stages[activeChainStage]
        : { feel: 'main', freq: 81, loops: 1 };
    const stageHasEdit = DRUM_SLOTS.some(slot => {
        const fx = seqTracks[slot];
        return fx && fx.stagePatterns && Array.isArray(fx.stagePatterns[activeChainStage]) && fx.stagePatterns[activeChainStage].length > 0;
    });

    if (stageLbl) {
        const feelTxt = stageHasEdit ? 'Custom Stage Grid' : (CHAIN_FEEL_LABELS[curStg.feel] || curStg.feel || 'Main');
        stageLbl.textContent = `Stage ${activeChainStage} • ${curStg.freq || 81}Hz • ${feelTxt}`;
    }

    CHAIN_STAGE_KEYS.forEach(sKey => {
        const pill = document.getElementById(`labStagePill_${sKey}`);
        if (!pill || !flowChain || !flowChain.stages) return;
        const stg = flowChain.stages[sKey] || {};
        const isSkipped = (stg.feel === 'skip');
        const isCurrent = (activeChainStage === sKey);
        const hasEdit = DRUM_SLOTS.some(slot => {
            const fx = seqTracks[slot];
            return fx && fx.stagePatterns && Array.isArray(fx.stagePatterns[sKey]) && fx.stagePatterns[sKey].length > 0;
        });

        pill.classList.toggle('active', isCurrent);
        pill.classList.toggle('skipped', isSkipped && !isCurrent);
        pill.classList.toggle('has-edit', hasEdit);
        pill.textContent = isCurrent ? `▶${sKey}` : sKey;
    });

    if (labSaveBtn) {
        const disp = SCENE_DISPLAY_NAMES[activeScene] || activeScene;
        labSaveBtn.textContent = isSceneDirty ? `💾 Save to ${disp} *` : `💾 Save to ${disp}`;
        labSaveBtn.classList.toggle('dirty', isSceneDirty);
    }
};

window.toggleFlowChainFromSequencer = function () {
    if (!flowChain) return;
    if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'TOGGLE_CHAIN' });
        return;
    }
    flowChain.enabled = !flowChain.enabled;

    if (flowChain.enabled) {
        const curStg = flowChain.stages[activeChainStage];
        const resumeStage = (curStg && curStg.feel !== 'skip')
            ? activeChainStage
            : getNextActiveChainStage(activeChainStage);
        applyFlowChainStage(resumeStage, true);
        setSceneStatus(`⛓ Flow Chain ON — continuing sequence from Stage ${resumeStage}.`);
    } else {
        setSceneStatus(`⛓ Chain OFF — locked on Stage ${activeChainStage} for editing. Tap steps below, then turn Chain ON to continue.`);
    }

    if (binauralTrack && binauralTrack.ui) {
        binauralTrack.ui.refreshUI();
    }
    window.refreshLabSequencerToolbarUI();
    markSceneModified(true);
    if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
        window.broadcastHostFullState();
    }
};

window.selectChainStageForEdit = function (stageKey) {
    if (!flowChain || !flowChain.stages || !flowChain.stages[stageKey]) return;
    if (flowChain.stages[stageKey].feel === 'skip') {
        flowChain.stages[stageKey].feel = 'main';
    }
    // Load and audition the chosen stage immediately (preserving whether Chain is ON or OFF)
    const prevSync = flowChain.syncDrums;
    flowChain.syncDrums = true;
    applyFlowChainStage(stageKey, true);
    flowChain.syncDrums = prevSync;

    if (binauralTrack && binauralTrack.ui) {
        binauralTrack.ui.refreshUI();
    }
    window.refreshLabSequencerToolbarUI();
    markSceneModified(false);
    const stg = flowChain.stages[stageKey];
    setSceneStatus(`Selected Stage ${stageKey} (${stg.freq} Hz) — ${flowChain.enabled ? 'Chain ON' : 'Chain OFF (Locked for pattern editing)'}.`);
};

window.copyActiveStagePatternsToAllStages = function () {
    DRUM_SLOTS.forEach(slot => {
        const fx = seqTracks[slot];
        if (!fx) return;
        const pat = extractPatternArrayFromMap(fx.patternEventsMap);
        fx.customPattern = pat.map(e => ({ ...e }));
        fx.feelKey = "custom";
        if (!fx.stagePatterns) fx.stagePatterns = {};
        CHAIN_STAGE_KEYS.forEach(sKey => {
            fx.stagePatterns[sKey] = pat.map(e => ({ ...e }));
        });
        if (fx.ui) fx.ui.refreshUI();
    });

    window.refreshLabSequencerToolbarUI();
    markSceneModified(false);
    setSceneStatus(`⇉ Copied Stage ${activeChainStage}'s drum patterns across all stages (A–H) for this performance.`);
};

window.resetActiveStagePatternsToPreset = function () {
    const stg = (flowChain && flowChain.stages && flowChain.stages[activeChainStage])
        ? flowChain.stages[activeChainStage]
        : { feel: 'main' };
    const targetFeel = (stg.feel && stg.feel !== 'skip' && stg.feel !== 'custom') ? stg.feel : 'main';

    DRUM_SLOTS.forEach(slot => {
        const fx = seqTracks[slot];
        if (!fx) return;
        if (fx.stagePatterns) {
            delete fx.stagePatterns[activeChainStage];
        }
        fx.feelKey = targetFeel;
        fx.patternEventsMap = compileSlotGrooveEventsMap(currentMasterGroove, slot, fx.feelKey, null);
        if (fx.ui) fx.ui.refreshUI();
    });

    window.refreshLabSequencerToolbarUI();
    markSceneModified(false);
    setSceneStatus(`↺ Restored Stage ${activeChainStage} to preset "${CHAIN_FEEL_LABELS[targetFeel] || targetFeel}" groove.`);
};

function getNextActiveChainStage(currentKey) {
    const order = CHAIN_STAGE_KEYS;
    const len = order.length;
    const startIdx = Math.max(0, order.indexOf(currentKey));
    for (let offset = 1; offset <= len; offset++) {
        const candidateKey = order[(startIdx + offset) % len];
        const candidate = flowChain.stages[candidateKey];
        if (candidate && candidate.feel !== 'skip') {
            return candidateKey;
        }
    }
    return 'A';
}

const BREATH_MODE_NAMES = {
    '8Beats': '8-Beat Flow (4B In / 4B Out)',
    '16Beats': '16-Beat Flow (8B In / 8B Out)',
    '32Beats': '32-Beat Flow (16B In / 16B Out)',
    '16Box': 'Box 4B (4B In • Hold • Out • Hold)',
    '32Box': 'Box 8B (8B In • Hold • Out • Hold)',
    '64Box': 'Box 16B (16B In • Hold • Out • Hold)',
    'Nadi': 'Ida • Pingala (1:2 Alternate Nostril)',
    'Kumbhaka': 'Kumbhaka Pranayama (2:3 Holds)',
    'Relax': 'Relax (Stillness)'
};

function syncPranayamaSanctuaryControlsUI() {
    const boxPanel = document.getElementById('boxControlPanel');
    if (boxPanel) {
        boxPanel.classList.toggle('visible', activeScene === 'BOX');
        const boxSel = document.getElementById('boxPhaseBeatsSelect');
        if (boxSel && activeScene === 'BOX') {
            const boxMode = queuedVisualMode || currentVisualMode;
            if (['16Box', '32Box', '64Box'].includes(boxMode)) {
                boxSel.value = boxMode;
            }
        }
    }

    const nadiPanel = document.getElementById('nadiControlPanel');
    if (nadiPanel) {
        nadiPanel.classList.toggle('visible', activeScene === 'NADI');
    }

    const kumbhakaPanel = document.getElementById('pranayamaControlPanel');
    if (kumbhakaPanel) {
        kumbhakaPanel.classList.toggle('visible', activeScene === 'KUMBHAKA');
    }

    const nostrilBar = document.getElementById('nadiNostrilBar');
    if (nostrilBar) {
        nostrilBar.classList.toggle('visible', activeScene === 'NADI');
        if (!isEngineRunning || activeScene !== 'NADI') {
            setNostrilIndicatorUI(null, null);
        }
    }

    // Dim & pause the 64-Step Rhythm Sequencer UI when in a standalone Pranayama practice
    const isPranayama = isPranayamaScene(activeScene);
    const seqBanner = document.getElementById('sequencerPausedBanner');
    const seqBody = document.getElementById('sequencerBodyWrap');
    if (seqBanner) {
        seqBanner.classList.toggle('visible', isPranayama);
    }
    if (seqBody) {
        seqBody.classList.toggle('sequencerSectionDimmed', isPranayama);
    }
}

function setNostrilIndicatorUI(side, phaseType) {
    window.lastNostrilState = { side, phaseType };
    const leftPill = document.getElementById('nostrilPillLeft');
    const rightPill = document.getElementById('nostrilPillRight');
    const nostrilBar = document.getElementById('nadiNostrilBar');
    if (!leftPill || !rightPill) return;

    leftPill.classList.remove('active-inhale', 'active-exhale');
    rightPill.classList.remove('active-inhale', 'active-exhale');

    if (side === null || !phaseType) return;
    if (nostrilBar) nostrilBar.classList.add('visible');

    const cls = (phaseType === 'Inhale') ? 'active-inhale' : 'active-exhale';
    if (side < 0) {
        leftPill.classList.add(cls);
    } else if (side > 0) {
        rightPill.classList.add(cls);
    }
}

function updateBreathQueuedBannerUI() {
    const banner = document.getElementById('breathQueuedBanner');
    if (!banner) return;

    const kumbhakaPendingTarget = kumbhakaEngineState && kumbhakaEngineState.stopAfterCurrentRoundTarget;
    const nadiPendingTarget = nadiEngineState && nadiEngineState.stopAfterCurrentRoundTarget;
    const isRunningNow = (window.remoteRole === 'controller') ? !!window.remoteHostIsPlaying : isEngineRunning;

    if (!isRunningNow || (!queuedVisualMode && !queuedScene && !kumbhakaPendingTarget && !nadiPendingTarget)) {
        banner.classList.remove('visible');
        banner.textContent = '';
        return;
    }

    if (kumbhakaPendingTarget) {
        banner.textContent = `Ending after Round ${kumbhakaEngineState.currentRound} (5 Exhales) → ${SCENE_DISPLAY_NAMES[kumbhakaPendingTarget] || kumbhakaPendingTarget}`;
        banner.classList.add('visible');
    } else if (nadiPendingTarget) {
        banner.textContent = `Ending after Round ${nadiEngineState.currentRound} (Left Exhale) → ${SCENE_DISPLAY_NAMES[nadiPendingTarget] || nadiPendingTarget}`;
        banner.classList.add('visible');
    } else if (queuedScene) {
        banner.textContent = `Next: ${SCENE_DISPLAY_NAMES[queuedScene] || queuedScene}`;
        banner.classList.add('visible');
    } else if (queuedVisualMode) {
        const nextLabel = BREATH_MODE_NAMES[queuedVisualMode] || queuedVisualMode;
        banner.textContent = `Next: ${nextLabel}`;
        banner.classList.add('visible');
    }
}

window.updateBoxPhaseBeats = function (newBoxMode) {
    if (!['16Box', '32Box', '64Box'].includes(newBoxMode)) return;
    if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'UPDATE_BOX_BEATS', newBoxMode });
        return;
    }
    if (projectScenes.BOX) {
        projectScenes.BOX.visualMode = newBoxMode;
    }
    if (activeScene !== 'BOX') return;

    if (!isEngineRunning) {
        currentVisualMode = newBoxMode;
        queuedVisualMode = null;
        applyStoppedVisualPreview(currentVisualMode);
        updateBreathQueuedBannerUI();
        setSceneStatus(`Box Breath set to ${BREATH_MODE_NAMES[newBoxMode]}.`);
    } else if (newBoxMode === currentVisualMode) {
        queuedVisualMode = null;
        updateBreathQueuedBannerUI();
        setSceneStatus(`Staying on ${BREATH_MODE_NAMES[currentVisualMode]}.`);
    } else {
        queuedVisualMode = newBoxMode;
        updateBreathQueuedBannerUI();
        setSceneStatus(`⏳ ${BREATH_MODE_NAMES[newBoxMode]} queued — starts when current Box cycle finishes.`);
    }
    markSceneModified(false);
    if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
        window.broadcastHostFullState();
    }
};

window.setBreathSynchronizationMode = function (newMode, userTriggered = true) {
    if (['16Box', '32Box', '64Box'].includes(newMode) && activeScene === 'BOX') {
        window.updateBoxPhaseBeats(newMode);
        return;
    }
    if (!PATTERN_REGISTRY[newMode]) return;
    currentVisualMode = newMode;
    queuedVisualMode = null;
    if (!isEngineRunning) {
        applyStoppedVisualPreview(currentVisualMode);
    }
    if (userTriggered) markSceneModified(false);
};

// --- PRACTICE PROTECTION PROMPT ("Do you want to end this practice?") ---
function hidePracticeEndPrompt() {
    window.currentPromptTargetScene = null;
    const promptEl = document.getElementById('practiceEndPrompt');
    if (promptEl) {
        promptEl.classList.remove('visible');
    }
}

function executeImmediatePracticeSwitch(targetSceneKey) {
    hidePracticeEndPrompt();
    kumbhakaEngineState.stopAfterCurrentRoundTarget = null;
    nadiEngineState.stopAfterCurrentRoundTarget = null;
    stopAllBreathAndPranayamaEngines();

    cascadeLiveSoundscapeFromCurrent();
    applySceneState(targetSceneKey, true);

    if (isEngineRunning) {
        const ctx = ensureAudioContext();
        if (targetSceneKey === 'NADI') {
            startNadiPranayamaEngine();
            setSceneStatus(`☯️ Ida • Pingala started — Left Inhale → Right Exhale → Right Inhale → Left Exhale.`);
        } else if (targetSceneKey === 'KUMBHAKA') {
            startKumbhakaPranayamaEngine();
            setSceneStatus(`🕉️ Kumbhaka Pranayama active — Connect with your breath, then click Start Round 1.`);
        } else {
            // Switched into a rhythm flow practice (FV / NV / BOX / RELAX)
            currentStepIndex = 0;
            currentLoopCounter = 0;
            chainLoopsElapsedInStage = 0;
            nextStepTime = ctx.currentTime + 0.05;
            const activeConfig = PATTERN_REGISTRY[currentVisualMode] || PATTERN_REGISTRY['8Beats'];
            loopsRemainingInCycle = activeConfig.loops;
            activeConfig.execute();
            setSceneStatus(`Now playing ${SCENE_DISPLAY_NAMES[targetSceneKey] || targetSceneKey}.`);
        }
    }
    updateSceneButtonsUI();
    updateBreathQueuedBannerUI();
    if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
        window.broadcastHostFullState();
    }
}

function showPracticeEndPrompt(targetSceneKey) {
    window.currentPromptTargetScene = targetSceneKey;
    const promptEl = document.getElementById('practiceEndPrompt');
    const titleEl = document.getElementById('practicePromptTitle');
    const subEl = document.getElementById('practicePromptSub');
    const actionsEl = document.getElementById('practicePromptActions');
    if (!promptEl || !titleEl || !subEl || !actionsEl) return;

    const curName = SCENE_DISPLAY_NAMES[activeScene] || activeScene;
    const targetName = SCENE_DISPLAY_NAMES[targetSceneKey] || targetSceneKey;
    actionsEl.innerHTML = '';

    if (activeScene === 'KUMBHAKA') {
        const isInRounds = (kumbhakaEngineState.isRunning && kumbhakaEngineState.stage === 'ROUNDS');
        const roundNum = kumbhakaEngineState.currentRound || 1;
        titleEl.textContent = `Do you want to end Kumbhaka Pranayama and switch to ${targetName}?`;
        subEl.textContent = isInRounds
            ? `Round ${roundNum} of ${kumbhakaEngineState.totalRounds} is in progress. Kumbhaka is a complete sequence — you can finish this round (after the 5 counted exhales) or end immediately.`
            : `You are in the Kumbhaka Connect phase. Would you like to end this practice and switch to ${targetName}?`;

        if (isInRounds) {
            const afterRoundBtn = document.createElement('button');
            afterRoundBtn.className = 'practicePromptBtn primary';
            afterRoundBtn.textContent = `✓ End After Round ${roundNum} (After 5 Exhales)`;
            afterRoundBtn.onclick = () => {
                if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
                    window.sendRemoteCommand({ action: 'PROMPT_DECISION', decision: 'after_round', targetSceneKey });
                    return;
                }
                kumbhakaEngineState.stopAfterCurrentRoundTarget = targetSceneKey;
                hidePracticeEndPrompt();
                updateSceneButtonsUI();
                updateBreathQueuedBannerUI();
                setSceneStatus(`⏳ Will end Kumbhaka after Round ${roundNum}'s 5th exhale and switch to ${targetName}.`);
                if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
            };
            actionsEl.appendChild(afterRoundBtn);
        }

        const nowBtn = document.createElement('button');
        nowBtn.className = 'practicePromptBtn warning';
        nowBtn.textContent = `⏹ End Practice Now`;
        nowBtn.onclick = () => {
            if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
                window.sendRemoteCommand({ action: 'PROMPT_DECISION', decision: 'now', targetSceneKey });
                return;
            }
            executeImmediatePracticeSwitch(targetSceneKey);
        };
        actionsEl.appendChild(nowBtn);

        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'practicePromptBtn cancel';
        cancelBtn.textContent = `Keep Practicing`;
        cancelBtn.onclick = () => {
            if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
                window.sendRemoteCommand({ action: 'PROMPT_DECISION', decision: 'cancel', targetSceneKey });
                return;
            }
            hidePracticeEndPrompt();
            if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
        };
        actionsEl.appendChild(cancelBtn);

    } else if (activeScene === 'NADI') {
        const roundNum = nadiEngineState.currentRound || 1;
        titleEl.textContent = `Do you want to end Ida • Pingala and switch to ${targetName}?`;
        subEl.textContent = `Round ${roundNum} is in progress. You can finish the current Left+Right round (ends after Left Exhale) or end immediately.`;

        const afterRoundBtn = document.createElement('button');
        afterRoundBtn.className = 'practicePromptBtn primary';
        afterRoundBtn.textContent = `✓ End After Round ${roundNum} (Left Exhale)`;
        afterRoundBtn.onclick = () => {
            if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
                window.sendRemoteCommand({ action: 'PROMPT_DECISION', decision: 'after_round', targetSceneKey });
                return;
            }
            nadiEngineState.stopAfterCurrentRoundTarget = targetSceneKey;
            hidePracticeEndPrompt();
            updateSceneButtonsUI();
            updateBreathQueuedBannerUI();
            setSceneStatus(`⏳ Will finish Round ${roundNum} (Left Exhale) and switch to ${targetName}.`);
            if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
        };
        actionsEl.appendChild(afterRoundBtn);

        const nowBtn = document.createElement('button');
        nowBtn.className = 'practicePromptBtn warning';
        nowBtn.textContent = `⏹ End Practice Now`;
        nowBtn.onclick = () => {
            if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
                window.sendRemoteCommand({ action: 'PROMPT_DECISION', decision: 'now', targetSceneKey });
                return;
            }
            executeImmediatePracticeSwitch(targetSceneKey);
        };
        actionsEl.appendChild(nowBtn);

        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'practicePromptBtn cancel';
        cancelBtn.textContent = `Keep Practicing`;
        cancelBtn.onclick = () => {
            if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
                window.sendRemoteCommand({ action: 'PROMPT_DECISION', decision: 'cancel', targetSceneKey });
                return;
            }
            hidePracticeEndPrompt();
            if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
        };
        actionsEl.appendChild(cancelBtn);

    } else {
        // Switching from a running Flow practice (FV / NV / BOX / RELAX) into a standalone Pranayama practice
        titleEl.textContent = `Do you want to end ${curName} and start ${targetName}?`;
        subEl.textContent = `${targetName} is a dedicated Pranayama practice (the drum sequencer will pause while your Binaural Drone, Nature & Breath continue).`;

        const switchNowBtn = document.createElement('button');
        switchNowBtn.className = 'practicePromptBtn primary';
        switchNowBtn.textContent = `✓ End ${curName} & Start ${targetName}`;
        switchNowBtn.onclick = () => {
            if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
                window.sendRemoteCommand({ action: 'PROMPT_DECISION', decision: 'now', targetSceneKey });
                return;
            }
            executeImmediatePracticeSwitch(targetSceneKey);
        };
        actionsEl.appendChild(switchNowBtn);

        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'practicePromptBtn cancel';
        cancelBtn.textContent = `Cancel`;
        cancelBtn.onclick = () => {
            if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
                window.sendRemoteCommand({ action: 'PROMPT_DECISION', decision: 'cancel', targetSceneKey });
                return;
            }
            hidePracticeEndPrompt();
            if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
        };
        actionsEl.appendChild(cancelBtn);
    }

    promptEl.classList.add('visible');
    if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
        window.broadcastHostFullState();
    }
}

// --- 8. MACRO SCENE SYSTEM & LEFT-TO-RIGHT CASCADE ---
function cloneAmbientStateMap(ambientMap) {
    const copy = {};
    if (!ambientMap) return copy;
    Object.keys(ambientMap).forEach(trackName => {
        copy[trackName] = { ...ambientMap[trackName] };
    });
    return copy;
}

function getDefaultAmbientLevelForScene(sceneKey) {
    const ambDef = SOUND.master.ambient;
    if (ambDef.sceneLevels && typeof ambDef.sceneLevels[sceneKey] === 'number') {
        return ambDef.sceneLevels[sceneKey];
    }
    return ambDef.level;
}

function cascadeAmbientSelectionPreservingLevels(sourceAmbient, targetAmbient, targetSceneKey) {
    const next = cloneAmbientStateMap(targetAmbient);
    if (!sourceAmbient) return next;
    const fallbackLevel = getDefaultAmbientLevelForScene(targetSceneKey);
    Object.keys(sourceAmbient).forEach(trackName => {
        const src = sourceAmbient[trackName];
        const prevDst = next[trackName];
        next[trackName] = {
            ...src,
            storedVolume: (prevDst && typeof prevDst.storedVolume === 'number')
                ? prevDst.storedVolume
                : fallbackLevel
        };
    });
    return next;
}

function cloneFlowChainState(chainObj, sceneKey = 'FV') {
    const base = createDefaultFlowChain(sceneKey);
    if (!chainObj) return base;
    const clonedStages = {};
    CHAIN_STAGE_KEYS.forEach(k => {
        const defStg = base.stages[k] || { feel: "skip", freq: 81, loops: 1 };
        clonedStages[k] = {
            ...defStg,
            ...(chainObj.stages && chainObj.stages[k] ? chainObj.stages[k] : {})
        };
    });
    return {
        enabled: !!chainObj.enabled,
        syncDrums: chainObj.syncDrums !== undefined ? !!chainObj.syncDrums : true,
        stages: clonedStages
    };
}

function cloneStagePatternsMap(stagePatternsObj) {
    const out = {};
    if (!stagePatternsObj || typeof stagePatternsObj !== 'object') return out;
    CHAIN_STAGE_KEYS.forEach(sKey => {
        if (Array.isArray(stagePatternsObj[sKey]) && stagePatternsObj[sKey].length > 0) {
            out[sKey] = stagePatternsObj[sKey].map(e => ({ ...e }));
        }
    });
    return out;
}

function cascadeRhythmMixToTargetScene(sourceSeq, targetScene) {
    if (!sourceSeq || !targetScene || !targetScene.seq) return;
    DRUM_SLOTS.forEach(slot => {
        const srcSlot = sourceSeq[slot];
        const dstSlot = targetScene.seq[slot];
        if (!srcSlot || !dstSlot) return;

        const targetMute = dstSlot.isMuted;
        targetScene.seq[slot] = {
            ...dstSlot,
            ...srcSlot,
            customPattern: Array.isArray(srcSlot.customPattern)
                ? srcSlot.customPattern.map(e => ({ ...e }))
                : null,
            stagePatterns: cloneStagePatternsMap(srcSlot.stagePatterns),
            isMuted: targetMute
        };
    });
}

function cascadeBinauralSettingsToTargetScene(sourceBin, sourceChain, targetScene) {
    if (!sourceBin || !targetScene || !targetScene.binaural) return;
    const targetMute = targetScene.binaural.isMuted;
    targetScene.binaural = {
        ...targetScene.binaural,
        ...sourceBin,
        isMuted: targetMute
    };
    if (sourceChain) {
        targetScene.flowChain = cloneFlowChainState(sourceChain);
    }
}

function syncGlobalSoundAndFeelAcrossAllScenes(slotName, newSound, newFeelKey) {
    SCENE_KEYS.forEach(sceneKey => {
        const sc = projectScenes[sceneKey];
        if (!sc || !sc.seq || !sc.seq[slotName]) return;

        if (slotName === 'Breath') {
            if (newSound !== null && newSound !== undefined) {
                sc.seq.Breath.breathSoundSelection = newSound;
            }
        } else {
            if (newSound !== null && newSound !== undefined) {
                sc.seq[slotName].selectedSound = newSound;
            }
            if (newFeelKey !== null && newFeelKey !== undefined) {
                if (sceneKey === activeScene || (activeScene === 'FV' && !sc.rhythmCustomized)) {
                    sc.seq[slotName].feelKey = newFeelKey;
                }
            }
        }
    });
}

function getDefaultSampleForSlot(slotName) {
    const cat = SLOT_SAMPLE_CATEGORY[slotName];
    const pool = sampleLibrary[cat] || {};
    const grooveDef = MASTER_GROOVES[currentMasterGroove];
    const fallbackDef = MASTER_GROOVES["heartbeat_nod"];
    const presetSound = (grooveDef && grooveDef[slotName] && grooveDef[slotName].defaultSound)
        || (fallbackDef && fallbackDef[slotName] && fallbackDef[slotName].defaultSound);
    if (presetSound && pool[presetSound]) {
        return presetSound;
    }
    const sounds = Object.keys(pool);
    if (sounds.length === 0) return "";
    if (slotName === 'Perc' && sounds.length > 1) {
        return sounds[1];
    }
    return sounds[0];
}

function getGrooveSlotMixPreset(grooveKey, slotName) {
    const grooveDef = MASTER_GROOVES[grooveKey] || MASTER_GROOVES["heartbeat_nod"] || {};
    const slotDef = grooveDef[slotName] || {};
    const masterDef = (SOUND.master && SOUND.master.drums && SOUND.master.drums[slotName]) || { level: 0.18, echo: 0.0, space: 0.0 };
    return {
        level: typeof slotDef.level === 'number' ? slotDef.level : masterDef.level,
        echo: typeof slotDef.echo === 'number' ? slotDef.echo : masterDef.echo,
        space: typeof slotDef.space === 'number' ? slotDef.space : masterDef.space,
        tone: typeof slotDef.tone === 'number' ? slotDef.tone : 0,
        lfoRate: slotDef.lfoRate || "off",
        lfoDepth: typeof slotDef.lfoDepth === 'number' ? slotDef.lfoDepth : 0,
        chance: typeof slotDef.chance === 'number' ? slotDef.chance : 100
    };
}

function generateDefaultScene(sceneKey) {
    const seqState = {};
    const ambientState = {};
    const isPranayama = isPranayamaScene(sceneKey);
    const hasHolds = (sceneKey === 'BOX' || sceneKey === 'KUMBHAKA');

    DRUM_SLOTS.forEach(slot => {
        const defaultSound = getDefaultSampleForSlot(slot);
        const preset = getGrooveSlotMixPreset(currentMasterGroove, slot);
        let isMuted = false;

        if (sceneKey === 'FV') {
            isMuted = false;
        } else if (sceneKey === 'NV' || sceneKey === 'BOX') {
            isMuted = (slot !== 'Kick');
        } else if (sceneKey === 'RELAX' || isPranayama) {
            isMuted = true;
        }

        seqState[slot] = {
            isMuted,
            storedVolume: preset.level,
            storedSend: preset.echo,
            storedReverb: preset.space,
            selectedSound: defaultSound,
            feelKey: "main",
            customPattern: null,
            stagePatterns: {},
            chance: preset.chance,
            currentSliderPos: preset.tone,
            currentLfoRateKey: preset.lfoRate,
            currentLfoDepth: preset.lfoDepth
        };
    });

    const brDef = SOUND.master.breath;
    seqState['Breath'] = {
        isMuted: sceneKey === 'RELAX',
        storedVolume: brDef.level,
        storedSend: (hasHolds || isPranayama) ? brDef.echoBox : brDef.echo,
        storedReverb: (hasHolds || isPranayama) ? brDef.spaceBox : brDef.space,
        breathSoundSelection: brDef.defaultVoice || "synth_ujjayi",
        inhaleTone: brDef.inhaleTone,
        exhaleTone: (hasHolds || isPranayama) ? brDef.exhaleToneBox : brDef.exhaleTone,
        holdStillness: hasHolds ? brDef.holdStillnessBox : 0,
        currentSliderPos: 0,
        currentLfoRateKey: "off",
        currentLfoDepth: 0
    };

    const bDef = SOUND.binaural.defaults;
    const defWave = SOUND.binaural.waves[bDef.waveKey] || SOUND.binaural.waves.harmonium;
    const binauralState = {
        isMuted: bDef.isMuted,
        storedVolume: bDef.binauralVol,
        storedReverb: bDef.roomSend,
        baseFreq: bDef.baseFreq,
        beatHz: bDef.beatHz,
        warmth: bDef.droneVol,
        droneTone: bDef.brightness,
        droneWaveKey: bDef.waveKey,
        customHarmonics: [...defWave.harmonics],
        customDirt: defWave.satDrive,
        swellRateKey: (sceneKey === 'NV' || sceneKey === 'RELAX' || isPranayama) ? bDef.swellRateKeySlow : bDef.swellRateKey,
        swellDepth: bDef.swellDepth,
        textureRateKey: bDef.textureRateKey,
        textureDepth: bDef.textureDepth
    };

    // Nature / Ambient textures: only the FIRST stem starts unmuted at per-scene volume (FV 20%, NV 50%, RELAX 75%); others start Muted (0% CPU hibernation)
    const ambDef = SOUND.master.ambient;
    const sceneAmbLevel = getDefaultAmbientLevelForScene(sceneKey);
    ambientTrackNames.forEach((name, idx) => {
        ambientState[name] = {
            isMuted: idx !== 0,
            storedVolume: sceneAmbLevel,
            storedSend: ambDef.echo,
            storedReverb: ambDef.space,
            currentSliderPos: 0,
            currentLfoRateKey: "off",
            currentLfoDepth: 0
        };
    });

    let defaultVisual = '8Beats';
    if (sceneKey === 'NV') defaultVisual = '16Beats';
    else if (sceneKey === 'BOX') defaultVisual = '16Box';
    else if (sceneKey === 'RELAX') defaultVisual = 'Relax';
    else if (sceneKey === 'NADI') defaultVisual = 'Nadi';
    else if (sceneKey === 'KUMBHAKA') defaultVisual = 'Kumbhaka';

    return {
        bpm: SOUND.master.defaultBPM || 66,
        masterGroove: currentMasterGroove || "heartbeat_nod",
        seq: seqState,
        binaural: binauralState,
        flowChain: createDefaultFlowChain(sceneKey),
        rhythmCustomized: false,
        rhythmInheritedFrom: 'FV',
        ambient: ambientState,
        ambientCustomized: false,
        ambientInheritedFrom: 'FV',
        masterDelayDivision: SOUND.master.delayDivision || "dotted1/8",
        masterDelayFeedback: typeof SOUND.master.delayFeedback === 'number' ? SOUND.master.delayFeedback : 35,
        masterReverbSize: SOUND.master.reverbSize || "hall",
        visualMode: defaultVisual
    };
}

// Bumped storage key for v4.5.7c (Breath 75%, Drone 50%, Binaural 70%, Nature FV 20% / NV 50% / RELAX 75%)
function getLocalStorageKey() {
    return `fv_looper_v4_5_7c_practices`;
}

async function loadScenesForUnifiedEngine() {
    SCENE_KEYS.forEach(key => {
        projectScenes[key] = generateDefaultScene(key);
    });

    try {
        const raw = localStorage.getItem(getLocalStorageKey());
        if (raw) {
            mergeSavedScenes(JSON.parse(raw));
        }
    } catch (err) {
        console.warn("[Scenes] Could not read localStorage scenes:", err);
    }

    const hydratedAuthUser = await waitForCompatAuthHydration();
    if (hydratedAuthUser && hydratedAuthUser.uid && !hydratedAuthUser.isAnonymous) {
        currentUser = hydratedAuthUser;
        try {
            const doc = await db.collection('users').doc(hydratedAuthUser.uid)
                .collection('looperScenes_v4_2').doc(UNIFIED_PROJECT_KEY).get();
            if (doc.exists && doc.data() && doc.data().scenes) {
                mergeSavedScenes(doc.data().scenes);
                localStorage.setItem(getLocalStorageKey(), JSON.stringify(projectScenes));
            }
        } catch (err) {
            console.warn("[Scenes] Firestore user preset fetch skipped:", err);
        }
    }

    if (projectScenes.FV) {
        if (typeof projectScenes.FV.bpm === 'number') {
            window.updateMasterBPM(projectScenes.FV.bpm, false);
        }
        const savedGroove = projectScenes.FV.masterGroove;
        if (savedGroove && MASTER_GROOVES[savedGroove]) {
            currentMasterGroove = savedGroove;
        }
        if (projectScenes.FV.seq) {
            DRUM_SLOTS.forEach(slot => {
                const fvSlot = projectScenes.FV.seq[slot];
                if (!fvSlot) return;
                syncGlobalSoundAndFeelAcrossAllScenes(slot, fvSlot.selectedSound, null);
            });
            if (projectScenes.FV.seq.Breath) {
                syncGlobalSoundAndFeelAcrossAllScenes('Breath', projectScenes.FV.seq.Breath.breathSoundSelection, null);
            }

            ['NV', 'BOX', 'RELAX', 'NADI', 'KUMBHAKA'].forEach(targetKey => {
                const targetScene = projectScenes[targetKey];
                if (targetScene && !targetScene.rhythmCustomized) {
                    cascadeRhythmMixToTargetScene(projectScenes.FV.seq, targetScene);
                    targetScene.masterDelayDivision = projectScenes.FV.masterDelayDivision || "dotted1/8";
                    targetScene.masterDelayFeedback = typeof projectScenes.FV.masterDelayFeedback === 'number'
                        ? projectScenes.FV.masterDelayFeedback : 35;
                    targetScene.masterReverbSize = projectScenes.FV.masterReverbSize || "hall";
                }
                if (targetScene && !targetScene.ambientCustomized && projectScenes.FV.binaural) {
                    // Cascade binaural synth settings only — preserve each scene's own Flow Chain and Nature volume!
                    cascadeBinauralSettingsToTargetScene(projectScenes.FV.binaural, null, targetScene);
                }
            });
        }
    }
}

function mergeSavedScenes(savedObj) {
    if (!savedObj) return;
    SCENE_KEYS.forEach(key => {
        if (!savedObj[key]) return;
        const src = savedObj[key];
        const dst = projectScenes[key];

        if (typeof src.bpm === 'number') dst.bpm = src.bpm;
        if (src.masterGroove && MASTER_GROOVES[src.masterGroove]) dst.masterGroove = src.masterGroove;
        if (src.masterDelayDivision) dst.masterDelayDivision = src.masterDelayDivision;
        if (typeof src.masterDelayFeedback === 'number') dst.masterDelayFeedback = src.masterDelayFeedback;
        if (src.masterReverbSize) dst.masterReverbSize = src.masterReverbSize;
        if (key === 'BOX' && ['16Box', '32Box', '64Box'].includes(src.visualMode)) {
            dst.visualMode = src.visualMode;
        }
        if (typeof src.rhythmCustomized === 'boolean') dst.rhythmCustomized = src.rhythmCustomized;
        if (src.rhythmInheritedFrom) dst.rhythmInheritedFrom = src.rhythmInheritedFrom;
        if (typeof src.ambientCustomized === 'boolean') dst.ambientCustomized = src.ambientCustomized;
        if (src.ambientInheritedFrom) dst.ambientInheritedFrom = src.ambientInheritedFrom;

        if (src.seq) {
            ['Kick', 'Clack', 'Perc', 'Breath'].forEach(slot => {
                if (src.seq[slot]) {
                    dst.seq[slot] = { ...dst.seq[slot], ...src.seq[slot] };
                    if (slot !== 'Breath' && !FEEL_LABELS[dst.seq[slot].feelKey]) {
                        dst.seq[slot].feelKey = "main";
                    }
                    if (slot !== 'Breath' && isPranayamaScene(key)) {
                        dst.seq[slot].isMuted = true;
                    }
                }
            });
        }
        if (src.binaural) {
            dst.binaural = { ...dst.binaural, ...src.binaural };
        }
        if (src.flowChain) {
            dst.flowChain = cloneFlowChainState(src.flowChain, key);
        }
        if (src.ambient) {
            ambientTrackNames.forEach(name => {
                if (src.ambient[name]) {
                    dst.ambient[name] = { ...dst.ambient[name], ...src.ambient[name] };
                }
            });
        }
    });
}

function captureCurrentMixSnapshot() {
    const prevScene = projectScenes[activeScene] || {};
    const seqState = {};
    const ambientState = {};

    DRUM_SLOTS.forEach(slot => {
        const fx = seqTracks[slot];
        if (!fx) return;
        seqState[slot] = {
            isMuted: fx.isMuted,
            storedVolume: fx.storedVolume,
            storedSend: fx.storedSend,
            storedReverb: fx.storedReverb,
            selectedSound: fx.selectedSound,
            feelKey: fx.feelKey || "main",
            customPattern: Array.isArray(fx.customPattern)
                ? fx.customPattern.map(e => ({ ...e }))
                : null,
            stagePatterns: cloneStagePatternsMap(fx.stagePatterns),
            chance: fx.chance,
            currentSliderPos: fx.currentSliderPos,
            currentLfoRateKey: fx.currentLfoRateKey,
            currentLfoDepth: fx.currentLfoDepth
        };
    });

    if (breathCueTrack) {
        seqState['Breath'] = {
            isMuted: breathCueTrack.isMuted,
            storedVolume: breathCueTrack.storedVolume,
            storedSend: breathCueTrack.storedSend,
            storedReverb: breathCueTrack.storedReverb,
            breathSoundSelection: breathCueTrack.breathSoundSelection || "synth_ujjayi",
            inhaleTone: breathCueTrack.inhaleTone ?? 35,
            exhaleTone: breathCueTrack.exhaleTone ?? -25,
            holdStillness: breathCueTrack.holdStillness ?? 60,
            currentSliderPos: breathCueTrack.currentSliderPos,
            currentLfoRateKey: breathCueTrack.currentLfoRateKey,
            currentLfoDepth: breathCueTrack.currentLfoDepth
        };
    }

    const binauralState = binauralTrack ? {
        isMuted: binauralTrack.isMuted,
        storedVolume: binauralTrack.storedVolume,
        storedReverb: binauralTrack.storedReverb,
        baseFreq: binauralTrack.baseFreq,
        beatHz: binauralTrack.beatHz,
        warmth: binauralTrack.warmth,
        droneTone: binauralTrack.droneTone,
        droneResonance: binauralTrack.droneResonance,
        droneChorus: binauralTrack.droneChorus,
        droneSubMix: binauralTrack.droneSubMix,
        droneWaveKey: binauralTrack.droneWaveKey,
        customHarmonics: Array.isArray(binauralTrack.customHarmonics) ? [...binauralTrack.customHarmonics] : undefined,
        customDirt: binauralTrack.customDirt,
        swellRateKey: binauralTrack.swellRateKey,
        swellDepth: binauralTrack.swellDepth,
        textureRateKey: binauralTrack.textureRateKey,
        textureDepth: binauralTrack.textureDepth
    } : (prevScene.binaural || {});

    ambientTrackNames.forEach(name => {
        const fx = ambientFX[name];
        if (!fx) return;
        ambientState[name] = {
            isMuted: fx.isMuted,
            storedVolume: fx.storedVolume,
            storedSend: fx.storedSend,
            storedReverb: fx.storedReverb,
            currentSliderPos: fx.currentSliderPos,
            currentLfoRateKey: fx.currentLfoRateKey,
            currentLfoDepth: fx.currentLfoDepth
        };
    });

    const isAmbientCustom = activeScene === 'FV'
        ? false
        : (prevScene.ambientCustomized || currentSessionAmbientTouched);

    const isRhythmCustom = activeScene === 'FV'
        ? false
        : (prevScene.rhythmCustomized || isSceneDirty);

    return {
        bpm: currentBPM,
        masterGroove: currentMasterGroove,
        seq: seqState,
        binaural: binauralState,
        flowChain: cloneFlowChainState(flowChain),
        rhythmCustomized: isRhythmCustom,
        rhythmInheritedFrom: isRhythmCustom ? activeScene : (prevScene.rhythmInheritedFrom || 'FV'),
        ambient: ambientState,
        ambientCustomized: isAmbientCustom,
        ambientInheritedFrom: isAmbientCustom ? activeScene : (prevScene.ambientInheritedFrom || 'FV'),
        masterDelayDivision: currentMasterDivision,
        masterDelayFeedback: currentMasterFeedback,
        masterReverbSize: currentMasterReverbSize,
        visualMode: queuedVisualMode || currentVisualMode
    };
}

function applyAmbientMapToLiveEngine(ambientMap, isLiveTransition = false) {
    const fadeSec = isLiveTransition ? 1.5 : 0.05;

    ambientTrackNames.forEach(name => {
        const fx = ambientFX[name];
        const st = ambientMap && ambientMap[name];
        if (!fx || !st) return;

        fx.isMuted = !!st.isMuted;
        fx.storedVolume = typeof st.storedVolume === 'number' ? st.storedVolume : SOUND.master.ambient.level;
        fx.storedSend = typeof st.storedSend === 'number' ? st.storedSend : SOUND.master.ambient.echo;
        fx.storedReverb = typeof st.storedReverb === 'number' ? st.storedReverb : SOUND.master.ambient.space;

        const targetOut = fx.isMuted ? 0 : fx.storedVolume;
        const targetSend = fx.isMuted ? 0 : fx.storedSend;
        const targetRev = fx.isMuted ? 0 : fx.storedReverb;

        smoothAudioParamFade(fx.trackOutput.gain, targetOut, fadeSec);
        smoothAudioParamFade(fx.sendGain.gain, targetSend, fadeSec);
        smoothAudioParamFade(fx.reverbSendGain.gain, targetRev, fadeSec);
        syncAmbientTrackPlaybackState(name, fadeSec);

        updateTrackFilterAndLFO(
            fx,
            st.currentSliderPos || 0,
            st.currentLfoRateKey || "off",
            (st.currentLfoDepth || 0) * 100
        );

        if (fx.ui) fx.ui.refreshUI();
    });
}

function resolveVisualModeForPractice(sceneKey, sceneObj) {
    if (sceneKey === 'FV') return '8Beats';
    if (sceneKey === 'NV') return '16Beats';
    if (sceneKey === 'BOX') {
        return (sceneObj && ['16Box', '32Box', '64Box'].includes(sceneObj.visualMode))
            ? sceneObj.visualMode
            : '16Box';
    }
    if (sceneKey === 'RELAX') return 'Relax';
    if (sceneKey === 'NADI') return 'Nadi';
    if (sceneKey === 'KUMBHAKA') return 'Kumbhaka';
    return '8Beats';
}

function applySceneState(sceneKey, isLiveTransition = false) {
    const scene = projectScenes[sceneKey];
    if (!scene) return;

    const rhythmFadeSec = isLiveTransition ? 0.35 : 0.03;
    const isPranayama = isPranayamaScene(sceneKey);

    activeScene = sceneKey;
    queuedScene = null;
    isSceneDirty = false;
    currentSessionAmbientTouched = false;

    // 1. Apply Practice Visual Mode directly from the chosen Practice
    const targetVisual = resolveVisualModeForPractice(sceneKey, scene);
    scene.visualMode = targetVisual;
    currentVisualMode = targetVisual;
    queuedVisualMode = null;

    const grooveSelect = document.getElementById('masterGrooveSelect');
    if (grooveSelect && grooveSelect.value !== currentMasterGroove) {
        grooveSelect.value = currentMasterGroove;
    }

    scheduleHoldStillnessEnvelope(false, ensureAudioContext().currentTime);

    // 2. Apply Per-Scene Flow Chain State
    flowChain = cloneFlowChainState(scene.flowChain, sceneKey);
    activeChainStage = 'A';
    chainLoopsElapsedInStage = getInitialChainLoopsElapsed(null);

    // 3. Apply 3 Drum Sequencer Slots (Force silent when in a standalone Pranayama practice)
    DRUM_SLOTS.forEach(slot => {
        const fx = seqTracks[slot];
        const st = scene.seq && scene.seq[slot];
        if (!fx || !st) return;

        const cat = SLOT_SAMPLE_CATEGORY[slot];
        fx.isMuted = isPranayama ? true : !!st.isMuted;
        fx.storedVolume = typeof st.storedVolume === 'number' ? st.storedVolume : 0.2;
        fx.storedSend = typeof st.storedSend === 'number' ? st.storedSend : 0.0;
        fx.storedReverb = typeof st.storedReverb === 'number' ? st.storedReverb : 0.0;
        fx.chance = typeof st.chance === 'number' ? st.chance : 100;

        if (!fx.selectedSound || !(sampleLibrary[cat] && sampleLibrary[cat][fx.selectedSound])) {
            fx.selectedSound = (st.selectedSound && sampleLibrary[cat] && sampleLibrary[cat][st.selectedSound])
                ? st.selectedSound
                : getDefaultSampleForSlot(slot);
        }

        fx.customPattern = Array.isArray(st.customPattern)
            ? st.customPattern.map(e => ({ ...e }))
            : null;
        fx.stagePatterns = cloneStagePatternsMap(st.stagePatterns);
        const validFeels = getDynamicFeelOptions(currentMasterGroove, slot, false);
        const stageCustom = getEffectiveCustomPatternForSlot(fx, activeChainStage);
        fx.feelKey = stageCustom ? "custom" : (validFeels[st.feelKey] ? st.feelKey : "main");
        fx.patternEventsMap = compileSlotGrooveEventsMap(currentMasterGroove, slot, fx.feelKey, stageCustom || fx.customPattern);

        const targetGain = fx.isMuted ? 0 : fx.storedVolume;
        const targetSend = fx.isMuted ? 0 : fx.storedSend;
        const targetRev = fx.isMuted ? 0 : fx.storedReverb;
        const actualFade = isLiveTransition ? MUTE_FADE_RHYTHM_SEC : rhythmFadeSec;
        const sendFade = (isLiveTransition && fx.isMuted) ? 0.08 : actualFade;

        smoothAudioParamFade(fx.trackOutput.gain, targetGain, actualFade);
        smoothAudioParamFade(fx.sendGain.gain, targetSend, sendFade);
        smoothAudioParamFade(fx.reverbSendGain.gain, targetRev, sendFade);

        updateTrackFilterAndLFO(
            fx,
            st.currentSliderPos || 0,
            st.currentLfoRateKey || "off",
            (st.currentLfoDepth || 0) * 100
        );

        if (fx.ui) {
            fx.ui.highlightStep(-1);
            fx.ui.setRestingBadge(false);
            fx.ui.refreshUI();
        }
    });

    // 4. Apply Breath Cue Strip
    if (breathCueTrack && scene.seq && scene.seq.Breath) {
        const st = scene.seq.Breath;
        const hasHolds = (sceneKey === 'BOX' || sceneKey === 'KUMBHAKA');
        const brDef = SOUND.master.breath;

        breathCueTrack.isMuted = !!st.isMuted;
        breathCueTrack.storedVolume = typeof st.storedVolume === 'number' ? st.storedVolume : brDef.level;
        breathCueTrack.storedSend = typeof st.storedSend === 'number' ? st.storedSend : ((hasHolds || isPranayama) ? brDef.echoBox : brDef.echo);
        breathCueTrack.storedReverb = typeof st.storedReverb === 'number' ? st.storedReverb : ((hasHolds || isPranayama) ? brDef.spaceBox : brDef.space);
        if (!breathCueTrack.breathSoundSelection) {
            breathCueTrack.breathSoundSelection = st.breathSoundSelection || brDef.defaultVoice || "synth_ujjayi";
        }
        breathCueTrack.inhaleTone = typeof st.inhaleTone === 'number' ? st.inhaleTone : brDef.inhaleTone;
        breathCueTrack.exhaleTone = typeof st.exhaleTone === 'number' ? st.exhaleTone : (hasHolds || isPranayama ? brDef.exhaleToneBox : brDef.exhaleTone);
        breathCueTrack.holdStillness = typeof st.holdStillness === 'number' ? st.holdStillness : (hasHolds ? brDef.holdStillnessBox : 0);

        smoothAudioParamFade(breathCueTrack.trackOutput.gain, breathCueTrack.isMuted ? 0 : breathCueTrack.storedVolume, rhythmFadeSec);
        smoothAudioParamFade(breathCueTrack.sendGain.gain, breathCueTrack.isMuted ? 0 : breathCueTrack.storedSend, rhythmFadeSec);
        smoothAudioParamFade(breathCueTrack.reverbSendGain.gain, breathCueTrack.isMuted ? 0 : breathCueTrack.storedReverb, rhythmFadeSec);

        updateTrackFilterAndLFO(
            breathCueTrack,
            st.currentSliderPos || 0,
            st.currentLfoRateKey || "off",
            (st.currentLfoDepth || 0) * 100
        );

        if (breathCueTrack.ui) breathCueTrack.ui.refreshUI();
    }

    // 5. Apply Binaural Stereo Synth Strip & Stage A Initial State if Flow Chain is active
    if (binauralTrack && scene.binaural) {
        const bSt = scene.binaural;
        const bDef = SOUND.binaural.defaults;
        binauralTrack.isMuted = !!bSt.isMuted;
        binauralTrack.storedVolume = typeof bSt.storedVolume === 'number' ? bSt.storedVolume : bDef.binauralVol;
        binauralTrack.storedReverb = typeof bSt.storedReverb === 'number' ? bSt.storedReverb : bDef.roomSend;
        binauralTrack.baseFreq = bSt.baseFreq || bDef.baseFreq;
        binauralTrack.beatHz = bSt.beatHz || bDef.beatHz;
        binauralTrack.warmth = typeof bSt.warmth === 'number' ? bSt.warmth : bDef.droneVol;
        binauralTrack.droneTone = typeof bSt.droneTone === 'number' ? bSt.droneTone : bDef.brightness;
        binauralTrack.droneResonance = typeof bSt.droneResonance === 'number' ? bSt.droneResonance : null;
        binauralTrack.droneChorus = typeof bSt.droneChorus === 'number' ? bSt.droneChorus : null;
        binauralTrack.droneSubMix = typeof bSt.droneSubMix === 'number' ? bSt.droneSubMix : null;
        binauralTrack.droneWaveKey = bSt.droneWaveKey || bDef.waveKey;
        if (Array.isArray(bSt.customHarmonics)) binauralTrack.customHarmonics = [...bSt.customHarmonics];
        if (typeof bSt.customDirt === 'number') binauralTrack.customDirt = bSt.customDirt;
        binauralTrack.swellRateKey = bSt.swellRateKey || bDef.swellRateKey;
        binauralTrack.swellDepth = typeof bSt.swellDepth === 'number' ? bSt.swellDepth : bDef.swellDepth;
        binauralTrack.textureRateKey = bSt.textureRateKey || bDef.textureRateKey;
        binauralTrack.textureDepth = typeof bSt.textureDepth === 'number' ? bSt.textureDepth : bDef.textureDepth;

        applyBinauralWaveShape(binauralTrack, isLiveTransition);

        if (flowChain.enabled) {
            applyFlowChainStage('A', isLiveTransition);
        } else {
            updateBinauralParameters(binauralTrack, isLiveTransition, null, false);
        }

        const binFade = isLiveTransition ? 1.5 : 0.05;
        const targetBinGate = (isEngineRunning && !binauralTrack.isMuted) ? 1.0 : 0;
        smoothAudioParamFade(binauralTrack.trackOutput.gain, targetBinGate, binFade);
        if (binauralTrack.sineTrackOutput) {
            smoothAudioParamFade(binauralTrack.sineTrackOutput.gain, targetBinGate, binFade);
        }
        syncBinauralSends(binauralTrack, binFade, false);

        if (binauralTrack.ui) binauralTrack.ui.refreshUI();
    }

    // 6. Apply Shared Nature / Ambient Stems
    applyAmbientMapToLiveEngine(scene.ambient, isLiveTransition);

    // 7. Apply Master Dub Echo & Master Space Size
    updateMasterDelayRate(scene.masterDelayDivision || "dotted1/8", false);
    updateMasterFeedback(typeof scene.masterDelayFeedback === 'number' ? scene.masterDelayFeedback : 35, false);
    updateMasterReverbSize(scene.masterReverbSize || "hall", false);

    syncPranayamaSanctuaryControlsUI();

    if (!isEngineRunning) {
        applyStoppedVisualPreview(currentVisualMode);
    }

    updateSceneButtonsUI();
    updateHarmonyBadgeUI();
    updateBreathQueuedBannerUI();

    if (window.LooperBridge && typeof window.LooperBridge._emitSceneApplied === 'function') {
        window.LooperBridge._emitSceneApplied(sceneKey);
    }
}

// Live Soundscape Auto-Cascade: Keeps Drone, Nature, Drum levels/grooves & Breath Synth voice
// continuous across all linked scenes (FV / NV / BOX / RELAX / NADI / KUMBHAKA) while preserving
// each practice's own Mute states and Breath mode!

let autoSaveTimer = null;

function cascadeLiveSoundscapeFromCurrent() {
    if (!projectScenes[activeScene]) return;
    const snapshot = captureCurrentMixSnapshot();
    projectScenes[activeScene] = snapshot;

    SCENE_KEYS.forEach(targetKey => {
        const targetScene = projectScenes[targetKey];
        if (!targetScene) return;

        targetScene.bpm = currentBPM;
        targetScene.masterGroove = currentMasterGroove;

        if (targetKey === activeScene) return;

        // 1. Keep Rhythm Levels, Sounds, Grooves & Master Echo/Space shared in session memory (preserving each practice's Drum Mutes!)
        cascadeRhythmMixToTargetScene(snapshot.seq, targetScene);
        targetScene.masterDelayDivision = snapshot.masterDelayDivision;
        targetScene.masterDelayFeedback = snapshot.masterDelayFeedback;
        targetScene.masterReverbSize = snapshot.masterReverbSize;

        // 2. Keep Breath Synth Voice & Level shared in session memory (preserving each practice's Breath Mute & Hold Ducking!)
        if (snapshot.seq && snapshot.seq.Breath && targetScene.seq && targetScene.seq.Breath) {
            const dstB = targetScene.seq.Breath;
            const srcB = snapshot.seq.Breath;
            dstB.storedVolume = srcB.storedVolume;
            dstB.storedSend = srcB.storedSend;
            dstB.storedReverb = srcB.storedReverb;
            dstB.breathSoundSelection = srcB.breathSoundSelection;
            dstB.inhaleTone = srcB.inhaleTone;
        }

        // 3. Keep Binaural/Drone Synth & Nature stem selection shared in session memory
        //    while preserving each practice's own Flow Chain, Binaural Mute, and per-scene Nature volume (FV 20% / NV 50% / RELAX 75%)!
        targetScene.ambient = cascadeAmbientSelectionPreservingLevels(snapshot.ambient, targetScene.ambient, targetKey);
        cascadeBinauralSettingsToTargetScene(snapshot.binaural, null, targetScene);
    });
}

function scheduleAutoSave() {
    // Session-only memory: do not auto-write to localStorage on every slider move.
    // Users explicitly click "Save" when they want to persist a custom mix across browser restarts.
}

window.selectScene = function (sceneKey) {
    if (!SCENE_KEYS.includes(sceneKey)) return;

    if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'SELECT_SCENE', sceneKey });
        return;
    }

    // Immediately cascade any live soundscape tweaks in session memory so the next practice shares the exact same soundscape
    cascadeLiveSoundscapeFromCurrent();

    if (!isEngineRunning) {
        hidePracticeEndPrompt();
        kumbhakaEngineState.stopAfterCurrentRoundTarget = null;
        nadiEngineState.stopAfterCurrentRoundTarget = null;
        stopAllBreathAndPranayamaEngines();
        applySceneState(sceneKey, false);
        setSceneStatus(`Loaded ${SCENE_DISPLAY_NAMES[sceneKey] || sceneKey} (${SCENE_DEFAULT_SUBTITLES[sceneKey] || ''}).`);
        if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
            window.broadcastHostFullState();
        }
        return;
    }

    // Clicking the currently active practice cancels any queued transition or prompt
    if (sceneKey === activeScene) {
        hidePracticeEndPrompt();
        if (queuedScene || kumbhakaEngineState.stopAfterCurrentRoundTarget || nadiEngineState.stopAfterCurrentRoundTarget) {
            queuedScene = null;
            kumbhakaEngineState.stopAfterCurrentRoundTarget = null;
            nadiEngineState.stopAfterCurrentRoundTarget = null;
            updateSceneButtonsUI();
            updateBreathQueuedBannerUI();
            setSceneStatus(`Cancelled transition. Staying on ${SCENE_DISPLAY_NAMES[activeScene] || activeScene}.`);
        } else {
            setSceneStatus(`${SCENE_DISPLAY_NAMES[activeScene] || activeScene} is currently active.`);
        }
        if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
            window.broadcastHostFullState();
        }
        return;
    }

    // Protect active Pranayama practices (Kumbhaka / Ida • Pingala) OR switching from Flow into Pranayama
    if (activeScene === 'KUMBHAKA' && kumbhakaEngineState.isRunning && kumbhakaEngineState.stage !== 'COMPLETE') {
        showPracticeEndPrompt(sceneKey);
        return;
    }
    if (activeScene === 'NADI' && nadiEngineState.isRunning) {
        showPracticeEndPrompt(sceneKey);
        return;
    }
    if (!isPranayamaScene(activeScene) && isPranayamaScene(sceneKey)) {
        showPracticeEndPrompt(sceneKey);
        return;
    }
    if (activeScene === 'KUMBHAKA' && kumbhakaEngineState.stage === 'COMPLETE') {
        // Kumbhaka already finished all rounds -> switch immediately
        executeImmediatePracticeSwitch(sceneKey);
        return;
    }

    // Flow-to-Flow transition (FV <-> NV <-> BOX <-> RELAX): queue seamlessly for next loop seam
    hidePracticeEndPrompt();
    queuedScene = sceneKey;
    updateSceneButtonsUI();
    updateBreathQueuedBannerUI();
    const curLabel = BREATH_MODE_NAMES[currentVisualMode] || currentVisualMode;
    setSceneStatus(`⏳ Next: ${SCENE_DISPLAY_NAMES[sceneKey] || sceneKey} (starts after current ${curLabel} cycle ends).`);
    if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
        window.broadcastHostFullState();
    }
};

window.saveCurrentScene = async function () {
    if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'SAVE_SCENE' });
        setSceneStatus(`💾 Saved ${SCENE_DISPLAY_NAMES[activeScene] || activeScene} on Laptop Host.`);
        return;
    }
    const snapshot = captureCurrentMixSnapshot();
    projectScenes[activeScene] = snapshot;

    SCENE_KEYS.forEach(k => {
        if (projectScenes[k]) {
            projectScenes[k].bpm = currentBPM;
            projectScenes[k].masterGroove = currentMasterGroove;
        }
    });
    DRUM_SLOTS.forEach(slot => {
        syncGlobalSoundAndFeelAcrossAllScenes(
            slot,
            snapshot.seq[slot].selectedSound,
            null
        );
    });
    if (snapshot.seq.Breath) {
        syncGlobalSoundAndFeelAcrossAllScenes('Breath', snapshot.seq.Breath.breathSoundSelection, null);
    }

    // LEFT-TO-RIGHT RHYTHM, ECHO & SPACE CASCADE (FV -> NV, BOX, RELAX, NADI, KUMBHAKA)
    const rhythmCascadedTo = [];
    if (activeScene === 'FV') {
        ['NV', 'BOX', 'RELAX', 'NADI', 'KUMBHAKA'].forEach(targetKey => {
            const targetScene = projectScenes[targetKey];
            if (!targetScene) return;
            if (!targetScene.rhythmCustomized) {
                cascadeRhythmMixToTargetScene(snapshot.seq, targetScene);
                targetScene.masterDelayDivision = snapshot.masterDelayDivision;
                targetScene.masterDelayFeedback = snapshot.masterDelayFeedback;
                targetScene.masterReverbSize = snapshot.masterReverbSize;
                targetScene.rhythmInheritedFrom = 'FV';
                rhythmCascadedTo.push(targetKey);
            }
        });
    } else if (activeScene === 'NV' || activeScene === 'BOX') {
        if (projectScenes.RELAX && !projectScenes.RELAX.rhythmCustomized) {
            cascadeRhythmMixToTargetScene(snapshot.seq, projectScenes.RELAX);
            projectScenes.RELAX.masterDelayDivision = snapshot.masterDelayDivision;
            projectScenes.RELAX.masterDelayFeedback = snapshot.masterDelayFeedback;
            projectScenes.RELAX.masterReverbSize = snapshot.masterReverbSize;
            projectScenes.RELAX.rhythmInheritedFrom = activeScene;
            rhythmCascadedTo.push('RELAX');
        }
    }

    // LEFT-TO-RIGHT BINAURAL & NATURE SELECTION CASCADE (preserving each scene's own Flow Chain & Nature volume)
    const harmonyCascadedTo = [];
    if (activeScene === 'FV') {
        ['NV', 'BOX', 'RELAX', 'NADI', 'KUMBHAKA'].forEach(targetKey => {
            const targetScene = projectScenes[targetKey];
            if (!targetScene) return;
            if (!targetScene.ambientCustomized) {
                targetScene.ambient = cascadeAmbientSelectionPreservingLevels(snapshot.ambient, targetScene.ambient, targetKey);
                cascadeBinauralSettingsToTargetScene(snapshot.binaural, null, targetScene);
                targetScene.ambientInheritedFrom = 'FV';
                harmonyCascadedTo.push(targetKey);
            }
        });
    } else if (activeScene === 'NV' || activeScene === 'BOX') {
        if (projectScenes.RELAX && !projectScenes.RELAX.ambientCustomized) {
            projectScenes.RELAX.ambient = cascadeAmbientSelectionPreservingLevels(snapshot.ambient, projectScenes.RELAX.ambient, 'RELAX');
            cascadeBinauralSettingsToTargetScene(snapshot.binaural, null, projectScenes.RELAX);
            projectScenes.RELAX.ambientInheritedFrom = activeScene;
            harmonyCascadedTo.push('RELAX');
        }
    }

    isSceneDirty = false;
    currentSessionAmbientTouched = false;
    updateSceneButtonsUI();
    updateHarmonyBadgeUI();

    try {
        localStorage.setItem(getLocalStorageKey(), JSON.stringify(projectScenes));
    } catch (err) {
        console.error("[Scenes] Failed saving to localStorage:", err);
    }

    const allCascaded = Array.from(new Set([...rhythmCascadedTo, ...harmonyCascadedTo]));
    const cascadeSuffix = allCascaded.length > 0
        ? ` (Cascaded to ${allCascaded.join(', ')})`
        : ' (Custom mix saved)';

    if (currentUser && currentUser.uid) {
        try {
            await db.collection('users').doc(currentUser.uid)
                .collection('looperScenes_v4_2').doc(UNIFIED_PROJECT_KEY)
                .set({
                    scenes: projectScenes,
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
            setSceneStatus(`Saved ${SCENE_DISPLAY_NAMES[activeScene] || activeScene}${cascadeSuffix}.`);
            if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
            return;
        } catch (err) {
            console.warn("[Scenes] Cloud save skipped, saved locally:", err);
        }
    }

    setSceneStatus(`Saved ${SCENE_DISPLAY_NAMES[activeScene] || activeScene}${cascadeSuffix}.`);
    if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
};

window.copyHarmoniesFromFV = function () {
    if (activeScene === 'FV' || !projectScenes.FV) return;
    if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'COPY_HARMONIES_FV' });
        return;
    }

    const fvAmbientCopy = cloneAmbientStateMap(projectScenes.FV.ambient);
    projectScenes[activeScene].ambient = fvAmbientCopy;
    if (projectScenes.FV.binaural) {
        cascadeBinauralSettingsToTargetScene(projectScenes.FV.binaural, projectScenes.FV.flowChain, projectScenes[activeScene]);
    }
    projectScenes[activeScene].ambientCustomized = false;
    projectScenes[activeScene].ambientInheritedFrom = 'FV';
    currentSessionAmbientTouched = false;

    applySceneState(activeScene, isEngineRunning);
    markSceneModified(false);
    updateHarmonyBadgeUI();
    setSceneStatus(`Copied FV binaural, 3-stage chain & nature settings into ${SCENE_DISPLAY_NAMES[activeScene] || activeScene}.`);
};

window.resetCurrentSceneToDefault = async function (skipConfirm = false) {
    if (!skipConfirm) {
        const confirmed = window.confirm(
            "Are you sure you want to restore Factory Settings?\n\nThis will reset all sliders to their factory sweet spot and clear any saved custom mix."
        );
        if (!confirmed) return;
    }

    if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'RESET_SCENE' });
        return;
    }

    if (autoSaveTimer) {
        clearTimeout(autoSaveTimer);
        autoSaveTimer = null;
    }

    if (!MASTER_GROOVES[currentMasterGroove]) {
        currentMasterGroove = "heartbeat_nod";
    }

    // 1. Wipe localStorage completely so Factory Settings from code are 100% restored
    try {
        localStorage.removeItem(getLocalStorageKey());
    } catch (e) { }

    // 2. Regenerate all practices fresh from the clean SOUND & MASTER_GROOVES factory presets
    SCENE_KEYS.forEach(k => {
        projectScenes[k] = generateDefaultScene(k);
    });

    window.updateMasterBPM(SOUND.master.defaultBPM || 66, false);

    const fresh = projectScenes[activeScene];

    DRUM_SLOTS.forEach(slot => {
        const fx = seqTracks[slot];
        const freshSlot = fresh.seq[slot];
        if (!fx || !freshSlot) return;

        fx.selectedSound = freshSlot.selectedSound;
        fx.feelKey = "main";
        fx.customPattern = null;
        fx.stagePatterns = {};
        syncGlobalSoundAndFeelAcrossAllScenes(slot, freshSlot.selectedSound, "main");

        fx.storedVolume = freshSlot.storedVolume;
        fx.storedSend = freshSlot.storedSend;
        fx.storedReverb = freshSlot.storedReverb;
        fx.currentSliderPos = freshSlot.currentSliderPos || 0;
        fx.currentLfoRateKey = freshSlot.currentLfoRateKey || "off";
        fx.currentLfoDepth = freshSlot.currentLfoDepth || 0;
        fx.chance = typeof freshSlot.chance === 'number' ? freshSlot.chance : 100;
    });

    if (breathCueTrack && fresh.seq && fresh.seq.Breath) {
        breathCueTrack.breathSoundSelection = fresh.seq.Breath.breathSoundSelection;
        syncGlobalSoundAndFeelAcrossAllScenes('Breath', fresh.seq.Breath.breathSoundSelection, null);
    }

    applySceneState(activeScene, isEngineRunning);

    if (currentUser && currentUser.uid) {
        try {
            await db.collection('users').doc(currentUser.uid)
                .collection('looperScenes_v4_2').doc(UNIFIED_PROJECT_KEY)
                .delete();
        } catch (e) { }
    }

    const grooveName = (MASTER_GROOVES[currentMasterGroove] && MASTER_GROOVES[currentMasterGroove].name) || currentMasterGroove;
    setSceneStatus(`↺ Restored "${grooveName}" & soundscape to pure Factory Settings.`);
    if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
        window.broadcastHostFullState();
    }
};

function markSceneModified(isAmbientEdit = false) {
    isSceneDirty = true;
    if (isAmbientEdit && activeScene !== 'FV') {
        currentSessionAmbientTouched = true;
    }
    if (window.remoteRole === 'controller' && masterTrimGain && audioContext) {
        masterTrimGain.gain.setValueAtTime(0, audioContext.currentTime);
    }
    cascadeLiveSoundscapeFromCurrent();
    scheduleAutoSave();
    updateSceneButtonsUI();
    updateHarmonyBadgeUI();
    if (!window.isApplyingRemoteState && typeof window.scheduleRemoteMixSync === 'function') {
        window.scheduleRemoteMixSync();
    }
}

function updateHarmonyBadgeUI() {
    const badge = document.getElementById('harmonySyncBadge');
    if (!badge) return;

    if (activeScene === 'FV') {
        badge.style.display = 'none';
        return;
    }

    badge.style.display = 'inline-block';
    const scene = projectScenes[activeScene];
    const isCustom = (scene && scene.ambientCustomized) || currentSessionAmbientTouched;

    if (isCustom) {
        badge.classList.add('custom');
        badge.textContent = 'Custom • Copy from FV';
    } else {
        badge.classList.remove('custom');
        const srcName = (scene && scene.ambientInheritedFrom) || 'FV';
        badge.textContent = `🔗 Linked to ${srcName}`;
    }
}

function setSceneStatus(msg) {
    const el = document.getElementById('sceneStatusText');
    if (el) el.textContent = msg;
}

function updateSceneButtonsUI() {
    const kumbhakaPendingTarget = kumbhakaEngineState && kumbhakaEngineState.stopAfterCurrentRoundTarget;
    const nadiPendingTarget = nadiEngineState && nadiEngineState.stopAfterCurrentRoundTarget;

    SCENE_KEYS.forEach(key => {
        const btn = document.getElementById(`sceneBtn_${key}`);
        const sub = document.getElementById(`sceneSub_${key}`);
        if (!btn || !sub) return;

        btn.classList.remove('active', 'queued');
        const defSub = SCENE_DEFAULT_SUBTITLES[key] || 'Ready';

        if (key === activeScene) {
            btn.classList.add('active');
            sub.textContent = isSceneDirty ? `${defSub} • Edited` : `${defSub} • Active`;
        } else if (key === queuedScene) {
            btn.classList.add('queued');
            sub.textContent = 'Next Loop';
        } else if (key === kumbhakaPendingTarget || key === nadiPendingTarget) {
            btn.classList.add('queued');
            sub.textContent = 'After Round';
        } else {
            sub.textContent = defSub;
        }
    });

    const saveBtn = document.getElementById('saveSceneButton');
    if (saveBtn) {
        const disp = SCENE_DISPLAY_NAMES[activeScene] || activeScene;
        saveBtn.textContent = isSceneDirty ? `Save Changes to ${disp} *` : `Save Mix to ${disp}`;
        saveBtn.classList.toggle('dirty', isSceneDirty);
    }
    if (typeof window.refreshLabSequencerToolbarUI === 'function') {
        window.refreshLabSequencerToolbarUI();
    }
}

// --- 9. UNIFIED ASSET INGESTION (DRUMS + BREATH + SHARED NATURE/AMBIENT) ---
async function decodeAudioFromRef(itemRef) {
    const ctx = ensureAudioContext();
    const downloadUrl = await itemRef.getDownloadURL();
    let response;
    try {
        response = await fetch(downloadUrl, { mode: 'cors' });
    } catch (firstErr) {
        // Retry bypassing any pre-CORS browser cache entry
        response = await fetch(downloadUrl, { mode: 'cors', cache: 'reload' });
    }
    if (!response.ok) throw new Error(`HTTP error ${response.status} loading ${itemRef.name}`);
    const arrayBuffer = await response.arrayBuffer();

    return new Promise((resolve, reject) => {
        ctx.decodeAudioData(
            arrayBuffer,
            (buffer) => resolve(buffer),
            (err) => reject(err)
        );
    });
}

// Balances Left/Right RMS energy on stereo nature stems (e.g., Fire) so no stem leans to one ear
function balanceStereoBufferChannels(buffer) {
    if (!buffer || buffer.numberOfChannels < 2) return buffer;
    const chL = buffer.getChannelData(0);
    const chR = buffer.getChannelData(1);
    const len = chL.length;
    if (len === 0) return buffer;

    let sumSqL = 0;
    let sumSqR = 0;
    const stride = Math.max(1, Math.floor(len / 50000));
    for (let i = 0; i < len; i += stride) {
        const sL = chL[i];
        const sR = chR[i];
        sumSqL += sL * sL;
        sumSqR += sR * sR;
    }
    const rmsL = Math.sqrt(sumSqL);
    const rmsR = Math.sqrt(sumSqR);
    if (rmsL > 0.0001 && rmsR > 0.0001) {
        const avgRms = 0.5 * (rmsL + rmsR);
        const gainL = Math.min(1.8, Math.max(0.55, avgRms / rmsL));
        const gainR = Math.min(1.8, Math.max(0.55, avgRms / rmsR));
        if (Math.abs(gainL - 1.0) > 0.02 || Math.abs(gainR - 1.0) > 0.02) {
            for (let i = 0; i < len; i++) {
                chL[i] *= gainL;
                chR[i] *= gainR;
            }
        }
    }
    return buffer;
}

// Loads all samples & nature soundscapes directly from Samples/{Kick,Perc,Ambient}
async function loadUnifiedEngine() {
    if (!shalaAccessGranted) return;
    try {
        setLoadingState(true, "Scanning Unified Samples & Nature Library...");

        if (isEngineRunning) {
            stopAllPlayback();
        }

        clearProjectTracks();
        activeProject = UNIFIED_PROJECT_KEY;
        updateTracklistDisplay();

        const storage = firebase.storage();
        const samplesRoot = storage.ref('Samples');

        // Scans ONLY the 3 flat folders directly under Samples/ (Breath is 100% programmatic synth)
        const drumFolders = [
            { ref: samplesRoot.child('Kick'), targetCat: 'Kick' },
            { ref: samplesRoot.child('Perc'), targetCat: 'Perc' }
        ];
        const ambientFolderRef = samplesRoot.child('Ambient');

        const discoveryJobs = drumFolders.map(async ({ ref, targetCat }) => {
            const res = await ref.listAll().catch(err => {
                console.warn(`[Storage] Failed to list ${ref.fullPath}:`, err);
                return { items: [] };
            });
            const valid = (res.items || []).filter(item =>
                SUPPORTED_EXTENSIONS.some(ext => item.name.toLowerCase().endsWith(ext))
            );
            return { targetCat, items: valid };
        });

        const ambientDiscoveryJob = ambientFolderRef.listAll()
            .then(res => (res.items || []).filter(item =>
                SUPPORTED_EXTENSIONS.some(ext => item.name.toLowerCase().endsWith(ext))
            ))
            .catch(err => {
                console.warn(`[Storage] Failed to list ${ambientFolderRef.fullPath}:`, err);
                return [];
            });

        const [discoveredDrums, discoveredAmbientItems] = await Promise.all([
            Promise.all(discoveryJobs),
            ambientDiscoveryJob
        ]);

        // Map Nature/Ambient files in Samples/Ambient by clean filename (e.g. Fire.wav -> "Fire")
        const natureItemMap = {};
        discoveredAmbientItems.forEach(item => {
            const cleanName = item.name.substring(0, item.name.lastIndexOf('.'));
            if (!natureItemMap[cleanName]) {
                natureItemMap[cleanName] = item;
            }
        });

        ambientTrackNames = Object.keys(natureItemMap).sort();

        // Initialize Sequencer, Breath, Binaural Synth & Nature DSP Graphs
        DRUM_SLOTS.forEach(slot => {
            seqTracks[slot] = createTrackFXGraph(slot, slot === 'Kick' ? 0.24 : 0.18, false);
        });
        breathCueTrack = createTrackFXGraph('Breath', SOUND.master.breath.level, false);
        binauralTrack = createBinauralSynthGraph();

        ambientTrackNames.forEach(trackName => {
            ambientFX[trackName] = createTrackFXGraph(trackName, SOUND.master.ambient.level, true);
            ambientStates[trackName] = { isPlaying: false, nextStartTime: 0, isFirstLoop: true, activeSources: [] };
        });

        let loadedCount = 0;
        const updateProgress = () => {
            loadedCount++;
            setLoadingState(true, `Loading Audio Assets (${loadedCount})...`);
        };

        // Decode Drum & Breath Samples
        sampleLibrary = { Kick: {}, Perc: {}, Breath: {} };
        const sampleDecodeJobs = [];
        const failedDrumSamples = [];

        discoveredDrums.forEach(({ targetCat, items }) => {
            items.sort((a, b) => a.name.localeCompare(b.name)).forEach(item => {
                const cleanName = item.name.substring(0, item.name.lastIndexOf('.'));
                sampleDecodeJobs.push(
                    decodeAudioFromRef(item)
                        .then(buf => {
                            sampleLibrary[targetCat][cleanName] = buf;
                        })
                        .catch(err => {
                            failedDrumSamples.push(`${targetCat}/${cleanName}`);
                            console.warn(`[Sample Skip] ${targetCat}/${cleanName}:`, err);
                        })
                        .finally(updateProgress)
                );
            });
        });

        await Promise.allSettled(sampleDecodeJobs);
        sampleLibraryLoaded = true;

        await loadScenesForUnifiedEngine();
        renderSequencerMixer();
        renderAmbientMixer();
        applySceneState('FV', false);

        // Decode Nature / Ambient Stems (and auto-balance L/R stereo RMS so Fire & nature stems sit dead-center)
        const failedAmbientTracks = [];
        const ambientJobs = ambientTrackNames.map(async trackName => {
            const item = natureItemMap[trackName];
            try {
                const decodedBuf = await decodeAudioFromRef(item);
                ambientBuffers[trackName] = balanceStereoBufferChannels(decodedBuf);
                if (isEngineRunning) {
                    syncAmbientTrackPlaybackState(trackName, 0.25);
                }
            } catch (err) {
                failedAmbientTracks.push(trackName);
                console.error(`Failed to load nature track "${trackName}":`, err);
            } finally {
                updateProgress();
            }
        });

        await Promise.allSettled(ambientJobs);
        assetsReady = true;
        const allFailed = [...failedDrumSamples, ...failedAmbientTracks];
        if (allFailed.length > 0) {
            setSceneStatus(`⚠️ Failed to load: ${allFailed.join(', ')} (check Storage CORS/network).`);
        } else {
            const kickCount = Object.keys(sampleLibrary.Kick || {}).length;
            const percCount = Object.keys(sampleLibrary.Perc || {}).length;
            const ambCount = Object.keys(ambientBuffers || {}).length;
            setSceneStatus(`Ready • Loaded ${kickCount} Kick, ${percCount} Perc, ${ambCount} Ambient.`);
        }

    } catch (err) {
        console.error("Fatal failure loading unified engine:", err);
    } finally {
        setLoadingState(false);
    }
}

// Legacy alias in case any HTML button still calls loadProject(...)
window.loadProject = function () {
    if (!shalaAccessGranted) return;
    return loadUnifiedEngine();
};

// --- 10. SAMPLE-ACCURATE 64-STEP (16TH-NOTE), 3-STAGE CHAIN & BREATH SCHEDULER ---
function stopAllBreathAndPranayamaEngines() {
    stopKumbhakaPranayamaEngine();
    stopNadiPranayamaEngine();
    clearVisualTimeouts();
    setNostrilIndicatorUI(null, null);
    setBreathSubGuidanceUI('', null);
    stopActiveBreathCues(0.08);
    if (holdDuckFilter && holdDuckGain) {
        scheduleHoldStillnessEnvelope(false, ensureAudioContext().currentTime);
    }
}

let sessionPlayStartTimeMs = null;
let sessionElapsedInterval = null;

function formatSessionDuration(totalSec) {
    const s = Math.max(0, Math.floor(totalSec || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

function getCurrentSessionElapsedSec() {
    if (!sessionPlayStartTimeMs) return 0;
    return Math.max(0, Math.floor((performance.now() - sessionPlayStartTimeMs) / 1000));
}

function renderPlayStopButtonLabel(isRunning) {
    const btn = document.getElementById('playStopButton');
    if (!btn) return;
    btn.classList.toggle('playing', !!isRunning);
    if (!isRunning) {
        btn.innerHTML = '<span>Play</span>';
        return;
    }
    const elapsedStr = formatSessionDuration(getCurrentSessionElapsedSec());
    btn.innerHTML = `<span>Stop</span><span class="sessionTimerPill">${elapsedStr}</span>`;
}

function startSessionElapsedTicker(initialElapsedSec = 0) {
    if (sessionElapsedInterval) {
        clearInterval(sessionElapsedInterval);
        sessionElapsedInterval = null;
    }
    sessionPlayStartTimeMs = performance.now() - (Math.max(0, initialElapsedSec) * 1000);
    renderPlayStopButtonLabel(true);
    sessionElapsedInterval = setInterval(() => {
        const isRunningNow = (window.remoteRole === 'controller') ? !!window.remoteHostIsPlaying : isEngineRunning;
        if (!isRunningNow) return;
        renderPlayStopButtonLabel(true);
    }, 1000);
}

function stopSessionElapsedTicker() {
    if (sessionElapsedInterval) {
        clearInterval(sessionElapsedInterval);
        sessionElapsedInterval = null;
    }
    sessionPlayStartTimeMs = null;
    renderPlayStopButtonLabel(false);
}

async function combinedTogglePlayStop() {
    if (window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'TOGGLE_PLAY' });
        return;
    }

    setIOSPlaybackAudioSession();
    const ctx = ensureAudioContext();
    if (ctx.state === "suspended" || ctx.state === "interrupted") {
        try { await ctx.resume(); } catch (e) { }
    }

    if (isEngineRunning) {
        stopAllPlayback();
        stopSessionElapsedTicker();
        stopIOSKeepAliveAudio();
        try { noSleep.disable(); } catch (e) { }
    } else {
        if (!assetsReady) return;

        try { noSleep.enable(); } catch (e) { }
        startIOSKeepAliveAudio();

        isEngineRunning = true;
        startSessionElapsedTicker(0);
        currentStepIndex = 0;
        currentLoopCounter = 0;
        loopsRemainingInCycle = 0;

        const firstDownbeat = ctx.currentTime + 0.05;
        nextStepTime = firstDownbeat;

        // If 3-Stage Flow Chain is enabled, lock to the first active stage on Play
        if (flowChain && flowChain.enabled) {
            const startStage = (flowChain.stages.A && flowChain.stages.A.feel !== 'skip')
                ? 'A'
                : getNextActiveChainStage('D');
            applyFlowChainStage(startStage, false, firstDownbeat);
        }

        startBinauralOscillators(firstDownbeat);
        triggerAmbientTracks(firstDownbeat);

        // If currently in a standalone Pranayama practice (Ida • Pingala or Kumbhaka), start its Seconds Engine directly!
        if (activeScene === 'NADI') {
            startNadiPranayamaEngine();
        } else if (activeScene === 'KUMBHAKA') {
            startKumbhakaPranayamaEngine();
        }

        schedulerTick();
        schedulerTimer = setInterval(schedulerTick, LOOKAHEAD_INTERVAL_MS);
    }

    if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
        window.broadcastHostFullState();
    }
}

function schedulerTick() {
    if (!isEngineRunning) return;
    const ctx = ensureAudioContext();
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        ctx.resume().catch(() => { });
    }

    // When the mobile screen is off/locked ('hidden'), iOS throttles JS timers to ~1s.
    // Expanding the lookahead window to 2.4s in background ensures zero audio dropouts while screen is off!
    const isBg = (typeof document !== 'undefined' && document.visibilityState === 'hidden');
    const effectiveScheduleAheadSec = isBg ? 2.4 : SCHEDULE_AHEAD_SEC;
    const effectiveAmbientLookaheadSec = isBg ? 4.5 : AMBIENT_LOOKAHEAD_SEC;

    // 0. Step Block-Rate Binaural & Track LFOs (Zero audio-rate BiquadFilter coefficient thrashing!)
    tickBinauralAndTrackLFOs(ctx.currentTime);

    // 1. Schedule 64-Step Rhythm Sequencer & Seam Events ONLY when in a Flow Scene (FV / NV / BOX / RELAX).
    //    During NADI or KUMBHAKA, the drum sequencer is paused while Sound Generators run independently!
    if (!isPranayamaScene(activeScene)) {
        while (nextStepTime < ctx.currentTime + effectiveScheduleAheadSec) {
            if (currentStepIndex === 0) {
                scheduleLoopSeam(nextStepTime);
            } else if (currentStepIndex === 32) {
                scheduleHalfLoopChainSeam(nextStepTime);
            }
            scheduleSequencerStep(currentStepIndex, currentLoopCounter, nextStepTime);

            nextStepTime += STEP_SEC;
            currentStepIndex++;
            if (currentStepIndex >= TOTAL_STEPS) {
                currentStepIndex = 0;
                currentLoopCounter++;
            }
        }
    } else {
        nextStepTime = ctx.currentTime + 0.05;
    }

    // 2. Schedule Equal-Power Seamless Nature/Ambient Crossfades (Only for unmuted, audible stems!)
    for (const name of ambientTrackNames) {
        const state = ambientStates[name];
        const fx = ambientFX[name];
        if (!state || !state.isPlaying || !ambientBuffers[name] || !fx || fx.isMuted || (fx.storedVolume ?? 0) <= 0.001) continue;

        while (state.nextStartTime < ctx.currentTime + effectiveAmbientLookaheadSec) {
            scheduleAmbientCrossfadeInstance(name, state.nextStartTime, state.isFirstLoop);
            state.isFirstLoop = false;
        }
    }
}

// Steps the Flow Chain by 0.5 loops (1x8 beats = 32 steps) so stages can be 0.5, 1, 1.5, 2, 2.5... loops long
function advanceFlowChainHalfStep(seamTime) {
    if (!flowChain || !flowChain.enabled) return null;
    chainLoopsElapsedInStage = Math.round((chainLoopsElapsedInStage + 0.5) * 10) / 10;
    const curStageObj = flowChain.stages[activeChainStage];
    const targetLoops = Math.max(0.5, parseFloat(curStageObj && curStageObj.loops) || 1);

    if (chainLoopsElapsedInStage >= targetLoops - 0.001) {
        const nextStageKey = getNextActiveChainStage(activeChainStage);
        if (nextStageKey !== activeChainStage) {
            applyFlowChainStage(nextStageKey, true, seamTime, true);
            return nextStageKey;
        } else {
            chainLoopsElapsedInStage = 0;
        }
    }
    return null;
}

function scheduleHalfLoopChainSeam(seamTime) {
    if (!flowChain || !flowChain.enabled) return;
    const ctx = ensureAudioContext();
    const delayUntilSeamMs = Math.max(0, (seamTime - ctx.currentTime) * 1000);

    const chainStageChangedTo = advanceFlowChainHalfStep(seamTime);

    if (chainStageChangedTo && window.LooperBridge && typeof window.LooperBridge._emitStageChange === 'function') {
        const stg = flowChain.stages[chainStageChangedTo] || {};
        window.LooperBridge._emitStageChange({
            stage: chainStageChangedTo,
            audioTime: seamTime,
            stepIndex: 32,
            halfLoop: true,
            scene: activeScene,
            freq: stg.freq,
            feel: stg.feel
        });
    }

    const halfSeamTimer = setTimeout(() => {
        if (!isEngineRunning || isPranayamaScene(activeScene)) return;
        if (chainStageChangedTo) {
            const stg = flowChain.stages[chainStageChangedTo];
            setSceneStatus(`Flow Chain → Stage ${chainStageChangedTo} (${stg.freq} Hz • ${CHAIN_FEEL_LABELS[stg.feel] || stg.feel})`);
        }
        if (binauralTrack && binauralTrack.ui) {
            binauralTrack.ui.refreshUI();
        }
        if (chainStageChangedTo && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
            window.broadcastHostFullState();
        }
    }, delayUntilSeamMs);

    uiStepTimers.push(halfSeamTimer);
}

function scheduleLoopSeam(seamTime) {
    const ctx = ensureAudioContext();
    const delayUntilSeamMs = Math.max(0, (seamTime - ctx.currentTime) * 1000);

    if (uiStepTimers.length > 256) {
        uiStepTimers = uiStepTimers.slice(-128);
    }

    // 1. Advance the current Breath Cycle loop counter FIRST so multi-loop cycles (32Box = 2, 64Box = 4)
    //    always finish their full Inhale/Hold/Exhale/Hold before any queued mode or scene takes effect!
    loopsRemainingInCycle--;
    const isBreathCycleFinished = (loopsRemainingInCycle <= 0);

    let sceneSwitched = false;
    let modeSwitched = false;

    if (isBreathCycleFinished) {
        if (queuedScene) {
            // Ensure any tweaks made while waiting for the breath cycle to finish carry into the new scene!
            cascadeLiveSoundscapeFromCurrent();
            isInsideSchedulerSeam = true;
            try {
                applySceneState(queuedScene, true);
            } finally {
                isInsideSchedulerSeam = false;
            }
            currentLoopCounter = 0;
            sceneSwitched = true;
        }

        if (queuedVisualMode) {
            currentVisualMode = queuedVisualMode;
            queuedVisualMode = null;
            currentLoopCounter = 0;
            modeSwitched = true;
            scheduleHoldStillnessEnvelope(false, seamTime);
        }
    }

    // 2. Flow Chain Advancement (A -> B -> C...) with 0.5-loop (1x8 beat) resolution & 3.5s Cloud Glide
    let chainStageChangedTo = null;
    if (!sceneSwitched && flowChain && flowChain.enabled) {
        if (currentLoopCounter > 0) {
            chainStageChangedTo = advanceFlowChainHalfStep(seamTime);
        }
    }

    if (chainStageChangedTo && window.LooperBridge && typeof window.LooperBridge._emitStageChange === 'function') {
        const stg = flowChain.stages[chainStageChangedTo] || {};
        window.LooperBridge._emitStageChange({
            stage: chainStageChangedTo,
            audioTime: seamTime,
            stepIndex: 0,
            halfLoop: false,
            scene: activeScene,
            freq: stg.freq,
            feel: stg.feel
        });
    }

    let shouldRestartVisualCycle = false;
    const activeConfig = PATTERN_REGISTRY[currentVisualMode] || PATTERN_REGISTRY['8Beats'];

    if (isBreathCycleFinished) {
        loopsRemainingInCycle = activeConfig.loops;
        shouldRestartVisualCycle = true;
    }

    syncAllLFOsToDownbeat(seamTime);

    if (window.LooperBridge && typeof window.LooperBridge._emitLoopSeam === 'function') {
        window.LooperBridge._emitLoopSeam({
            loopCount: currentLoopCounter,
            audioTime: seamTime,
            scene: activeScene,
            stage: activeChainStage
        });
    }

    const seamTimer = setTimeout(() => {
        if (!isEngineRunning || isPranayamaScene(activeScene)) return;

        if (sceneSwitched) {
            setSceneStatus(`Now playing ${SCENE_DISPLAY_NAMES[activeScene] || activeScene}.`);
        } else if (modeSwitched) {
            const modeLabel = BREATH_MODE_NAMES[currentVisualMode] || currentVisualMode;
            setSceneStatus(`Now breathing: ${modeLabel}.`);
        } else if (chainStageChangedTo) {
            const stg = flowChain.stages[chainStageChangedTo];
            setSceneStatus(`Flow Chain → Stage ${chainStageChangedTo} (${stg.freq} Hz • ${CHAIN_FEEL_LABELS[stg.feel] || stg.feel})`);
        }

        updateBreathQueuedBannerUI();

        if (binauralTrack && binauralTrack.ui) {
            binauralTrack.ui.refreshUI();
        }

        if (modeSwitched || sceneSwitched) {
            syncPranayamaSanctuaryControlsUI();
            if (breathCueTrack && breathCueTrack.ui) breathCueTrack.ui.refreshUI();
        }

        if (shouldRestartVisualCycle && activeConfig && typeof activeConfig.execute === 'function') {
            clearVisualTimeouts();
            activeConfig.execute();
        }

        if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
            window.broadcastHostFullState();
        }
    }, delayUntilSeamMs);

    uiStepTimers.push(seamTimer);
}

function hasStepParamLocks(ev) {
    if (!ev) return false;
    const v = typeof ev.velocity === 'number' ? ev.velocity : 1.0;
    const hasCustomVel = Math.abs(v - 1.0) > 0.01 && Math.abs(v - 0.55) > 0.01;
    return hasCustomVel
        || (typeof ev.pitch === 'number' && ev.pitch !== 0)
        || (typeof ev.tone === 'number' && ev.tone !== 0)
        || (typeof ev.echo === 'number')
        || (typeof ev.space === 'number');
}

// Plays a single drum step hit with optional per-step Parameter Locks (Velocity, Pitch, Filter Tone, Dub Echo Throw, Space Throw).
// Zero idle CPU: normal steps connect directly to fx.djFilter; locked steps spawn tiny one-shot nodes that self-disconnect in onended!
function triggerDrumStepHit(ctx, fx, buffer, ev, hitTime, isAudition = false) {
    if (!fx || !buffer) return;
    const t = Math.max(ctx.currentTime, hitTime || ctx.currentTime);
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    if (ev && typeof ev.pitch === 'number' && ev.pitch !== 0) {
        const clampedSemi = Math.max(-12, Math.min(12, ev.pitch));
        src.playbackRate.setValueAtTime(Math.pow(2, clampedSemi / 12), t);
    }

    const vel = typeof ev.velocity === 'number' ? ev.velocity : 1.0;
    const hasToneLock = typeof ev.tone === 'number' && ev.tone !== 0;
    const hasEchoLock = typeof ev.echo === 'number';
    const hasSpaceLock = typeof ev.space === 'number';

    // Fast path (Zero extra nodes when no parameter locks are set on this step)
    if (!hasToneLock && !hasEchoLock && !hasSpaceLock && !isAudition) {
        let velGain = null;
        if (vel !== 1.0) {
            velGain = ctx.createGain();
            velGain.gain.setValueAtTime(vel, t);
            src.connect(velGain);
            velGain.connect(fx.djFilter);
        } else {
            src.connect(fx.djFilter);
        }
        src.onended = () => {
            try {
                src.disconnect();
                if (velGain) velGain.disconnect();
            } catch (e) { }
        };
        src.start(t);
        return;
    }

    // Parameter-Locked Step Path (Self-cleaning one-shot nodes for this single hit)
    const cleanupNodes = [];
    let lastNode = src;

    if (vel !== 1.0) {
        const velGain = ctx.createGain();
        velGain.gain.setValueAtTime(vel, t);
        lastNode.connect(velGain);
        lastNode = velGain;
        cleanupNodes.push(velGain);
    }

    if (hasToneLock) {
        const stepFilter = ctx.createBiquadFilter();
        const P = Math.max(-100, Math.min(100, ev.tone));
        if (P <= 0) {
            stepFilter.type = "lowpass";
            const ratio = (P + 100) / 100;
            stepFilter.frequency.setValueAtTime(60 * Math.pow(20000 / 60, ratio), t);
        } else {
            stepFilter.type = "highpass";
            const ratio = P / 100;
            stepFilter.frequency.setValueAtTime(20 * Math.pow(4000 / 20, ratio), t);
        }
        stepFilter.Q.setValueAtTime(0.95, t);
        lastNode.connect(stepFilter);
        lastNode = stepFilter;
        cleanupNodes.push(stepFilter);
    }

    if (!hasEchoLock && !hasSpaceLock && !isAudition) {
        // Only Tone/Vel locked -> still use the track's main filter & sends
        lastNode.connect(fx.djFilter);
    } else {
        // Custom Echo or Space lock on this step -> route through a one-shot track-level tap so this hit has its own exact Echo/Space send!
        const dryGain = ctx.createGain();
        const baseVol = (fx.isMuted && isAudition) ? (fx.storedVolume || 0.5) : (fx.isMuted ? 0 : fx.storedVolume);
        dryGain.gain.setValueAtTime(baseVol, t);
        lastNode.connect(dryGain);
        cleanupNodes.push(dryGain);

        if (fx.isMuted && isAudition && masterTrimGain) {
            dryGain.connect(masterTrimGain);
        } else {
            dryGain.connect(fx.trackOutput ? fx.stereoPanner : masterTrimGain);
            // Since fx.stereoPanner feeds trackOutput + track sends, connect dryGain directly to holdDuckFilter (same bus as trackOutput)
            dryGain.disconnect();
            if (holdDuckFilter) dryGain.connect(holdDuckFilter);
        }

        const echoAmt = hasEchoLock ? ev.echo : (fx.storedSend || 0);
        if (echoAmt > 0.001 && masterDelayInputHPF) {
            const echoHitGain = ctx.createGain();
            echoHitGain.gain.setValueAtTime(echoAmt, t);
            lastNode.connect(echoHitGain);
            echoHitGain.connect(masterDelayInputHPF);
            cleanupNodes.push(echoHitGain);
        }

        const spaceAmt = hasSpaceLock ? ev.space : (fx.storedReverb || 0);
        if (spaceAmt > 0.001 && masterReverbInputHPF) {
            const spaceHitGain = ctx.createGain();
            spaceHitGain.gain.setValueAtTime(spaceAmt, t);
            lastNode.connect(spaceHitGain);
            spaceHitGain.connect(masterReverbInputHPF);
            cleanupNodes.push(spaceHitGain);
        }
    }

    src.onended = () => {
        try {
            src.disconnect();
            cleanupNodes.forEach(n => { try { n.disconnect(); } catch (e) { } });
        } catch (e) { }
    };
    src.start(t);
}

function scheduleSequencerStep(stepIndex, loopCounter, stepTime) {
    const ctx = ensureAudioContext();
    const delayMs = Math.max(0, (stepTime - ctx.currentTime) * 1000);
    const restingStates = {};

    // 1. Schedule 3 Drum Slots (Kick, Clack, Perc) with automatic node cleanup
    DRUM_SLOTS.forEach(slot => {
        const fx = seqTracks[slot];
        if (!fx || !fx.patternEventsMap || fx.isMuted) return;

        const stepEvents = fx.patternEventsMap[stepIndex];
        if (!stepEvents || stepEvents.length === 0) return;

        const cat = SLOT_SAMPLE_CATEGORY[slot];
        const buffer = sampleLibrary[cat] && sampleLibrary[cat][fx.selectedSound];
        if (!buffer) return;

        const chancePct = typeof fx.chance === 'number' ? fx.chance : 100;
        const shouldFire = chancePct >= 100 ? true : (Math.random() * 100 < chancePct);
        restingStates[slot] = !shouldFire && !fx.isMuted;

        if (shouldFire) {
            stepEvents.forEach(ev => {
                const hitTime = stepTime + (ev.offsetSec || 0);
                triggerDrumStepHit(ctx, fx, buffer, ev, hitTime, false);

                // Zero-CPU Kick -> Drone Sidechain Ducking:
                if (slot === 'Kick' && binauralTrack && !binauralTrack.isMuted && binauralTrack.waveMorphGain) {
                    const scParam = binauralTrack.waveMorphGain.gain;
                    const kickStrength = Math.min(1.0, (fx.storedVolume || 0.76) * (ev.velocity ?? 1.0));
                    const maxDuck = (SOUND.master.drums.Kick && SOUND.master.drums.Kick.droneSidechainDuck) ?? 0.45;
                    const duckFloor = Math.max(0.35, 1.0 - (kickStrength * maxDuck));

                    if (typeof scParam.cancelAndHoldAtTime === 'function') {
                        scParam.cancelAndHoldAtTime(hitTime);
                    } else {
                        scParam.cancelScheduledValues(hitTime);
                        scParam.setValueAtTime(1.0, hitTime);
                    }
                    scParam.setTargetAtTime(duckFloor, hitTime, 0.008);
                    scParam.setTargetAtTime(1.0, hitTime + 0.045, 0.065);
                }
            });
        }
    });

    // 2. Schedule Somatic Breath Phase & Hold Stillness Ducking (Beat-Synced Flow Modes: FV, NV, BOX)
    const phaseTransition = getBreathPhaseTransition(currentVisualMode, stepIndex, loopCounter);
    const isBoxMode = currentVisualMode.includes('Box');

    if (phaseTransition) {
        if (isBoxMode) {
            const boxHoldSec = BEAT_SEC * getBreathPhaseBeats(currentVisualMode);
            scheduleHoldStillnessEnvelope(phaseTransition === 'Hold', stepTime, boxHoldSec);
        } else {
            scheduleHoldStillnessEnvelope(false, stepTime);
        }

        if (phaseTransition === 'Exhale') {
            triggerShapedBreathSample('Exhale', stepTime);
        } else if (phaseTransition === 'Inhale' && isBoxMode) {
            triggerShapedBreathSample('Inhale', stepTime);
        }
    }

    // 2b. Master Clock Beat Hook (fires on every quarter-note beat: steps 0, 4, 8, ... 60)
    if (stepIndex % 4 === 0 && window.LooperBridge && typeof window.LooperBridge._emitBeat === 'function') {
        window.LooperBridge._emitBeat({
            beatIndex: Math.floor(stepIndex / 4),
            stepIndex: stepIndex,
            audioTime: stepTime,
            bpm: currentBPM,
            scene: activeScene,
            stage: activeChainStage
        });
    }

    // 3. Single Consolidated UI Timer per Step
    const stepUiTimer = setTimeout(() => {
        if (!isEngineRunning || isPranayamaScene(activeScene)) return;

        DRUM_SLOTS.forEach(slot => {
            const fx = seqTracks[slot];
            if (!fx || !fx.ui) return;
            if (window.isLabMode) {
                fx.ui.highlightStep(stepIndex);
            }
            if (slot in restingStates && fx.ui.setRestingBadge) {
                fx.ui.setRestingBadge(restingStates[slot]);
            }
        });

        if (phaseTransition && breathCueTrack && breathCueTrack.ui && breathCueTrack.ui.setPhaseBadge) {
            breathCueTrack.ui.setPhaseBadge(phaseTransition, isBoxMode);
        }
    }, delayMs);

    uiStepTimers.push(stepUiTimer);
}

function getBreathPhaseTransition(mode, stepIndex, loopCounter) {
    if (mode === 'Relax' || mode === 'Kumbhaka' || mode === 'Nadi') return null;

    if (mode === '8Beats') {
        if (stepIndex === 0 || stepIndex === 32) return 'Inhale';
        if (stepIndex === 16 || stepIndex === 48) return 'Exhale';
    } else if (mode === '16Beats') {
        if (stepIndex === 0) return 'Inhale';
        if (stepIndex === 32) return 'Exhale';
    } else if (mode === '32Beats') {
        const loopInCycle = loopCounter % 2;
        if (loopInCycle === 0 && stepIndex === 0) return 'Inhale';
        if (loopInCycle === 1 && stepIndex === 0) return 'Exhale';
    } else if (mode === '16Box') {
        if (stepIndex === 0) return 'Inhale';
        if (stepIndex === 16) return 'Hold';
        if (stepIndex === 32) return 'Exhale';
        if (stepIndex === 48) return 'Hold';
    } else if (mode === '32Box') {
        const loopInCycle = loopCounter % 2;
        if (loopInCycle === 0 && stepIndex === 0) return 'Inhale';
        if (loopInCycle === 0 && stepIndex === 32) return 'Hold';
        if (loopInCycle === 1 && stepIndex === 0) return 'Exhale';
        if (loopInCycle === 1 && stepIndex === 32) return 'Hold';
    } else if (mode === '64Box') {
        const loopInCycle = loopCounter % 4;
        if (loopInCycle === 0 && stepIndex === 0) return 'Inhale';
        if (loopInCycle === 1 && stepIndex === 0) return 'Hold';
        if (loopInCycle === 2 && stepIndex === 0) return 'Exhale';
        if (loopInCycle === 3 && stepIndex === 0) return 'Hold';
    }
    return null;
}

// --- 11. NATURE / AMBIENT EQUAL-POWER SEAMLESS CROSSFADER ENGINE (WITH MOBILE HIBERNATION) ---
function syncAmbientTrackPlaybackState(name, fadeSec = MUTE_FADE_AMBIENT_SEC, startTime = null) {
    const state = ambientStates[name];
    const fx = ambientFX[name];
    if (!state || !fx) return;

    const shouldPlay = isEngineRunning && !!ambientBuffers[name] && !fx.isMuted && ((fx.storedVolume ?? 0) > 0.001);

    if (shouldPlay) {
        if (state.hibernateTimer) {
            clearTimeout(state.hibernateTimer);
            state.hibernateTimer = null;
        }
        if (!state.isPlaying) {
            const ctx = ensureAudioContext();
            state.isPlaying = true;
            state.isFirstLoop = true;
            state.nextStartTime = startTime || (ctx.currentTime + 0.03);
            scheduleAmbientCrossfadeInstance(name, state.nextStartTime, true);
            state.isFirstLoop = false;
        }
    } else {
        state.isPlaying = false;
        if (state.hibernateTimer) {
            clearTimeout(state.hibernateTimer);
        }
        const waitMs = Math.max(80, Math.round((fadeSec || 0.2) * 1000) + 120);
        state.hibernateTimer = setTimeout(() => {
            state.hibernateTimer = null;
            if (!state.isPlaying && Array.isArray(state.activeSources) && state.activeSources.length > 0) {
                state.activeSources.forEach(src => {
                    try { src.stop(); } catch (e) { }
                    try { src.disconnect(); } catch (e) { }
                });
                state.activeSources = [];
            }
        }, waitMs);
    }
}

function triggerAmbientTracks(startTime) {
    const ctx = ensureAudioContext();
    const start = startTime || (ctx.currentTime + 0.05);

    for (const name of ambientTrackNames) {
        syncAmbientTrackPlaybackState(name, 0.1, start);
    }
}

function scheduleAmbientCrossfadeInstance(trackName, startTime, isInitial = false) {
    const ctx = ensureAudioContext();
    const buffer = ambientBuffers[trackName];
    const fx = ambientFX[trackName];
    const state = ambientStates[trackName];

    if (!buffer || !fx || !state || !state.isPlaying) return;

    const safeStart = Math.max(ctx.currentTime + 0.02, startTime);
    const duration = buffer.duration;
    const xfade = Math.min(4.5, Math.max(1.2, duration * 0.25));
    const nextStartTime = safeStart + duration - xfade;

    state.nextStartTime = nextStartTime;

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const voiceEnvelope = ctx.createGain();

    if (isInitial) {
        const initialFade = Math.min(1.2, xfade);
        voiceEnvelope.gain.setValueAtTime(0.0001, safeStart);
        voiceEnvelope.gain.setValueCurveAtTime(AMBIENT_FADE_IN_CURVE, safeStart, initialFade);
        voiceEnvelope.gain.setValueAtTime(1.0, safeStart + initialFade);
    } else {
        voiceEnvelope.gain.setValueAtTime(0.0001, safeStart);
        voiceEnvelope.gain.setValueCurveAtTime(AMBIENT_FADE_IN_CURVE, safeStart, xfade);
        voiceEnvelope.gain.setValueAtTime(1.0, safeStart + xfade);
    }

    const fadeOutStart = nextStartTime;
    const stopTime = safeStart + duration;

    voiceEnvelope.gain.setValueAtTime(1.0, fadeOutStart);
    voiceEnvelope.gain.setValueCurveAtTime(AMBIENT_FADE_OUT_CURVE, fadeOutStart, xfade);

    source.connect(voiceEnvelope);
    voiceEnvelope.connect(fx.djFilter);

    source.start(safeStart);
    source.stop(stopTime + 0.02);

    state.activeSources.push(source);

    source.onended = () => {
        const idx = state.activeSources.indexOf(source);
        if (idx !== -1) state.activeSources.splice(idx, 1);
        try {
            source.disconnect();
            voiceEnvelope.disconnect();
        } catch (e) { }
    };
}

function stopAllPlayback() {
    isEngineRunning = false;
    stopIOSKeepAliveAudio();
    if (schedulerTimer) {
        clearInterval(schedulerTimer);
        schedulerTimer = null;
    }
    uiStepTimers.forEach(t => clearTimeout(t));
    uiStepTimers = [];

    hidePracticeEndPrompt();
    kumbhakaEngineState.stopAfterCurrentRoundTarget = null;
    nadiEngineState.stopAfterCurrentRoundTarget = null;
    stopAllBreathAndPranayamaEngines();
    loopsRemainingInCycle = 0;
    chainLoopsElapsedInStage = 0;

    if (queuedScene) {
        queuedScene = null;
    }
    queuedVisualMode = null;
    updateSceneButtonsUI();
    updateBreathQueuedBannerUI();

    stopBinauralOscillators();

    DRUM_SLOTS.forEach(slot => {
        if (seqTracks[slot] && seqTracks[slot].ui) {
            seqTracks[slot].ui.setRestingBadge(false);
            seqTracks[slot].ui.highlightStep(-1);
        }
    });

    if (breathCueTrack && breathCueTrack.ui && breathCueTrack.ui.setPhaseBadge) {
        breathCueTrack.ui.setPhaseBadge(null, false);
    }

    if (binauralTrack && binauralTrack.ui) {
        binauralTrack.ui.refreshUI();
    }

    for (const name in ambientStates) {
        const state = ambientStates[name];
        if (state.hibernateTimer) {
            clearTimeout(state.hibernateTimer);
            state.hibernateTimer = null;
        }
        state.isPlaying = false;
        state.nextStartTime = 0;
        state.isFirstLoop = true;
        state.activeSources.forEach(src => {
            try { src.stop(); } catch (e) { }
            try { src.disconnect(); } catch (e) { }
        });
        state.activeSources = [];
    }

    const allFx = [...Object.values(seqTracks), ...Object.values(ambientFX)];
    if (breathCueTrack) allFx.push(breathCueTrack);
    allFx.forEach(fx => {
        if (fx.lfo) {
            try { fx.lfo.stop(); fx.lfo.disconnect(); } catch (e) { }
            fx.lfo = null;
        }
    });

    applyStoppedVisualPreview(currentVisualMode);
}

function clearProjectTracks() {
    stopAllPlayback();
    seqTracks = {};
    breathCueTrack = null;
    binauralTrack = null;
    ambientBuffers = {};
    ambientFX = {};
    ambientTrackNames = [];
    ambientStates = {};
    assetsReady = false;
}

// --- 12. SOMATIC VISUAL PACER ---
function clearVisualTimeouts() {
    visualTimeouts.forEach(id => clearTimeout(id));
    visualTimeouts = [];
}

function schedulePhase(delayMs, action) {
    const id = setTimeout(action, delayMs);
    visualTimeouts.push(id);
}

function setBreathBoxPhaseUI(box, phaseClass, labelText) {
    if (!box) return;
    box.classList.remove('phase-inhale', 'phase-hold', 'phase-exhale', 'relaxCircle');
    if (phaseClass) box.classList.add(phaseClass);

    const container = box.parentElement;
    if (container) {
        container.classList.remove('stage-inhale', 'stage-hold', 'stage-exhale', 'stage-relax');
        if (phaseClass === 'phase-inhale') container.classList.add('stage-inhale');
        else if (phaseClass === 'phase-hold') container.classList.add('stage-hold');
        else if (phaseClass === 'phase-exhale') container.classList.add('stage-exhale');
        else if (phaseClass === 'relaxCircle') container.classList.add('stage-relax');
    }

    const lbl = document.getElementById('breathPhaseLabel');
    if (lbl) lbl.textContent = labelText || '';

    window.lastBreathBoxState = {
        ...(window.lastBreathBoxState || {}),
        mode: 'static',
        phaseClass: phaseClass || null,
        labelText: labelText || ''
    };
    if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostBreathVisual === 'function') {
        window.broadcastHostBreathVisual();
    }
}

function setBreathSubGuidanceUI(subText, countdownSec = null) {
    const subEl = document.getElementById('breathSubLabel');
    if (subEl) {
        subEl.textContent = subText || '';
    }
    const cdEl = document.getElementById('breathCountdownBadge');
    if (cdEl) {
        const boxWrap = cdEl.parentElement;
        if (typeof countdownSec === 'number' && countdownSec > 0) {
            cdEl.textContent = `${Math.ceil(countdownSec)}`;
            cdEl.classList.add('visible');
            if (boxWrap) boxWrap.classList.add('has-countdown');
        } else {
            cdEl.textContent = '';
            cdEl.classList.remove('visible');
            if (boxWrap) boxWrap.classList.remove('has-countdown');
        }
    }
    window.lastBreathSubState = { subText: subText || '', countdownSec };
}

function applyStoppedVisualPreview(mode) {
    const box = document.getElementById('animatedBox');
    if (!box) return;
    box.style.transition = 'transform 0.45s ease-out, background 0.45s ease-out, border-color 0.45s ease-out, box-shadow 0.45s ease-out';

    setNostrilIndicatorUI(null, null);
    syncPranayamaSanctuaryControlsUI();

    if (mode === 'Relax') {
        setBreathBoxPhaseUI(box, 'relaxCircle', 'RELAX');
        setBreathSubGuidanceUI('Stillness', null);
        box.style.transform = 'scale(0.51)';
        window.lastBreathBoxState = { mode: 'static', phaseClass: 'relaxCircle', labelText: 'RELAX', targetScale: 0.51 };
    } else if (mode === 'Kumbhaka') {
        setBreathBoxPhaseUI(box, null, 'KUMBHAKA');
        setBreathSubGuidanceUI('Press Play to connect', null);
        box.style.transform = 'scale(0.276)';
        window.lastBreathBoxState = { mode: 'static', phaseClass: null, labelText: 'KUMBHAKA', targetScale: 0.276 };
        updateKumbhakaSettings(false);
    } else if (mode === 'Nadi') {
        setBreathBoxPhaseUI(box, null, 'IDA • PINGALA');
        setBreathSubGuidanceUI('Left In → Right Out → Right In → Left Out', null);
        box.style.transform = 'scale(0.276)';
        window.lastBreathBoxState = { mode: 'static', phaseClass: null, labelText: 'IDA • PINGALA', targetScale: 0.276 };
        updateNadiSettings(false);
    } else if (mode && mode.includes('Box')) {
        const beats = mode === '64Box' ? '16B' : (mode === '32Box' ? '8B' : '4B');
        setBreathBoxPhaseUI(box, null, 'BOX');
        setBreathSubGuidanceUI(`${beats} Box • In • Hold • Out • Hold`, null);
        box.style.transform = 'scale(0.276)';
        window.lastBreathBoxState = { mode: 'static', phaseClass: null, labelText: 'BOX', targetScale: 0.276 };
    } else {
        const flowSubtitle = activeScene === 'NV'
            ? 'Nullvinyasa • 8B In / 8B Out'
            : 'Fullvinyasa • 4B In / 4B Out';
        setBreathBoxPhaseUI(box, null, 'READY');
        setBreathSubGuidanceUI(flowSubtitle, null);
        box.style.transform = 'scale(0.276)';
        window.lastBreathBoxState = { mode: 'static', phaseClass: null, labelText: 'READY', targetScale: 0.276 };
    }
    if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostBreathVisual === 'function') {
        window.broadcastHostBreathVisual();
    }
}

function startBreathPhaseTransform(box, durationSec, targetScale, phaseClass, labelText) {
    if (!box) return;
    // Gentle sine-like curve with immediate initial velocity so even 14.5s (32Beats / 64Box) moves smoothly from frame 1
    const curve = durationSec > 10 ? 'cubic-bezier(0.16, 0.16, 0.24, 0.96)' : 'cubic-bezier(0.24, 0.18, 0.26, 0.95)';
    box.style.transition = `transform ${durationSec}s ${curve}, background 0.6s ease, border-color 0.6s ease, box-shadow 0.6s ease`;
    setBreathBoxPhaseUI(box, phaseClass, labelText);
    // Force style flush before setting target transform so GPU transition begins without hesitation
    void box.offsetWidth;
    box.style.transform = `scale(${targetScale})`;

    window.lastBreathBoxState = {
        mode: 'transform',
        durationSec: parseFloat(durationSec) || 4,
        targetScale,
        phaseClass: phaseClass || null,
        labelText: labelText || ''
    };
    if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostBreathVisual === 'function') {
        window.broadcastHostBreathVisual();
    }
}

function run8Beats() {
    const box = document.getElementById('animatedBox');
    if (!box) return;
    setBreathSubGuidanceUI('Fullvinyasa • 4B In / 4B Out', null);

    startBreathPhaseTransform(box, T4_SEC, 1.0, 'phase-inhale', 'INHALE');

    schedulePhase(T4_MS, () => {
        startBreathPhaseTransform(box, T4_SEC, 0.276, 'phase-exhale', 'EXHALE');
    });

    schedulePhase(T4_MS * 2, () => {
        startBreathPhaseTransform(box, T4_SEC, 1.0, 'phase-inhale', 'INHALE');
    });

    schedulePhase(T4_MS * 3, () => {
        startBreathPhaseTransform(box, T4_SEC, 0.276, 'phase-exhale', 'EXHALE');
    });
}

function run16Beats() {
    const box = document.getElementById('animatedBox');
    if (!box) return;
    setBreathSubGuidanceUI('Nullvinyasa • 8B In / 8B Out', null);

    startBreathPhaseTransform(box, T8_SEC, 1.0, 'phase-inhale', 'INHALE');

    schedulePhase(T8_MS, () => {
        startBreathPhaseTransform(box, T8_SEC, 0.276, 'phase-exhale', 'EXHALE');
    });
}

function run32Beats() {
    const box = document.getElementById('animatedBox');
    if (!box) return;

    startBreathPhaseTransform(box, T16_SEC, 1.0, 'phase-inhale', 'INHALE');

    schedulePhase(T16_MS, () => {
        startBreathPhaseTransform(box, T16_SEC, 0.276, 'phase-exhale', 'EXHALE');
    });
}

function run16BoxPattern() {
    const box = document.getElementById('animatedBox');
    if (!box) return;
    setBreathSubGuidanceUI('4B Box', null);

    startBreathPhaseTransform(box, T4_SEC, 1.0, 'phase-inhale', 'INHALE');

    schedulePhase(T4_MS, () => {
        setBreathBoxPhaseUI(box, 'phase-hold', 'HOLD');
    });

    schedulePhase(T4_MS * 2, () => {
        startBreathPhaseTransform(box, T4_SEC, 0.276, 'phase-exhale', 'EXHALE');
    });

    schedulePhase(T4_MS * 3, () => {
        setBreathBoxPhaseUI(box, 'phase-hold', 'HOLD');
    });
}

function run32BoxPattern() {
    const box = document.getElementById('animatedBox');
    if (!box) return;
    setBreathSubGuidanceUI('8B Box', null);

    startBreathPhaseTransform(box, T8_SEC, 1.0, 'phase-inhale', 'INHALE');

    schedulePhase(T8_MS, () => {
        setBreathBoxPhaseUI(box, 'phase-hold', 'HOLD');
    });

    schedulePhase(T8_MS * 2, () => {
        startBreathPhaseTransform(box, T8_SEC, 0.276, 'phase-exhale', 'EXHALE');
    });

    schedulePhase(T8_MS * 3, () => {
        setBreathBoxPhaseUI(box, 'phase-hold', 'HOLD');
    });
}

function run64BoxPattern() {
    const box = document.getElementById('animatedBox');
    if (!box) return;
    setBreathSubGuidanceUI('16B Box', null);

    startBreathPhaseTransform(box, T16_SEC, 1.0, 'phase-inhale', 'INHALE');

    schedulePhase(T16_MS, () => {
        setBreathBoxPhaseUI(box, 'phase-hold', 'HOLD');
    });

    schedulePhase(T16_MS * 2, () => {
        startBreathPhaseTransform(box, T16_SEC, 0.276, 'phase-exhale', 'EXHALE');
    });

    schedulePhase(T16_MS * 3, () => {
        setBreathBoxPhaseUI(box, 'phase-hold', 'HOLD');
    });
}

function runRelaxPattern() {
    const box = document.getElementById('animatedBox');
    if (!box) return;
    setNostrilIndicatorUI(null, null);
    setBreathSubGuidanceUI('Stillness', null);

    startBreathPhaseTransform(box, T8_SEC, 0.74, 'relaxCircle', 'RELAX');

    schedulePhase(T8_MS, () => {
        startBreathPhaseTransform(box, T8_SEC, 0.44, 'relaxCircle', 'RELAX');
    });
}

// --- STEP 2: SECONDS-BASED IDA • PINGALA (NADI SHODHANA 1:2 ALTERNATE NOSTRIL) ENGINE ---
// Standalone seconds-based engine (decoupled from the 64-step drum sequencer) with automatic Left <-> Right stereo motion!
const nadiEngineState = {
    isRunning: false,
    inhaleSec: 4,
    exhaleSec: 8,
    currentRound: 1,
    stepInRound: 0, // 0: Inhale Left, 1: Exhale Right, 2: Inhale Right, 3: Exhale Left
    phaseTimer: null,
    countdownInterval: null,
    phaseEndTimeMs: 0,
    stopAfterCurrentRoundTarget: null
};

window.updateNadiSettings = function (userTriggered = true) {
    const sel = document.getElementById('nadiInhaleSecSelect');
    const inhaleSec = sel ? (parseInt(sel.value, 10) || 4) : 4;
    const exhaleSec = inhaleSec * 2;

    nadiEngineState.inhaleSec = inhaleSec;
    nadiEngineState.exhaleSec = exhaleSec;

    const badge = document.getElementById('nadiStatusBadge');
    if (badge && !nadiEngineState.isRunning) {
        badge.textContent = `${inhaleSec}s / ${exhaleSec}s`;
    }
    if (userTriggered) {
        if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
            window.sendRemoteCommand({ action: 'UPDATE_NADI', inhaleSec });
        }
        setSceneStatus(`☯️ Ida • Pingala set to ${inhaleSec}s In / ${exhaleSec}s Out (1:2).`);
        if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
            window.broadcastHostFullState();
        }
    }
};

function stopNadiPranayamaEngine() {
    nadiEngineState.isRunning = false;
    if (nadiEngineState.phaseTimer) {
        clearTimeout(nadiEngineState.phaseTimer);
        nadiEngineState.phaseTimer = null;
    }
    if (nadiEngineState.countdownInterval) {
        clearInterval(nadiEngineState.countdownInterval);
        nadiEngineState.countdownInterval = null;
    }
}

function startNadiCountdownTicker(durationSec) {
    if (nadiEngineState.countdownInterval) {
        clearInterval(nadiEngineState.countdownInterval);
        nadiEngineState.countdownInterval = null;
    }
    nadiEngineState.phaseEndTimeMs = performance.now() + (durationSec * 1000);
    const cdEl = document.getElementById('breathCountdownBadge');
    if (cdEl) {
        cdEl.textContent = `${Math.ceil(durationSec)}`;
        cdEl.classList.add('visible');
        if (cdEl.parentElement) cdEl.parentElement.classList.add('has-countdown');
    }
    nadiEngineState.countdownInterval = setInterval(() => {
        if (!nadiEngineState.isRunning || !isEngineRunning) return;
        const remSec = Math.max(0, (nadiEngineState.phaseEndTimeMs - performance.now()) / 1000);
        if (cdEl) {
            cdEl.textContent = `${Math.max(1, Math.ceil(remSec))}`;
        }
    }, 250);
}

function executeNadiStep() {
    if (!isEngineRunning || activeScene !== 'NADI' || !nadiEngineState.isRunning) return;
    const box = document.getElementById('animatedBox');
    const ctx = ensureAudioContext();
    const now = ctx.currentTime;

    const inSec = nadiEngineState.inhaleSec;
    const outSec = nadiEngineState.exhaleSec;
    const rNum = nadiEngineState.currentRound;
    const step = nadiEngineState.stepInRound;

    const badge = document.getElementById('nadiStatusBadge');
    if (badge) {
        badge.textContent = `Round ${rNum}`;
    }

    scheduleHoldStillnessEnvelope(false, now);

    let phaseType = 'Inhale';
    let nostrilSide = -1;
    let dur = inSec;
    let targetScale = 1.0;
    let phaseCls = 'phase-inhale';
    let boxLabel = 'LEFT IN';
    let subText = `Round ${rNum} • Left In (${inSec}s)`;

    if (step === 0) {
        phaseType = 'Inhale';
        nostrilSide = -1;
        dur = inSec;
        targetScale = 1.0;
        phaseCls = 'phase-inhale';
        boxLabel = 'LEFT IN';
        subText = `Round ${rNum} • Left In (${inSec}s)`;
    } else if (step === 1) {
        phaseType = 'Exhale';
        nostrilSide = 1;
        dur = outSec;
        targetScale = 0.276;
        phaseCls = 'phase-exhale';
        boxLabel = 'RIGHT OUT';
        subText = `Round ${rNum} • Right Out (${outSec}s)`;
    } else if (step === 2) {
        phaseType = 'Inhale';
        nostrilSide = 1;
        dur = inSec;
        targetScale = 1.0;
        phaseCls = 'phase-inhale';
        boxLabel = 'RIGHT IN';
        subText = `Round ${rNum} • Right In (${inSec}s)`;
    } else {
        phaseType = 'Exhale';
        nostrilSide = -1;
        dur = outSec;
        targetScale = 0.276;
        phaseCls = 'phase-exhale';
        boxLabel = 'LEFT OUT';
        subText = `Round ${rNum} • Left Out (${outSec}s)`;
    }

    nadiAlternateSide = nostrilSide;
    // Schedule audio FIRST before DOM updates & layout reflow (void box.offsetWidth) so mobile audio never misses a beat!
    triggerShapedBreathSample(phaseType, ctx.currentTime + 0.03, false, dur, nostrilSide);
    setNostrilIndicatorUI(nostrilSide, phaseType);
    setBreathSubGuidanceUI(subText, dur);
    startNadiCountdownTicker(dur);
    startBreathPhaseTransform(box, dur, targetScale, phaseCls, boxLabel);

    if (breathCueTrack && breathCueTrack.ui && breathCueTrack.ui.setPhaseBadge) {
        breathCueTrack.ui.setPhaseBadge(phaseType, true);
    }

    nadiEngineState.phaseTimer = setTimeout(() => {
        if (!isEngineRunning || !nadiEngineState.isRunning || activeScene !== 'NADI') return;

        if (nadiEngineState.stepInRound === 3) {
            // Finished a complete Left+Right round (ended on Left Exhale)!
            if (nadiEngineState.stopAfterCurrentRoundTarget) {
                const targetScene = nadiEngineState.stopAfterCurrentRoundTarget;
                nadiEngineState.stopAfterCurrentRoundTarget = null;
                executeImmediatePracticeSwitch(targetScene);
                return;
            }
            nadiEngineState.stepInRound = 0;
            nadiEngineState.currentRound++;
        } else {
            nadiEngineState.stepInRound++;
        }
        executeNadiStep();
    }, dur * 1000);
}

function startNadiPranayamaEngine() {
    stopNadiPranayamaEngine();
    updateNadiSettings(false);
    nadiEngineState.isRunning = true;
    nadiEngineState.currentRound = 1;
    nadiEngineState.stepInRound = 0;
    nadiEngineState.stopAfterCurrentRoundTarget = null;
    executeNadiStep();
}

window.restartNadiRound1 = async function () {
    updateNadiSettings(false);
    if (activeScene !== 'NADI') {
        applySceneState('NADI', isEngineRunning);
    }
    if (!isEngineRunning) {
        await combinedTogglePlayStop();
        return;
    }
    startNadiPranayamaEngine();
    setSceneStatus(`☯️ Restarted Ida • Pingala from Round 1 (${nadiEngineState.inhaleSec}s In / ${nadiEngineState.exhaleSec}s Out).`);
};

// --- STEP 3: SECONDS-BASED KUMBHAKA PRANAYAMA ENGINE (RECHAKA • PURAKA • KUMBHAKA, 2:3 RATIO) ---
const kumbhakaEngineState = {
    isRunning: false,
    stage: 'CONNECT', // 'CONNECT' | 'ROUNDS' | 'COMPLETE'
    breathSec: 8,
    exhaleHoldSec: 10,
    inhaleHoldSec: 15,
    totalRounds: 3,
    currentRound: 1,
    connectPhase: 'Inhale',
    startRoundsOnNextInhale: false,
    stepsQueue: [],
    currentStepIdx: 0,
    phaseTimer: null,
    countdownInterval: null,
    phaseEndTimeMs: 0,
    stopAfterCurrentRoundTarget: null
};

window.updateKumbhakaSettings = function (userTriggered = true) {
    const bSel = document.getElementById('kumbhakaBreathSecSelect');
    const hSel = document.getElementById('kumbhakaHoldRatioSelect');
    const rSel = document.getElementById('kumbhakaRoundsSelect');

    const breathSec = bSel ? (parseInt(bSel.value, 10) || 8) : 8;
    const exhaleHoldSec = hSel ? (parseInt(hSel.value, 10) || 10) : 10;
    const inhaleHoldSec = Math.round(exhaleHoldSec * 1.5);
    const totalRounds = rSel ? (parseInt(rSel.value, 10) || 3) : 3;

    kumbhakaEngineState.breathSec = breathSec;
    kumbhakaEngineState.exhaleHoldSec = exhaleHoldSec;
    kumbhakaEngineState.inhaleHoldSec = inhaleHoldSec;
    kumbhakaEngineState.totalRounds = totalRounds;

    const hintEl = document.getElementById('kumbhakaSequenceHint');
    if (hintEl) {
        hintEl.innerHTML = `2× Breath (${breathSec}s) → 3× Empty Hold (<b>${exhaleHoldSec}s</b>) → 3× Full Hold (<b>${inhaleHoldSec}s</b>) → 5× Exhales × <b>${totalRounds} Rounds</b>`;
    }
    if (userTriggered) {
        if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
            window.sendRemoteCommand({ action: 'UPDATE_KUMBHAKA', breathSec, exhaleHoldSec, totalRounds });
        }
        setSceneStatus(`🕉️ Kumbhaka: ${breathSec}s Breath • ${exhaleHoldSec}s/${inhaleHoldSec}s Holds • ${totalRounds} Rounds.`);
        if (!window.isApplyingRemoteState && window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') {
            window.broadcastHostFullState();
        }
    }
};

function buildKumbhakaAllRoundsSteps(breathSec, exhaleHoldSec, inhaleHoldSec, totalRounds) {
    const steps = [];
    for (let r = 1; r <= totalRounds; r++) {
        const rTag = `Round ${r}/${totalRounds}`;
        // 1. 2x Prep Inhale / Exhale
        steps.push({
            roundNum: r, type: 'Inhale', dur: breathSec, scale: 1.0, cls: 'phase-inhale',
            label: 'INHALE 1/2', sub: `${rTag} • Prep 1/2`, badge: `${rTag} • Prep`
        });
        steps.push({
            roundNum: r, type: 'Exhale', dur: breathSec, scale: 0.276, cls: 'phase-exhale',
            label: 'EXHALE 1/2', sub: `${rTag} • Prep 1/2`, badge: `${rTag} • Prep`
        });
        steps.push({
            roundNum: r, type: 'Inhale', dur: breathSec, scale: 1.0, cls: 'phase-inhale',
            label: 'INHALE 2/2', sub: `${rTag} • Prep 2/2`, badge: `${rTag} • Prep`
        });
        steps.push({
            roundNum: r, type: 'Exhale', dur: breathSec, scale: 0.276, cls: 'phase-exhale',
            label: 'EXHALE', sub: `${rTag} • Empty for Hold 1/3`, badge: `${rTag} • Prep`
        });

        // 2. 3x Exhale Kumbhaka (Bahya Kumbhaka — Empty Lungs)
        for (let k = 1; k <= 3; k++) {
            steps.push({
                roundNum: r, type: 'Hold', dur: exhaleHoldSec, scale: 0.276, cls: 'phase-hold',
                label: `HOLD ${k}/3`, sub: `${rTag} • Empty Hold ${k}/3 (${exhaleHoldSec}s)`, badge: `${rTag} • Empty ${k}/3`
            });
            if (k < 3) {
                steps.push({
                    roundNum: r, type: 'Inhale', dur: breathSec, scale: 1.0, cls: 'phase-inhale',
                    label: 'INHALE', sub: `${rTag} • Between holds`, badge: `${rTag} • Empty ${k}/3`
                });
                steps.push({
                    roundNum: r, type: 'Exhale', dur: breathSec, scale: 0.276, cls: 'phase-exhale',
                    label: 'EXHALE', sub: `${rTag} • Empty for Hold ${k + 1}/3`, badge: `${rTag} • Empty ${k + 1}/3`
                });
            }
        }

        // 3. Direction Change -> 3x Inhale Kumbhaka (Antara Kumbhaka — Full Lungs, 1.5x Longer)
        steps.push({
            roundNum: r, type: 'Inhale', dur: breathSec, scale: 1.0, cls: 'phase-inhale',
            label: 'INHALE', sub: `${rTag} • Fill for Hold 1/3 (${inhaleHoldSec}s)`, badge: `${rTag} • Full 1/3`
        });

        for (let k = 1; k <= 3; k++) {
            steps.push({
                roundNum: r, type: 'Hold', dur: inhaleHoldSec, scale: 1.0, cls: 'phase-hold',
                label: `HOLD ${k}/3`, sub: `${rTag} • Full Hold ${k}/3 (${inhaleHoldSec}s)`, badge: `${rTag} • Full ${k}/3`
            });
            if (k < 3) {
                steps.push({
                    roundNum: r, type: 'Exhale', dur: breathSec, scale: 0.276, cls: 'phase-exhale',
                    label: 'EXHALE', sub: `${rTag} • Between holds`, badge: `${rTag} • Full ${k}/3`
                });
                steps.push({
                    roundNum: r, type: 'Inhale', dur: breathSec, scale: 1.0, cls: 'phase-inhale',
                    label: 'INHALE', sub: `${rTag} • Fill for Hold ${k + 1}/3`, badge: `${rTag} • Full ${k + 1}/3`
                });
            }
        }

        // 4. 5x Counted Recovery Breaths (Exhale "1" ... "5" — 5th Exhale marks the end of Round r!)
        for (let c = 1; c <= 5; c++) {
            const isLastExhaleOfRound = (c === 5);
            let subMsg = `${rTag} • Exhale ${c} of 5`;
            if (isLastExhaleOfRound) {
                subMsg = (r < totalRounds)
                    ? `Exhale 5/5 • Round ${r + 1} next`
                    : `Exhale 5/5 • Final release`;
            }
            steps.push({
                roundNum: r,
                isEndOfRound: isLastExhaleOfRound,
                type: 'Exhale', dur: breathSec, scale: 0.276, cls: 'phase-exhale',
                label: `EXHALE ${c}`, sub: subMsg, badge: `${rTag} • Exhale ${c}/5`
            });
            if (c < 5) {
                steps.push({
                    roundNum: r, type: 'Inhale', dur: breathSec, scale: 1.0, cls: 'phase-inhale',
                    label: 'INHALE', sub: `${rTag} • Recovery ${c}/5`, badge: `${rTag} • Exhale ${c}/5`
                });
            }
        }
    }
    return steps;
}

function stopKumbhakaPranayamaEngine() {
    kumbhakaEngineState.isRunning = false;
    kumbhakaEngineState.startRoundsOnNextInhale = false;
    if (kumbhakaEngineState.phaseTimer) {
        clearTimeout(kumbhakaEngineState.phaseTimer);
        kumbhakaEngineState.phaseTimer = null;
    }
    if (kumbhakaEngineState.countdownInterval) {
        clearInterval(kumbhakaEngineState.countdownInterval);
        kumbhakaEngineState.countdownInterval = null;
    }
}

function startKumbhakaCountdownTicker(durationSec) {
    if (kumbhakaEngineState.countdownInterval) {
        clearInterval(kumbhakaEngineState.countdownInterval);
        kumbhakaEngineState.countdownInterval = null;
    }
    kumbhakaEngineState.phaseEndTimeMs = performance.now() + (durationSec * 1000);
    const cdEl = document.getElementById('breathCountdownBadge');
    if (cdEl) {
        cdEl.textContent = `${Math.ceil(durationSec)}`;
        cdEl.classList.add('visible');
        if (cdEl.parentElement) cdEl.parentElement.classList.add('has-countdown');
    }
    kumbhakaEngineState.countdownInterval = setInterval(() => {
        if (!kumbhakaEngineState.isRunning || !isEngineRunning) return;
        const remSec = Math.max(0, (kumbhakaEngineState.phaseEndTimeMs - performance.now()) / 1000);
        if (cdEl) {
            cdEl.textContent = `${Math.max(1, Math.ceil(remSec))}`;
        }
    }, 250);
}

function updateKumbhakaControlsStatusUI(badgeText, btnText, isPulseConnect) {
    const badge = document.getElementById('kumbhakaStatusBadge');
    if (badge) badge.textContent = badgeText;
    const startBtn = document.getElementById('kumbhakaStartNowBtn');
    if (startBtn) {
        startBtn.textContent = btnText;
        startBtn.classList.toggle('connect-pulse', !!isPulseConnect);
    }
}

function executeKumbhakaStep(stepObj) {
    if (!isEngineRunning || activeScene !== 'KUMBHAKA') return;
    const box = document.getElementById('animatedBox');
    const ctx = ensureAudioContext();
    const now = ctx.currentTime;

    if (stepObj.roundNum) {
        kumbhakaEngineState.currentRound = stepObj.roundNum;
    }

    updateKumbhakaControlsStatusUI(stepObj.badge, '▶ Restart Round 1', false);
    setBreathSubGuidanceUI(stepObj.sub, stepObj.dur);
    startKumbhakaCountdownTicker(stepObj.dur);

    if (stepObj.type === 'Hold') {
        scheduleHoldStillnessEnvelope(true, ctx.currentTime, stepObj.dur);
        setBreathBoxPhaseUI(box, 'phase-hold', stepObj.label);
        if (breathCueTrack && breathCueTrack.ui && breathCueTrack.ui.setPhaseBadge) {
            breathCueTrack.ui.setPhaseBadge('Hold', true);
        }
    } else {
        scheduleHoldStillnessEnvelope(false, ctx.currentTime);
        // Schedule audio FIRST before DOM updates & layout reflow (void box.offsetWidth)
        triggerShapedBreathSample(stepObj.type, ctx.currentTime + 0.03, false, stepObj.dur, null);
        startBreathPhaseTransform(box, stepObj.dur, stepObj.scale, stepObj.cls, stepObj.label);
        if (breathCueTrack && breathCueTrack.ui && breathCueTrack.ui.setPhaseBadge) {
            breathCueTrack.ui.setPhaseBadge(stepObj.type, true);
        }
    }

    kumbhakaEngineState.phaseTimer = setTimeout(() => {
        if (!isEngineRunning || !kumbhakaEngineState.isRunning || activeScene !== 'KUMBHAKA') return;

        // First possible graceful exit point: right after the 5th recovery exhale of the current round!
        if (stepObj.isEndOfRound && kumbhakaEngineState.stopAfterCurrentRoundTarget) {
            const targetScene = kumbhakaEngineState.stopAfterCurrentRoundTarget;
            kumbhakaEngineState.stopAfterCurrentRoundTarget = null;
            executeImmediatePracticeSwitch(targetScene);
            return;
        }

        kumbhakaEngineState.currentStepIdx++;
        if (kumbhakaEngineState.currentStepIdx < kumbhakaEngineState.stepsQueue.length) {
            executeKumbhakaStep(kumbhakaEngineState.stepsQueue[kumbhakaEngineState.currentStepIdx]);
        } else {
            // Completed all rounds -> Release your breath, sit and meditate or lie down and relax!
            kumbhakaEngineState.stage = 'COMPLETE';
            if (kumbhakaEngineState.countdownInterval) {
                clearInterval(kumbhakaEngineState.countdownInterval);
                kumbhakaEngineState.countdownInterval = null;
            }
            scheduleHoldStillnessEnvelope(false, ensureAudioContext().currentTime);
            updateKumbhakaControlsStatusUI('Complete', '▶ Start Round 1', false);
            setBreathSubGuidanceUI('Release breath • Meditate or relax', null);
            startBreathPhaseTransform(box, 6.0, 0.54, 'relaxCircle', 'RELEASE');
            if (breathCueTrack && breathCueTrack.ui && breathCueTrack.ui.setPhaseBadge) {
                breathCueTrack.ui.setPhaseBadge(null, false);
            }
            setSceneStatus('🕉️ Kumbhaka complete — Release your breath, sit & meditate or lie down & relax.');
        }
    }, stepObj.dur * 1000);
}

function runKumbhakaConnectStep() {
    if (!isEngineRunning || !kumbhakaEngineState.isRunning || kumbhakaEngineState.stage !== 'CONNECT') return;

    // If the user clicked Start Round 1 during Connect, start smoothly on the NEXT Inhale!
    if (kumbhakaEngineState.startRoundsOnNextInhale && kumbhakaEngineState.connectPhase === 'Inhale') {
        kumbhakaEngineState.startRoundsOnNextInhale = false;
        kumbhakaEngineState.stage = 'ROUNDS';
        kumbhakaEngineState.currentRound = 1;
        kumbhakaEngineState.stepsQueue = buildKumbhakaAllRoundsSteps(
            kumbhakaEngineState.breathSec,
            kumbhakaEngineState.exhaleHoldSec,
            kumbhakaEngineState.inhaleHoldSec,
            kumbhakaEngineState.totalRounds
        );
        kumbhakaEngineState.currentStepIdx = 0;
        setSceneStatus(`🕉️ Kumbhaka Round 1 of ${kumbhakaEngineState.totalRounds} started.`);
        executeKumbhakaStep(kumbhakaEngineState.stepsQueue[0]);
        return;
    }

    const box = document.getElementById('animatedBox');
    const ctx = ensureAudioContext();
    const now = ctx.currentTime;
    const dur = kumbhakaEngineState.breathSec;
    const phase = kumbhakaEngineState.connectPhase;

    scheduleHoldStillnessEnvelope(false, now);
    if (kumbhakaEngineState.startRoundsOnNextInhale) {
        updateKumbhakaControlsStatusUI('Next Inhale → R1', '⏳ Starting on Next Inhale...', false);
        setBreathSubGuidanceUI('Round 1 starts on next Inhale', dur);
    } else {
        updateKumbhakaControlsStatusUI('Connect', '▶ Start Round 1 (Next Inhale)', true);
        setBreathSubGuidanceUI('Connect freely', dur);
    }
    startKumbhakaCountdownTicker(dur);

    if (phase === 'Inhale') {
        triggerShapedBreathSample('Inhale', ctx.currentTime + 0.03, false, dur, null);
        startBreathPhaseTransform(box, dur, 1.0, 'phase-inhale', 'INHALE');
        if (breathCueTrack && breathCueTrack.ui && breathCueTrack.ui.setPhaseBadge) {
            breathCueTrack.ui.setPhaseBadge('Inhale', true);
        }
        kumbhakaEngineState.connectPhase = 'Exhale';
    } else {
        triggerShapedBreathSample('Exhale', ctx.currentTime + 0.03, false, dur, null);
        startBreathPhaseTransform(box, dur, 0.276, 'phase-exhale', 'EXHALE');
        if (breathCueTrack && breathCueTrack.ui && breathCueTrack.ui.setPhaseBadge) {
            breathCueTrack.ui.setPhaseBadge('Exhale', true);
        }
        kumbhakaEngineState.connectPhase = 'Inhale';
    }

    kumbhakaEngineState.phaseTimer = setTimeout(() => {
        runKumbhakaConnectStep();
    }, dur * 1000);
}

function startKumbhakaPranayamaEngine() {
    stopKumbhakaPranayamaEngine();
    updateKumbhakaSettings(false);
    setNostrilIndicatorUI(null, null);
    kumbhakaEngineState.isRunning = true;
    kumbhakaEngineState.stage = 'CONNECT';
    kumbhakaEngineState.currentRound = 1;
    kumbhakaEngineState.connectPhase = 'Inhale';
    kumbhakaEngineState.startRoundsOnNextInhale = false;
    kumbhakaEngineState.stopAfterCurrentRoundTarget = null;
    runKumbhakaConnectStep();
}

window.triggerKumbhakaStartNow = async function () {
    if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'KUMBHAKA_START_NOW' });
        return;
    }
    updateKumbhakaSettings(false);
    if (activeScene !== 'KUMBHAKA') {
        applySceneState('KUMBHAKA', isEngineRunning);
    }

    // If already connecting with the breath, queue Round 1 to begin seamlessly on the NEXT Inhale!
    if (isEngineRunning && kumbhakaEngineState.isRunning && kumbhakaEngineState.stage === 'CONNECT') {
        kumbhakaEngineState.startRoundsOnNextInhale = true;
        updateKumbhakaControlsStatusUI('Next Inhale → R1', '⏳ Starting on Next Inhale...', false);
        const subEl = document.getElementById('breathSubLabel');
        if (subEl) subEl.textContent = 'Round 1 starts on next Inhale';
        setSceneStatus('🕉️ Round 1 queued — starts smoothly on your next Inhale.');
        if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
        return;
    }

    if (!isEngineRunning) {
        await combinedTogglePlayStop();
    }
    stopKumbhakaPranayamaEngine();
    clearVisualTimeouts();
    kumbhakaEngineState.isRunning = true;
    kumbhakaEngineState.stage = 'ROUNDS';
    kumbhakaEngineState.currentRound = 1;
    kumbhakaEngineState.startRoundsOnNextInhale = false;
    kumbhakaEngineState.stopAfterCurrentRoundTarget = null;
    kumbhakaEngineState.stepsQueue = buildKumbhakaAllRoundsSteps(
        kumbhakaEngineState.breathSec,
        kumbhakaEngineState.exhaleHoldSec,
        kumbhakaEngineState.inhaleHoldSec,
        kumbhakaEngineState.totalRounds
    );
    kumbhakaEngineState.currentStepIdx = 0;
    setSceneStatus(`🕉️ Kumbhaka Round 1 of ${kumbhakaEngineState.totalRounds} started.`);
    executeKumbhakaStep(kumbhakaEngineState.stepsQueue[0]);
    if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
};

window.resetKumbhakaToConnect = function () {
    if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
        window.sendRemoteCommand({ action: 'KUMBHAKA_RESET_CONNECT' });
        return;
    }
    if (!isEngineRunning || activeScene !== 'KUMBHAKA') {
        updateKumbhakaControlsStatusUI('Connect', '▶ Start Round 1 (Next Inhale)', true);
        return;
    }
    startKumbhakaPranayamaEngine();
    setSceneStatus('🕉️ Returned to free Connect breathing.');
    if (window.remoteRole === 'host' && typeof window.broadcastHostFullState === 'function') window.broadcastHostFullState();
};

const PATTERN_REGISTRY = {
    '8Beats': { loops: 1, execute: run8Beats },
    '16Beats': { loops: 1, execute: run16Beats },
    '32Beats': { loops: 2, execute: run32Beats },
    '16Box': { loops: 1, execute: run16BoxPattern },
    '32Box': { loops: 2, execute: run32BoxPattern },
    '64Box': { loops: 4, execute: run64BoxPattern },
    'Nadi': { loops: 1, execute: startNadiPranayamaEngine },
    'Kumbhaka': { loops: 1, execute: startKumbhakaPranayamaEngine },
    'Relax': { loops: 1, execute: runRelaxPattern }
};

// --- 13. PRO AUDIO RELATIVE DRAG SLIDER GENERATOR ---
function createRelativeSlider({ min, max, initialValue, isBipolar = false, onDoubleClick, onChange }) {
    let currentVal = initialValue;
    let startX = 0;
    let startVal = initialValue;

    const container = document.createElement('div');
    container.className = 'relSlider';

    const track = document.createElement('div');
    track.className = 'relSliderTrack';

    const fill = document.createElement('div');
    fill.className = 'relSliderFill';

    const thumb = document.createElement('div');
    thumb.className = 'relSliderThumb';

    track.appendChild(fill);

    if (isBipolar) {
        const notch = document.createElement('div');
        notch.className = 'relSliderNotch';
        track.appendChild(notch);
    }

    track.appendChild(thumb);
    container.appendChild(track);

    function updateVisuals(val) {
        const pct = Math.min(100, Math.max(0, ((val - min) / (max - min)) * 100));
        thumb.style.left = `${pct}%`;
        container.title = (max <= 1.5 && min >= 0)
            ? `${Number(val).toFixed(2)} (${Math.round(pct)}%)`
            : `${Math.round(val)}`;

        if (isBipolar) {
            if (pct >= 50) {
                fill.style.left = '50%';
                fill.style.width = `${pct - 50}%`;
            } else {
                fill.style.left = `${pct}%`;
                fill.style.width = `${50 - pct}%`;
            }
        } else {
            fill.style.left = '0%';
            fill.style.width = `${pct}%`;
        }
    }

    function onMove(clientX) {
        const deltaX = clientX - startX;
        const width = track.getBoundingClientRect().width || track.clientWidth || 200;
        const range = max - min;
        let targetVal = startVal + (deltaX / width) * range;

        if (isBipolar) {
            const snapThreshold = range * 0.07;
            if (Math.abs(targetVal) < snapThreshold) {
                targetVal = 0;
            }
        }

        currentVal = Math.min(max, Math.max(min, targetVal));
        updateVisuals(currentVal);
        if (onChange) onChange(currentVal);
    }

    let startY = 0;
    let touchGestureMode = null; // null | 'scroll' | 'slide'

    const handleTouchMove = (e) => {
        if (!e.touches || e.touches.length === 0) return;
        const curX = e.touches[0].clientX;
        const curY = e.touches[0].clientY;

        if (touchGestureMode === null) {
            const absX = Math.abs(curX - startX);
            const absY = Math.abs(curY - startY);
            if (absX < 6 && absY < 6) return;
            if (absY >= absX) {
                touchGestureMode = 'scroll';
                return;
            }
            touchGestureMode = 'slide';
            startX = curX;
            startVal = currentVal;
        }

        if (touchGestureMode === 'slide') {
            onMove(curX);
        }
    };

    const handleTouchEnd = () => {
        touchGestureMode = null;
        window.removeEventListener('touchmove', handleTouchMove);
        window.removeEventListener('touchend', handleTouchEnd);
        window.removeEventListener('touchcancel', handleTouchEnd);
    };

    container.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length > 0) {
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            startVal = currentVal;
            touchGestureMode = null;
            window.addEventListener('touchmove', handleTouchMove, { passive: true });
            window.addEventListener('touchend', handleTouchEnd, { passive: true });
            window.addEventListener('touchcancel', handleTouchEnd, { passive: true });
        }
    }, { passive: true });

    const handleMouseMove = (e) => {
        onMove(e.clientX);
    };

    const handleMouseUp = () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
    };

    container.addEventListener('mousedown', (e) => {
        e.preventDefault();
        startX = e.clientX;
        startVal = currentVal;
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
    });

    if (onDoubleClick) {
        container.addEventListener('dblclick', () => {
            onDoubleClick();
        });
    }

    updateVisuals(currentVal);

    return {
        element: container,
        setValue: (val) => {
            currentVal = Math.min(max, Math.max(min, val));
            updateVisuals(currentVal);
        },
        getValue: () => currentVal
    };
}

// --- 14. UI BUILDERS: 64-STEP SEQUENCER, 3-STAGE FLOW CHAIN & NATURE STRIPS ---
function buildSequencerOrAmbientRow(slotName, fxObj, mode = 'drum') {
    const isAmbient = (mode === 'ambient');
    const isDrum = (mode === 'drum');
    const isBreath = (mode === 'breath');

    const row = document.createElement('div');
    row.className = `trackControl track-${mode} sends-locked`;

    const topRow = document.createElement('div');
    topRow.className = 'trackTopRow';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'trackTitleWrap';

    const title = document.createElement('span');
    title.className = 'trackTitle';
    title.textContent = slotName.replace(/_/g, ' ');
    titleWrap.appendChild(title);

    if (SLOT_SUBTITLES[slotName] && !isAmbient) {
        const sub = document.createElement('span');
        sub.className = 'roleSubtitle';
        sub.textContent = `• ${SLOT_SUBTITLES[slotName]}`;
        titleWrap.appendChild(sub);
    } else if (isAmbient) {
        const sub = document.createElement('span');
        sub.className = 'roleSubtitle';
        sub.textContent = `• Nature / Atmosphere`;
        titleWrap.appendChild(sub);
    }

    const restBadge = document.createElement('span');
    restBadge.className = isBreath ? 'phaseBadge' : 'restBadge';
    restBadge.textContent = isBreath ? '' : 'Skip';
    titleWrap.appendChild(restBadge);

    const actionGroup = document.createElement('div');
    actionGroup.className = 'trackActionGroup';

    if (isDrum) {
        const auditionBtn = document.createElement('button');
        auditionBtn.className = 'auditionBtn';
        auditionBtn.textContent = '🔊';
        auditionBtn.title = 'Preview selected sample';
        auditionBtn.onclick = () => auditionTrackSample(slotName);
        actionGroup.appendChild(auditionBtn);
    } else if (isBreath) {
        const audInBtn = document.createElement('button');
        audInBtn.className = 'auditionBtn';
        audInBtn.textContent = '🔊 In';
        audInBtn.title = 'Preview shaped Inhale tone';
        audInBtn.onclick = () => auditionTrackSample('Breath', 'Inhale');

        const audOutBtn = document.createElement('button');
        audOutBtn.className = 'auditionBtn';
        audOutBtn.textContent = '🔊 Out';
        audOutBtn.title = 'Preview shaped Exhale tone';
        audOutBtn.onclick = () => auditionTrackSample('Breath', 'Exhale');

        actionGroup.appendChild(audInBtn);
        actionGroup.appendChild(audOutBtn);
    }

    const muteBtn = document.createElement('button');
    muteBtn.className = 'muteButtonClass';

    muteBtn.onclick = () => {
        fxObj.isMuted = !fxObj.isMuted;
        const fadeSec = isAmbient ? MUTE_FADE_AMBIENT_SEC : MUTE_FADE_RHYTHM_SEC;

        if (fxObj.isMuted) {
            smoothAudioParamFade(fxObj.trackOutput.gain, 0, fadeSec);
            smoothAudioParamFade(fxObj.sendGain.gain, 0, isDrum ? 0.08 : fadeSec);
            smoothAudioParamFade(fxObj.reverbSendGain.gain, 0, isDrum ? 0.08 : fadeSec);
        } else {
            smoothAudioParamFade(fxObj.trackOutput.gain, fxObj.storedVolume, fadeSec);
            smoothAudioParamFade(fxObj.sendGain.gain, fxObj.storedSend, fadeSec);
            smoothAudioParamFade(fxObj.reverbSendGain.gain, fxObj.storedReverb, fadeSec);
        }
        if (isAmbient) {
            syncAmbientTrackPlaybackState(slotName, fadeSec);
        }

        refreshStripUI();
        markSceneModified(isAmbient);
    };

    const editSendsBtn = document.createElement('button');
    editSendsBtn.type = 'button';
    editSendsBtn.className = 'editSendsBtn';
    editSendsBtn.textContent = 'Sends ▾';
    editSendsBtn.title = 'Show or hide Echo & Space send sliders';
    editSendsBtn.onclick = () => {
        const isUnlocked = row.classList.toggle('sends-unlocked');
        row.classList.toggle('sends-locked', !isUnlocked);
        editSendsBtn.classList.toggle('active', isUnlocked);
        editSendsBtn.textContent = isUnlocked ? 'Sends ▴' : 'Sends ▾';
    };

    const fxBtn = document.createElement('button');
    fxBtn.className = 'fxToggleButton trackFxToggle';
    fxBtn.textContent = 'FX ▾';
    fxBtn.onclick = () => {
        drawer.classList.toggle('open');
        fxBtn.textContent = drawer.classList.contains('open') ? 'FX ▴' : 'FX ▾';
    };

    actionGroup.appendChild(muteBtn);
    actionGroup.appendChild(editSendsBtn);
    actionGroup.appendChild(fxBtn);
    topRow.appendChild(titleWrap);
    topRow.appendChild(actionGroup);
    row.appendChild(topRow);

    let soundSelect = null;
    let feelSelect = null;
    let breathSampleSelect = null;
    let ledDots = [];
    let isStepLockMode = false;
    let selectedLockStepIdx = null;
    let openStepLockInspector = null;

    function switchTrackToCustomFeel() {
        if (fxObj.feelKey === "main" || fxObj.feelKey === "simple") {
            fxObj.editedFromFeel = fxObj.feelKey;
        }
        const extracted = extractPatternArrayFromMap(fxObj.patternEventsMap);
        fxObj.customPattern = extracted;
        if (!fxObj.stagePatterns) fxObj.stagePatterns = {};
        fxObj.stagePatterns[activeChainStage] = extracted.map(e => ({ ...e }));
        fxObj.feelKey = "custom";
        if (feelSelect) {
            const customOpt = feelSelect.querySelector('option[value="custom"]');
            if (customOpt) {
                customOpt.textContent = `Stage ${activeChainStage} (Edited)`;
            }
            feelSelect.value = "custom";
        }
        refreshLedPattern();
        if (typeof window.refreshLabSequencerToolbarUI === 'function') {
            window.refreshLabSequencerToolbarUI();
        }
        markSceneModified(false);
    }

    function handleStepPadClick(stepIdx, event = null) {
        if (!fxObj.patternEventsMap) fxObj.patternEventsMap = {};

        // Shift+Click (Desktop) or Step Lock Mode ON (Mobile/Desktop) opens the per-step Parameter Lock Inspector!
        if ((event && event.shiftKey) || isStepLockMode) {
            if (openStepLockInspector) {
                openStepLockInspector(stepIdx);
            }
            return;
        }

        const currentEvs = fxObj.patternEventsMap[stepIdx];

        if (!currentEvs || currentEvs.length === 0) {
            fxObj.patternEventsMap[stepIdx] = [{ offsetSec: 0, velocity: 1.0, fraction: 0, tone: null, echo: null, space: null }];
        } else {
            const curEv = currentEvs[0];
            const curVel = curEv.velocity ?? 1.0;
            if (curVel >= 0.75) {
                fxObj.patternEventsMap[stepIdx] = [{ ...curEv, offsetSec: 0, velocity: 0.55, fraction: 0 }];
            } else {
                delete fxObj.patternEventsMap[stepIdx];
                if (selectedLockStepIdx === stepIdx && openStepLockInspector) {
                    openStepLockInspector(null);
                }
            }
        }

        switchTrackToCustomFeel();
    }

    function copyBar1ToAllBars() {
        if (!fxObj.patternEventsMap) return;
        for (let bar = 1; bar < 4; bar++) {
            for (let s = 0; s < 16; s++) {
                const srcEvs = fxObj.patternEventsMap[s];
                const targetIdx = (bar * 16) + s;
                if (srcEvs && srcEvs.length > 0) {
                    fxObj.patternEventsMap[targetIdx] = srcEvs.map(e => ({ ...e }));
                } else {
                    delete fxObj.patternEventsMap[targetIdx];
                }
            }
        }
        const extracted = extractPatternArrayFromMap(fxObj.patternEventsMap);
        fxObj.customPattern = extracted;
        if (!fxObj.stagePatterns) fxObj.stagePatterns = {};
        fxObj.stagePatterns[activeChainStage] = extracted.map(e => ({ ...e }));
        fxObj.feelKey = "custom";
        if (feelSelect) feelSelect.value = "custom";

        refreshLedPattern();
        if (typeof window.refreshLabSequencerToolbarUI === 'function') {
            window.refreshLabSequencerToolbarUI();
        }
        markSceneModified(false);
        setSceneStatus(`Copied ${slotName} Bar 1 pattern across Bars 2–4 (Stage ${activeChainStage}).`);
    }

    if (isDrum) {
        const controlBar = document.createElement('div');
        controlBar.className = 'seqControlBar';

        const cat = SLOT_SAMPLE_CATEGORY[slotName];
        const soundGroup = document.createElement('div');
        soundGroup.className = 'seqSelectorGroup';
        const soundLbl = document.createElement('label');
        soundLbl.textContent = `${slotName} Sound (${cat} Pool)`;
        soundLbl.title = 'Tap label (or double-click dropdown) to reset to current pattern preset sample';
        soundLbl.style.cursor = 'pointer';
        soundSelect = document.createElement('select');

        const availSounds = Object.keys(sampleLibrary[cat] || {});
        if (availSounds.length === 0) {
            soundSelect.innerHTML = `<option value="">(Add files to Samples/${cat})</option>`;
        } else {
            availSounds.forEach(sName => {
                const opt = document.createElement('option');
                opt.value = sName;
                opt.textContent = sName.replace(/_/g, ' ');
                soundSelect.appendChild(opt);
            });
        }

        const resetSoundToPatternPreset = () => {
            fxObj.manualSoundOverride = false;
            const varDef = resolveSlotVariationDef(currentMasterGroove, slotName, fxObj.feelKey || "main");
            const targetSound = varDef.defaultSound || varDef.sound || getDefaultSampleForSlot(slotName);
            if (targetSound && sampleLibrary[cat] && sampleLibrary[cat][targetSound]) {
                fxObj.selectedSound = targetSound;
                soundSelect.value = targetSound;
                syncGlobalSoundAndFeelAcrossAllScenes(slotName, fxObj.selectedSound, null);
                if (!isEngineRunning) auditionTrackSample(slotName);
                markSceneModified(false);
            }
        };

        soundLbl.onclick = resetSoundToPatternPreset;
        soundSelect.ondblclick = resetSoundToPatternPreset;

        soundSelect.onchange = () => {
            fxObj.manualSoundOverride = true;
            fxObj.selectedSound = soundSelect.value;
            syncGlobalSoundAndFeelAcrossAllScenes(slotName, fxObj.selectedSound, null);
            if (!isEngineRunning) auditionTrackSample(slotName);
            markSceneModified(false);
        };

        soundGroup.appendChild(soundLbl);
        soundGroup.appendChild(soundSelect);

        const feelGroup = document.createElement('div');
        feelGroup.className = 'seqSelectorGroup';
        const feelLbl = document.createElement('label');
        feelLbl.textContent = 'Groove Feel';
        feelSelect = document.createElement('select');

        Object.keys(FEEL_LABELS).forEach(fKey => {
            const opt = document.createElement('option');
            opt.value = fKey;
            opt.textContent = FEEL_LABELS[fKey];
            feelSelect.appendChild(opt);
        });

        feelSelect.onchange = () => {
            const newFeel = feelSelect.value;
            if (newFeel === "main" || newFeel === "simple") {
                fxObj.editedFromFeel = newFeel;
            }
            if (newFeel === "custom") {
                if (!fxObj.customPattern || fxObj.customPattern.length === 0) {
                    fxObj.customPattern = extractPatternArrayFromMap(fxObj.patternEventsMap);
                }
                if (!fxObj.stagePatterns) fxObj.stagePatterns = {};
                fxObj.stagePatterns[activeChainStage] = fxObj.customPattern.map(e => ({ ...e }));
            } else if (fxObj.stagePatterns && fxObj.stagePatterns[activeChainStage]) {
                // Selecting a preset feel clears the custom step override on this stage
                delete fxObj.stagePatterns[activeChainStage];
            }
            fxObj.manualSoundOverride = false;
            fxObj.feelKey = newFeel;
            applySlotVariationMixOverrides(currentMasterGroove, slotName, fxObj.feelKey);
            const effCustom = getEffectiveCustomPatternForSlot(fxObj, activeChainStage);
            fxObj.patternEventsMap = compileSlotGrooveEventsMap(currentMasterGroove, slotName, fxObj.feelKey, effCustom);
            syncGlobalSoundAndFeelAcrossAllScenes(slotName, fxObj.selectedSound, fxObj.feelKey);
            refreshStripUI();
            if (typeof window.refreshLabSequencerToolbarUI === 'function') {
                window.refreshLabSequencerToolbarUI();
            }
            markSceneModified(false);
        };

        feelGroup.appendChild(feelLbl);
        feelGroup.appendChild(feelSelect);

        controlBar.appendChild(soundGroup);
        controlBar.appendChild(feelGroup);
        row.appendChild(controlBar);

        const ledGrid = document.createElement('div');
        ledGrid.className = 'stepLedPreview';
        for (let i = 0; i < TOTAL_STEPS; i++) {
            const dot = document.createElement('div');
            const isQuarterBeat = (i % 4 === 0);
            const isBeatEnd = (i % 4 === 3) && (i % 16 !== 15);
            dot.className = 'stepLedDot'
                + (isQuarterBeat ? ' downbeat' : '')
                + (isBeatEnd ? ' beat-end' : '');

            let longPressTimer = null;
            let longPressTriggered = false;

            dot.addEventListener('touchstart', () => {
                longPressTriggered = false;
                longPressTimer = setTimeout(() => {
                    longPressTriggered = true;
                    if (openStepLockInspector) openStepLockInspector(i);
                }, 380);
            }, { passive: true });

            const clearLongPress = () => {
                if (longPressTimer) {
                    clearTimeout(longPressTimer);
                    longPressTimer = null;
                }
            };
            dot.addEventListener('touchend', clearLongPress, { passive: true });
            dot.addEventListener('touchmove', clearLongPress, { passive: true });
            dot.addEventListener('touchcancel', clearLongPress, { passive: true });

            dot.onclick = (e) => {
                if (longPressTriggered) {
                    longPressTriggered = false;
                    return;
                }
                handleStepPadClick(i, e);
            };
            dot.oncontextmenu = (e) => {
                e.preventDefault();
                if (openStepLockInspector) openStepLockInspector(i);
            };

            ledDots.push(dot);
            ledGrid.appendChild(dot);
        }
        row.appendChild(ledGrid);

        const hintRow = document.createElement('div');
        hintRow.className = 'gridHintRow';
        const hintText = document.createElement('span');
        hintText.textContent = 'Tap: On/Soft/Off • Shift/Hold: Lock FX';

        const rightHintActions = document.createElement('div');
        rightHintActions.style.display = 'flex';
        rightHintActions.style.alignItems = 'center';
        rightHintActions.style.gap = '8px';

        // Mobile & Desktop Toggle Pill for Step Parameter Lock Mode
        const stepLockModeBtn = document.createElement('button');
        stepLockModeBtn.type = 'button';
        stepLockModeBtn.style.cssText = 'font-size:9.5px;font-weight:700;padding:2px 7px;border-radius:4px;border:1px solid #c8bfe0;background:#f5f2fc;color:#4a3d6b;cursor:pointer;';
        stepLockModeBtn.textContent = '🔒 Step FX: OFF';
        stepLockModeBtn.title = 'Turn ON to tap any step on mobile/desktop and lock its Volume, Filter, Echo & Space';

        const updateStepLockModeBtnUI = () => {
            stepLockModeBtn.textContent = isStepLockMode ? '🔒 Step FX: ON' : '🔒 Step FX: OFF';
            stepLockModeBtn.style.background = isStepLockMode ? '#5b3ea8' : '#f5f2fc';
            stepLockModeBtn.style.color = isStepLockMode ? '#ffffff' : '#4a3d6b';
            stepLockModeBtn.style.borderColor = isStepLockMode ? '#462d87' : '#c8bfe0';
        };

        stepLockModeBtn.onclick = () => {
            isStepLockMode = !isStepLockMode;
            updateStepLockModeBtnUI();
            if (!isStepLockMode && selectedLockStepIdx !== null && openStepLockInspector) {
                openStepLockInspector(null);
            } else if (isStepLockMode) {
                setSceneStatus(`🔒 Step FX Mode ON — Tap any ${slotName} step to lock its Volume, Filter, Echo & Space.`);
            }
        };

        const copyBarBtn = document.createElement('span');
        copyBarBtn.textContent = '⟳ Bar 1→4';
        copyBarBtn.style.cursor = 'pointer';
        copyBarBtn.style.fontWeight = '600';
        copyBarBtn.style.color = '#435524';
        copyBarBtn.title = 'Duplicate Row 1 (Steps 1–16) to Rows 2, 3 & 4';
        copyBarBtn.onclick = copyBar1ToAllBars;

        rightHintActions.appendChild(stepLockModeBtn);
        rightHintActions.appendChild(copyBarBtn);
        hintRow.appendChild(hintText);
        hintRow.appendChild(rightHintActions);
        row.appendChild(hintRow);

        // Compact Per-Step Parameter Lock Inspector (Hidden until Shift+Click, Right-Click, Hold, or Step FX Mode tap)
        const plockBox = document.createElement('div');
        plockBox.className = 'plockInspectorBox';
        plockBox.style.cssText = 'display:none;margin:4px 0 8px 0;padding:8px 9px;background:#f4f1fa;border:1px solid #d5cbe8;border-radius:7px;';

        const plockHeader = document.createElement('div');
        plockHeader.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:4px;flex-wrap:wrap;';

        const plockTitleWrap = document.createElement('div');
        plockTitleWrap.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;';

        const plockTitle = document.createElement('span');
        plockTitle.style.cssText = 'font-size:11px;font-weight:700;color:#3d2c63;';
        plockTitle.textContent = '🔒 Step FX';

        const plockStateBadge = document.createElement('span');
        plockStateBadge.style.cssText = 'font-size:9.5px;font-weight:600;padding:1px 6px;border-radius:4px;background:#e9e2f8;color:#5b3ea8;';
        plockStateBadge.textContent = 'Move sliders to lock FX';

        plockTitleWrap.appendChild(plockTitle);
        plockTitleWrap.appendChild(plockStateBadge);

        const plockBtns = document.createElement('div');
        plockBtns.style.cssText = 'display:flex;gap:4px;align-items:center;';

        const makeMiniPlockBtn = (label, bg, color, border) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = label;
            b.style.cssText = `font-size:9.5px;font-weight:700;padding:3px 7px;border-radius:4px;background:${bg};color:${color};border:1px solid ${border};cursor:pointer;`;
            return b;
        };

        const auditionStepBtn = makeMiniPlockBtn('🔊 Hear', '#ffffff', '#3d2c63', '#c5b8e0');
        const copyStepLockBtn = makeMiniPlockBtn('📋 Copy', '#ffffff', '#3d2c63', '#c5b8e0');
        const pasteStepLockBtn = makeMiniPlockBtn('📥 Paste', '#f3effb', '#5b3ea8', '#b8a5e3');
        const clearStepLockBtn = makeMiniPlockBtn('↺ Clear FX', '#ffffff', '#665c80', '#d0c8e0');
        const deleteStepBtn = makeMiniPlockBtn('🗑 Step Off', '#fff5f5', '#a83232', '#e8c5c5');
        const closePlockBtn = makeMiniPlockBtn('✓ Save & Close', '#556B2F', '#ffffff', '#3f5122');

        copyStepLockBtn.onclick = () => {
            const ev = selectedLockStepIdx !== null && fxObj.patternEventsMap && fxObj.patternEventsMap[selectedLockStepIdx]
                ? fxObj.patternEventsMap[selectedLockStepIdx][0]
                : null;
            if (!ev) return;
            window._copiedStepLock = {
                velocity: ev.velocity ?? 1.0,
                pitch: typeof ev.pitch === 'number' ? ev.pitch : null,
                tone: typeof ev.tone === 'number' ? ev.tone : null,
                echo: typeof ev.echo === 'number' ? ev.echo : null,
                space: typeof ev.space === 'number' ? ev.space : null
            };
            copyStepLockBtn.textContent = '✓ Copied';
            setTimeout(() => { copyStepLockBtn.textContent = '📋 Copy'; }, 900);
        };

        pasteStepLockBtn.onclick = () => {
            if (!window._copiedStepLock || selectedLockStepIdx === null) return;
            const ev = fxObj.patternEventsMap && fxObj.patternEventsMap[selectedLockStepIdx]
                ? fxObj.patternEventsMap[selectedLockStepIdx][0]
                : null;
            if (!ev) return;
            ev.velocity = window._copiedStepLock.velocity;
            ev.pitch = window._copiedStepLock.pitch;
            ev.tone = window._copiedStepLock.tone;
            ev.echo = window._copiedStepLock.echo;
            ev.space = window._copiedStepLock.space;
            const targetIdx = selectedLockStepIdx;
            selectedLockStepIdx = null;
            openStepLockInspector(targetIdx);
            switchTrackToCustomFeel();
        };

        plockBtns.appendChild(auditionStepBtn);
        plockBtns.appendChild(copyStepLockBtn);
        plockBtns.appendChild(pasteStepLockBtn);
        plockBtns.appendChild(clearStepLockBtn);
        plockBtns.appendChild(deleteStepBtn);
        plockBtns.appendChild(closePlockBtn);
        plockHeader.appendChild(plockTitleWrap);
        plockHeader.appendChild(plockBtns);
        plockBox.appendChild(plockHeader);

        const updatePlockStatusBadge = (ev) => {
            if (ev && hasStepParamLocks(ev)) {
                plockStateBadge.textContent = '✓ FX Active (Auto-Saved)';
                plockStateBadge.style.background = '#6b46c1';
                plockStateBadge.style.color = '#ffffff';
            } else {
                plockStateBadge.textContent = 'Standard Step (No FX Lock)';
                plockStateBadge.style.background = '#e9e2f8';
                plockStateBadge.style.color = '#5b3ea8';
            }
        };

        const getActiveLockEvent = () => {
            if (selectedLockStepIdx === null) return null;
            if (!fxObj.patternEventsMap) fxObj.patternEventsMap = {};
            const evs = fxObj.patternEventsMap[selectedLockStepIdx];
            if (!evs || evs.length === 0) return null;
            return evs[0];
        };

        const previewLockedStepAudio = () => {
            const ev = getActiveLockEvent();
            if (!ev) return;
            const ctx = ensureAudioContext();
            if (ctx.state === "suspended") ctx.resume();
            lastAuditionTimestamp = performance.now();
            const buffer = sampleLibrary[cat] && sampleLibrary[cat][fxObj.selectedSound];
            if (buffer) {
                triggerDrumStepHit(ctx, fxObj, buffer, ev, ctx.currentTime, true);
            }
        };

        auditionStepBtn.onclick = previewLockedStepAudio;

        // 1. Step Velocity Slider (10% .. 120%)
        const pVelRow = document.createElement('div');
        pVelRow.className = 'fxRow';
        const pVelLbl = document.createElement('label');
        pVelLbl.textContent = 'Step Vol 100%';
        const pVelSlider = createRelativeSlider({
            min: 0.10,
            max: 1.20,
            initialValue: 1.0,
            onChange: (val) => {
                const ev = getActiveLockEvent();
                if (!ev) return;
                ev.velocity = Math.round(val * 100) / 100;
                pVelLbl.textContent = `Step Vol ${Math.round(ev.velocity * 100)}%`;
                updatePlockStatusBadge(ev);
                switchTrackToCustomFeel();
            }
        });
        pVelRow.appendChild(pVelLbl);
        pVelRow.appendChild(pVelSlider.element);
        plockBox.appendChild(pVelRow);

        // 2. Step Pitch Slider (-12 .. 0 .. +12 semitones)
        const pPitchRow = document.createElement('div');
        pPitchRow.className = 'fxRow';
        const pPitchLbl = document.createElement('label');
        pPitchLbl.textContent = 'Pitch: 0 st';
        pPitchLbl.style.cursor = 'pointer';
        pPitchLbl.title = 'Tap label to reset step pitch to 0 semitones';
        const formatStepPitchText = (v) => {
            if (!v || Math.round(v) === 0) return 'Pitch: 0 st';
            const r = Math.round(v);
            return r > 0 ? `Pitch: +${r} st` : `Pitch: ${r} st`;
        };
        const pPitchSlider = createRelativeSlider({
            min: -12,
            max: 12,
            initialValue: 0,
            isBipolar: true,
            onDoubleClick: () => {
                const ev = getActiveLockEvent();
                if (!ev) return;
                ev.pitch = null;
                pPitchSlider.setValue(0);
                pPitchLbl.textContent = 'Pitch: 0 st';
                updatePlockStatusBadge(ev);
                switchTrackToCustomFeel();
            },
            onChange: (val) => {
                const ev = getActiveLockEvent();
                if (!ev) return;
                const rounded = Math.round(val);
                ev.pitch = rounded === 0 ? null : rounded;
                pPitchSlider.setValue(rounded);
                pPitchLbl.textContent = formatStepPitchText(ev.pitch);
                updatePlockStatusBadge(ev);
                switchTrackToCustomFeel();
            }
        });
        pPitchLbl.onclick = () => {
            const ev = getActiveLockEvent();
            if (!ev) return;
            ev.pitch = null;
            pPitchSlider.setValue(0);
            pPitchLbl.textContent = 'Pitch: 0 st';
            updatePlockStatusBadge(ev);
            switchTrackToCustomFeel();
        };
        pPitchRow.appendChild(pPitchLbl);
        pPitchRow.appendChild(pPitchSlider.element);
        plockBox.appendChild(pPitchRow);

        // 3. Step Filter / Tone Slider (-100 Dark LP .. 0 Track .. +100 Airy HP)
        const pToneRow = document.createElement('div');
        pToneRow.className = 'fxRow';
        const pToneLbl = document.createElement('label');
        pToneLbl.textContent = 'Filter: Track';
        pToneLbl.style.cursor = 'pointer';
        pToneLbl.title = 'Tap label to reset step filter to Track default';
        const formatStepToneText = (v) => {
            if (!v || Math.round(v) === 0) return 'Filter: Track';
            return v < 0 ? `LP Dark (${Math.round(v)})` : `HP Air (+${Math.round(v)})`;
        };
        const pToneSlider = createRelativeSlider({
            min: -100,
            max: 100,
            initialValue: 0,
            isBipolar: true,
            onDoubleClick: () => {
                const ev = getActiveLockEvent();
                if (!ev) return;
                ev.tone = null;
                pToneSlider.setValue(0);
                pToneLbl.textContent = 'Filter: Track';
                updatePlockStatusBadge(ev);
                switchTrackToCustomFeel();
            },
            onChange: (val) => {
                const ev = getActiveLockEvent();
                if (!ev) return;
                const rounded = Math.round(val);
                ev.tone = Math.abs(rounded) <= 2 ? null : rounded;
                pToneLbl.textContent = formatStepToneText(ev.tone);
                updatePlockStatusBadge(ev);
                switchTrackToCustomFeel();
            }
        });
        pToneLbl.onclick = () => {
            const ev = getActiveLockEvent();
            if (!ev) return;
            ev.tone = null;
            pToneSlider.setValue(0);
            pToneLbl.textContent = 'Filter: Track';
            updatePlockStatusBadge(ev);
            switchTrackToCustomFeel();
        };
        pToneRow.appendChild(pToneLbl);
        pToneRow.appendChild(pToneSlider.element);
        plockBox.appendChild(pToneRow);

        // 4. Step Dub Echo Send Override (0% .. 100%)
        const pEchoRow = document.createElement('div');
        pEchoRow.className = 'fxRow';
        const pEchoLbl = document.createElement('label');
        pEchoLbl.textContent = 'Echo: Track';
        pEchoLbl.style.cursor = 'pointer';
        pEchoLbl.title = 'Tap label to use Track Echo slider';
        const pEchoSlider = createRelativeSlider({
            min: 0,
            max: 1,
            initialValue: fxObj.storedSend || 0,
            onDoubleClick: () => {
                const ev = getActiveLockEvent();
                if (!ev) return;
                ev.echo = null;
                pEchoSlider.setValue(fxObj.storedSend || 0);
                pEchoLbl.textContent = 'Echo: Track';
                updatePlockStatusBadge(ev);
                switchTrackToCustomFeel();
            },
            onChange: (val) => {
                const ev = getActiveLockEvent();
                if (!ev) return;
                ev.echo = Math.round(val * 100) / 100;
                pEchoLbl.textContent = `Echo ${Math.round(ev.echo * 100)}%`;
                updatePlockStatusBadge(ev);
                switchTrackToCustomFeel();
            }
        });
        pEchoLbl.onclick = () => {
            const ev = getActiveLockEvent();
            if (!ev) return;
            ev.echo = null;
            pEchoSlider.setValue(fxObj.storedSend || 0);
            pEchoLbl.textContent = 'Echo: Track';
            updatePlockStatusBadge(ev);
            switchTrackToCustomFeel();
        };
        pEchoRow.appendChild(pEchoLbl);
        pEchoRow.appendChild(pEchoSlider.element);
        plockBox.appendChild(pEchoRow);

        // 5. Step Temple Space Reverb Send Override (0% .. 100%)
        const pSpaceRow = document.createElement('div');
        pSpaceRow.className = 'fxRow';
        const pSpaceLbl = document.createElement('label');
        pSpaceLbl.textContent = 'Space: Track';
        pSpaceLbl.style.cursor = 'pointer';
        pSpaceLbl.title = 'Tap label to use Track Space slider';
        const pSpaceSlider = createRelativeSlider({
            min: 0,
            max: 1,
            initialValue: fxObj.storedReverb || 0,
            onDoubleClick: () => {
                const ev = getActiveLockEvent();
                if (!ev) return;
                ev.space = null;
                pSpaceSlider.setValue(fxObj.storedReverb || 0);
                pSpaceLbl.textContent = 'Space: Track';
                updatePlockStatusBadge(ev);
                switchTrackToCustomFeel();
            },
            onChange: (val) => {
                const ev = getActiveLockEvent();
                if (!ev) return;
                ev.space = Math.round(val * 100) / 100;
                pSpaceLbl.textContent = `Space ${Math.round(ev.space * 100)}%`;
                updatePlockStatusBadge(ev);
                switchTrackToCustomFeel();
            }
        });
        pSpaceLbl.onclick = () => {
            const ev = getActiveLockEvent();
            if (!ev) return;
            ev.space = null;
            pSpaceSlider.setValue(fxObj.storedReverb || 0);
            pSpaceLbl.textContent = 'Space: Track';
            updatePlockStatusBadge(ev);
            switchTrackToCustomFeel();
        };
        pSpaceRow.appendChild(pSpaceLbl);
        pSpaceRow.appendChild(pSpaceSlider.element);
        plockBox.appendChild(pSpaceRow);

        openStepLockInspector = (stepIdx) => {
            if (stepIdx === null || stepIdx === undefined || stepIdx === selectedLockStepIdx) {
                selectedLockStepIdx = null;
                plockBox.style.display = 'none';
                refreshLedPattern();
                return;
            }

            if (!fxObj.patternEventsMap) fxObj.patternEventsMap = {};
            if (!fxObj.patternEventsMap[stepIdx] || fxObj.patternEventsMap[stepIdx].length === 0) {
                fxObj.patternEventsMap[stepIdx] = [{ offsetSec: 0, velocity: 1.0, fraction: 0, pitch: null, tone: null, echo: null, space: null }];
                switchTrackToCustomFeel();
            }

            selectedLockStepIdx = stepIdx;
            const ev = fxObj.patternEventsMap[stepIdx][0];
            const barNum = Math.floor(stepIdx / 16) + 1;
            const stepInBar = (stepIdx % 16) + 1;
            plockTitle.textContent = `🔒 ${slotName} • Bar ${barNum} Step ${stepInBar}`;
            updatePlockStatusBadge(ev);

            const curVel = ev.velocity ?? 1.0;
            pVelSlider.setValue(curVel);
            pVelLbl.textContent = `Step Vol ${Math.round(curVel * 100)}%`;

            const curPitch = typeof ev.pitch === 'number' ? ev.pitch : 0;
            pPitchSlider.setValue(curPitch);
            pPitchLbl.textContent = formatStepPitchText(ev.pitch);

            const curTone = typeof ev.tone === 'number' ? ev.tone : 0;
            pToneSlider.setValue(curTone);
            pToneLbl.textContent = formatStepToneText(ev.tone);

            const hasEcho = typeof ev.echo === 'number';
            pEchoSlider.setValue(hasEcho ? ev.echo : (fxObj.storedSend || 0));
            pEchoLbl.textContent = hasEcho ? `Echo ${Math.round(ev.echo * 100)}%` : 'Echo: Track';

            const hasSpace = typeof ev.space === 'number';
            pSpaceSlider.setValue(hasSpace ? ev.space : (fxObj.storedReverb || 0));
            pSpaceLbl.textContent = hasSpace ? `Space ${Math.round(ev.space * 100)}%` : 'Space: Track';

            plockBox.style.display = 'block';
            refreshLedPattern();
            if (!isEngineRunning) previewLockedStepAudio();
        };

        clearStepLockBtn.onclick = () => {
            const ev = getActiveLockEvent();
            if (!ev) return;
            ev.velocity = 1.0;
            ev.pitch = null;
            ev.tone = null;
            ev.echo = null;
            ev.space = null;
            selectedLockStepIdx = null; // allow re-opening same step index cleanly
            openStepLockInspector(fxObj.patternEventsMap ? Object.keys(fxObj.patternEventsMap).map(Number).find(k => fxObj.patternEventsMap[k] && fxObj.patternEventsMap[k][0] === ev) : null);
            switchTrackToCustomFeel();
        };

        deleteStepBtn.onclick = () => {
            if (selectedLockStepIdx !== null && fxObj.patternEventsMap) {
                delete fxObj.patternEventsMap[selectedLockStepIdx];
                openStepLockInspector(null);
                switchTrackToCustomFeel();
            }
        };

        closePlockBtn.onclick = () => {
            isStepLockMode = false;
            updateStepLockModeBtnUI();
            openStepLockInspector(null);
        };

        row.appendChild(plockBox);
    } else if (isBreath) {
        const controlBar = document.createElement('div');
        controlBar.className = 'seqControlBar';
        controlBar.style.gridTemplateColumns = '1fr';

        const sampleGroup = document.createElement('div');
        sampleGroup.className = 'seqSelectorGroup';
        const sampleLbl = document.createElement('label');
        sampleLbl.textContent = 'Breath Synth Voice';
        breathSampleSelect = document.createElement('select');

        Object.keys(BREATH_SYNTH_PRESETS).forEach(sKey => {
            const opt = document.createElement('option');
            opt.value = sKey;
            opt.textContent = BREATH_SYNTH_PRESETS[sKey].label;
            breathSampleSelect.appendChild(opt);
        });

        breathSampleSelect.onchange = () => {
            fxObj.breathSoundSelection = breathSampleSelect.value;
            syncGlobalSoundAndFeelAcrossAllScenes('Breath', fxObj.breathSoundSelection, null);
            auditionTrackSample('Breath', 'Exhale');
            markSceneModified(false);
        };

        sampleGroup.appendChild(sampleLbl);
        sampleGroup.appendChild(breathSampleSelect);

        controlBar.appendChild(sampleGroup);
        row.appendChild(controlBar);
    }

    function refreshLedPattern() {
        if (!isDrum) return;
        for (let i = 0; i < TOTAL_STEPS; i++) {
            const evs = fxObj.patternEventsMap && fxObj.patternEventsMap[i];
            const isOn = !!(evs && evs.length > 0);
            const ev = isOn ? evs[0] : null;
            const vel = ev ? (ev.velocity ?? 1.0) : 0;
            const isGhost = isOn && vel < 0.75;
            const isLocked = isOn && hasStepParamLocks(ev);

            ledDots[i].classList.toggle('on', isOn && !isGhost);
            ledDots[i].classList.toggle('ghost', isGhost);
            ledDots[i].classList.toggle('has-plock', isLocked);
            ledDots[i].classList.toggle('selected-plock', selectedLockStepIdx === i);

            const barNum = Math.floor(i / 16) + 1;
            const stepInBar = (i % 16) + 1;
            ledDots[i].title = isOn
                ? `Bar ${barNum} • Step ${stepInBar} (${isGhost ? 'Soft ' + Math.round(vel * 100) + '%' : 'Vol ' + Math.round(vel * 100) + '%'}${isLocked ? ' • 🔒 FX Locked' : ''})`
                : `Bar ${barNum} • Step ${stepInBar} (Shift+Click or Hold to Lock FX)`;
        }
    }

    function getTrackSliderPresetDefault(prop) {
        if (isDrum) {
            const varDef = resolveSlotVariationDef(currentMasterGroove, slotName, fxObj.feelKey || "main");
            const masterDef = (SOUND.master && SOUND.master.drums && SOUND.master.drums[slotName]) || { level: 0.18, echo: 0.0, space: 0.0 };
            if (prop === 'level') return typeof varDef.level === 'number' ? varDef.level : masterDef.level;
            if (prop === 'echo') return typeof varDef.echo === 'number' ? varDef.echo : masterDef.echo;
            if (prop === 'space') return typeof varDef.space === 'number' ? varDef.space : masterDef.space;
        } else if (isBreath) {
            const brDef = SOUND.master.breath;
            const hasHolds = (activeScene === 'BOX' || activeScene === 'KUMBHAKA');
            const isPranayama = isPranayamaScene(activeScene);
            if (prop === 'level') return brDef.level;
            if (prop === 'echo') return (hasHolds || isPranayama) ? brDef.echoBox : brDef.echo;
            if (prop === 'space') return (hasHolds || isPranayama) ? brDef.spaceBox : brDef.space;
        } else {
            const ambDef = SOUND.master.ambient;
            if (prop === 'level') return getDefaultAmbientLevelForScene(activeScene);
            if (prop === 'echo') return ambDef.echo;
            if (prop === 'space') return ambDef.space;
        }
        return 0;
    }

    // 1. Channel Level Slider
    const volumeRow = document.createElement('div');
    volumeRow.className = 'sliderRow';
    const volLabel = document.createElement('label');
    volLabel.textContent = 'Level';
    volLabel.title = 'Double-click slider or tap label to reset to preset Level';
    volLabel.style.cursor = 'pointer';

    const resetLevelToPreset = () => {
        const defVal = getTrackSliderPresetDefault('level');
        volSlider.setValue(defVal);
        fxObj.storedVolume = defVal;
        if (!fxObj.isMuted) smoothAudioParamFade(fxObj.trackOutput.gain, defVal, 0.05);
        if (isAmbient) syncAmbientTrackPlaybackState(slotName, 0.25);
        markSceneModified(isAmbient);
    };

    const volSlider = createRelativeSlider({
        min: 0,
        max: 1,
        initialValue: fxObj.storedVolume,
        onDoubleClick: resetLevelToPreset,
        onChange: (val) => {
            fxObj.storedVolume = val;
            if (!fxObj.isMuted) {
                smoothAudioParamFade(fxObj.trackOutput.gain, val, 0.03);
            }
            if (isAmbient) {
                syncAmbientTrackPlaybackState(slotName, 0.25);
            }
            markSceneModified(isAmbient);
        }
    });
    volLabel.onclick = resetLevelToPreset;

    volumeRow.appendChild(volLabel);
    volumeRow.appendChild(volSlider.element);

    // 2. Dub Echo Send Slider ("Echo")
    const echoRow = document.createElement('div');
    echoRow.className = 'sliderRow echoRow';
    const echoLabel = document.createElement('label');
    echoLabel.textContent = 'Echo';
    echoLabel.title = 'Send to Tempo-Synced Dub Delay (Double-click slider or tap label to reset to preset)';
    echoLabel.style.cursor = 'pointer';

    const resetEchoToPreset = () => {
        const defVal = getTrackSliderPresetDefault('echo');
        sendSlider.setValue(defVal);
        fxObj.storedSend = defVal;
        if (!fxObj.isMuted) smoothAudioParamFade(fxObj.sendGain.gain, defVal, 0.05);
        markSceneModified(isAmbient);
    };

    const sendSlider = createRelativeSlider({
        min: 0,
        max: 1,
        initialValue: fxObj.storedSend,
        onDoubleClick: resetEchoToPreset,
        onChange: (val) => {
            fxObj.storedSend = val;
            if (!fxObj.isMuted) {
                smoothAudioParamFade(fxObj.sendGain.gain, val, 0.03);
            }
            markSceneModified(isAmbient);
        }
    });
    echoLabel.onclick = resetEchoToPreset;

    echoRow.appendChild(echoLabel);
    echoRow.appendChild(sendSlider.element);

    // 3. Stereo Reverb Send Slider ("Space")
    const reverbRow = document.createElement('div');
    reverbRow.className = 'sliderRow reverbRow';
    const reverbLabel = document.createElement('label');
    reverbLabel.textContent = 'Space';
    reverbLabel.title = 'Send to Warm Stereo Reverb (Double-click slider or tap label to reset to preset)';
    reverbLabel.style.cursor = 'pointer';

    const resetSpaceToPreset = () => {
        const defVal = getTrackSliderPresetDefault('space');
        reverbSlider.setValue(defVal);
        fxObj.storedReverb = defVal;
        if (!fxObj.isMuted) smoothAudioParamFade(fxObj.reverbSendGain.gain, defVal, 0.05);
        markSceneModified(isAmbient);
    };

    const reverbSlider = createRelativeSlider({
        min: 0,
        max: 1,
        initialValue: fxObj.storedReverb,
        onDoubleClick: resetSpaceToPreset,
        onChange: (val) => {
            fxObj.storedReverb = val;
            if (!fxObj.isMuted) {
                smoothAudioParamFade(fxObj.reverbSendGain.gain, val, 0.03);
            }
            markSceneModified(isAmbient);
        }
    });
    reverbLabel.onclick = resetSpaceToPreset;

    reverbRow.appendChild(reverbLabel);
    reverbRow.appendChild(reverbSlider.element);

    // 4. Compact FX Drawer
    const drawer = document.createElement('div');
    drawer.className = 'fxDrawer';

    let inhaleToneSlider = null;
    let exhaleToneSlider = null;
    let holdStillnessSlider = null;
    let holdStillnessLabel = null;

    if (isBreath) {
        const subHdr = document.createElement('div');
        subHdr.className = 'fxSubHeader';
        subHdr.textContent = 'Box & Exhale Shaping (Saved per Practice)';
        drawer.appendChild(subHdr);

        const inToneRow = document.createElement('div');
        inToneRow.className = 'fxRow';
        const inToneLbl = document.createElement('label');
        inToneLbl.textContent = `In Tone (${fxObj.inhaleTone > 0 ? '+' : ''}${Math.round(fxObj.inhaleTone)})`;
        inToneLbl.title = 'Tap to reset to +35 (Airy)';
        inToneLbl.style.cursor = 'pointer';

        inhaleToneSlider = createRelativeSlider({
            min: -100,
            max: 100,
            initialValue: fxObj.inhaleTone,
            isBipolar: true,
            onDoubleClick: () => {
                inhaleToneSlider.setValue(35);
                fxObj.inhaleTone = 35;
                inToneLbl.textContent = 'In Tone (+35)';
                updateFxHighlight();
                markSceneModified(false);
            },
            onChange: (v) => {
                fxObj.inhaleTone = Math.round(v);
                inToneLbl.textContent = `In Tone (${fxObj.inhaleTone > 0 ? '+' : ''}${fxObj.inhaleTone})`;
                updateFxHighlight();
                markSceneModified(false);
            }
        });
        inToneLbl.onclick = () => {
            inhaleToneSlider.setValue(35);
            fxObj.inhaleTone = 35;
            inToneLbl.textContent = 'In Tone (+35)';
            updateFxHighlight();
            markSceneModified(false);
        };
        inToneRow.appendChild(inToneLbl);
        inToneRow.appendChild(inhaleToneSlider.element);
        drawer.appendChild(inToneRow);

        const exToneRow = document.createElement('div');
        exToneRow.className = 'fxRow';
        const exToneLbl = document.createElement('label');
        exToneLbl.textContent = `Out Tone (${fxObj.exhaleTone > 0 ? '+' : ''}${Math.round(fxObj.exhaleTone)})`;
        exToneLbl.title = 'Tap to reset to -25 (Warm)';
        exToneLbl.style.cursor = 'pointer';

        exhaleToneSlider = createRelativeSlider({
            min: -100,
            max: 100,
            initialValue: fxObj.exhaleTone,
            isBipolar: true,
            onDoubleClick: () => {
                exhaleToneSlider.setValue(-25);
                fxObj.exhaleTone = -25;
                exToneLbl.textContent = 'Out Tone (-25)';
                updateFxHighlight();
                markSceneModified(false);
            },
            onChange: (v) => {
                fxObj.exhaleTone = Math.round(v);
                exToneLbl.textContent = `Out Tone (${fxObj.exhaleTone > 0 ? '+' : ''}${fxObj.exhaleTone})`;
                updateFxHighlight();
                markSceneModified(false);
            }
        });
        exToneLbl.onclick = () => {
            exhaleToneSlider.setValue(-25);
            fxObj.exhaleTone = -25;
            exToneLbl.textContent = 'Out Tone (-25)';
            updateFxHighlight();
            markSceneModified(false);
        };
        exToneRow.appendChild(exToneLbl);
        exToneRow.appendChild(exhaleToneSlider.element);
        drawer.appendChild(exToneRow);

        const holdRow = document.createElement('div');
        holdRow.className = 'fxRow';
        holdStillnessLabel = document.createElement('label');
        holdStillnessLabel.textContent = `Hold Duck ${Math.round(fxObj.holdStillness)}%`;
        holdStillnessLabel.title = 'Muffles & softens Rhythm + Drones during Box & Kumbhaka Holds';
        holdStillnessLabel.style.cursor = 'pointer';

        holdStillnessSlider = createRelativeSlider({
            min: 0,
            max: 100,
            initialValue: fxObj.holdStillness,
            onDoubleClick: () => {
                holdStillnessSlider.setValue(60);
                fxObj.holdStillness = 60;
                holdStillnessLabel.textContent = 'Hold Duck 60%';
                updateFxHighlight();
                markSceneModified(false);
            },
            onChange: (v) => {
                fxObj.holdStillness = Math.round(v);
                holdStillnessLabel.textContent = `Hold Duck ${fxObj.holdStillness}%`;
                updateFxHighlight();
                markSceneModified(false);
            }
        });
        holdStillnessLabel.onclick = () => {
            const nextVal = fxObj.holdStillness > 0 ? 0 : 60;
            holdStillnessSlider.setValue(nextVal);
            fxObj.holdStillness = nextVal;
            holdStillnessLabel.textContent = `Hold Duck ${nextVal}%`;
            updateFxHighlight();
            markSceneModified(false);
        };
        holdRow.appendChild(holdStillnessLabel);
        holdRow.appendChild(holdStillnessSlider.element);
        drawer.appendChild(holdRow);
    }

    const djRow = document.createElement('div');
    djRow.className = 'fxRow';
    const djLabel = document.createElement('label');
    djLabel.textContent = isBreath ? 'Master Tone' : 'Tone';
    djLabel.title = 'Tap to reset to Flat (0)';
    djLabel.style.cursor = 'pointer';

    const toneSlider = createRelativeSlider({
        min: -100,
        max: 100,
        initialValue: fxObj.currentSliderPos,
        isBipolar: true,
        onDoubleClick: () => {
            toneSlider.setValue(0);
            syncFilterState(true);
        },
        onChange: () => syncFilterState(true)
    });

    djLabel.onclick = () => {
        toneSlider.setValue(0);
        syncFilterState(true);
    };

    djRow.appendChild(djLabel);
    djRow.appendChild(toneSlider.element);

    const lfoRateRow = document.createElement('div');
    lfoRateRow.className = 'fxRow';
    const lfoRateLabel = document.createElement('label');
    lfoRateLabel.textContent = 'Filter LFO';
    const lfoRateSelect = document.createElement('select');
    lfoRateSelect.innerHTML = `
        <option value="off">Off</option>
        <option value="16b">16b (Full Loop)</option>
        <option value="8b">8b (1 Breath)</option>
        <option value="4b">4b (Half Breath)</option>
        <option value="2b">2b (Pulse)</option>
        <option value="1b">1b (Beat)</option>
    `;

    const lfoDepthRow = document.createElement('div');
    lfoDepthRow.className = 'fxRow';
    const lfoDepthLabel = document.createElement('label');
    lfoDepthLabel.textContent = 'LFO Depth';

    const lfoDepthSlider = createRelativeSlider({
        min: 0,
        max: 100,
        initialValue: fxObj.currentLfoDepth * 100,
        onChange: () => syncFilterState(true)
    });

    lfoDepthRow.appendChild(lfoDepthLabel);
    lfoDepthRow.appendChild(lfoDepthSlider.element);

    lfoRateRow.appendChild(lfoRateLabel);
    lfoRateRow.appendChild(lfoRateSelect);

    drawer.appendChild(djRow);
    drawer.appendChild(lfoRateRow);
    drawer.appendChild(lfoDepthRow);

    let chanceSlider = null;
    let chanceLabel = null;

    if (isDrum) {
        const chanceRow = document.createElement('div');
        chanceRow.className = 'fxRow';
        chanceLabel = document.createElement('label');
        chanceLabel.textContent = `Chance ${Math.round(fxObj.chance)}%`;
        chanceLabel.title = 'Tap to reset to 100%';
        chanceLabel.style.cursor = 'pointer';

        chanceSlider = createRelativeSlider({
            min: 1,
            max: 100,
            initialValue: fxObj.chance,
            onDoubleClick: () => {
                chanceSlider.setValue(100);
                fxObj.chance = 100;
                chanceLabel.textContent = 'Chance 100%';
                updateFxHighlight();
                markSceneModified(false);
            },
            onChange: (val) => {
                const rounded = Math.round(val);
                fxObj.chance = rounded;
                chanceLabel.textContent = `Chance ${rounded}%`;
                updateFxHighlight();
                markSceneModified(false);
            }
        });

        chanceLabel.onclick = () => {
            chanceSlider.setValue(100);
            fxObj.chance = 100;
            chanceLabel.textContent = 'Chance 100%';
            updateFxHighlight();
            markSceneModified(false);
        };

        chanceRow.appendChild(chanceLabel);
        chanceRow.appendChild(chanceSlider.element);
        drawer.appendChild(chanceRow);
    }

    function updateFxHighlight() {
        const toneVal = parseFloat(toneSlider.getValue());
        const lfoActive = lfoRateSelect.value !== "off" && parseFloat(lfoDepthSlider.getValue()) > 0;
        const chanceActive = isDrum && fxObj.chance < 100;
        const hasHolds = (activeScene === 'BOX' || activeScene === 'KUMBHAKA');
        const breathShaped = isBreath && (fxObj.exhaleTone !== 0 || (hasHolds && fxObj.holdStillness > 0));
        fxBtn.classList.toggle('has-fx', toneVal !== 0 || lfoActive || chanceActive || breathShaped);
    }

    function syncFilterState(userTriggered = false) {
        const toneVal = toneSlider.getValue();
        const lfoRateVal = lfoRateSelect.value;
        const lfoDepthVal = lfoDepthSlider.getValue();

        updateTrackFilterAndLFO(fxObj, toneVal, lfoRateVal, lfoDepthVal);
        updateFxHighlight();
        if (userTriggered) markSceneModified(isAmbient);
    }

    lfoRateSelect.onchange = () => syncFilterState(true);

    function refreshStripUI() {
        muteBtn.textContent = fxObj.isMuted ? 'Unmute' : 'Mute';
        muteBtn.classList.toggle('active', fxObj.isMuted);
        row.classList.toggle('is-muted', !!fxObj.isMuted);

        volSlider.setValue(fxObj.storedVolume);
        sendSlider.setValue(fxObj.storedSend);
        reverbSlider.setValue(fxObj.storedReverb || 0);
        toneSlider.setValue(fxObj.currentSliderPos);
        lfoRateSelect.value = fxObj.currentLfoRateKey || "off";
        lfoDepthSlider.setValue((fxObj.currentLfoDepth || 0) * 100);

        if (isDrum) {
            if (soundSelect && fxObj.selectedSound) soundSelect.value = fxObj.selectedSound;
            if (feelSelect) {
                const dynFeels = getDynamicFeelOptions(currentMasterGroove, slotName, false);
                feelSelect.innerHTML = '';
                Object.keys(dynFeels).forEach(fKey => {
                    const opt = document.createElement('option');
                    opt.value = fKey;
                    opt.textContent = dynFeels[fKey];
                    feelSelect.appendChild(opt);
                });
                if (!dynFeels[fxObj.feelKey]) {
                    fxObj.feelKey = "main";
                    fxObj.patternEventsMap = compileSlotGrooveEventsMap(currentMasterGroove, slotName, "main", fxObj.customPattern);
                }
                feelSelect.value = fxObj.feelKey || "main";
            }
            if (chanceSlider && chanceLabel) {
                chanceSlider.setValue(fxObj.chance);
                chanceLabel.textContent = `Chance ${Math.round(fxObj.chance)}%`;
            }
            refreshLedPattern();
        } else if (isBreath) {
            if (breathSampleSelect) {
                const validSynth = (fxObj.breathSoundSelection && BREATH_SYNTH_PRESETS[fxObj.breathSoundSelection])
                    ? fxObj.breathSoundSelection
                    : "synth_ujjayi";
                breathSampleSelect.value = validSynth;
            }
            syncPranayamaSanctuaryControlsUI();
            if (inhaleToneSlider) inhaleToneSlider.setValue(fxObj.inhaleTone ?? 35);
            if (exhaleToneSlider) exhaleToneSlider.setValue(fxObj.exhaleTone ?? -25);
            if (holdStillnessSlider && holdStillnessLabel) {
                holdStillnessSlider.setValue(fxObj.holdStillness ?? 60);
                holdStillnessLabel.textContent = `Hold Duck ${Math.round(fxObj.holdStillness ?? 60)}%`;
            }
        }

        updateFxHighlight();
    }
    let lastHighlightedStep = -1;

    fxObj.ui = {
        refreshUI: refreshStripUI,
        setRestingBadge: (isResting) => {
            if (!isDrum) return;
            restBadge.classList.toggle('visible', isResting);
            row.classList.toggle('resting-cycle', isResting);
        },
        setPhaseBadge: (phase, isBoxOrPranayamaMode) => {
            if (!isBreath) return;
            restBadge.className = 'phaseBadge';
            if (!phase || fxObj.isMuted) {
                restBadge.textContent = '';
                return;
            }
            const isNadiActive = (activeScene === 'NADI');
            if (phase === 'Inhale') {
                restBadge.classList.add('inhale');
                if (isNadiActive) {
                    restBadge.textContent = (nadiAlternateSide < 0) ? 'Inhale (Left ☯)' : 'Inhale (Right ☯)';
                } else {
                    restBadge.textContent = isBoxOrPranayamaMode ? 'Inhale (Air)' : 'Inhale (Silent)';
                }
            } else if (phase === 'Exhale') {
                restBadge.classList.add('exhale');
                if (isNadiActive) {
                    restBadge.textContent = (nadiAlternateSide < 0) ? 'Exhale (Left ☯)' : 'Exhale (Right ☯)';
                } else {
                    restBadge.textContent = 'Exhale';
                }
            } else if (phase === 'Hold') {
                restBadge.classList.add('hold');
                restBadge.textContent = fxObj.holdStillness > 0 ? 'Hold • Still' : 'Hold';
            }
        },
        highlightStep: (activeIdx) => {
            if (!isDrum) return;
            if (lastHighlightedStep >= 0 && ledDots[lastHighlightedStep]) {
                ledDots[lastHighlightedStep].classList.remove('playing-now');
            }
            if (activeIdx >= 0 && ledDots[activeIdx]) {
                ledDots[activeIdx].classList.add('playing-now');
            }
            lastHighlightedStep = activeIdx;
        }
    };

    refreshStripUI();

    row.appendChild(volumeRow);
    row.appendChild(echoRow);
    row.appendChild(reverbRow);
    row.appendChild(drawer);

    return row;
}

function renderSequencerMixer() {
    const grooveSelect = document.getElementById('masterGrooveSelect');
    if (grooveSelect) {
        grooveSelect.innerHTML = '';
        Object.keys(MASTER_GROOVES).forEach(gKey => {
            const opt = document.createElement('option');
            opt.value = gKey;
            opt.textContent = MASTER_GROOVES[gKey].name || gKey;
            grooveSelect.appendChild(opt);
        });
        if (MASTER_GROOVES[currentMasterGroove]) {
            grooveSelect.value = currentMasterGroove;
        }
    }

    const container = document.getElementById('sequencerContainer');
    if (container) {
        container.innerHTML = '';
        DRUM_SLOTS.forEach(slot => {
            container.appendChild(buildSequencerOrAmbientRow(slot, seqTracks[slot], 'drum'));
        });
    }

    const breathContainer = document.getElementById('breathTrackContainer');
    if (breathContainer && breathCueTrack) {
        breathContainer.innerHTML = '';
        breathContainer.appendChild(buildSequencerOrAmbientRow('Breath', breathCueTrack, 'breath'));
    } else if (container && breathCueTrack) {
        const div = document.createElement('div');
        div.className = 'subSectionDivider';
        div.textContent = '🌬️ Breath Guide Cue';
        container.appendChild(div);
        container.appendChild(buildSequencerOrAmbientRow('Breath', breathCueTrack, 'breath'));
    }
}

// Builds the Binaural & Harmonic Drone Card + Model:Samples 3-Stage Flow Chain (A -> B -> C)
function buildBinauralRow(bObj) {
    const row = document.createElement('div');
    row.className = 'trackControl track-binaural sends-locked';

    const topRow = document.createElement('div');
    topRow.className = 'trackTopRow';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'trackTitleWrap';

    const title = document.createElement('span');
    title.className = 'trackTitle';
    title.style.color = '#3d3356';
    title.textContent = 'Binaural & Drone';
    titleWrap.appendChild(title);

    const sub = document.createElement('span');
    sub.className = 'roleSubtitle';
    sub.textContent = `• L: 108Hz / R: 112.4Hz`;
    titleWrap.appendChild(sub);

    const actionGroup = document.createElement('div');
    actionGroup.className = 'trackActionGroup';

    const muteBtn = document.createElement('button');
    muteBtn.className = 'muteButtonClass';
    muteBtn.onclick = () => {
        bObj.isMuted = !bObj.isMuted;
        const fadeSec = MUTE_FADE_AMBIENT_SEC;

        const targetGate = (isEngineRunning && !bObj.isMuted) ? 1.0 : 0;
        smoothAudioParamFade(bObj.trackOutput.gain, targetGate, fadeSec);
        if (bObj.sineTrackOutput) {
            smoothAudioParamFade(bObj.sineTrackOutput.gain, targetGate, fadeSec);
        }
        syncBinauralSends(bObj, fadeSec, false);

        refreshBinUI();
        markSceneModified(true);
    };

    const editSendsBtn = document.createElement('button');
    editSendsBtn.type = 'button';
    editSendsBtn.className = 'editSendsBtn';
    editSendsBtn.textContent = 'Sends ▾';
    editSendsBtn.title = 'Show or hide Space send slider';
    editSendsBtn.onclick = () => {
        const isUnlocked = row.classList.toggle('sends-unlocked');
        row.classList.toggle('sends-locked', !isUnlocked);
        editSendsBtn.classList.toggle('active', isUnlocked);
        editSendsBtn.textContent = isUnlocked ? 'Sends ▴' : 'Sends ▾';
    };

    const fxBtn = document.createElement('button');
    fxBtn.className = 'fxToggleButton trackFxToggle';
    fxBtn.textContent = 'FX & Lab ▾';
    fxBtn.onclick = () => {
        drawer.classList.toggle('open');
        fxBtn.textContent = drawer.classList.contains('open') ? 'FX & Lab ▴' : 'FX & Lab ▾';
    };

    actionGroup.appendChild(muteBtn);
    actionGroup.appendChild(editSendsBtn);
    actionGroup.appendChild(fxBtn);
    topRow.appendChild(titleWrap);
    topRow.appendChild(actionGroup);
    row.appendChild(topRow);

    const controlBar = document.createElement('div');
    controlBar.className = 'seqControlBar';
    controlBar.style.background = '#f2eff8';
    controlBar.style.borderColor = '#dfd9ec';

    const carrierGroup = document.createElement('div');
    carrierGroup.className = 'seqSelectorGroup';
    const carrierLbl = document.createElement('label');
    carrierLbl.textContent = 'Root Pitch (L)';
    const carrierSelect = document.createElement('select');
    Object.keys(BINAURAL_CARRIERS).forEach(hz => {
        const opt = document.createElement('option');
        opt.value = hz;
        opt.textContent = BINAURAL_CARRIERS[hz];
        carrierSelect.appendChild(opt);
    });
    carrierSelect.onchange = () => {
        bObj.baseFreq = parseFloat(carrierSelect.value);
        if (flowChain && flowChain.enabled && flowChain.stages[activeChainStage]) {
            flowChain.stages[activeChainStage].freq = bObj.baseFreq;
        }
        updateBinauralParameters(bObj, true);
        refreshBinUI();
        markSceneModified(true);
    };
    carrierGroup.appendChild(carrierLbl);
    carrierGroup.appendChild(carrierSelect);

    const beatGroup = document.createElement('div');
    beatGroup.className = 'seqSelectorGroup';
    const beatLbl = document.createElement('label');
    beatLbl.textContent = 'Brainwave (R)';
    const beatSelect = document.createElement('select');

    function populateBeatOptions() {
        const currentKey = resolveBinauralMultiplierKey(bObj.beatHz);
        beatSelect.innerHTML = '';
        Object.keys(BINAURAL_BEATS).forEach(multKey => {
            const info = BINAURAL_BEATS[multKey];
            const liveHz = getTempoLockedBinauralHz(multKey).toFixed(1);
            const opt = document.createElement('option');
            opt.value = multKey;
            opt.textContent = `${liveHz} Hz • ${info.label}`;
            beatSelect.appendChild(opt);
        });
        beatSelect.value = currentKey;
    }
    populateBeatOptions();

    beatSelect.onchange = () => {
        bObj.beatHz = beatSelect.value;
        updateBinauralParameters(bObj, false);
        refreshBinUI();
        markSceneModified(true);
    };
    beatGroup.appendChild(beatLbl);
    beatGroup.appendChild(beatSelect);

    // Drone Sound Selector (Smooth 1.1s Crossfade when switching!)
    const waveGroup = document.createElement('div');
    waveGroup.className = 'seqSelectorGroup';
    waveGroup.style.gridColumn = '1 / -1';
    const waveLbl = document.createElement('label');
    waveLbl.textContent = 'Drone Sound (Smooth 1s Morph)';
    const waveSelect = document.createElement('select');
    Object.keys(DRONE_WAVE_PRESETS).forEach(wKey => {
        const opt = document.createElement('option');
        opt.value = wKey;
        opt.textContent = DRONE_WAVE_PRESETS[wKey].name;
        waveSelect.appendChild(opt);
    });
    waveSelect.onchange = () => {
        bObj.droneWaveKey = waveSelect.value;
        if (bObj.droneWaveKey !== 'custom' && DRONE_WAVE_PRESETS[bObj.droneWaveKey]) {
            bObj.lastNonCustomPreset = bObj.droneWaveKey;
            bObj.customHarmonics = [...DRONE_WAVE_PRESETS[bObj.droneWaveKey].harmonics];
            bObj.customDirt = DRONE_WAVE_PRESETS[bObj.droneWaveKey].satDrive;
            bObj.droneResonance = null;
            bObj.droneChorus = null;
            bObj.droneSubMix = null;
        }
        applyBinauralWaveShape(bObj, true);
        updateBinauralParameters(bObj, true);
        refreshBinUI();
        markSceneModified(true);
    };
    waveGroup.appendChild(waveLbl);
    waveGroup.appendChild(waveSelect);

    controlBar.appendChild(carrierGroup);
    controlBar.appendChild(beatGroup);
    controlBar.appendChild(waveGroup);
    row.appendChild(controlBar);

    // --- MODEL:SAMPLES 4-STAGE FLOW CHAIN (Mobile-Fitted Grid) ---
    const chainBox = document.createElement('div');
    chainBox.style.background = '#f4f1fa';
    chainBox.style.border = '1px solid #dfd9ec';
    chainBox.style.borderRadius = '8px';
    chainBox.style.padding = '8px 8px';
    chainBox.style.margin = '6px 0 8px 0';

    const chainHeader = document.createElement('div');
    chainHeader.style.display = 'flex';
    chainHeader.style.justifyContent = 'space-between';
    chainHeader.style.alignItems = 'center';
    chainHeader.style.flexWrap = 'wrap';
    chainHeader.style.gap = '6px';

    const chainTitleWrap = document.createElement('div');
    chainTitleWrap.style.display = 'flex';
    chainTitleWrap.style.alignItems = 'center';
    chainTitleWrap.style.gap = '6px';

    const chainToggleBtn = document.createElement('button');
    chainToggleBtn.className = 'muteButtonClass';
    chainToggleBtn.style.fontSize = '11px';
    chainToggleBtn.style.padding = '3px 8px';
    chainToggleBtn.onclick = () => {
        window.toggleFlowChainFromSequencer();
    };

    const chainStatusBadge = document.createElement('span');
    chainStatusBadge.style.fontSize = '11px';
    chainStatusBadge.style.fontWeight = '600';
    chainStatusBadge.style.color = '#4a3d6b';

    chainTitleWrap.appendChild(chainToggleBtn);
    chainTitleWrap.appendChild(chainStatusBadge);

    const syncDrumsWrap = document.createElement('label');
    syncDrumsWrap.style.fontSize = '11px';
    syncDrumsWrap.style.color = '#555';
    syncDrumsWrap.style.display = 'flex';
    syncDrumsWrap.style.alignItems = 'center';
    syncDrumsWrap.style.gap = '4px';
    syncDrumsWrap.style.cursor = 'pointer';

    const syncDrumsChk = document.createElement('input');
    syncDrumsChk.type = 'checkbox';
    syncDrumsChk.checked = flowChain.syncDrums;
    syncDrumsChk.onchange = () => {
        flowChain.syncDrums = syncDrumsChk.checked;
        if (flowChain.enabled && flowChain.syncDrums) {
            applyFlowChainStage(activeChainStage, false);
        }
        markSceneModified(true);
    };
    syncDrumsWrap.appendChild(syncDrumsChk);
    syncDrumsWrap.appendChild(document.createTextNode('Link Drums'));

    chainHeader.appendChild(chainTitleWrap);
    chainHeader.appendChild(syncDrumsWrap);
    chainBox.appendChild(chainHeader);

    const stagesContainer = document.createElement('div');
    stagesContainer.style.marginTop = '8px';
    stagesContainer.style.display = 'flex';
    stagesContainer.style.flexDirection = 'column';
    stagesContainer.style.gap = '4px';

    const stageRowRefs = {};

    CHAIN_STAGE_KEYS.forEach(sKey => {
        const sRow = document.createElement('div');
        sRow.style.display = 'grid';
        sRow.style.gridTemplateColumns = '38px minmax(0, 1fr) 68px 50px';
        sRow.style.gap = '4px';
        sRow.style.alignItems = 'center';
        sRow.style.padding = '2px 4px';
        sRow.style.borderRadius = '6px';

        const sBadge = document.createElement('span');
        sBadge.textContent = `Stg ${sKey}`;
        sBadge.style.fontSize = '11px';
        sBadge.style.fontWeight = '700';
        sBadge.style.cursor = 'pointer';
        sBadge.onclick = () => {
            if (!flowChain.enabled) flowChain.enabled = true;
            if (flowChain.stages[sKey].feel === 'skip') {
                flowChain.stages[sKey].feel = 'main';
            }
            applyFlowChainStage(sKey, true);
            refreshBinUI();
            markSceneModified(true);
            if (!window.isApplyingRemoteState && window.remoteRole === 'controller' && typeof window.sendRemoteCommand === 'function') {
                window.sendRemoteCommand({ action: 'SELECT_STAGE', stageKey: sKey });
            }
        };

        const sFeelSel = document.createElement('select');
        sFeelSel.style.fontSize = '11px';
        sFeelSel.style.padding = '2px 2px';
        sFeelSel.style.minWidth = '0';
        Object.keys(CHAIN_FEEL_LABELS).forEach(fKey => {
            if (sKey === 'A' && fKey === 'skip') return;
            const opt = document.createElement('option');
            opt.value = fKey;
            opt.textContent = CHAIN_FEEL_LABELS[fKey];
            sFeelSel.appendChild(opt);
        });
        sFeelSel.onchange = () => {
            flowChain.stages[sKey].feel = sFeelSel.value;
            if (flowChain.enabled && activeChainStage === sKey) {
                if (sFeelSel.value === 'skip') {
                    applyFlowChainStage(getNextActiveChainStage(sKey), true);
                } else {
                    applyFlowChainStage(sKey, false);
                }
            }
            refreshBinUI();
            markSceneModified(true);
        };

        const sFreqSel = document.createElement('select');
        sFreqSel.style.fontSize = '11px';
        sFreqSel.style.padding = '2px 2px';
        sFreqSel.style.minWidth = '0';
        Object.keys(BINAURAL_CARRIERS).forEach(hz => {
            const opt = document.createElement('option');
            opt.value = hz;
            opt.textContent = `${hz}Hz`;
            sFreqSel.appendChild(opt);
        });
        sFreqSel.onchange = () => {
            flowChain.stages[sKey].freq = parseFloat(sFreqSel.value);
            if (flowChain.enabled && activeChainStage === sKey) {
                bObj.baseFreq = flowChain.stages[sKey].freq;
                updateBinauralParameters(bObj, true);
            }
            refreshBinUI();
            markSceneModified(true);
        };

        const sLoopSel = document.createElement('select');
        sLoopSel.style.fontSize = '11px';
        sLoopSel.style.padding = '2px 2px';
        sLoopSel.style.minWidth = '0';
        [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 11, 12, 16].forEach(n => {
            const opt = document.createElement('option');
            opt.value = String(n);
            opt.textContent = `×${n}`;
            sLoopSel.appendChild(opt);
        });
        sLoopSel.onchange = () => {
            flowChain.stages[sKey].loops = parseFloat(sLoopSel.value) || 1;
            refreshBinUI();
            markSceneModified(true);
        };

        sRow.appendChild(sBadge);
        sRow.appendChild(sFeelSel);
        sRow.appendChild(sFreqSel);
        sRow.appendChild(sLoopSel);
        stagesContainer.appendChild(sRow);

        stageRowRefs[sKey] = { sRow, sBadge, sFeelSel, sFreqSel, sLoopSel };
    });

    chainBox.appendChild(stagesContainer);
    const externalChainMount = document.getElementById('flowChainMount');
    if (externalChainMount) {
        externalChainMount.innerHTML = '';
        externalChainMount.appendChild(chainBox);
    } else {
        row.appendChild(chainBox);
    }

    // --- QUICK MIX CHARACTER PRESET PILLS ---
    const quickBar = document.createElement('div');
    quickBar.style.display = 'flex';
    quickBar.style.gap = '4px';
    quickBar.style.marginBottom = '6px';
    quickBar.style.flexWrap = 'wrap';

    const quickMixBtns = [];

    function updateQuickMixButtonsUI() {
        const curDrone = Math.round(bObj.warmth ?? SOUND.binaural.defaults.droneVol);
        const curBright = Math.round(bObj.droneTone ?? SOUND.binaural.defaults.brightness);
        quickMixBtns.forEach(({ btn, qm }) => {
            const isMatch = Math.abs(curDrone - qm.droneVol) <= 1 && Math.abs(curBright - qm.bright) <= 1;
            btn.classList.toggle('active', isMatch);
            btn.style.background = isMatch ? '#5b3ea8' : '';
            btn.style.color = isMatch ? '#ffffff' : '';
            btn.style.borderColor = isMatch ? '#462d87' : '';
        });
    }

    SOUND.binaural.quickMixes.forEach(qm => {
        const qBtn = document.createElement('button');
        qBtn.className = 'fxToggleButton';
        qBtn.style.flex = '1';
        qBtn.style.fontSize = '10.5px';
        qBtn.style.padding = '3px 5px';
        qBtn.textContent = qm.label;
        qBtn.title = `Set Drone Vol ${qm.droneVol}%, Brightness ${qm.bright}%, Room ${Math.round(qm.room * 100)}%`;
        qBtn.onclick = () => {
            bObj.warmth = qm.droneVol;
            bObj.droneTone = qm.bright;
            bObj.storedReverb = qm.room;
            updateBinauralParameters(bObj, true);
            if (!bObj.isMuted && isEngineRunning) {
                syncBinauralSends(bObj, 0.25, false);
            }
            refreshBinUI();
            markSceneModified(true);
        };
        quickMixBtns.push({ btn: qBtn, qm });
        quickBar.appendChild(qBtn);
    });
    row.appendChild(quickBar);
    attachMasterMeterToElement(row);

    // 1. Binaural Vol Slider (Controls pure Left/Right Binaural Sine waves)
    const volumeRow = document.createElement('div');
    volumeRow.className = 'sliderRow';
    const volLabel = document.createElement('label');
    volLabel.textContent = 'Binaural Vol';
    volLabel.title = 'Volume of the pure Left/Right Binaural Sine waves';
    const volSlider = createRelativeSlider({
        min: 0,
        max: 0.6,
        initialValue: bObj.storedVolume,
        onChange: (val) => {
            bObj.storedVolume = val;
            updateBinauralParameters(bObj, false);
            markSceneModified(true);
        }
    });
    volumeRow.appendChild(volLabel);
    volumeRow.appendChild(volSlider.element);

    // 2. Drone Vol Slider (0% = Sine Only, 100% = Full Harmonic Pad)
    const droneMixRow = document.createElement('div');
    droneMixRow.className = 'sliderRow spaceRow';
    const droneMixLabel = document.createElement('label');
    droneMixLabel.textContent = 'Drone Vol';
    droneMixLabel.title = 'Volume of the Harmonic Drone Pad';
    const droneMixSlider = createRelativeSlider({
        min: 0,
        max: 100,
        initialValue: bObj.warmth ?? SOUND.binaural.defaults.droneVol,
        onDoubleClick: () => {
            const defDrone = SOUND.binaural.defaults.droneVol;
            droneMixSlider.setValue(defDrone);
            bObj.warmth = defDrone;
            updateBinauralParameters(bObj, false);
            updateQuickMixButtonsUI();
            markSceneModified(true);
        },
        onChange: (val) => {
            bObj.warmth = Math.round(val);
            updateBinauralParameters(bObj, false);
            updateQuickMixButtonsUI();
            markSceneModified(true);
        }
    });
    droneMixRow.appendChild(droneMixLabel);
    droneMixRow.appendChild(droneMixSlider.element);

    // 3. Room / Echo Slider
    const reverbRow = document.createElement('div');
    reverbRow.className = 'sliderRow reverbRow';
    const reverbLabel = document.createElement('label');
    reverbLabel.textContent = 'Room / Echo';
    reverbLabel.title = 'Sends the Drone Pad into the Stereo Reverb & Warm Tape Delay';
    const reverbSlider = createRelativeSlider({
        min: 0,
        max: 1,
        initialValue: bObj.storedReverb,
        onDoubleClick: () => {
            reverbSlider.setValue(0.25);
            bObj.storedReverb = 0.25;
            syncBinauralSends(bObj, 0.04, false);
            markSceneModified(true);
        },
        onChange: (val) => {
            bObj.storedReverb = val;
            syncBinauralSends(bObj, 0.04, false);
            markSceneModified(true);
        }
    });
    reverbRow.appendChild(reverbLabel);
    reverbRow.appendChild(reverbSlider.element);

    // 4. FX & Lab Drawer: Brightness + Dual LFOs + Single-Cycle Wave Lab with Reset Button
    const drawer = document.createElement('div');
    drawer.className = 'fxDrawer';

    const toneRow = document.createElement('div');
    toneRow.className = 'fxRow';
    const toneLbl = document.createElement('label');
    toneLbl.textContent = `Brightness ${Math.round(bObj.droneTone ?? SOUND.binaural.defaults.brightness)}%`;
    toneLbl.title = 'Opens the low-pass filter on the Drone (0% = Dark Sub, 100% = Open Overtones)';
    const toneSlider = createRelativeSlider({
        min: 0,
        max: 100,
        initialValue: bObj.droneTone ?? SOUND.binaural.defaults.brightness,
        onDoubleClick: () => {
            const defBright = SOUND.binaural.defaults.brightness;
            toneSlider.setValue(defBright);
            bObj.droneTone = defBright;
            toneLbl.textContent = `Brightness ${defBright}%`;
            updateBinauralParameters(bObj, false);
            updateQuickMixButtonsUI();
            markSceneModified(true);
        },
        onChange: (val) => {
            bObj.droneTone = Math.round(val);
            toneLbl.textContent = `Brightness ${bObj.droneTone}%`;
            updateBinauralParameters(bObj, false);
            updateQuickMixButtonsUI();
            markSceneModified(true);
        }
    });
    toneRow.appendChild(toneLbl);
    toneRow.appendChild(toneSlider.element);

    const getPresetDefaults = () => {
        const p = DRONE_WAVE_PRESETS[bObj.droneWaveKey] || DRONE_WAVE_PRESETS.harmonium;
        return {
            resPct: Math.min(100, Math.round(((p.qBoost || 0) / 3.8) * 100)),
            subPct: Math.min(150, Math.round(((p.voiceMix && p.voiceMix.sub !== undefined) ? p.voiceMix.sub : 1.0) * 100))
        };
    };

    // Ladder Resonance (Filter Q / Peak Emphasis)
    const resRow = document.createElement('div');
    resRow.className = 'fxRow';
    const resLbl = document.createElement('label');
    resLbl.title = 'Minimoog Ladder Filter Emphasis (Double-click to reset to preset default)';
    const resSlider = createRelativeSlider({
        min: 0,
        max: 100,
        initialValue: typeof bObj.droneResonance === 'number' ? bObj.droneResonance : getPresetDefaults().resPct,
        onDoubleClick: () => {
            bObj.droneResonance = null;
            updateBinauralParameters(bObj, false);
            refreshBinUI();
            markSceneModified(true);
        },
        onChange: (val) => {
            bObj.droneResonance = Math.round(val);
            resLbl.textContent = `Resonance ${bObj.droneResonance}%`;
            updateBinauralParameters(bObj, false);
            markSceneModified(true);
        }
    });
    resRow.appendChild(resLbl);
    resRow.appendChild(resSlider.element);

    // Breath Volume Swell (Speed & Depth)
    const swellRateRow = document.createElement('div');
    swellRateRow.className = 'fxRow';
    const swellRateLbl = document.createElement('label');
    swellRateLbl.textContent = 'Breath Speed';
    const swellRateSelect = document.createElement('select');
    swellRateSelect.innerHTML = `
        <option value="off">Off (Steady Volume)</option>
        <option value="16b">16 Beats (Slow Breath)</option>
        <option value="8b">8 Beats (Flow Breath)</option>
        <option value="4b">4 Beats (Gentle Pulse)</option>
    `;
    swellRateSelect.onchange = () => {
        bObj.swellRateKey = swellRateSelect.value;
        updateBinauralParameters(bObj, false);
        refreshBinUI();
        markSceneModified(true);
    };
    swellRateRow.appendChild(swellRateLbl);
    swellRateRow.appendChild(swellRateSelect);

    const swellDepthRow = document.createElement('div');
    swellDepthRow.className = 'fxRow';
    const swellDepthLbl = document.createElement('label');
    swellDepthLbl.textContent = `Breath Depth ${Math.round(bObj.swellDepth ?? 45)}%`;
    const swellDepthSlider = createRelativeSlider({
        min: 0,
        max: 100,
        initialValue: bObj.swellDepth ?? 45,
        onChange: (val) => {
            bObj.swellDepth = Math.round(val);
            swellDepthLbl.textContent = `Breath Depth ${bObj.swellDepth}%`;
            updateBinauralParameters(bObj, false);
            markSceneModified(true);
        }
    });
    swellDepthRow.appendChild(swellDepthLbl);
    swellDepthRow.appendChild(swellDepthSlider.element);

    // Brightness Filter Wave (Speed & Depth)
    const texRateRow = document.createElement('div');
    texRateRow.className = 'fxRow';
    const texRateLbl = document.createElement('label');
    texRateLbl.textContent = 'Filter Speed';
    const texRateSelect = document.createElement('select');
    texRateSelect.innerHTML = `
        <option value="off">Off (Steady Brightness)</option>
        <option value="32b">32 Beats (Ultra-Slow Wave)</option>
        <option value="16b">16 Beats (Full-Loop Wave)</option>
        <option value="12b">12 Beats (3:4 Polyrhythm)</option>
        <option value="8b">8 Beats (Filter Sweep)</option>
        <option value="4b">4 Beats (Resonant Pulse)</option>
        <option value="2b">2 Beats (Fast Shimmer)</option>
    `;
    texRateSelect.onchange = () => {
        bObj.textureRateKey = texRateSelect.value;
        updateBinauralParameters(bObj, false);
        refreshBinUI();
        markSceneModified(true);
    };
    texRateRow.appendChild(texRateLbl);
    texRateRow.appendChild(texRateSelect);

    const texDepthRow = document.createElement('div');
    texDepthRow.className = 'fxRow';
    const texDepthLbl = document.createElement('label');
    texDepthLbl.textContent = `Filter Depth ${Math.round(bObj.textureDepth ?? 35)}%`;
    texDepthLbl.title = 'How far the Brightness filter sweeps up and down (pair with Resonance!)';
    const texDepthSlider = createRelativeSlider({
        min: 0,
        max: 100,
        initialValue: bObj.textureDepth ?? 35,
        onChange: (val) => {
            bObj.textureDepth = Math.round(val);
            texDepthLbl.textContent = `Filter Depth ${bObj.textureDepth}%`;
            updateBinauralParameters(bObj, false);
            markSceneModified(true);
        }
    });
    texDepthRow.appendChild(texDepthLbl);
    texDepthRow.appendChild(texDepthSlider.element);

    // --- COLLAPSIBLE SINGLE-CYCLE WAVE LAB WITH RESET BUTTON ---
    const labToggleBtn = document.createElement('button');
    labToggleBtn.className = 'fxToggleButton';
    labToggleBtn.style.width = '100%';
    labToggleBtn.style.marginTop = '8px';
    labToggleBtn.style.padding = '5px';
    labToggleBtn.textContent = '🧪 Open Single-Cycle Wave Lab ▾';

    const labBox = document.createElement('div');
    labBox.style.display = 'none';
    labBox.style.marginTop = '8px';
    labBox.style.padding = '8px';
    labBox.style.background = '#f2eff8';
    labBox.style.borderRadius = '6px';
    labBox.style.border = '1px solid #dfd9ec';

    labToggleBtn.onclick = () => {
        const isOpen = labBox.style.display !== 'none';
        labBox.style.display = isOpen ? 'none' : 'block';
        labToggleBtn.textContent = isOpen ? '🧪 Open Single-Cycle Wave Lab ▾' : '🧪 Close Single-Cycle Wave Lab ▴';
    };

    // Wave Lab Top Bar with Reset Button
    const labHeader = document.createElement('div');
    labHeader.style.display = 'flex';
    labHeader.style.justifyContent = 'space-between';
    labHeader.style.alignItems = 'center';
    labHeader.style.marginBottom = '6px';

    const labTitle = document.createElement('span');
    labTitle.style.fontSize = '11px';
    labTitle.style.fontWeight = '700';
    labTitle.style.color = '#4a3d6b';
    labTitle.textContent = 'Harmonic Drawbars (H1–H5)';

    const resetWaveBtn = document.createElement('button');
    resetWaveBtn.className = 'fxToggleButton';
    resetWaveBtn.style.fontSize = '10.5px';
    resetWaveBtn.style.padding = '2px 8px';
    resetWaveBtn.textContent = '↺ Reset Wave';
    resetWaveBtn.title = 'Restore drawbars & dirt to the clean preset defaults';
    resetWaveBtn.onclick = () => {
        const targetPresetKey = (bObj.droneWaveKey !== 'custom' && DRONE_WAVE_PRESETS[bObj.droneWaveKey])
            ? bObj.droneWaveKey
            : (bObj.lastNonCustomPreset || 'harmonium');
        const preset = DRONE_WAVE_PRESETS[targetPresetKey] || DRONE_WAVE_PRESETS.harmonium;

        bObj.droneWaveKey = targetPresetKey;
        bObj.customHarmonics = [...preset.harmonics];
        bObj.customDirt = preset.satDrive;
        bObj.droneResonance = null;
        bObj.droneChorus = null;
        bObj.droneSubMix = null;

        applyBinauralWaveShape(bObj, true);
        updateBinauralParameters(bObj, true);
        refreshBinUI();
        markSceneModified(true);
        setSceneStatus(`Reset Drone Wave to "${preset.name}".`);
    };

    labHeader.appendChild(labTitle);
    labHeader.appendChild(resetWaveBtn);
    labBox.appendChild(labHeader);

    // 0.5x Sub-Octave Bass Drawbar (0% .. 150%)
    const subOctRow = document.createElement('div');
    subOctRow.className = 'fxRow';
    const subOctLbl = document.createElement('label');
    subOctLbl.style.fontSize = '11px';
    subOctLbl.title = '0.5× Sub-Octave Bass (Double-click to reset to preset default)';
    const subOctSlider = createRelativeSlider({
        min: 0,
        max: 150,
        initialValue: typeof bObj.droneSubMix === 'number' ? bObj.droneSubMix : getPresetDefaults().subPct,
        onDoubleClick: () => {
            bObj.droneSubMix = null;
            updateBinauralParameters(bObj, false);
            refreshBinUI();
            markSceneModified(true);
        },
        onChange: (val) => {
            bObj.droneSubMix = Math.round(val);
            subOctLbl.textContent = `Sub-Octave ${bObj.droneSubMix}%`;
            updateBinauralParameters(bObj, false);
            markSceneModified(true);
        }
    });
    subOctRow.appendChild(subOctLbl);
    subOctRow.appendChild(subOctSlider.element);
    labBox.appendChild(subOctRow);

    const drawbarLabels = [
        "H1 • Fundamental",
        "H2 • Octave (Warmth)",
        "H3 • Fifth (Wood/Reed)",
        "H4 • 2nd Octave (Body)",
        "H5 • Tierce (Shimmer)"
    ];
    const drawbarSliders = [];

    if (!Array.isArray(bObj.customHarmonics) || bObj.customHarmonics.length < 6) {
        bObj.customHarmonics = [1.0, 0.45, 0.22, 0.08, 0.0, 0.0];
    }

    drawbarLabels.forEach((lblText, idx) => {
        const dRow = document.createElement('div');
        dRow.className = 'fxRow';
        const dLbl = document.createElement('label');
        dLbl.textContent = lblText;
        dLbl.style.fontSize = '11px';

        const dSld = createRelativeSlider({
            min: 0,
            max: 100,
            initialValue: (bObj.customHarmonics[idx] ?? 0) * 100,
            onChange: (val) => {
                bObj.customHarmonics[idx] = Math.round(val) / 100;
                bObj.droneWaveKey = 'custom';
                waveSelect.value = 'custom';
                applyBinauralWaveShape(bObj, false);
                markSceneModified(true);
            }
        });
        drawbarSliders.push(dSld);
        dRow.appendChild(dLbl);
        dRow.appendChild(dSld.element);
        labBox.appendChild(dRow);
    });

    const dirtRow = document.createElement('div');
    dirtRow.className = 'fxRow';
    const dirtLbl = document.createElement('label');
    dirtLbl.textContent = 'Tube Dirt';
    dirtLbl.style.fontSize = '11px';
    const dirtSlider = createRelativeSlider({
        min: 1.0,
        max: 3.5,
        initialValue: bObj.customDirt ?? 1.9,
        onChange: (val) => {
            bObj.customDirt = Math.round(val * 100) / 100;
            bObj.droneWaveKey = 'custom';
            waveSelect.value = 'custom';
            applyBinauralWaveShape(bObj, false);
            markSceneModified(true);
        }
    });
    dirtRow.appendChild(dirtLbl);
    dirtRow.appendChild(dirtSlider.element);
    labBox.appendChild(dirtRow);

    drawer.appendChild(toneRow);
    drawer.appendChild(resRow);
    drawer.appendChild(texRateRow);
    drawer.appendChild(texDepthRow);
    drawer.appendChild(swellRateRow);
    drawer.appendChild(swellDepthRow);
    drawer.appendChild(labToggleBtn);
    drawer.appendChild(labBox);

    function refreshBinUI() {
        muteBtn.textContent = bObj.isMuted ? 'Unmute' : 'Mute';
        muteBtn.classList.toggle('active', bObj.isMuted);
        row.classList.toggle('is-muted', !!bObj.isMuted);
        carrierSelect.value = String(bObj.baseFreq);
        waveSelect.value = bObj.droneWaveKey || 'harmonium';

        populateBeatOptions();

        const fL = parseFloat(bObj.baseFreq) || 108;
        const offsetHz = getTempoLockedBinauralHz(bObj.beatHz);
        const fR = (fL + offsetHz).toFixed(1);
        sub.textContent = `• L: ${fL}Hz / R: ${fR}Hz`;

        chainToggleBtn.textContent = flowChain.enabled ? '⛓ Chain: ON' : '⛓ Chain: OFF';
        chainToggleBtn.classList.toggle('active', flowChain.enabled);
        syncDrumsChk.checked = !!flowChain.syncDrums;
        stagesContainer.style.opacity = flowChain.enabled ? '1.0' : '0.65';

        if (flowChain.enabled) {
            const curStg = flowChain.stages[activeChainStage] || flowChain.stages.A;
            const totalL = Math.max(0.5, parseFloat(curStg.loops) || 1);
            const isHalfMode = (totalL % 1 !== 0);
            const safeElapsed = Math.max(0, chainLoopsElapsedInStage);
            const curL = isHalfMode
                ? Math.min(totalL, Math.round((safeElapsed + 0.5) * 10) / 10)
                : Math.min(totalL, Math.floor(safeElapsed) + 1);
            const isRunningNow = (window.remoteRole === 'controller') ? !!window.remoteHostIsPlaying : isEngineRunning;
            chainStatusBadge.textContent = isRunningNow
                ? `Stage ${activeChainStage} (${curL}/${totalL})`
                : `Ready: Stage ${activeChainStage} (×${totalL})`;
        } else {
            chainStatusBadge.textContent = 'Manual Pitch & Groove';
        }

        const dynStageFeels = getDynamicFeelOptions(currentMasterGroove, null, true);
        CHAIN_STAGE_KEYS.forEach(sKey => {
            const refs = stageRowRefs[sKey];
            const stg = flowChain.stages[sKey];
            if (!refs || !stg) return;

            refs.sFeelSel.innerHTML = '';
            Object.keys(dynStageFeels).forEach(fKey => {
                if (sKey === 'A' && fKey === 'skip') return;
                const opt = document.createElement('option');
                opt.value = fKey;
                opt.textContent = dynStageFeels[fKey];
                refs.sFeelSel.appendChild(opt);
            });

            if (!dynStageFeels[stg.feel] || (sKey === 'A' && stg.feel === 'skip')) {
                stg.feel = 'main';
            }

            refs.sFeelSel.value = stg.feel || (sKey === 'A' ? 'main' : 'skip');
            refs.sFreqSel.value = String(stg.freq || 108);
            refs.sLoopSel.value = String(stg.loops || 1);

            const isSkipped = (stg.feel === 'skip');
            const isCurrent = flowChain.enabled && (activeChainStage === sKey) && !isSkipped;

            refs.sFreqSel.disabled = isSkipped;
            refs.sLoopSel.disabled = isSkipped;
            refs.sRow.style.opacity = isSkipped ? '0.45' : '1.0';
            refs.sRow.style.background = isCurrent ? '#e6dff5' : 'transparent';
            refs.sBadge.style.color = isCurrent ? '#2c1e4a' : '#665c80';
            refs.sBadge.textContent = isCurrent ? `▶ ${sKey}` : `Stg ${sKey}`;
        });

        const pDefs = getPresetDefaults();
        const curRes = typeof bObj.droneResonance === 'number' ? bObj.droneResonance : pDefs.resPct;
        const curSub = typeof bObj.droneSubMix === 'number' ? bObj.droneSubMix : pDefs.subPct;
        const curTexDepth = Math.round(bObj.textureDepth ?? SOUND.binaural.defaults.textureDepth);
        const curSwellDepth = Math.round(bObj.swellDepth ?? SOUND.binaural.defaults.swellDepth);

        volSlider.setValue(bObj.storedVolume);
        droneMixSlider.setValue(bObj.warmth ?? SOUND.binaural.defaults.droneVol);
        reverbSlider.setValue(bObj.storedReverb || 0);
        toneSlider.setValue(bObj.droneTone ?? SOUND.binaural.defaults.brightness);
        toneLbl.textContent = `Brightness ${Math.round(bObj.droneTone ?? SOUND.binaural.defaults.brightness)}%`;
        resSlider.setValue(curRes);
        resLbl.textContent = `Resonance ${curRes}%`;
        subOctSlider.setValue(curSub);
        subOctLbl.textContent = `Sub-Octave ${curSub}%`;
        swellRateSelect.value = bObj.swellRateKey || SOUND.binaural.defaults.swellRateKey;
        swellDepthSlider.setValue(curSwellDepth);
        swellDepthLbl.textContent = `Breath Swell ${curSwellDepth}%`;
        texRateSelect.value = bObj.textureRateKey || SOUND.binaural.defaults.textureRateKey;
        texDepthSlider.setValue(curTexDepth);
        texDepthLbl.textContent = `Filter Depth ${curTexDepth}%`;

        if (Array.isArray(bObj.customHarmonics)) {
            drawbarSliders.forEach((sld, idx) => {
                sld.setValue((bObj.customHarmonics[idx] ?? 0) * 100);
            });
        }
        dirtSlider.setValue(bObj.customDirt ?? 1.9);

        const hasFx = (bObj.warmth > 0) || (bObj.swellRateKey !== "off" && bObj.swellDepth > 0) || (bObj.textureRateKey !== "off" && bObj.textureDepth > 0);
        fxBtn.classList.toggle('has-fx', hasFx);
        updateQuickMixButtonsUI();
        if (typeof window.refreshLabSequencerToolbarUI === 'function') {
            window.refreshLabSequencerToolbarUI();
        }
    }

    bObj.ui = { refreshUI: refreshBinUI };
    refreshBinUI();

    row.appendChild(volumeRow);
    row.appendChild(droneMixRow);
    row.appendChild(reverbRow);
    row.appendChild(drawer);
    return row;
}

function renderAmbientMixer() {
    const container = document.getElementById('ambientTrackContainer');
    if (!container) return;
    container.innerHTML = '';

    // 1. Always render the Stereo Binaural & 3-Stage Chain Synth at the top
    if (binauralTrack) {
        container.appendChild(buildBinauralRow(binauralTrack));
    }

    // 2. Render Shared Nature / Atmosphere Stems (Fire, Rain, Wind, Ice, etc.)
    if (ambientTrackNames.length === 0) {
        const notice = document.createElement('p');
        notice.className = 'emptyNotice';
        notice.textContent = 'Add nature files (Fire, Rain, Wind, Ice) to Samples/Ambient.';
        container.appendChild(notice);
        updateHarmonyBadgeUI();
        return;
    }

    const natDiv = document.createElement('div');
    natDiv.className = 'subSectionDivider';
    natDiv.textContent = '🌿 Nature & Atmosphere';
    container.appendChild(natDiv);

    ambientTrackNames.forEach(name => {
        container.appendChild(buildSequencerOrAmbientRow(name, ambientFX[name], 'ambient'));
    });
    updateHarmonyBadgeUI();
}

function updateTracklistDisplay() {
    // Hide legacy multi-project buttons if present in HTML
    document.querySelectorAll(".projectButton").forEach(btn => {
        btn.style.display = "none";
    });
    const el = document.getElementById('currentTracklistDisplay');
    if (el) el.innerText = `Fullvinyasa Engine v4.5.7 • Flow & Pranayama Sanctuary`;
}

function setLoadingState(isLoading, message = "Loading samples & nature stems...") {
    const loaderEl = document.getElementById('loader');
    const playBtn = document.getElementById('playStopButton');
    const seqPanel = document.getElementById('sequencerContainer');
    const ambientPanel = document.getElementById('ambientTrackContainer');

    if (loaderEl) {
        loaderEl.style.display = isLoading ? 'block' : 'none';
        loaderEl.textContent = message;
    }

    if (playBtn) {
        if (isLoading && window.remoteRole !== 'controller') {
            playBtn.disabled = true;
            playBtn.textContent = "Loading Assets...";
        } else {
            playBtn.disabled = false;
            const isRunningNow = (window.remoteRole === 'controller') ? !!window.remoteHostIsPlaying : isEngineRunning;
            renderPlayStopButtonLabel(isRunningNow);
        }
    }

    [seqPanel, ambientPanel].forEach(panel => {
        if (panel) {
            panel.classList.toggle('mixer-loading', isLoading);
        }
    });
}

// --- 15. EVENT LISTENERS, AUTH SYNC, PWA INSTALL & INITIALIZATION ---
let deferredPWAInstallPrompt = null;

function isRunningStandalonePWA() {
    return (
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true
    );
}

function syncPWAInstallButtonsUI() {
    const installed = isRunningStandalonePWA();
    const headerRow = document.getElementById('pwaHeaderInstallRow');
    const menuBtn = document.getElementById('pwaMenuInstallBtn');
    const headerBtn = document.getElementById('pwaInstallBtn');

    if (headerRow) {
        headerRow.style.display = installed ? 'none' : 'flex';
    }
    if (menuBtn) {
        menuBtn.style.display = installed ? 'none' : 'flex';
    }
    if (!installed && headerBtn) {
        headerBtn.innerHTML = deferredPWAInstallPrompt
            ? '<span>📲 Install Fullvinyasa App (1-Tap)</span>'
            : '<span>📲 Save to Home Screen (Full-Screen App)</span>';
    }
}

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPWAInstallPrompt = e;
    syncPWAInstallButtonsUI();
});

window.addEventListener('appinstalled', () => {
    deferredPWAInstallPrompt = null;
    syncPWAInstallButtonsUI();
    setSceneStatus('✓ Fullvinyasa installed to your Home Screen!');
});

window.triggerPWAInstallAction = async function () {
    if (deferredPWAInstallPrompt) {
        try {
            deferredPWAInstallPrompt.prompt();
            const choice = await deferredPWAInstallPrompt.userChoice;
            if (choice && choice.outcome === 'accepted') {
                deferredPWAInstallPrompt = null;
                syncPWAInstallButtonsUI();
            }
            return;
        } catch (err) {
            console.warn('[PWA] Install prompt fallback:', err);
        }
    }

    const modal = document.getElementById('pwaInstallGuideModal');
    if (modal) {
        modal.classList.add('visible');
    }
};

window.closePWAInstallModal = function (evt) {
    if (evt && evt.target && evt.target.id && evt.target.id !== 'pwaInstallGuideModal') return;
    const modal = document.getElementById('pwaInstallGuideModal');
    if (modal) {
        modal.classList.remove('visible');
    }
};

function applyStudioTheme(isDark, broadcastToPeer = false) {
    document.body.classList.toggle('theme-dark', !!isDark);
    const btn = document.getElementById('modeBtnTheme');
    if (btn) {
        btn.textContent = isDark ? '☀️' : '🌙';
        btn.title = isDark ? 'Switch to Light Sanctuary Theme' : 'Switch to Dark Sanctuary / OBS Theme';
    }
    try {
        localStorage.setItem('fv_theme_mode', isDark ? 'dark' : 'light');
    } catch (e) { }
    if (broadcastToPeer && window.remoteRole && !window.isApplyingRemoteState) {
        sendRawRemotePacket({ type: 'THEME_SYNC', isDark: !!isDark });
    }
}

window.toggleStudioTheme = function () {
    const nextDark = !document.body.classList.contains('theme-dark');
    applyStudioTheme(nextDark, true);
};

function setupPWAOfflineAndServiceWorker() {
    const savedTheme = localStorage.getItem('fv_theme_mode');
    if (savedTheme === 'dark') {
        applyStudioTheme(true, false);
    }
    syncPWAInstallButtonsUI();

    const offlineBadge = document.getElementById('pwaOfflineBadge');
    const updateOnlineUI = () => {
        if (!offlineBadge) return;
        offlineBadge.classList.toggle('visible', !navigator.onLine);
    };
    window.addEventListener('online', updateOnlineUI);
    window.addEventListener('offline', updateOnlineUI);
    updateOnlineUI();

    if ('serviceWorker' in navigator) {
        let reloadedForNewSW = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!shalaAccessGranted || reloadedForNewSW || isEngineRunning) return;
            reloadedForNewSW = true;
            loadUnifiedEngine();
        });
        navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
            .then((reg) => reg.update().catch(() => { }))
            .catch(() => { });
    }
}

// ============================================================================
// 15b. SCHOOL OF LILA ACCOUNT & DIGITAL SHALA ACCESS GATE
//      - Requires a real signed-in Firebase account (no anonymous/guest access)
//      - Uses shared ../core/firebase-init.js (requireShalaLogin) when deployed under /looper/
//      - Yields auth completely to host app when embedded inside /studio/ or /shala/
// ============================================================================
function isEmbeddedInHostApp() {
    const path = (window.location && window.location.pathname) ? window.location.pathname : '';
    return /^\/(studio|shala)(\/|$)/i.test(path);
}

let shalaAccessGranted = isEmbeddedInHostApp();
let shalaEngineBooted = false;
let shalaAuthGateStarted = false;
let shalaProfileUnsubscribe = null;

function hasDigitalShalaAccess(profile) {
    const p = (profile && typeof profile === 'object') ? profile : {};
    return (
        BETA_OPEN_ACCESS ||
        ['active', 'grandfathered'].includes(p.subscriptionStatus) ||
        p.isPillar === true ||
        p.role === 'teacher' ||
        p.role === 'ambassador' ||
        p.isAmbassador === true
    );
}

function extractShalaAuthPayload(firstArg, secondArg) {
    if (!firstArg) return { user: null, profile: null };
    if (typeof firstArg === 'object' && 'user' in firstArg) {
        return {
            user: firstArg.user || null,
            profile: firstArg.profile || firstArg.userData || firstArg.data || null
        };
    }
    return {
        user: firstArg,
        profile: (secondArg && typeof secondArg === 'object') ? secondArg : null
    };
}

function ensureShalaAccessGateElement() {
    let gate = document.getElementById('shalaAccessGate');
    if (gate) return gate;

    gate = document.createElement('div');
    gate.id = 'shalaAccessGate';
    gate.className = 'shalaAccessGate';

    const loading = document.createElement('div');
    loading.id = 'shalaGateLoading';
    loading.className = 'shalaGateLoading';
    loading.textContent = 'Checking your account…';

    const card = document.createElement('div');
    card.id = 'shalaGateCard';
    card.className = 'shalaGateCard';

    const msg = document.createElement('p');
    msg.id = 'shalaGateMessage';
    msg.className = 'shalaGateMessage';
    msg.textContent = 'Your Digital Shala membership is not active yet';

    const link = document.createElement('a');
    link.id = 'shalaGateProfileLink';
    link.className = 'shalaGateBtn';
    link.href = '/profile/';
    link.textContent = 'Go to Profile';

    card.appendChild(msg);
    card.appendChild(link);
    gate.appendChild(loading);
    gate.appendChild(card);
    if (document.body) {
        document.body.insertBefore(gate, document.body.firstChild);
    }
    return gate;
}

function showShalaGateCard(messageText, actionHref = '/profile/', buttonText = 'Go to Profile') {
    const gate = ensureShalaAccessGateElement();
    const msgEl = document.getElementById('shalaGateMessage');
    const linkEl = document.getElementById('shalaGateProfileLink');
    if (msgEl) msgEl.textContent = messageText;
    if (linkEl) {
        linkEl.href = actionHref;
        linkEl.textContent = buttonText;
    }
    if (document.body) {
        document.body.classList.remove('shala-auth-pending');
        document.body.classList.add('shala-auth-denied');
    }
    if (gate) gate.style.display = 'flex';
}

function stopAudioOnAccessRevoked() {
    if (isEngineRunning) {
        if (typeof stopAllPlayback === 'function') {
            try { stopAllPlayback(); } catch (e) { }
        } else if (typeof combinedTogglePlayStop === 'function') {
            try { combinedTogglePlayStop(); } catch (e) { }
        }
    }
}

async function waitForCompatAuthHydration(timeoutMs = 1500) {
    if (!firebase || !firebase.auth) return null;
    const authInst = firebase.auth();
    if (typeof authInst.authStateReady === 'function') {
        try {
            await authInst.authStateReady();
        } catch (e) { }
        return authInst.currentUser || null;
    }
    if (authInst.currentUser) return authInst.currentUser;
    return new Promise((resolve) => {
        let done = false;
        const finish = (u) => {
            if (done) return;
            done = true;
            if (typeof unsub === 'function') {
                try { unsub(); } catch (e) { }
            }
            resolve(u || null);
        };
        const timer = setTimeout(() => finish(authInst.currentUser), timeoutMs);
        const unsub = authInst.onAuthStateChanged((u) => {
            clearTimeout(timer);
            finish(u);
        });
    });
}

function redirectToShalaProfileLogin() {
    // When embedded inside /studio/ or /shala/, never redirect — let the host app manage auth.
    if (isEmbeddedInHostApp()) return;

    stopAudioOnAccessRevoked();
    const host = (window.location && window.location.hostname) ? window.location.hostname : '';
    const path = (window.location && window.location.pathname) ? window.location.pathname : '/looper/';
    const search = (window.location && window.location.search) ? window.location.search : '';
    const hash = (window.location && window.location.hash) ? window.location.hash : '';
    // On AI Studio preview containers (*.run.app) or if a dev server rewrote /profile/ back here,
    // /profile/ does not exist locally — show the calm sign-in card instead of looping or breaking relative scripts.
    if (/\.run\.app$/i.test(host) || /^\/profile(\/|$)/i.test(path)) {
        showShalaGateCard(
            'Sign in with your School of Lila account to use the Looper',
            'https://the-school-of-lila.web.app/profile/',
            'Sign In at Profile'
        );
        return;
    }
    window.location.replace('/profile/?returnTo=' + encodeURIComponent(path + search + hash));
}

async function grantShalaAccessAndBoot(user, isUpdate = false) {
    shalaAccessGranted = true;
    currentUser = user;

    const gate = document.getElementById('shalaAccessGate');
    if (gate) gate.style.display = 'none';
    if (document.body) {
        document.body.classList.remove('shala-auth-pending', 'shala-auth-denied');
    }

    if (!shalaEngineBooted) {
        shalaEngineBooted = true;
        await waitForCompatAuthHydration();
        await loadUnifiedEngine();
        checkAutoRemoteUrlParam();
        checkFirstVisitOnboardingTour();
        return;
    }

    if (!isUpdate && assetsReady) {
        const hasNoLoadedSamples =
            ambientTrackNames.length === 0 &&
            Object.keys(sampleLibrary.Kick || {}).length === 0 &&
            Object.keys(sampleLibrary.Perc || {}).length === 0;
        if (hasNoLoadedSamples && !isEngineRunning) {
            await loadUnifiedEngine();
            return;
        }
        await loadScenesForUnifiedEngine();
        if (!isEngineRunning) {
            applySceneState(activeScene, false);
        }
        setSceneStatus('Synced presets for your account.');
    }
}

async function handleShalaAuthEvaluation(firstArg, secondArg, isUpdate = false) {
    if (isEmbeddedInHostApp()) return;

    const { user, profile: incomingProfile } = extractShalaAuthPayload(firstArg, secondArg);

    // Strictly require a real signed-in account — never allow anonymous or guest access
    if (!user || !user.uid || user.isAnonymous) {
        shalaAccessGranted = false;
        currentUser = null;
        redirectToShalaProfileLogin();
        return;
    }

    currentUser = user;
    let profile = incomingProfile;

    // If profile wasn't supplied by requireShalaLogin, wait for compat auth then read users/{uid}
    if (!profile && db) {
        await waitForCompatAuthHydration();
        try {
            const snap = await db.collection('users').doc(user.uid).get();
            profile = (snap && snap.exists) ? (snap.data() || {}) : {};
        } catch (err) {
            console.warn('[ShalaAuth] Could not read users/' + user.uid + ':', err);
            profile = {};
        }
    }

    const hasDigitalShala = hasDigitalShalaAccess(profile);
    if (!hasDigitalShala) {
        shalaAccessGranted = false;
        stopAudioOnAccessRevoked();
        showShalaGateCard(
            'Your Digital Shala membership is not active yet',
            '/profile/',
            'Go to Profile'
        );
        return;
    }

    await grantShalaAccessAndBoot(user, isUpdate);
}

function startFallbackFirebaseAuthGate() {
    if (isEmbeddedInHostApp()) return;
    if (!firebase || !firebase.auth) {
        redirectToShalaProfileLogin();
        return;
    }

    firebase.auth().onAuthStateChanged((user) => {
        if (typeof shalaProfileUnsubscribe === 'function') {
            try { shalaProfileUnsubscribe(); } catch (e) { }
            shalaProfileUnsubscribe = null;
        }

        if (!user || !user.uid || user.isAnonymous) {
            shalaAccessGranted = false;
            currentUser = null;
            redirectToShalaProfileLogin();
            return;
        }

        currentUser = user;
        let hasSeenFirstProfile = false;

        if (db && typeof db.collection === 'function') {
            shalaProfileUnsubscribe = db.collection('users').doc(user.uid).onSnapshot(
                (snap) => {
                    const profile = (snap && snap.exists) ? (snap.data() || {}) : {};
                    const isUpdate = hasSeenFirstProfile;
                    hasSeenFirstProfile = true;
                    handleShalaAuthEvaluation(user, profile, isUpdate);
                },
                (err) => {
                    console.warn('[ShalaAuth] Firestore profile snapshot error:', err);
                    const isUpdate = hasSeenFirstProfile;
                    hasSeenFirstProfile = true;
                    handleShalaAuthEvaluation(user, {}, isUpdate);
                }
            );
        } else {
            handleShalaAuthEvaluation(user, {}, false);
        }
    });
}

async function initShalaAuthGate() {
    if (shalaAuthGateStarted) return;
    shalaAuthGateStarted = true;

    // Embedded audio engine mode inside /studio/ or /shala/:
    // Do NOT run the standalone auth gate or redirect — let the host app manage auth.
    if (isEmbeddedInHostApp()) {
        shalaAccessGranted = true;
        const authUser = await waitForCompatAuthHydration();
        currentUser = (authUser && !authUser.isAnonymous) ? authUser : null;
        if (firebase && firebase.auth) {
            firebase.auth().onAuthStateChanged((user) => {
                currentUser = (user && !user.isAnonymous) ? user : null;
            });
        }
        if (!shalaEngineBooted) {
            shalaEngineBooted = true;
            await loadUnifiedEngine();
        }
        return;
    }

    try {
        const coreInitUrl = new URL('../core/firebase-init.js', window.location.href).href;
        const mod = await import(/* @vite-ignore */ coreInitUrl);
        if (mod && typeof mod.requireShalaLogin === 'function') {
            mod.requireShalaLogin({
                onReady: (arg1, arg2) => handleShalaAuthEvaluation(arg1, arg2, false),
                onUpdate: (arg1, arg2) => handleShalaAuthEvaluation(arg1, arg2, true)
            });
            return;
        }
    } catch (err) {
        // ../core/firebase-init.js is hosted alongside /looper/ on School of Lila;
        // fall back cleanly to Firebase Auth onAuthStateChanged when running standalone.
    }

    startFallbackFirebaseAuthGate();
}

// ============================================================================
// 16. STUDIO HOST & MAT REMOTE CONTROL ENGINE (PeerJS P2P + WSS Hotel Wi-Fi Relay)
//     - Laptop ("host"): Runs the Web Audio synthesis & speakers.
//     - Phone on Mat ("controller"): 100% silent wireless controller for the entire Practice UI.
// ============================================================================
window.remoteRole = null; // null | 'host' | 'controller'
window.remoteRoomCode = null;
window.remoteHostIsPlaying = false;
window.isApplyingRemoteState = false;
window.currentPromptTargetScene = null;
window.lastBreathBoxState = null;
window.lastBreathSubState = null;
window.lastNostrilState = null;

const remoteNodeId = 'node-' + Math.random().toString(36).slice(2, 10);
const seenRemoteMsgIds = new Set();
let remotePeerInstance = null;
let remotePeerConnections = [];
let remoteHostPeerConn = null;
let remoteMqttClient = null;
let remoteBroadcastChan = null;
let remoteMixSyncTimer = null;
let remoteConnectedCount = 0;
let remoteControllerCountdownTimer = null;

function generate4DigitRoomCode() {
    let saved = sessionStorage.getItem('fv_remote_host_code');
    if (!saved || !/^\d{4}$/.test(saved)) {
        saved = String(Math.floor(1000 + Math.random() * 9000));
        sessionStorage.setItem('fv_remote_host_code', saved);
    }
    return saved;
}

window.regenerateHostRoomCode = function () {
    const nextCode = String(Math.floor(1000 + Math.random() * 9000));
    sessionStorage.setItem('fv_remote_host_code', nextCode);
    const codeEl = document.getElementById('remoteHostCodeDisplay');
    if (codeEl) codeEl.textContent = nextCode;
    if (window.remoteRole === 'host') {
        window.startRemoteHostSession(nextCode);
    } else {
        renderRemoteQrCode(nextCode);
    }
};

function getRemoteDirectUrl(code) {
    let origin = window.location.origin;
    // In AI Studio Editor Preview, 'ais-dev-' is locked to the desktop iframe; use 'ais-pre-' (Shared App URL) so external devices have a valid link
    if (origin.includes('://ais-dev-')) {
        origin = origin.replace('://ais-dev-', '://ais-pre-');
    }
    let path = window.location.pathname || '/looper/';
    if (/\/index\.html$/i.test(path)) {
        path = path.replace(/\/index\.html$/i, '/');
    }
    return `${origin}${path}?remote=${encodeURIComponent(code)}`;
}

function renderRemoteQrCode(code) {
    const wrap = document.getElementById('remoteQrCanvasWrap');
    if (!wrap) return;
    wrap.innerHTML = '';
    const targetUrl = getRemoteDirectUrl(code);
    let rendered = false;

    if (typeof window.QRCode === 'function') {
        try {
            const level = (window.QRCode.CorrectLevel && typeof window.QRCode.CorrectLevel.L === 'number')
                ? window.QRCode.CorrectLevel.L
                : 1;
            new window.QRCode(wrap, {
                text: targetUrl,
                width: 156,
                height: 156,
                colorDark: '#1b4332',
                colorLight: '#ffffff',
                correctLevel: level
            });
            rendered = wrap.children.length > 0;
        } catch (e) {
            console.warn('[Remote] QRCode.js render error, using image fallback:', e);
        }
    }

    if (!rendered) {
        const fallbackImg = document.createElement('img');
        fallbackImg.alt = `Room ${code} QR Code`;
        fallbackImg.width = 156;
        fallbackImg.height = 156;
        fallbackImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=156x156&margin=4&color=1b4332&data=${encodeURIComponent(targetUrl)}`;
        wrap.appendChild(fallbackImg);
    }
}

window.copyRemoteDirectLink = function () {
    const code = window.remoteRoomCode || generate4DigitRoomCode();
    const url = getRemoteDirectUrl(code);
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
            setRemoteModalStatus(`✓ Copied Remote Link for Room #${code}!`);
        }).catch(() => {
            setRemoteModalStatus(`Link: ${url}`);
        });
    } else {
        setRemoteModalStatus(`Link: ${url}`);
    }
};

function setRemoteModalStatus(msg, isError = false) {
    const el = document.getElementById('remoteModalStatusText');
    if (!el) return;
    el.textContent = msg;
    el.style.color = isError ? '#b91c1c' : '#2d5a43';
}

let forceShowRemoteQr = false;

window.toggleRemoteQrVisibility = function () {
    forceShowRemoteQr = !forceShowRemoteQr;
    updateRemoteHeaderUI();
};

function updateRemoteHeaderUI() {
    const btn = document.getElementById('modeBtnRemote');
    const banner = document.getElementById('remoteActiveBanner');
    const bannerTxt = document.getElementById('remoteActiveBannerText');
    const disBtn = document.getElementById('remoteDisconnectBtn');
    const roleBtnHost = document.getElementById('roleBtnHost');
    const roleBtnController = document.getElementById('roleBtnController');
    const codeEl = document.getElementById('remoteHostCodeDisplay');
    const qrContainer = document.getElementById('remoteQrContainer');
    const toggleQrBtn = document.getElementById('remoteToggleQrBtn');

    if (codeEl && window.remoteRoomCode) {
        codeEl.textContent = window.remoteRoomCode;
    }

    const isPaired = (remoteConnectedCount > 0) || (window.remoteRole === 'controller');
    if (qrContainer && toggleQrBtn) {
        if (isPaired) {
            toggleQrBtn.style.display = 'inline-block';
            qrContainer.style.display = forceShowRemoteQr ? 'flex' : 'none';
            toggleQrBtn.textContent = forceShowRemoteQr ? '▴ Hide QR' : '📱 Show QR';
        } else {
            toggleQrBtn.style.display = 'none';
            qrContainer.style.display = 'flex';
        }
    }

    if (btn) {
        btn.classList.remove('remote-host-active', 'remote-controller-active');
        if (window.remoteRole === 'host') {
            btn.classList.add('remote-host-active');
            btn.textContent = `🔊 Host #${window.remoteRoomCode}`;
        } else if (window.remoteRole === 'controller') {
            btn.classList.add('remote-controller-active');
            btn.textContent = `📱 Remote #${window.remoteRoomCode}`;
        } else {
            btn.textContent = '📡 Remote';
        }
    }

    if (banner && bannerTxt) {
        banner.classList.remove('visible', 'role-host', 'role-controller');
        if (window.remoteRole === 'controller') {
            banner.classList.add('visible', 'role-controller');
            bannerTxt.textContent = `📱 MAT REMOTE (#${window.remoteRoomCode}) • Controlling Speakers (Muted Here)`;
        } else if (window.remoteRole === 'host') {
            banner.classList.add('visible', 'role-host');
            bannerTxt.textContent = remoteConnectedCount > 0
                ? `🔊 SPEAKERS (#${window.remoteRoomCode}) • ✓ Mat Remote Paired`
                : `🔊 SPEAKERS (#${window.remoteRoomCode}) • Waiting for other device...`;
        }
    }

    if (roleBtnHost && roleBtnController) {
        roleBtnHost.classList.toggle('active-host', window.remoteRole !== 'controller');
        roleBtnController.classList.toggle('active-controller', window.remoteRole === 'controller');
    }

    if (disBtn) {
        disBtn.style.display = window.remoteRole ? 'block' : 'none';
    }
}

window.applyLocalRoleState = function (targetRole) {
    window.remoteRole = targetRole;
    if (targetRole === 'host') {
        const ctx = ensureAudioContext();
        if (ctx && ctx.state === 'suspended') {
            ctx.resume().catch(() => { });
        }
        ensureMasterBuses();
        if (masterTrimGain && audioContext) {
            masterTrimGain.gain.setValueAtTime(currentMasterTrim, audioContext.currentTime);
        }
        renderPlayStopButtonLabel(isEngineRunning);
    } else if (targetRole === 'controller') {
        if (isEngineRunning) {
            stopAllPlayback();
            stopSessionElapsedTicker();
        }
        ensureMasterBuses();
        if (masterTrimGain && audioContext) {
            masterTrimGain.gain.setValueAtTime(0, audioContext.currentTime);
        }
        document.documentElement.style.scrollBehavior = '';
        document.documentElement.style.scrollSnapType = '';
        setLoadingState(false);
    }
    updateRemoteHeaderUI();
};

window.setMyDeviceRole = function (targetRole, broadcastToPeer = true) {
    if (targetRole !== 'host' && targetRole !== 'controller') return;

    if (!window.remoteRoomCode) {
        const code = generate4DigitRoomCode();
        if (targetRole === 'host') {
            window.startRemoteHostSession(code);
        } else {
            window.connectToHostAsController(code);
        }
        return;
    }

    window.applyLocalRoleState(targetRole);

    if (broadcastToPeer) {
        const peerTargetRole = targetRole === 'host' ? 'controller' : 'host';
        sendRawRemotePacket({
            type: 'ROLE_ASSIGN',
            peerTargetRole
        });
    }

    if (targetRole === 'host') {
        setRemoteModalStatus(`🔊 This device is now SPEAKERS (Plays Audio) in Room #${window.remoteRoomCode}.`);
        setSceneStatus(`🔊 This device is now playing audio (Speakers #${window.remoteRoomCode}).`);
        setTimeout(() => {
            if (window.remoteRole === 'host') window.broadcastHostFullState();
        }, 120);
    } else {
        setRemoteModalStatus(`📱 This device is now MAT REMOTE (Silent Controller) in Room #${window.remoteRoomCode}.`);
        setSceneStatus(`📱 This device is now Mat Remote (#${window.remoteRoomCode}). Local audio muted.`);
        setTimeout(() => {
            if (window.remoteRole === 'controller') sendRawRemotePacket({ type: 'HELLO_FROM_REMOTE' });
        }, 120);
    }
};

window.swapRemoteRoles = function () {
    if (!window.remoteRole) {
        window.openRemoteControlModal();
        return;
    }
    const nextRole = window.remoteRole === 'host' ? 'controller' : 'host';
    window.setMyDeviceRole(nextRole, true);
};

window.openRemoteControlModal = function () {
    const code = window.remoteRoomCode || generate4DigitRoomCode();
    const codeEl = document.getElementById('remoteHostCodeDisplay');
    if (codeEl) codeEl.textContent = code;

    const joinInput = document.getElementById('remoteJoinCodeInput');
    if (joinInput && !joinInput.value) {
        const lastJoined = localStorage.getItem('fv_last_remote_code');
        if (lastJoined && lastJoined !== code) joinInput.value = lastJoined;
    }

    // Show modal BEFORE rendering QR canvas so the container has non-zero layout dimensions
    const modal = document.getElementById('remoteControlModal');
    if (modal) modal.classList.add('visible');

    // Automatically make the room live as soon as the modal opens so scanning the QR or typing the code works immediately!
    if (!window.remoteRole) {
        window.startRemoteHostSession(code);
    } else {
        renderRemoteQrCode(window.remoteRoomCode);
        updateRemoteHeaderUI();
    }
};

window.closeRemoteControlModal = function (evt) {
    if (evt && evt.target && evt.target.id && evt.target.id !== 'remoteControlModal') return;
    const modal = document.getElementById('remoteControlModal');
    if (modal) modal.classList.remove('visible');
};

function cleanupRemoteTransports() {
    if (remoteMixSyncTimer) {
        clearTimeout(remoteMixSyncTimer);
        remoteMixSyncTimer = null;
    }
    if (remoteControllerCountdownTimer) {
        clearInterval(remoteControllerCountdownTimer);
        remoteControllerCountdownTimer = null;
    }
    remotePeerConnections.forEach(c => { try { c.close(); } catch (e) { } });
    remotePeerConnections = [];
    if (remoteHostPeerConn) {
        try { remoteHostPeerConn.close(); } catch (e) { }
        remoteHostPeerConn = null;
    }
    if (remotePeerInstance) {
        try { remotePeerInstance.destroy(); } catch (e) { }
        remotePeerInstance = null;
    }
    if (remoteMqttClient) {
        try { remoteMqttClient.end(true); } catch (e) { }
        remoteMqttClient = null;
    }
    if (remoteBroadcastChan) {
        try { remoteBroadcastChan.close(); } catch (e) { }
        remoteBroadcastChan = null;
    }
    remoteConnectedCount = 0;
}

window.disconnectRemoteSession = function () {
    const prevRole = window.remoteRole;
    cleanupRemoteTransports();
    window.remoteRole = null;
    window.remoteRoomCode = null;
    window.remoteHostIsPlaying = false;

    if (prevRole === 'controller') {
        if (masterTrimGain && audioContext) {
            masterTrimGain.gain.setValueAtTime(currentMasterTrim, audioContext.currentTime);
        }
        renderPlayStopButtonLabel(isEngineRunning);
        setSceneStatus('Disconnected Mat Remote. Local phone audio restored.');
    } else if (prevRole === 'host') {
        document.documentElement.style.scrollBehavior = '';
        document.documentElement.style.scrollSnapType = '';
        setSceneStatus('Stopped Studio Host session.');
    }

    setRemoteModalStatus('Remote session disconnected.');
    updateRemoteHeaderUI();
};

function sendRawRemotePacket(packet) {
    if (!window.remoteRoomCode) return;
    const msg = {
        ...packet,
        roomCode: window.remoteRoomCode,
        senderId: remoteNodeId,
        msgId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    };
    seenRemoteMsgIds.add(msg.msgId);
    if (seenRemoteMsgIds.size > 300) {
        const first = seenRemoteMsgIds.values().next().value;
        seenRemoteMsgIds.delete(first);
    }

    // 1. PeerJS WebRTC DataChannel (ultra-low latency P2P, symmetric across role swaps)
    remotePeerConnections.forEach(conn => {
        if (conn && conn.open) {
            try { conn.send(msg); } catch (e) { }
        }
    });
    if (remoteHostPeerConn && remoteHostPeerConn.open) {
        try { remoteHostPeerConn.send(msg); } catch (e) { }
    }

    // 2. MQTT over WSS Port 443 (100% Hotel Wi-Fi & Firewall safe!)
    if (remoteMqttClient && remoteMqttClient.connected) {
        try {
            const topic = `fullvinyasa/looper/v454/room/${window.remoteRoomCode}`;
            remoteMqttClient.publish(topic, JSON.stringify(msg), { qos: 0 });
        } catch (e) { }
    }

    // 3. Same-device BroadcastChannel (instant multi-tab testing)
    if (remoteBroadcastChan) {
        try { remoteBroadcastChan.postMessage(msg); } catch (e) { }
    }
}

function getPeerJsIceConfig() {
    return {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            {
                urls: 'turn:openrelay.metered.ca:80',
                username: 'openrelayproject',
                credential: 'openrelayproject'
            },
            {
                urls: 'turn:openrelay.metered.ca:443',
                username: 'openrelayproject',
                credential: 'openrelayproject'
            },
            {
                urls: 'turn:openrelay.metered.ca:443?transport=tcp',
                username: 'openrelayproject',
                credential: 'openrelayproject'
            }
        ]
    };
}

function setupDualTransportForRoom(code, role) {
    cleanupRemoteTransports();
    window.remoteRoomCode = String(code).trim();
    window.remoteRole = role;

    // A. Same-browser BroadcastChannel
    if (typeof window.BroadcastChannel === 'function') {
        try {
            remoteBroadcastChan = new BroadcastChannel(`fv_remote_${window.remoteRoomCode}`);
            remoteBroadcastChan.onmessage = (ev) => {
                if (ev && ev.data) handleIncomingRemotePacket(ev.data);
            };
        } catch (e) { }
    }

    // B. MQTT over Secure WebSocket (Port 443 WSS — punches through 100% of Hotel Wi-Fi AP isolation)
    if (typeof window.mqtt !== 'undefined' && typeof window.mqtt.connect === 'function') {
        try {
            const topic = `fullvinyasa/looper/v454/room/${window.remoteRoomCode}`;
            remoteMqttClient = window.mqtt.connect('wss://broker.emqx.io:8084/mqtt', {
                keepalive: 30,
                reconnectPeriod: 2500,
                connectTimeout: 8000,
                clean: true,
                clientId: 'fv_' + role + '_' + remoteNodeId
            });
            remoteMqttClient.on('connect', () => {
                if (!remoteMqttClient) return;
                remoteMqttClient.subscribe(topic, { qos: 0 }, () => {
                    if (window.remoteRole === 'controller') {
                        sendRawRemotePacket({ type: 'HELLO_FROM_REMOTE' });
                    } else if (window.remoteRole === 'host') {
                        setRemoteModalStatus(`✓ Hosting Room #${window.remoteRoomCode} ready! Scan QR or enter ${window.remoteRoomCode} on your phone.`);
                        window.broadcastHostFullState();
                    }
                });
            });
            remoteMqttClient.on('message', (_t, payloadBuf) => {
                try {
                    const parsed = JSON.parse(payloadBuf.toString());
                    handleIncomingRemotePacket(parsed);
                } catch (e) { }
            });
        } catch (err) {
            console.warn('[Remote] MQTT WSS fallback init warning:', err);
        }
    }

    // C. PeerJS WebRTC DataChannel
    if (typeof window.Peer === 'function') {
        try {
            const hostPeerId = `fv-looper-v454-host-${window.remoteRoomCode}`;
            if (role === 'host') {
                remotePeerInstance = new window.Peer(hostPeerId, { config: getPeerJsIceConfig() });
                remotePeerInstance.on('open', () => {
                    setRemoteModalStatus(`✓ Hosting Room #${window.remoteRoomCode} ready! Scan QR or enter ${window.remoteRoomCode} on your phone.`);
                    updateRemoteHeaderUI();
                });
                remotePeerInstance.on('connection', (conn) => {
                    remotePeerConnections.push(conn);
                    conn.on('open', () => {
                        remoteConnectedCount = Math.max(1, remotePeerConnections.filter(c => c.open).length);
                        updateRemoteHeaderUI();
                        window.broadcastHostFullState();
                    });
                    conn.on('data', (data) => handleIncomingRemotePacket(data));
                    conn.on('close', () => {
                        remotePeerConnections = remotePeerConnections.filter(c => c !== conn);
                    });
                });
                remotePeerInstance.on('error', (err) => {
                    console.warn('[Remote PeerJS Host]:', err && err.type);
                });
            } else if (role === 'controller') {
                remotePeerInstance = new window.Peer({ config: getPeerJsIceConfig() });
                remotePeerInstance.on('open', () => {
                    const conn = remotePeerInstance.connect(hostPeerId, { reliable: true });
                    remoteHostPeerConn = conn;
                    conn.on('open', () => {
                        sendRawRemotePacket({ type: 'HELLO_FROM_REMOTE' });
                    });
                    conn.on('data', (data) => handleIncomingRemotePacket(data));
                });
                remotePeerInstance.on('error', (err) => {
                    console.warn('[Remote PeerJS Controller]:', err && err.type);
                });
            }
        } catch (err) {
            console.warn('[Remote] PeerJS init warning:', err);
        }
    }
}

window.startRemoteHostSession = function (optionalCode) {
    const code = optionalCode || generate4DigitRoomCode();
    const codeEl = document.getElementById('remoteHostCodeDisplay');
    if (codeEl) codeEl.textContent = code;

    renderRemoteQrCode(code);
    setRemoteModalStatus(`Room #${code} is live! Scan QR or enter ${code} on your other device.`);
    setupDualTransportForRoom(code, 'host');
    window.applyLocalRoleState('host');
    setSceneStatus(`🔊 Room #${code} ready (Speakers). Pair your other device!`);
};

window.connectToHostAsController = function (optionalCode) {
    const inputEl = document.getElementById('remoteJoinCodeInput');
    const rawCode = optionalCode || (inputEl ? inputEl.value.trim() : '');
    if (!/^\d{4}$/.test(rawCode)) {
        setRemoteModalStatus('Please enter the 4-digit code shown on your other device.', true);
        return;
    }

    localStorage.setItem('fv_last_remote_code', rawCode);
    if (inputEl) inputEl.value = rawCode;
    const codeEl = document.getElementById('remoteHostCodeDisplay');
    if (codeEl) codeEl.textContent = rawCode;
    renderRemoteQrCode(rawCode);

    setRemoteModalStatus(`Pairing with Room #${rawCode}...`);
    setupDualTransportForRoom(rawCode, 'controller');
    window.applyLocalRoleState('controller');
    setSceneStatus(`📱 Pairing with Room #${rawCode} as Mat Remote...`);

    // Send initial handshake + retry after 350ms & 1200ms to guarantee fast sync
    setTimeout(() => {
        if (window.remoteRole === 'controller') sendRawRemotePacket({ type: 'HELLO_FROM_REMOTE' });
    }, 350);
    setTimeout(() => {
        if (window.remoteRole === 'controller') sendRawRemotePacket({ type: 'HELLO_FROM_REMOTE' });
    }, 1200);
};

window.sendRemoteCommand = function (cmdPayload) {
    if (window.remoteRole !== 'controller') return;
    sendRawRemotePacket({
        type: 'CMD',
        ...cmdPayload
    });
};

let remoteScrollSyncTimer = null;
let remoteScrollTrailingTimer = null;
let hostSmoothScrollRaf = null;
let hostTargetScrollY = null;

const STATIC_SCROLL_LANDMARKS = [
    { key: 'seg1', sel: '#practiceSegment_1 > .segmentHeaderBar' },
    { key: 'playBtn', sel: '#playStopButton' },
    { key: 'bpmBar', sel: '.bpmBarPanel' },
    { key: 'scenePanel', sel: '.scenePanel' },
    { key: 'boxCtrl', sel: '#boxControlPanel' },
    { key: 'nadiCtrl', sel: '#nadiControlPanel' },
    { key: 'kumbhakaCtrl', sel: '#pranayamaControlPanel' },
    { key: 'breathBox', sel: '.boxContainer' },
    { key: 'breathSynth', sel: '#breathTrackContainer' },
    { key: 'seg2', sel: '#practiceSegment_2 > .segmentHeaderBar' },
    { key: 'flowChain', sel: '#flowChainMount' },
    { key: 'grooveBar', sel: '.masterGrooveBar' }
];

function getStickyHeaderOffset() {
    const stickyBar = document.querySelector('.modeSwitcherCard');
    if (stickyBar && stickyBar.offsetParent !== null) {
        return stickyBar.offsetHeight + 16;
    }
    return 104;
}

function getVisibleScrollLandmarks() {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const headerOffset = getStickyHeaderOffset();
    const points = [{ key: 'top', y: 0 }];

    const addElPoint = (key, el) => {
        if (!el || el.offsetParent === null) return;
        const rect = el.getBoundingClientRect();
        if (rect.height <= 0) return;
        const docTop = rect.top + scrollY;
        const y = Math.max(0, Math.min(maxScroll, docTop - headerOffset));
        if (y > points[points.length - 1].y + 4) {
            points.push({ key, y });
        }
    };

    STATIC_SCROLL_LANDMARKS.forEach(item => {
        addElPoint(item.key, document.querySelector(item.sel));
    });

    const drumCards = document.querySelectorAll('#sequencerContainer > .trackControl');
    drumCards.forEach((card, idx) => {
        addElPoint(`drum_${idx}`, card);
    });

    addElPoint('seg3', document.querySelector('#practiceSegment_3 > .segmentHeaderBar'));

    const ambCards = document.querySelectorAll('#ambientTrackContainer > .trackControl');
    ambCards.forEach((card, idx) => {
        addElPoint(`amb_${idx}`, card);
    });

    if (maxScroll > points[points.length - 1].y + 4) {
        points.push({ key: 'bottom', y: maxScroll });
    } else if (points.length === 1) {
        points.push({ key: 'bottom', y: maxScroll });
    }
    return { points, maxScroll, scrollY };
}

function captureLandmarkScrollState() {
    const { points, maxScroll, scrollY } = getVisibleScrollLandmarks();
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;

    if (scrollY <= 5) {
        return { fromKey: 'top', toKey: 'top', frac: 0, ratio: 0 };
    }
    if (maxScroll > 0 && scrollY >= maxScroll - 5) {
        return { fromKey: 'bottom', toKey: 'bottom', frac: 1, ratio: 1 };
    }

    for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        if (scrollY >= a.y && scrollY <= b.y) {
            const span = Math.max(1, b.y - a.y);
            const frac = Math.min(1, Math.max(0, (scrollY - a.y) / span));
            return {
                fromKey: a.key,
                toKey: b.key,
                frac: Math.round(frac * 1000) / 1000,
                ratio: Math.round(ratio * 1000) / 1000
            };
        }
    }

    return {
        fromKey: 'top',
        toKey: 'bottom',
        frac: Math.round(ratio * 1000) / 1000,
        ratio: Math.round(ratio * 1000) / 1000
    };
}

function setHostTargetScroll(targetY) {
    // Disable CSS smooth-scroll and scroll-snap on the Host so they never fight or slow down 60fps remote tracking!
    const rootEl = document.documentElement;
    if (rootEl.style.scrollBehavior !== 'auto') {
        rootEl.style.scrollBehavior = 'auto';
    }
    if (rootEl.style.scrollSnapType !== 'none') {
        rootEl.style.scrollSnapType = 'none';
    }

    const maxScroll = Math.max(0, rootEl.scrollHeight - window.innerHeight);
    hostTargetScrollY = Math.max(0, Math.min(maxScroll, targetY));
    if (!hostSmoothScrollRaf) {
        hostSmoothScrollRaf = window.requestAnimationFrame(stepHostSmoothScroll);
    }
}

function stepHostSmoothScroll() {
    if (hostTargetScrollY === null) {
        hostSmoothScrollRaf = null;
        return;
    }
    const currentY = window.scrollY || window.pageYOffset || 0;
    const diff = hostTargetScrollY - currentY;

    if (Math.abs(diff) <= 1.0) {
        window.scrollTo(0, Math.round(hostTargetScrollY));
        hostTargetScrollY = null;
        hostSmoothScrollRaf = null;
        return;
    }

    // Responsive 60fps glide without CSS scroll-behavior lag
    const nextY = currentY + diff * 0.45;
    window.scrollTo(0, nextY);
    hostSmoothScrollRaf = window.requestAnimationFrame(stepHostSmoothScroll);
}

function applyRemoteScrollOnHost(pkt) {
    if (window.remoteRole !== 'host' || !pkt) return;
    window.isApplyingRemoteState = true;
    try {
        if (pkt.uiMode && ((pkt.uiMode === 'lab') !== !!window.isLabMode)) {
            window.setUIMode(pkt.uiMode);
        }

        if (Array.isArray(pkt.collapsedSegments)) {
            for (let n = 1; n <= 3; n++) {
                const shouldCollapse = !!pkt.collapsedSegments[n - 1];
                const seg = document.getElementById(`practiceSegment_${n}`);
                const ind = document.getElementById(`segIndicator_${n}`);
                if (seg && seg.classList.contains('collapsed') !== shouldCollapse) {
                    seg.classList.toggle('collapsed', shouldCollapse);
                    if (ind) ind.textContent = shouldCollapse ? 'Open ▾' : 'Hide ▴';
                }
            }
        }

        if (typeof pkt.activeSegNav === 'number') {
            scrollSpySuppressUntil = performance.now() + 450;
            setActiveSegmentNavUI(pkt.activeSegNav);
        }

        const st = pkt.scrollState;
        if (!st) return;

        const { points, maxScroll } = getVisibleScrollLandmarks();
        let targetY = (typeof st.ratio === 'number' ? st.ratio : 0) * maxScroll;

        if (st.fromKey === 'top' && st.toKey === 'top') {
            targetY = 0;
        } else if (st.fromKey === 'bottom' && st.toKey === 'bottom') {
            targetY = maxScroll;
        } else {
            const ptA = points.find(p => p.key === st.fromKey);
            const ptB = points.find(p => p.key === st.toKey);
            if (ptA && ptB) {
                targetY = ptA.y + (st.frac || 0) * (ptB.y - ptA.y);
            } else if (ptA) {
                targetY = ptA.y;
            }
        }

        setHostTargetScroll(targetY);
    } finally {
        window.isApplyingRemoteState = false;
    }
}

window.scheduleRemoteScrollSync = function (immediate = false) {
    if (window.remoteRole !== 'controller' || window.isApplyingRemoteState) return;

    const sendNow = () => {
        remoteScrollSyncTimer = null;
        if (window.remoteRole !== 'controller' || window.isApplyingRemoteState) return;
        const collapsedSegments = [1, 2, 3].map(n => {
            const seg = document.getElementById(`practiceSegment_${n}`);
            return !!(seg && seg.classList.contains('collapsed'));
        });
        sendRawRemotePacket({
            type: 'SCROLL_SYNC',
            uiMode: window.isLabMode ? 'lab' : 'practice',
            activeSegNav: currentActiveSegmentNav,
            collapsedSegments,
            scrollState: captureLandmarkScrollState()
        });
    };

    // Always schedule a trailing packet 90ms after scroll movement stops so the exact resting spot is locked in
    if (remoteScrollTrailingTimer) clearTimeout(remoteScrollTrailingTimer);
    remoteScrollTrailingTimer = setTimeout(sendNow, 90);

    if (immediate) {
        if (remoteScrollSyncTimer) clearTimeout(remoteScrollSyncTimer);
        sendNow();
        return;
    }

    if (remoteScrollSyncTimer) return;
    remoteScrollSyncTimer = setTimeout(sendNow, 28);
};

window.scheduleRemoteMixSync = function () {
    if (!window.remoteRole || window.isApplyingRemoteState) return;
    if (remoteMixSyncTimer) return;
    remoteMixSyncTimer = setTimeout(() => {
        remoteMixSyncTimer = null;
        if (!window.remoteRole || window.isApplyingRemoteState) return;
        sendRawRemotePacket({
            type: 'MIX_SYNC',
            activeScene,
            activeChainStage,
            chainLoopsElapsedInStage,
            snapshot: captureCurrentMixSnapshot()
        });
    }, 55);
};

window.broadcastHostBreathVisual = function () {
    if (window.remoteRole !== 'host' || window.isApplyingRemoteState) return;
    const statusEl = document.getElementById('sceneStatusText');
    const kumbhakaBadge = document.getElementById('kumbhakaStatusBadge');
    const kumbhakaBtn = document.getElementById('kumbhakaStartNowBtn');
    const nadiBadge = document.getElementById('nadiStatusBadge');

    sendRawRemotePacket({
        type: 'BREATH_VISUAL',
        isEngineRunning,
        activeScene,
        queuedScene,
        currentVisualMode,
        queuedVisualMode,
        activeChainStage,
        chainLoopsElapsedInStage,
        boxState: window.lastBreathBoxState,
        subState: window.lastBreathSubState,
        nostrilState: window.lastNostrilState,
        sceneStatusText: statusEl ? statusEl.textContent : '',
        nadiBadgeText: nadiBadge ? nadiBadge.textContent : '',
        kumbhakaBadgeText: kumbhakaBadge ? kumbhakaBadge.textContent : '',
        kumbhakaBtnText: kumbhakaBtn ? kumbhakaBtn.textContent : '',
        kumbhakaPulse: kumbhakaBtn ? kumbhakaBtn.classList.contains('connect-pulse') : false
    });
};

window.broadcastHostFullState = function () {
    if (window.remoteRole !== 'host') return;
    const statusEl = document.getElementById('sceneStatusText');
    const kumbhakaBadge = document.getElementById('kumbhakaStatusBadge');
    const kumbhakaBtn = document.getElementById('kumbhakaStartNowBtn');
    const nadiBadge = document.getElementById('nadiStatusBadge');

    const catalog = {
        ambientTrackNames: [...ambientTrackNames],
        sampleNames: {
            Kick: Object.keys(sampleLibrary.Kick || {}),
            Perc: Object.keys(sampleLibrary.Perc || {})
        }
    };

    sendRawRemotePacket({
        type: 'FULL_STATE',
        catalog,
        isEngineRunning,
        sessionElapsedSec: getCurrentSessionElapsedSec(),
        isDarkTheme: document.body.classList.contains('theme-dark'),
        activeScene,
        queuedScene,
        currentVisualMode,
        queuedVisualMode,
        activeChainStage,
        chainLoopsElapsedInStage,
        isSceneDirty,
        promptTargetScene: window.currentPromptTargetScene,
        nadiState: {
            inhaleSec: nadiEngineState.inhaleSec,
            currentRound: nadiEngineState.currentRound,
            isRunning: nadiEngineState.isRunning,
            stopAfterCurrentRoundTarget: nadiEngineState.stopAfterCurrentRoundTarget,
            badgeText: nadiBadge ? nadiBadge.textContent : ''
        },
        kumbhakaState: {
            breathSec: kumbhakaEngineState.breathSec,
            exhaleHoldSec: kumbhakaEngineState.exhaleHoldSec,
            totalRounds: kumbhakaEngineState.totalRounds,
            stage: kumbhakaEngineState.stage,
            currentRound: kumbhakaEngineState.currentRound,
            isRunning: kumbhakaEngineState.isRunning,
            startRoundsOnNextInhale: kumbhakaEngineState.startRoundsOnNextInhale,
            stopAfterCurrentRoundTarget: kumbhakaEngineState.stopAfterCurrentRoundTarget,
            badgeText: kumbhakaBadge ? kumbhakaBadge.textContent : '',
            btnText: kumbhakaBtn ? kumbhakaBtn.textContent : '',
            isPulse: kumbhakaBtn ? kumbhakaBtn.classList.contains('connect-pulse') : false
        },
        boxState: window.lastBreathBoxState,
        subState: window.lastBreathSubState,
        nostrilState: window.lastNostrilState,
        sceneStatusText: statusEl ? statusEl.textContent : '',
        snapshot: captureCurrentMixSnapshot()
    });
};

function ensureControllerCatalogInitialized(catalog) {
    if (!catalog) return;
    let needsRenderSeq = false;
    let needsRenderAmb = false;

    DRUM_SLOTS.forEach(slot => {
        if (!seqTracks[slot]) {
            seqTracks[slot] = createTrackFXGraph(slot, slot === 'Kick' ? 0.24 : 0.18, false);
            needsRenderSeq = true;
        }
    });
    if (!breathCueTrack) {
        breathCueTrack = createTrackFXGraph('Breath', SOUND.master.breath.level, false);
        needsRenderSeq = true;
    }
    if (!binauralTrack) {
        binauralTrack = createBinauralSynthGraph();
        needsRenderAmb = true;
    }

    if (catalog.sampleNames) {
        ['Kick', 'Perc'].forEach(cat => {
            if (!sampleLibrary[cat]) sampleLibrary[cat] = {};
            const names = catalog.sampleNames[cat] || [];
            names.forEach(sName => {
                if (!sampleLibrary[cat][sName]) {
                    sampleLibrary[cat][sName] = true; // Stub entry so dropdown lists all laptop sounds immediately
                    needsRenderSeq = true;
                }
            });
        });
    }

    if (Array.isArray(catalog.ambientTrackNames) && catalog.ambientTrackNames.length > 0) {
        catalog.ambientTrackNames.forEach(tName => {
            if (!ambientTrackNames.includes(tName)) {
                ambientTrackNames.push(tName);
                needsRenderAmb = true;
            }
            if (!ambientFX[tName]) {
                ambientFX[tName] = createTrackFXGraph(tName, 0.14, true);
                ambientStates[tName] = { isPlaying: false, nextStartTime: 0, isFirstLoop: true, activeSources: [] };
                needsRenderAmb = true;
            }
        });
        ambientTrackNames.sort();
    }

    if (needsRenderSeq || !document.getElementById('sequencerContainer')?.children.length) {
        renderSequencerMixer();
    }
    if (needsRenderAmb || !document.getElementById('ambientTrackContainer')?.children.length) {
        renderAmbientMixer();
    }
}

function applyLiveRemoteMixSnapshot(snapshot, incomingStage) {
    if (!snapshot) return;
    window.isApplyingRemoteState = true;
    try {
        const isController = (window.remoteRole === 'controller');

        if (typeof snapshot.bpm === 'number' && snapshot.bpm !== currentBPM) {
            window.updateMasterBPM(snapshot.bpm, false);
        }

        if (snapshot.masterGroove && MASTER_GROOVES[snapshot.masterGroove] && snapshot.masterGroove !== currentMasterGroove) {
            currentMasterGroove = snapshot.masterGroove;
            const grooveSelect = document.getElementById('masterGrooveSelect');
            if (grooveSelect) grooveSelect.value = currentMasterGroove;
        }

        if (snapshot.flowChain) {
            flowChain = cloneFlowChainState(snapshot.flowChain);
        }
        if (incomingStage && CHAIN_STAGE_KEYS.includes(incomingStage)) {
            activeChainStage = incomingStage;
        }

        // 1. Drum Sequencer Tracks
        if (snapshot.seq) {
            DRUM_SLOTS.forEach(slot => {
                const fx = seqTracks[slot];
                const st = snapshot.seq[slot];
                if (!fx || !st) return;

                const muteChanged = (fx.isMuted !== !!st.isMuted);
                fx.isMuted = !!st.isMuted;
                fx.storedVolume = typeof st.storedVolume === 'number' ? st.storedVolume : fx.storedVolume;
                fx.storedSend = typeof st.storedSend === 'number' ? st.storedSend : fx.storedSend;
                fx.storedReverb = typeof st.storedReverb === 'number' ? st.storedReverb : fx.storedReverb;
                fx.chance = typeof st.chance === 'number' ? st.chance : 100;
                if (st.selectedSound) fx.selectedSound = st.selectedSound;
                if (st.feelKey) fx.feelKey = st.feelKey;
                fx.customPattern = Array.isArray(st.customPattern) ? st.customPattern.map(e => ({ ...e })) : null;
                fx.stagePatterns = cloneStagePatternsMap(st.stagePatterns);

                const effCustom = getEffectiveCustomPatternForSlot(fx, activeChainStage);
                fx.patternEventsMap = compileSlotGrooveEventsMap(currentMasterGroove, slot, fx.feelKey || 'main', effCustom);

                if (!isController) {
                    const fadeSec = muteChanged ? MUTE_FADE_RHYTHM_SEC : 0.04;
                    smoothAudioParamFade(fx.trackOutput.gain, fx.isMuted ? 0 : fx.storedVolume, fadeSec);
                    smoothAudioParamFade(fx.sendGain.gain, fx.isMuted ? 0 : fx.storedSend, muteChanged && fx.isMuted ? 0.08 : fadeSec);
                    smoothAudioParamFade(fx.reverbSendGain.gain, fx.isMuted ? 0 : fx.storedReverb, muteChanged && fx.isMuted ? 0.08 : fadeSec);
                    updateTrackFilterAndLFO(fx, st.currentSliderPos || 0, st.currentLfoRateKey || 'off', (st.currentLfoDepth || 0) * 100);
                } else {
                    fx.currentSliderPos = st.currentSliderPos || 0;
                    fx.currentLfoRateKey = st.currentLfoRateKey || 'off';
                    fx.currentLfoDepth = st.currentLfoDepth || 0;
                }

                if (fx.ui) fx.ui.refreshUI();
            });

            // 2. Breath Cue Track
            if (breathCueTrack && snapshot.seq.Breath) {
                const st = snapshot.seq.Breath;
                const muteChanged = (breathCueTrack.isMuted !== !!st.isMuted);
                breathCueTrack.isMuted = !!st.isMuted;
                breathCueTrack.storedVolume = typeof st.storedVolume === 'number' ? st.storedVolume : breathCueTrack.storedVolume;
                breathCueTrack.storedSend = typeof st.storedSend === 'number' ? st.storedSend : breathCueTrack.storedSend;
                breathCueTrack.storedReverb = typeof st.storedReverb === 'number' ? st.storedReverb : breathCueTrack.storedReverb;
                if (st.breathSoundSelection) breathCueTrack.breathSoundSelection = st.breathSoundSelection;
                if (typeof st.inhaleTone === 'number') breathCueTrack.inhaleTone = st.inhaleTone;
                if (typeof st.exhaleTone === 'number') breathCueTrack.exhaleTone = st.exhaleTone;
                if (typeof st.holdStillness === 'number') breathCueTrack.holdStillness = st.holdStillness;

                if (!isController) {
                    const fadeSec = muteChanged ? MUTE_FADE_RHYTHM_SEC : 0.04;
                    smoothAudioParamFade(breathCueTrack.trackOutput.gain, breathCueTrack.isMuted ? 0 : breathCueTrack.storedVolume, fadeSec);
                    smoothAudioParamFade(breathCueTrack.sendGain.gain, breathCueTrack.isMuted ? 0 : breathCueTrack.storedSend, fadeSec);
                    smoothAudioParamFade(breathCueTrack.reverbSendGain.gain, breathCueTrack.isMuted ? 0 : breathCueTrack.storedReverb, fadeSec);
                    updateTrackFilterAndLFO(breathCueTrack, st.currentSliderPos || 0, st.currentLfoRateKey || 'off', (st.currentLfoDepth || 0) * 100);
                } else {
                    breathCueTrack.currentSliderPos = st.currentSliderPos || 0;
                    breathCueTrack.currentLfoRateKey = st.currentLfoRateKey || 'off';
                    breathCueTrack.currentLfoDepth = st.currentLfoDepth || 0;
                }

                if (breathCueTrack.ui) breathCueTrack.ui.refreshUI();
            }
        }

        // 3. Binaural & Harmonic Drone Synth
        if (binauralTrack && snapshot.binaural) {
            const bSt = snapshot.binaural;
            const muteChanged = (binauralTrack.isMuted !== !!bSt.isMuted);
            const freqChanged = Math.abs((parseFloat(binauralTrack.baseFreq) || 81) - (parseFloat(bSt.baseFreq) || 81)) > 0.1;
            const waveChanged = (binauralTrack.droneWaveKey !== bSt.droneWaveKey) || (bSt.droneWaveKey === 'custom');

            binauralTrack.isMuted = !!bSt.isMuted;
            if (typeof bSt.storedVolume === 'number') binauralTrack.storedVolume = bSt.storedVolume;
            if (typeof bSt.storedReverb === 'number') binauralTrack.storedReverb = bSt.storedReverb;
            if (bSt.baseFreq) binauralTrack.baseFreq = bSt.baseFreq;
            if (bSt.beatHz) binauralTrack.beatHz = bSt.beatHz;
            if (typeof bSt.warmth === 'number') binauralTrack.warmth = bSt.warmth;
            if (typeof bSt.droneTone === 'number') binauralTrack.droneTone = bSt.droneTone;
            binauralTrack.droneResonance = typeof bSt.droneResonance === 'number' ? bSt.droneResonance : null;
            binauralTrack.droneSubMix = typeof bSt.droneSubMix === 'number' ? bSt.droneSubMix : null;
            if (bSt.droneWaveKey) binauralTrack.droneWaveKey = bSt.droneWaveKey;
            if (Array.isArray(bSt.customHarmonics)) binauralTrack.customHarmonics = [...bSt.customHarmonics];
            if (typeof bSt.customDirt === 'number') binauralTrack.customDirt = bSt.customDirt;
            if (bSt.swellRateKey) binauralTrack.swellRateKey = bSt.swellRateKey;
            if (typeof bSt.swellDepth === 'number') binauralTrack.swellDepth = bSt.swellDepth;
            if (bSt.textureRateKey) binauralTrack.textureRateKey = bSt.textureRateKey;
            if (typeof bSt.textureDepth === 'number') binauralTrack.textureDepth = bSt.textureDepth;

            if (!isController) {
                if (waveChanged) {
                    applyBinauralWaveShape(binauralTrack, isEngineRunning);
                }
                updateBinauralParameters(binauralTrack, freqChanged, null, false);
                const fadeSec = muteChanged ? MUTE_FADE_AMBIENT_SEC : 0.05;
                const targetGate = (isEngineRunning && !binauralTrack.isMuted) ? 1.0 : 0;
                smoothAudioParamFade(binauralTrack.trackOutput.gain, targetGate, fadeSec);
                if (binauralTrack.sineTrackOutput) {
                    smoothAudioParamFade(binauralTrack.sineTrackOutput.gain, targetGate, fadeSec);
                }
                syncBinauralSends(binauralTrack, fadeSec, false);
            }

            if (binauralTrack.ui) binauralTrack.ui.refreshUI();
        }

        // 4. Nature / Ambient Stems
        if (snapshot.ambient) {
            ambientTrackNames.forEach(name => {
                const fx = ambientFX[name];
                const st = snapshot.ambient[name];
                if (!fx || !st) return;

                const muteChanged = (fx.isMuted !== !!st.isMuted);
                fx.isMuted = !!st.isMuted;
                if (typeof st.storedVolume === 'number') fx.storedVolume = st.storedVolume;
                if (typeof st.storedSend === 'number') fx.storedSend = st.storedSend;
                if (typeof st.storedReverb === 'number') fx.storedReverb = st.storedReverb;

                if (!isController) {
                    const fadeSec = muteChanged ? MUTE_FADE_AMBIENT_SEC : 0.05;
                    smoothAudioParamFade(fx.trackOutput.gain, fx.isMuted ? 0 : fx.storedVolume, fadeSec);
                    smoothAudioParamFade(fx.sendGain.gain, fx.isMuted ? 0 : fx.storedSend, fadeSec);
                    smoothAudioParamFade(fx.reverbSendGain.gain, fx.isMuted ? 0 : fx.storedReverb, fadeSec);
                    syncAmbientTrackPlaybackState(name, fadeSec);
                    updateTrackFilterAndLFO(fx, st.currentSliderPos || 0, st.currentLfoRateKey || 'off', (st.currentLfoDepth || 0) * 100);
                } else {
                    fx.currentSliderPos = st.currentSliderPos || 0;
                    fx.currentLfoRateKey = st.currentLfoRateKey || 'off';
                    fx.currentLfoDepth = st.currentLfoDepth || 0;
                }

                if (fx.ui) fx.ui.refreshUI();
            });
        }

        // 5. Master Delay & Reverb
        if (snapshot.masterDelayDivision) updateMasterDelayRate(snapshot.masterDelayDivision, false);
        if (typeof snapshot.masterDelayFeedback === 'number') updateMasterFeedback(snapshot.masterDelayFeedback, false);
        if (snapshot.masterReverbSize) updateMasterReverbSize(snapshot.masterReverbSize, false);

        cascadeLiveSoundscapeFromCurrent();
        updateSceneButtonsUI();
        updateHarmonyBadgeUI();
    } finally {
        window.isApplyingRemoteState = false;
    }
}

function applyRemoteBreathVisualOnController(pkt) {
    if (window.remoteRole !== 'controller') return;
    window.isApplyingRemoteState = true;
    try {
        const box = document.getElementById('animatedBox');
        if (pkt.nostrilState) {
            setNostrilIndicatorUI(pkt.nostrilState.side, pkt.nostrilState.phaseType);
        }
        if (pkt.subState) {
            const cdSec = pkt.subState.countdownSec;
            setBreathSubGuidanceUI(pkt.subState.subText, cdSec);
            if (remoteControllerCountdownTimer) {
                clearInterval(remoteControllerCountdownTimer);
                remoteControllerCountdownTimer = null;
            }
            if (typeof cdSec === 'number' && cdSec > 0 && window.remoteHostIsPlaying) {
                const endTimeMs = performance.now() + (cdSec * 1000);
                const cdEl = document.getElementById('breathCountdownBadge');
                remoteControllerCountdownTimer = setInterval(() => {
                    if (!window.remoteHostIsPlaying) return;
                    const rem = Math.max(1, Math.ceil((endTimeMs - performance.now()) / 1000));
                    if (cdEl) cdEl.textContent = `${rem}`;
                }, 250);
            }
        }
        if (box && pkt.boxState) {
            if (pkt.boxState.mode === 'transform') {
                startBreathPhaseTransform(
                    box,
                    pkt.boxState.durationSec || 4,
                    pkt.boxState.targetScale ?? 1.0,
                    pkt.boxState.phaseClass,
                    pkt.boxState.labelText
                );
            } else {
                setBreathBoxPhaseUI(box, pkt.boxState.phaseClass, pkt.boxState.labelText);
                if (typeof pkt.boxState.targetScale === 'number') {
                    box.style.transform = `scale(${pkt.boxState.targetScale})`;
                }
            }
        }
        if (pkt.sceneStatusText) {
            setSceneStatus(pkt.sceneStatusText);
        }
        if (pkt.nadiBadgeText) {
            const nb = document.getElementById('nadiStatusBadge');
            if (nb) nb.textContent = pkt.nadiBadgeText;
        }
        if (pkt.kumbhakaBadgeText || pkt.kumbhakaBtnText) {
            updateKumbhakaControlsStatusUI(
                pkt.kumbhakaBadgeText || 'Connect',
                pkt.kumbhakaBtnText || '▶ Start Round 1',
                pkt.kumbhakaPulse
            );
        }
    } finally {
        window.isApplyingRemoteState = false;
    }
}

function handleIncomingRemotePacket(pkt) {
    if (!pkt || typeof pkt !== 'object') return;
    if (pkt.senderId === remoteNodeId) return;
    if (pkt.roomCode && String(pkt.roomCode) !== String(window.remoteRoomCode)) return;
    if (pkt.msgId) {
        if (seenRemoteMsgIds.has(pkt.msgId)) return;
        seenRemoteMsgIds.add(pkt.msgId);
    }

    // Handle dynamic Role Assignment / Role Swap between paired devices
    if (pkt.type === 'ROLE_ASSIGN' && (pkt.peerTargetRole === 'host' || pkt.peerTargetRole === 'controller')) {
        remoteConnectedCount = Math.max(1, remoteConnectedCount);
        window.setMyDeviceRole(pkt.peerTargetRole, false);
        return;
    }

    if (pkt.type === 'THEME_SYNC' && typeof pkt.isDark === 'boolean') {
        window.isApplyingRemoteState = true;
        try {
            applyStudioTheme(pkt.isDark, false);
        } finally {
            window.isApplyingRemoteState = false;
        }
        return;
    }

    // --- HOST RECEIVING FROM MAT REMOTE CONTROLLER ---
    if (window.remoteRole === 'host') {
        if (pkt.type === 'HELLO_FROM_REMOTE') {
            remoteConnectedCount = Math.max(1, remoteConnectedCount);
            updateRemoteHeaderUI();
            setRemoteModalStatus(`✓ Devices Paired (#${window.remoteRoomCode})! Choose or swap roles anytime below.`);
            setSceneStatus(`📱 Mat Remote paired (#${window.remoteRoomCode}).`);
            window.broadcastHostFullState();
            return;
        }

        if (pkt.type === 'SCROLL_SYNC') {
            applyRemoteScrollOnHost(pkt);
            return;
        }

        if (pkt.type === 'MIX_SYNC') {
            applyLiveRemoteMixSnapshot(pkt.snapshot, pkt.activeChainStage);
            return;
        }

        if (pkt.type === 'CMD') {
            switch (pkt.action) {
                case 'TOGGLE_PLAY':
                    combinedTogglePlayStop();
                    break;
                case 'SELECT_SCENE':
                    window.selectScene(pkt.sceneKey);
                    break;
                case 'GO_TO_SEGMENT': {
                    window.isApplyingRemoteState = true;
                    try {
                        const segNum = pkt.segNum;
                        scrollSpySuppressUntil = performance.now() + 550;
                        setActiveSegmentNavUI(segNum);
                        const targetSeg = document.getElementById(`practiceSegment_${segNum}`);
                        const targetInd = document.getElementById(`segIndicator_${segNum}`);
                        if (targetSeg) {
                            targetSeg.classList.remove('collapsed');
                            if (targetInd) targetInd.textContent = 'Hide ▴';
                            if (segNum === 1) {
                                setHostTargetScroll(0);
                            } else {
                                const scrollY = window.scrollY || window.pageYOffset || 0;
                                const docTop = targetSeg.getBoundingClientRect().top + scrollY;
                                setHostTargetScroll(Math.max(0, docTop - getStickyHeaderOffset()));
                            }
                        }
                    } finally {
                        window.isApplyingRemoteState = false;
                    }
                    break;
                }
                case 'SET_UI_MODE':
                    window.isApplyingRemoteState = true;
                    try {
                        window.setUIMode(pkt.mode);
                    } finally {
                        window.isApplyingRemoteState = false;
                    }
                    break;
                case 'PROMPT_DECISION':
                    if (pkt.decision === 'cancel') {
                        hidePracticeEndPrompt();
                        window.broadcastHostFullState();
                    } else if (pkt.decision === 'now') {
                        executeImmediatePracticeSwitch(pkt.targetSceneKey);
                    } else if (pkt.decision === 'after_round') {
                        if (activeScene === 'KUMBHAKA') {
                            kumbhakaEngineState.stopAfterCurrentRoundTarget = pkt.targetSceneKey;
                        } else if (activeScene === 'NADI') {
                            nadiEngineState.stopAfterCurrentRoundTarget = pkt.targetSceneKey;
                        }
                        hidePracticeEndPrompt();
                        updateSceneButtonsUI();
                        updateBreathQueuedBannerUI();
                        window.broadcastHostFullState();
                    }
                    break;
                case 'SET_BPM':
                    window.updateMasterBPM(pkt.bpm, false);
                    markSceneModified(false);
                    break;
                case 'CHANGE_GROOVE':
                    window.changeMasterGroove(pkt.grooveKey, true);
                    break;
                case 'TOGGLE_CHAIN':
                    window.toggleFlowChainFromSequencer();
                    break;
                case 'SELECT_STAGE':
                    if (flowChain && flowChain.stages && flowChain.stages[pkt.stageKey]) {
                        if (!flowChain.enabled) flowChain.enabled = true;
                        if (flowChain.stages[pkt.stageKey].feel === 'skip') {
                            flowChain.stages[pkt.stageKey].feel = 'main';
                        }
                        applyFlowChainStage(pkt.stageKey, true);
                        if (binauralTrack && binauralTrack.ui) binauralTrack.ui.refreshUI();
                        window.broadcastHostFullState();
                    }
                    break;
                case 'UPDATE_BOX_BEATS':
                    window.updateBoxPhaseBeats(pkt.newBoxMode);
                    break;
                case 'UPDATE_NADI': {
                    const sel = document.getElementById('nadiInhaleSecSelect');
                    if (sel && pkt.inhaleSec) sel.value = String(pkt.inhaleSec);
                    window.updateNadiSettings(true);
                    break;
                }
                case 'UPDATE_KUMBHAKA': {
                    const bSel = document.getElementById('kumbhakaBreathSecSelect');
                    const hSel = document.getElementById('kumbhakaHoldRatioSelect');
                    const rSel = document.getElementById('kumbhakaRoundsSelect');
                    if (bSel && pkt.breathSec) bSel.value = String(pkt.breathSec);
                    if (hSel && pkt.exhaleHoldSec) hSel.value = String(pkt.exhaleHoldSec);
                    if (rSel && pkt.totalRounds) rSel.value = String(pkt.totalRounds);
                    window.updateKumbhakaSettings(true);
                    break;
                }
                case 'KUMBHAKA_START_NOW':
                    window.triggerKumbhakaStartNow();
                    break;
                case 'KUMBHAKA_RESET_CONNECT':
                    window.resetKumbhakaToConnect();
                    break;
                case 'SAVE_SCENE':
                    window.saveCurrentScene();
                    break;
                case 'COPY_HARMONIES_FV':
                    window.copyHarmoniesFromFV();
                    window.broadcastHostFullState();
                    break;
                case 'RESET_SCENE':
                    window.resetCurrentSceneToDefault(true);
                    break;
                case 'AUDITION':
                    auditionTrackSample(pkt.slotName, pkt.breathPhase || 'Exhale');
                    break;
            }
        }
        return;
    }

    // --- MAT REMOTE CONTROLLER RECEIVING FROM HOST ---
    if (window.remoteRole === 'controller') {
        if (pkt.type === 'FULL_STATE') {
            window.isApplyingRemoteState = true;
            try {
                remoteConnectedCount = Math.max(1, remoteConnectedCount);
                updateRemoteHeaderUI();
                setRemoteModalStatus(`✓ Paired with Speakers (#${window.remoteRoomCode})! This device is your Mat Remote.`);
                setLoadingState(false);

                ensureControllerCatalogInitialized(pkt.catalog);

                if (typeof pkt.isDarkTheme === 'boolean') {
                    applyStudioTheme(pkt.isDarkTheme, false);
                }

                window.remoteHostIsPlaying = !!pkt.isEngineRunning;
                if (window.remoteHostIsPlaying) {
                    startSessionElapsedTicker(pkt.sessionElapsedSec || 0);
                    try { noSleep.enable(); } catch (e) { }
                } else {
                    stopSessionElapsedTicker();
                    try { noSleep.disable(); } catch (e) { }
                }

                const playBtn = document.getElementById('playStopButton');
                if (playBtn) {
                    playBtn.disabled = false;
                }
                renderPlayStopButtonLabel(window.remoteHostIsPlaying);

                activeScene = pkt.activeScene || 'FV';
                queuedScene = pkt.queuedScene || null;
                currentVisualMode = pkt.currentVisualMode || '8Beats';
                queuedVisualMode = pkt.queuedVisualMode || null;
                activeChainStage = pkt.activeChainStage || 'A';
                chainLoopsElapsedInStage = pkt.chainLoopsElapsedInStage || 0;
                isSceneDirty = !!pkt.isSceneDirty;

                if (pkt.nadiState) {
                    nadiEngineState.inhaleSec = pkt.nadiState.inhaleSec || 6;
                    nadiEngineState.exhaleSec = nadiEngineState.inhaleSec * 2;
                    nadiEngineState.currentRound = pkt.nadiState.currentRound || 1;
                    nadiEngineState.isRunning = !!pkt.nadiState.isRunning;
                    nadiEngineState.stopAfterCurrentRoundTarget = pkt.nadiState.stopAfterCurrentRoundTarget || null;
                    const nSel = document.getElementById('nadiInhaleSecSelect');
                    if (nSel) nSel.value = String(nadiEngineState.inhaleSec);
                    const nBadge = document.getElementById('nadiStatusBadge');
                    if (nBadge && pkt.nadiState.badgeText) nBadge.textContent = pkt.nadiState.badgeText;
                }

                if (pkt.kumbhakaState) {
                    kumbhakaEngineState.breathSec = pkt.kumbhakaState.breathSec || 8;
                    kumbhakaEngineState.exhaleHoldSec = pkt.kumbhakaState.exhaleHoldSec || 10;
                    kumbhakaEngineState.inhaleHoldSec = Math.round(kumbhakaEngineState.exhaleHoldSec * 1.5);
                    kumbhakaEngineState.totalRounds = pkt.kumbhakaState.totalRounds || 3;
                    kumbhakaEngineState.stage = pkt.kumbhakaState.stage || 'CONNECT';
                    kumbhakaEngineState.currentRound = pkt.kumbhakaState.currentRound || 1;
                    kumbhakaEngineState.isRunning = !!pkt.kumbhakaState.isRunning;
                    kumbhakaEngineState.startRoundsOnNextInhale = !!pkt.kumbhakaState.startRoundsOnNextInhale;
                    kumbhakaEngineState.stopAfterCurrentRoundTarget = pkt.kumbhakaState.stopAfterCurrentRoundTarget || null;

                    const bSel = document.getElementById('kumbhakaBreathSecSelect');
                    const hSel = document.getElementById('kumbhakaHoldRatioSelect');
                    const rSel = document.getElementById('kumbhakaRoundsSelect');
                    if (bSel) bSel.value = String(kumbhakaEngineState.breathSec);
                    if (hSel) hSel.value = String(kumbhakaEngineState.exhaleHoldSec);
                    if (rSel) rSel.value = String(kumbhakaEngineState.totalRounds);
                    window.updateKumbhakaSettings(false);
                    updateKumbhakaControlsStatusUI(
                        pkt.kumbhakaState.badgeText || 'Connect',
                        pkt.kumbhakaState.btnText || '▶ Start Round 1',
                        pkt.kumbhakaState.isPulse
                    );
                }

                syncPranayamaSanctuaryControlsUI();
                applyLiveRemoteMixSnapshot(pkt.snapshot, pkt.activeChainStage);

                if (pkt.promptTargetScene) {
                    showPracticeEndPrompt(pkt.promptTargetScene);
                } else {
                    hidePracticeEndPrompt();
                }

                updateSceneButtonsUI();
                updateBreathQueuedBannerUI();
                applyRemoteBreathVisualOnController(pkt);
            } finally {
                window.isApplyingRemoteState = false;
            }
            return;
        }

        if (pkt.type === 'MIX_SYNC') {
            if (typeof pkt.chainLoopsElapsedInStage === 'number') {
                chainLoopsElapsedInStage = pkt.chainLoopsElapsedInStage;
            }
            applyLiveRemoteMixSnapshot(pkt.snapshot, pkt.activeChainStage);
            return;
        }

        if (pkt.type === 'BREATH_VISUAL') {
            window.remoteHostIsPlaying = !!pkt.isEngineRunning;
            if (pkt.activeChainStage) activeChainStage = pkt.activeChainStage;
            if (typeof pkt.chainLoopsElapsedInStage === 'number') {
                chainLoopsElapsedInStage = pkt.chainLoopsElapsedInStage;
            }
            if (binauralTrack && binauralTrack.ui) binauralTrack.ui.refreshUI();
            applyRemoteBreathVisualOnController(pkt);
            return;
        }
    }
}

function checkAutoRemoteUrlParam() {
    try {
        const params = new URLSearchParams(window.location.search);
        const remoteCode = params.get('remote');
        if (remoteCode && /^\d{4}$/.test(remoteCode.trim())) {
            setTimeout(() => {
                window.connectToHostAsController(remoteCode.trim());
            }, 250);
        }
    } catch (e) { }
}

// ============================================================================
// 17. INTERACTIVE SPOTLIGHT ONBOARDING TOUR (5-Step Coach Marks + '?' Replay)
// ============================================================================
const TOUR_STEPS = [
    {
        targetSel: '#playStopButton',
        secondTargetSel: '.bpmBarPanel',
        segmentNum: 1,
        title: '1. Play & Tempo Control',
        desc: 'Tap Play to start the audio engine (with a live session timer). Adjust Tempo (60–72 BPM) anytime with zero pitch shift.'
    },
    {
        targetSel: '.scenePanel',
        segmentNum: 1,
        title: '2. Vinyasa & Pranayama Practices',
        desc: 'Switch between Flow scenes (FV, NV, BOX, RELAX) and Pranayama Sanctuary (Ida • Pingala, Kumbhaka). Changes wait smoothly for your current breath cycle to finish.'
    },
    {
        targetSel: '.boxContainer',
        segmentNum: 1,
        title: '3. Visual Breath Pacer',
        desc: 'Follow the expanding and contracting square to pace your breath. In Pranayama practices, a live countdown appears inside the box.'
    },
    {
        targetSel: '#flowChainMount',
        segmentNum: 2,
        title: '4. Class Flow Chain (Stages A–H)',
        desc: 'Automatically evolves your class through Stages A–H, smoothly gliding the drone harmonic root and shifting rhythm feel after a set number of loops. Tap any stage to jump directly.'
    },
    {
        targetSel: '.masterGrooveBar',
        secondTargetSel: '#sequencerContainer > .trackControl:first-child',
        segmentNum: 2,
        title: '5. Master Groove & Rhythm Mixer',
        desc: 'Pick a Master Groove, mute/unmute tracks, drag volume sliders (double-tap any slider or label to reset to preset), or tap "Sends ▾" to adjust Echo & Space.'
    },
    {
        targetSel: '#practiceSegment_3 .sectionHeaderRow',
        secondTargetSel: '#ambientTrackContainer > .trackControl:first-child',
        segmentNum: 3,
        title: '6. Binaural Drone & Nature',
        desc: 'Shape the harmonic foundation with the Binaural & Harmonic Drone (brainwave entrainment & warm root frequencies) alongside seamless nature textures like Rain, Ocean, and Fire.'
    },
    {
        targetSel: '.modeSwitcherCard',
        segmentNum: 1,
        title: '7. Practice, Lab & Mat Remote',
        desc: 'Stay in Practice for a clean teaching view, switch to Lab to customize 64-step patterns & drone frequencies, or tap "📡 Remote" to control your laptop from your phone on the mat.'
    }
];

let currentTourStepIndex = -1;
let tourRepositionTimer = null;

function updateTourSpotlightPosition() {
    if (currentTourStepIndex < 0 || currentTourStepIndex >= TOUR_STEPS.length) return;
    const step = TOUR_STEPS[currentTourStepIndex];
    const overlay = document.getElementById('tourOverlay');
    const spotlight = document.getElementById('tourSpotlight');
    const card = document.getElementById('tourCard');
    if (!overlay || !spotlight || !card || !overlay.classList.contains('visible')) return;

    const el = document.querySelector(step.targetSel);
    if (!el) return;

    const r1 = el.getBoundingClientRect();
    let top = r1.top;
    let left = r1.left;
    let right = r1.right;
    let bottom = r1.bottom;

    if (step.secondTargetSel) {
        const el2 = document.querySelector(step.secondTargetSel);
        if (el2 && el2.offsetParent !== null) {
            const r2 = el2.getBoundingClientRect();
            top = Math.min(top, r2.top);
            left = Math.min(left, r2.left);
            right = Math.max(right, r2.right);
            bottom = Math.max(bottom, r2.bottom);
        }
    }

    const pad = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const spotLeft = Math.max(6, left - pad);
    const spotWidth = Math.min(vw - 12, (right - left) + pad * 2);
    const spotTop = Math.max(6, Math.min(vh - 80, top - pad));
    const maxSpotHeight = Math.max(110, vh * 0.52);
    const spotHeight = Math.min(maxSpotHeight, Math.max(44, (bottom - top) + pad * 2));

    spotlight.style.left = `${Math.round(spotLeft)}px`;
    spotlight.style.top = `${Math.round(spotTop)}px`;
    spotlight.style.width = `${Math.round(spotWidth)}px`;
    spotlight.style.height = `${Math.round(spotHeight)}px`;

    const cardRect = card.getBoundingClientRect();
    const cardH = cardRect.height || 156;
    const spotBottom = spotTop + spotHeight;
    const spaceBelow = vh - spotBottom;

    let cardTop;
    if (spaceBelow >= cardH + 20 || spotTop < cardH + 20) {
        cardTop = Math.min(vh - cardH - 12, spotBottom + 12);
    } else {
        cardTop = Math.max(12, spotTop - cardH - 12);
    }
    card.style.top = `${Math.round(cardTop)}px`;
}

function renderCurrentTourStep() {
    if (currentTourStepIndex < 0 || currentTourStepIndex >= TOUR_STEPS.length) return;
    const step = TOUR_STEPS[currentTourStepIndex];

    // Ensure Practice mode and uncollapsed segment so target is visible
    if (window.isLabMode) {
        window.setUIMode('practice');
    }
    if (step.segmentNum) {
        const seg = document.getElementById(`practiceSegment_${step.segmentNum}`);
        const ind = document.getElementById(`segIndicator_${step.segmentNum}`);
        if (seg && seg.classList.contains('collapsed')) {
            seg.classList.remove('collapsed');
            if (ind) ind.textContent = 'Hide ▴';
        }
    }

    const badgeEl = document.getElementById('tourStepBadge');
    const titleEl = document.getElementById('tourCardTitle');
    const descEl = document.getElementById('tourCardDesc');
    const prevBtn = document.getElementById('tourPrevBtn');
    const nextBtn = document.getElementById('tourNextBtn');

    if (badgeEl) badgeEl.textContent = `Step ${currentTourStepIndex + 1} of ${TOUR_STEPS.length}`;
    if (titleEl) titleEl.textContent = step.title;
    if (descEl) descEl.textContent = step.desc;
    if (prevBtn) prevBtn.style.visibility = currentTourStepIndex === 0 ? 'hidden' : 'visible';
    if (nextBtn) {
        nextBtn.textContent = currentTourStepIndex === TOUR_STEPS.length - 1 ? 'Start Practicing ✓' : 'Next →';
    }

    const el = document.querySelector(step.targetSel);
    if (el) {
        if (step.targetSel === '.modeSwitcherCard') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
            const scrollY = window.scrollY || window.pageYOffset || 0;
            const docTop = el.getBoundingClientRect().top + scrollY;
            const targetScroll = Math.max(0, docTop - getStickyHeaderOffset() - 12);
            window.scrollTo({ top: targetScroll, behavior: 'smooth' });
        }
    }

    updateTourSpotlightPosition();
    if (tourRepositionTimer) clearTimeout(tourRepositionTimer);
    tourRepositionTimer = setTimeout(updateTourSpotlightPosition, 260);
    setTimeout(updateTourSpotlightPosition, 480);
}

function startInteractiveTour(startIdx = 0) {
    currentTourStepIndex = Math.max(0, Math.min(TOUR_STEPS.length - 1, startIdx));
    const overlay = document.getElementById('tourOverlay');
    if (overlay) overlay.classList.add('visible');
    renderCurrentTourStep();
}
window.startInteractiveTour = startInteractiveTour;

function stepInteractiveTour(delta) {
    const nextIdx = currentTourStepIndex + delta;
    if (nextIdx >= TOUR_STEPS.length) {
        closeInteractiveTour();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }
    if (nextIdx < 0) return;
    currentTourStepIndex = nextIdx;
    renderCurrentTourStep();
}
window.stepInteractiveTour = stepInteractiveTour;

function closeInteractiveTour(evt) {
    if (evt && evt.target && evt.target.id && evt.target.id !== 'tourOverlay') return;
    currentTourStepIndex = -1;
    const overlay = document.getElementById('tourOverlay');
    if (overlay) overlay.classList.remove('visible');
    try {
        localStorage.setItem('fv_tour_v456_done', '1');
    } catch (e) { }
}
window.closeInteractiveTour = closeInteractiveTour;

window.addEventListener('resize', () => {
    if (currentTourStepIndex >= 0) updateTourSpotlightPosition();
});

window.addEventListener('scroll', () => {
    if (currentTourStepIndex >= 0) updateTourSpotlightPosition();
}, { passive: true });

function checkFirstVisitOnboardingTour() {
    try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('remote')) return; // Don't interrupt QR remote pairing
        if (!localStorage.getItem('fv_tour_v456_done')) {
            setTimeout(() => {
                if (!window.remoteRole) {
                    window.startInteractiveTour(0);
                }
            }, 900);
        }
    } catch (e) { }
}

// Auto-resync remote session & keep iOS background audio buffer pre-filled when screen locks/wakes
document.addEventListener('visibilitychange', () => {
    if (isEngineRunning && window.remoteRole !== 'controller') {
        if (audioContext && (audioContext.state === 'suspended' || audioContext.state === 'interrupted')) {
            audioContext.resume().catch(() => { });
        }
        schedulerTick();
    }
    if (document.visibilityState === 'visible' && window.remoteRoomCode) {
        if (window.remoteRole === 'controller') {
            sendRawRemotePacket({ type: 'HELLO_FROM_REMOTE' });
        } else if (window.remoteRole === 'host') {
            window.broadcastHostFullState();
        }
    }
});

let activeLeaveConfirmResolve = null;

function openLeaveLooperConfirmModal() {
    const modal = document.getElementById('leaveLooperConfirmModal');
    const stayBtn = document.getElementById('leaveLooperStayBtn');
    const leaveBtn = document.getElementById('leaveLooperLeaveBtn');
    if (!modal || !stayBtn || !leaveBtn) return Promise.resolve(true);

    if (typeof activeLeaveConfirmResolve === 'function') {
        try { activeLeaveConfirmResolve(false); } catch (e) { }
        activeLeaveConfirmResolve = null;
    }

    return new Promise((resolve) => {
        let settled = false;
        const finish = (confirmed) => {
            if (settled) return;
            settled = true;
            activeLeaveConfirmResolve = null;
            modal.classList.remove('visible');
            stayBtn.removeEventListener('click', onStay);
            leaveBtn.removeEventListener('click', onLeave);
            modal.removeEventListener('click', onBackdrop);
            document.removeEventListener('keydown', onKeyDown);
            resolve(confirmed);
        };

        const onStay = () => finish(false);
        const onLeave = () => finish(true);
        const onBackdrop = (ev) => {
            if (ev.target === modal) finish(false);
        };
        const onKeyDown = (ev) => {
            if (ev.key === 'Escape') finish(false);
        };

        activeLeaveConfirmResolve = finish;
        stayBtn.addEventListener('click', onStay);
        leaveBtn.addEventListener('click', onLeave);
        modal.addEventListener('click', onBackdrop);
        document.addEventListener('keydown', onKeyDown);
        modal.classList.add('visible');
        if (typeof stayBtn.focus === 'function') {
            try { stayBtn.focus(); } catch (e) { }
        }
    });
}

function setupLilaHeaderSafetyGuard() {
    if (isEmbeddedInHostApp()) return;
    const header = document.getElementById('lilaHeader');
    if (!header) return;

    const guard = () => {
        const isLive = Boolean(
            window.LooperBridge?.getState?.()?.isPlaying ||
            (window.remoteRole === 'controller' && window.remoteHostIsPlaying)
        );
        if (!isLive) return true;
        return openLeaveLooperConfirmModal();
    };

    const attachGuard = () => {
        const el = document.getElementById('lilaHeader');
        if (el) el.beforeNavigate = guard;
    };

    attachGuard();
    if (window.customElements && typeof window.customElements.whenDefined === 'function') {
        window.customElements.whenDefined('lila-header').then(attachGuard).catch(() => { });
    }
}

window.onload = function () {
    setupPWAOfflineAndServiceWorker();
    setupLilaHeaderSafetyGuard();
    initShalaAuthGate();
};

// ============================================================================
// 18. CROSS-APP HEADLESS API & INSTRUCTION VOICE BUS (`window.LooperBridge`)
// ============================================================================
(function initLooperBridge() {
    let instructionGainNode = null;
    let instructionHighpassFilter = null;
    let currentInstructionVolume = 0.85;
    let activeInstructionSource = null;
    const connectedMediaElements = new WeakMap();

    const beatListeners = new Set();
    const loopSeamListeners = new Set();
    const sceneAppliedListeners = new Set();
    const stageChangeListeners = new Set();

    // Single source of truth for internal slider ranges (matches The Looper's own UI sliders 1:1)
    const CHANNEL_RANGES = {
        Kick: { min: 0, max: 1.0 },
        Clack: { min: 0, max: 1.0 },
        Perc: { min: 0, max: 1.0 },
        Breath: { min: 0, max: 1.0 },
        Nature: { min: 0, max: 1.0 },
        Binaural: { min: 0, max: 0.6 },
        Drone: { min: 0, max: 100 },
        Instruction: { min: 0, max: 1.0 }
    };

    function valueToPercent(channelKey, rawVal) {
        const range = CHANNEL_RANGES[channelKey] || { min: 0, max: 1.0 };
        const span = (range.max - range.min) || 1;
        return Math.round(Math.min(100, Math.max(0, ((Number(rawVal) - range.min) / span) * 100)));
    }

    function percentToValue(channelKey, pct) {
        const range = CHANNEL_RANGES[channelKey] || { min: 0, max: 1.0 };
        const clampedPct = Math.min(100, Math.max(0, Number(pct) || 0));
        return range.min + (clampedPct / 100) * (range.max - range.min);
    }

    function getPrimaryNatureTrackName() {
        if (!Array.isArray(ambientTrackNames) || ambientTrackNames.length === 0) return null;
        const firstActive = ambientTrackNames.find(name => ambientFX[name] && !ambientFX[name].isMuted);
        return firstActive || ambientTrackNames[0];
    }

    function ensureInstructionBus() {
        const ctx = ensureAudioContext();
        ensureMasterBuses();

        if (!instructionGainNode) {
            // Subtle 95 Hz vocal highpass so voice recordings never muddy the sub-bass / binaural carrier
            instructionHighpassFilter = ctx.createBiquadFilter();
            instructionHighpassFilter.type = 'highpass';
            instructionHighpassFilter.frequency.value = 95;
            instructionHighpassFilter.Q.value = 0.707;

            instructionGainNode = ctx.createGain();
            instructionGainNode.channelCount = 2;
            instructionGainNode.channelCountMode = 'explicit';
            instructionGainNode.channelInterpretation = 'speakers';
            instructionGainNode.gain.value = currentInstructionVolume;

            instructionHighpassFilter.connect(instructionGainNode);

            // Connect directly to the master output bus (before masterSoftClipper / masterCompressor / masterTrimGain),
            // bypassing holdDuckFilter so verbal guidance stays clear and intelligible at all times.
            const masterTarget =
                (typeof masterSoftClipper !== 'undefined' && masterSoftClipper) ||
                (typeof masterCompressor !== 'undefined' && masterCompressor) ||
                masterTrimGain ||
                ctx.destination;

            instructionGainNode.connect(masterTarget);
        }
        return { ctx, instructionGainNode, instructionHighpassFilter };
    }

    function getCurrentBinauralRootFreq() {
        if (binauralTrack && typeof binauralTrack.baseFreq === 'number' && binauralTrack.baseFreq > 0) {
            return binauralTrack.baseFreq;
        }
        if (flowChain && flowChain.enabled && flowChain.stages && flowChain.stages[activeChainStage]) {
            const stgFreq = parseFloat(flowChain.stages[activeChainStage].freq);
            if (stgFreq > 0) return stgFreq;
        }
        return (SOUND && SOUND.binaural && SOUND.binaural.defaults && SOUND.binaural.defaults.baseFreq) || 108;
    }

    function stopInstructionAudio(fadeSec = 0.08) {
        if (!activeInstructionSource) return;
        const prev = activeInstructionSource;
        activeInstructionSource = null;
        try {
            if (prev.type === 'buffer' && prev.source) {
                const ctx = ensureAudioContext();
                const now = ctx.currentTime;
                if (prev.envGain && fadeSec > 0.005) {
                    prev.envGain.gain.cancelScheduledValues(now);
                    prev.envGain.gain.setValueAtTime(prev.envGain.gain.value, now);
                    prev.envGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
                    prev.source.stop(now + fadeSec + 0.01);
                } else {
                    prev.source.stop(now);
                }
            } else if (prev.type === 'element' && prev.element) {
                prev.element.pause();
            }
        } catch (e) { }
    }

    window.LooperBridge = {
        // --- 1. INSTRUCTION VOICE BUS (0.0 = Self-Led Silent, 1.0 = Full Guided Voice) ---
        getInstructionGainNode() {
            return ensureInstructionBus().instructionGainNode;
        },

        setInstructionVolume(val, fadeSec = 0.06) {
            const clamped = Math.max(0, Math.min(1, parseFloat(val) || 0));
            currentInstructionVolume = clamped;
            if (instructionGainNode && audioContext) {
                const now = audioContext.currentTime;
                instructionGainNode.gain.cancelScheduledValues(now);
                instructionGainNode.gain.setTargetAtTime(clamped, now, Math.max(0.01, fadeSec / 3));
            }
            return clamped;
        },

        getInstructionVolume() {
            return currentInstructionVolume;
        },

        playInstructionAudio(audioBufferOrElement, startTime = null) {
            const { ctx, instructionHighpassFilter: busInput } = ensureInstructionBus();
            if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
                ctx.resume().catch(() => { });
            }

            const scheduledStart = (typeof startTime === 'number' && startTime > ctx.currentTime)
                ? startTime
                : ctx.currentTime;

            stopInstructionAudio(0.05);

            // Case A: Pre-decoded Web Audio AudioBuffer (Sample-accurate startTime scheduling)
            if (typeof AudioBuffer !== 'undefined' && audioBufferOrElement instanceof AudioBuffer) {
                const src = ctx.createBufferSource();
                src.buffer = audioBufferOrElement;

                const envGain = ctx.createGain();
                envGain.gain.setValueAtTime(1.0, scheduledStart);

                src.connect(envGain);
                envGain.connect(busInput);

                const handle = { type: 'buffer', source: src, envGain };
                activeInstructionSource = handle;

                src.onended = () => {
                    try {
                        src.disconnect();
                        envGain.disconnect();
                    } catch (e) { }
                    if (activeInstructionSource === handle) {
                        activeInstructionSource = null;
                    }
                };

                src.start(scheduledStart);
                return handle;
            }

            // Case B: HTMLMediaElement (<audio> or <video> element)
            if (typeof HTMLMediaElement !== 'undefined' && audioBufferOrElement instanceof HTMLMediaElement) {
                const mediaEl = audioBufferOrElement;
                let mediaNode = connectedMediaElements.get(mediaEl);
                if (!mediaNode) {
                    mediaEl.crossOrigin = mediaEl.crossOrigin || 'anonymous';
                    mediaNode = ctx.createMediaElementSource(mediaEl);
                    mediaNode.connect(busInput);
                    connectedMediaElements.set(mediaEl, mediaNode);
                }

                const delayMs = Math.max(0, (scheduledStart - ctx.currentTime) * 1000);
                const handle = { type: 'element', element: mediaEl, timerId: null };
                activeInstructionSource = handle;

                if (delayMs <= 4) {
                    mediaEl.currentTime = 0;
                    mediaEl.play().catch(() => { });
                } else {
                    handle.timerId = setTimeout(() => {
                        if (activeInstructionSource === handle) {
                            mediaEl.currentTime = 0;
                            mediaEl.play().catch(() => { });
                        }
                    }, delayMs);
                }
                return handle;
            }

            return null;
        },

        stopInstructionAudio,

        // --- 2. PROCEDURAL HARMONIC TRANSITION CHIME ('single' = side switch, 'double' = pose complete) ---
        triggerNVChime(type = 'single', startTime = null) {
            const ctx = ensureAudioContext();
            ensureMasterBuses();
            if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
                ctx.resume().catch(() => { });
            }

            const currentRootFreq = getCurrentBinauralRootFreq();
            // Octave shift so deep 54Hz/81Hz roots still ring in a warm, clear singing-bowl register
            const baseBellFreq = (currentRootFreq < 90 ? currentRootFreq * 4 : currentRootFreq * 2);
            const t0 = (typeof startTime === 'number' && startTime >= ctx.currentTime)
                ? startTime
                : ctx.currentTime + 0.01;

            const notes = (type === 'double')
                ? [
                    { freq: baseBellFreq, offset: 0, peak: 0.22 },
                    { freq: baseBellFreq * 1.5, offset: 0.32, peak: 0.18 } // Gentle Perfect 5th
                ]
                : [
                    { freq: baseBellFreq, offset: 0, peak: 0.22 }
                ];

            const masterDryTarget =
                (typeof masterSoftClipper !== 'undefined' && masterSoftClipper) ||
                (typeof masterCompressor !== 'undefined' && masterCompressor) ||
                masterTrimGain ||
                ctx.destination;

            notes.forEach(({ freq, offset, peak }) => {
                const noteStart = t0 + offset;
                const decaySec = 4.0;
                const noteStop = noteStart + decaySec + 0.08;

                // Fundamental sine + warm triangle overtone
                const oscSine = ctx.createOscillator();
                const oscTri = ctx.createOscillator();
                oscSine.type = 'sine';
                oscTri.type = 'triangle';
                oscSine.frequency.setValueAtTime(freq, noteStart);
                oscTri.frequency.setValueAtTime(freq * 2.0, noteStart);

                const triMix = ctx.createGain();
                triMix.gain.setValueAtTime(0.18, noteStart);
                triMix.gain.exponentialRampToValueAtTime(0.001, noteStart + 1.4);

                const bellEnv = ctx.createGain();
                bellEnv.gain.setValueAtTime(0.0001, noteStart);
                bellEnv.gain.linearRampToValueAtTime(peak, noteStart + 0.025);
                bellEnv.gain.exponentialRampToValueAtTime(0.0001, noteStart + decaySec);

                const revSend = ctx.createGain();
                revSend.gain.setValueAtTime(0.55, noteStart);

                const dlySend = ctx.createGain();
                dlySend.gain.setValueAtTime(0.24, noteStart);

                oscSine.connect(bellEnv);
                oscTri.connect(triMix);
                triMix.connect(bellEnv);

                bellEnv.connect(masterDryTarget);
                if (masterReverbInputHPF) {
                    bellEnv.connect(revSend);
                    revSend.connect(masterReverbInputHPF);
                }
                if (masterDelayInputHPF) {
                    bellEnv.connect(dlySend);
                    dlySend.connect(masterDelayInputHPF);
                }

                oscSine.onended = () => {
                    try {
                        oscSine.disconnect();
                        oscTri.disconnect();
                        triMix.disconnect();
                        bellEnv.disconnect();
                        revSend.disconnect();
                        dlySend.disconnect();
                    } catch (e) { }
                };

                oscSine.start(noteStart);
                oscTri.start(noteStart);
                oscSine.stop(noteStop);
                oscTri.stop(noteStop);
            });
        },

        // --- 3. MASTER CLOCK SUBSCRIPTIONS (`onBeat` & `onLoopSeam`) ---
        onBeat(callback) {
            if (typeof callback !== 'function') return () => { };
            beatListeners.add(callback);
            return () => beatListeners.delete(callback);
        },

        onLoopSeam(callback) {
            if (typeof callback !== 'function') return () => { };
            loopSeamListeners.add(callback);
            return () => loopSeamListeners.delete(callback);
        },

        onStageChange(callback) {
            if (typeof callback !== 'function') return () => { };
            stageChangeListeners.add(callback);
            return () => stageChangeListeners.delete(callback);
        },

        _emitStageChange(payload) {
            stageChangeListeners.forEach(cb => {
                try { cb(payload); } catch (err) { console.warn('[LooperBridge.onStageChange]', err); }
            });
        },

        _emitBeat(payload) {
            beatListeners.forEach(cb => {
                try { cb(payload); } catch (err) { console.warn('[LooperBridge.onBeat]', err); }
            });
        },

        _emitLoopSeam(payload) {
            loopSeamListeners.forEach(cb => {
                try { cb(payload); } catch (err) { console.warn('[LooperBridge.onLoopSeam]', err); }
            });
        },

        // --- 4. PROGRAMMATIC CONTROLS FOR FV STUDIO ---
        async play() {
            if (!isEngineRunning) {
                await combinedTogglePlayStop();
            }
            return isEngineRunning;
        },

        async stop() {
            stopInstructionAudio(0.08);
            if (isEngineRunning) {
                await combinedTogglePlayStop();
            }
            return !isEngineRunning;
        },

        setBPM(bpm) {
            if (typeof window.updateMasterBPM === 'function') {
                window.updateMasterBPM(bpm, false);
            }
            return currentBPM;
        },

        setScene(sceneKey, options = {}) {
            if (!SCENE_KEYS.includes(sceneKey)) return activeScene;
            if (options && options.immediate && isEngineRunning) {
                executeImmediatePracticeSwitch(sceneKey);
            } else if (typeof window.selectScene === 'function') {
                window.selectScene(sceneKey);
            }
            return activeScene;
        },

        setFlowStage(stageLetter, useCloudGlide = true) {
            const key = String(stageLetter || 'A').toUpperCase();
            if (flowChain && flowChain.stages && flowChain.stages[key]) {
                if (!flowChain.enabled) flowChain.enabled = true;
                if (flowChain.stages[key].feel === 'skip') {
                    flowChain.stages[key].feel = 'main';
                }
                applyFlowChainStage(key, useCloudGlide);
                if (binauralTrack && binauralTrack.ui) binauralTrack.ui.refreshUI();
            }
            return activeChainStage;
        },

        setMasterGroove(grooveKey) {
            if (typeof window.changeMasterGroove === 'function') {
                window.changeMasterGroove(grooveKey, false);
            }
            return currentMasterGroove;
        },

        // --- 5. UNIFIED 0-100% MIXER API (SINGLE SOURCE OF TRUTH FOR LOOPER & FV STUDIO) ---
        CHANNEL_RANGES,

        onSceneApplied(callback) {
            if (typeof callback !== 'function') return () => { };
            sceneAppliedListeners.add(callback);
            return () => sceneAppliedListeners.delete(callback);
        },

        _emitSceneApplied(sceneKey) {
            const payload = {
                scene: sceneKey || activeScene,
                mixer: window.LooperBridge.getMixerPercent(),
                state: window.LooperBridge.getState()
            };
            sceneAppliedListeners.forEach(cb => {
                try { cb(payload); } catch (err) { console.warn('[LooperBridge.onSceneApplied]', err); }
            });
        },

        getMixerPercent() {
            const natureTracks = {};
            ambientTrackNames.forEach(name => {
                const fx = ambientFX[name];
                if (!fx) return;
                natureTracks[name] = {
                    percent: valueToPercent('Nature', fx.storedVolume ?? SOUND.master.ambient.level),
                    isMuted: !!fx.isMuted
                };
            });

            const primaryNature = getPrimaryNatureTrackName();
            const primaryNatureFx = primaryNature ? ambientFX[primaryNature] : null;
            const natureFallback = getDefaultAmbientLevelForScene(activeScene);

            return {
                Kick: valueToPercent('Kick', seqTracks.Kick ? seqTracks.Kick.storedVolume : SOUND.master.drums.Kick.level),
                Clack: valueToPercent('Clack', seqTracks.Clack ? seqTracks.Clack.storedVolume : SOUND.master.drums.Clack.level),
                Perc: valueToPercent('Perc', seqTracks.Perc ? seqTracks.Perc.storedVolume : SOUND.master.drums.Perc.level),
                Breath: valueToPercent('Breath', breathCueTrack ? breathCueTrack.storedVolume : SOUND.master.breath.level),
                Nature: valueToPercent('Nature', primaryNatureFx ? primaryNatureFx.storedVolume : natureFallback),
                Binaural: valueToPercent('Binaural', binauralTrack ? binauralTrack.storedVolume : SOUND.binaural.defaults.binauralVol),
                Drone: valueToPercent('Drone', binauralTrack ? (binauralTrack.warmth ?? SOUND.binaural.defaults.droneVol) : SOUND.binaural.defaults.droneVol),
                Instruction: valueToPercent('Instruction', currentInstructionVolume),
                natureTracks,
                mutes: {
                    Kick: !!(seqTracks.Kick && seqTracks.Kick.isMuted),
                    Clack: !!(seqTracks.Clack && seqTracks.Clack.isMuted),
                    Perc: !!(seqTracks.Perc && seqTracks.Perc.isMuted),
                    Breath: !!(breathCueTrack && breathCueTrack.isMuted),
                    Binaural: !!(binauralTrack && binauralTrack.isMuted),
                    Nature: primaryNatureFx ? !!primaryNatureFx.isMuted : true
                }
            };
        },

        setChannelPercent(channel, pct, fadeSec = 0.05) {
            const clampedPct = Math.min(100, Math.max(0, Number(pct) || 0));
            const key = String(channel || '');

            if (key === 'Instruction') {
                window.LooperBridge.setInstructionVolume(percentToValue('Instruction', clampedPct), fadeSec);
                return Math.round(clampedPct);
            }

            if (key === 'Binaural' && binauralTrack) {
                binauralTrack.storedVolume = percentToValue('Binaural', clampedPct);
                updateBinauralParameters(binauralTrack, false);
                if (projectScenes[activeScene] && projectScenes[activeScene].binaural) {
                    projectScenes[activeScene].binaural.storedVolume = binauralTrack.storedVolume;
                }
                if (binauralTrack.ui) binauralTrack.ui.refreshUI();
                return Math.round(clampedPct);
            }

            if (key === 'Drone' && binauralTrack) {
                binauralTrack.warmth = Math.round(percentToValue('Drone', clampedPct));
                updateBinauralParameters(binauralTrack, false);
                if (projectScenes[activeScene] && projectScenes[activeScene].binaural) {
                    projectScenes[activeScene].binaural.warmth = binauralTrack.warmth;
                }
                if (binauralTrack.ui) binauralTrack.ui.refreshUI();
                return Math.round(clampedPct);
            }

            if (key === 'Breath' && breathCueTrack) {
                const rawVal = percentToValue('Breath', clampedPct);
                breathCueTrack.storedVolume = rawVal;
                if (!breathCueTrack.isMuted) {
                    smoothAudioParamFade(breathCueTrack.trackOutput.gain, rawVal, fadeSec);
                }
                if (projectScenes[activeScene] && projectScenes[activeScene].seq && projectScenes[activeScene].seq.Breath) {
                    projectScenes[activeScene].seq.Breath.storedVolume = rawVal;
                }
                if (breathCueTrack.ui) breathCueTrack.ui.refreshUI();
                return Math.round(clampedPct);
            }

            if (DRUM_SLOTS.includes(key) && seqTracks[key]) {
                const fx = seqTracks[key];
                const rawVal = percentToValue(key, clampedPct);
                fx.storedVolume = rawVal;
                if (!fx.isMuted) {
                    smoothAudioParamFade(fx.trackOutput.gain, rawVal, fadeSec);
                }
                if (projectScenes[activeScene] && projectScenes[activeScene].seq && projectScenes[activeScene].seq[key]) {
                    projectScenes[activeScene].seq[key].storedVolume = rawVal;
                }
                if (fx.ui) fx.ui.refreshUI();
                return Math.round(clampedPct);
            }

            if (key === 'Nature' || ambientFX[key]) {
                const rawVal = percentToValue('Nature', clampedPct);
                const targets = ambientFX[key]
                    ? [key]
                    : (() => {
                        const activeNames = ambientTrackNames.filter(n => ambientFX[n] && !ambientFX[n].isMuted);
                        if (activeNames.length > 0) return activeNames;
                        return ambientTrackNames.length > 0 ? [ambientTrackNames[0]] : [];
                    })();

                targets.forEach(tName => {
                    const fx = ambientFX[tName];
                    if (!fx) return;
                    fx.storedVolume = rawVal;
                    if (!fx.isMuted) {
                        smoothAudioParamFade(fx.trackOutput.gain, rawVal, fadeSec);
                    }
                    syncAmbientTrackPlaybackState(tName, Math.max(0.2, fadeSec));
                    if (projectScenes[activeScene] && projectScenes[activeScene].ambient && projectScenes[activeScene].ambient[tName]) {
                        projectScenes[activeScene].ambient[tName].storedVolume = rawVal;
                    }
                    if (fx.ui) fx.ui.refreshUI();
                });
                return Math.round(clampedPct);
            }

            return Math.round(clampedPct);
        },

        setChannelMuted(channel, muted, fadeSec = null) {
            const isMuted = !!muted;
            const key = String(channel || '');

            if (key === 'Binaural' && binauralTrack) {
                binauralTrack.isMuted = isMuted;
                const f = typeof fadeSec === 'number' ? fadeSec : MUTE_FADE_AMBIENT_SEC;
                const targetGate = (isEngineRunning && !isMuted) ? 1.0 : 0;
                smoothAudioParamFade(binauralTrack.trackOutput.gain, targetGate, f);
                if (binauralTrack.sineTrackOutput) {
                    smoothAudioParamFade(binauralTrack.sineTrackOutput.gain, targetGate, f);
                }
                syncBinauralSends(binauralTrack, f, false);
                if (projectScenes[activeScene] && projectScenes[activeScene].binaural) {
                    projectScenes[activeScene].binaural.isMuted = isMuted;
                }
                if (binauralTrack.ui) binauralTrack.ui.refreshUI();
                return isMuted;
            }

            if (key === 'Breath' && breathCueTrack) {
                breathCueTrack.isMuted = isMuted;
                const f = typeof fadeSec === 'number' ? fadeSec : MUTE_FADE_RHYTHM_SEC;
                smoothAudioParamFade(breathCueTrack.trackOutput.gain, isMuted ? 0 : breathCueTrack.storedVolume, f);
                if (breathCueTrack.sendGain) {
                    smoothAudioParamFade(breathCueTrack.sendGain.gain, isMuted ? 0 : (breathCueTrack.storedSend || 0), f);
                }
                if (breathCueTrack.reverbSendGain) {
                    smoothAudioParamFade(breathCueTrack.reverbSendGain.gain, isMuted ? 0 : (breathCueTrack.storedReverb || 0), f);
                }
                if (projectScenes[activeScene] && projectScenes[activeScene].seq && projectScenes[activeScene].seq.Breath) {
                    projectScenes[activeScene].seq.Breath.isMuted = isMuted;
                }
                if (breathCueTrack.ui) breathCueTrack.ui.refreshUI();
                return isMuted;
            }

            if (DRUM_SLOTS.includes(key) && seqTracks[key]) {
                const fx = seqTracks[key];
                fx.isMuted = isMuted;
                const f = typeof fadeSec === 'number' ? fadeSec : MUTE_FADE_RHYTHM_SEC;
                const sendFade = (isMuted && typeof fadeSec !== 'number') ? 0.08 : f;
                smoothAudioParamFade(fx.trackOutput.gain, isMuted ? 0 : fx.storedVolume, f);
                if (fx.sendGain) {
                    smoothAudioParamFade(fx.sendGain.gain, isMuted ? 0 : (fx.storedSend || 0), sendFade);
                }
                if (fx.reverbSendGain) {
                    smoothAudioParamFade(fx.reverbSendGain.gain, isMuted ? 0 : (fx.storedReverb || 0), sendFade);
                }
                if (projectScenes[activeScene] && projectScenes[activeScene].seq && projectScenes[activeScene].seq[key]) {
                    projectScenes[activeScene].seq[key].isMuted = isMuted;
                }
                if (fx.ui) fx.ui.refreshUI();
                return isMuted;
            }

            if (key === 'Nature' || ambientFX[key]) {
                const f = typeof fadeSec === 'number' ? fadeSec : MUTE_FADE_AMBIENT_SEC;
                const targets = ambientFX[key]
                    ? [key]
                    : (ambientTrackNames.length > 0 ? [getPrimaryNatureTrackName()] : []);
                targets.forEach(tName => {
                    const fx = ambientFX[tName];
                    if (!fx) return;
                    fx.isMuted = isMuted;
                    smoothAudioParamFade(fx.trackOutput.gain, isMuted ? 0 : fx.storedVolume, f);
                    if (fx.sendGain) {
                        smoothAudioParamFade(fx.sendGain.gain, isMuted ? 0 : (fx.storedSend || 0), f);
                    }
                    if (fx.reverbSendGain) {
                        smoothAudioParamFade(fx.reverbSendGain.gain, isMuted ? 0 : (fx.storedReverb || 0), f);
                    }
                    syncAmbientTrackPlaybackState(tName, f);
                    if (projectScenes[activeScene] && projectScenes[activeScene].ambient && projectScenes[activeScene].ambient[tName]) {
                        projectScenes[activeScene].ambient[tName].isMuted = isMuted;
                    }
                    if (fx.ui) fx.ui.refreshUI();
                });
                return isMuted;
            }

            return isMuted;
        },

        getAudioContext() {
            return ensureAudioContext();
        },

        getState() {
            return {
                isPlaying: isEngineRunning,
                assetsReady: assetsReady,
                bpm: currentBPM,
                scene: activeScene,
                queuedScene: queuedScene,
                flowStage: activeChainStage,
                masterGroove: currentMasterGroove,
                rootFreq: getCurrentBinauralRootFreq(),
                instructionVolume: currentInstructionVolume,
                beatSec: BEAT_SEC,
                stepSec: STEP_SEC,
                loopSec: LOOP_SEC,
                mixer: window.LooperBridge.getMixerPercent()
            };
        }
    };
})();
