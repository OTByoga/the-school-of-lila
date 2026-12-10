# FULLVINYASA ECOSYSTEM — MASTER ARCHITECTURE & CONTEXT (`MASTER.md`)

> **Instructions for AI Assistants (Architect & Builder Chats):**
> This file is the high-level "Single Source of Truth" for the Fullvinyasa digital ecosystem (**The School of Lila** — `https://theschooloflila.com`).
>
> * **If you are in an Architect Chat:** Use this document to maintain system-wide coherence, data schemas, business logic, and cross-app API contracts.
> * **If you are in a Builder Chat (e.g., Google AI Studio):** Read this to understand how the specific module you are coding fits into the larger suite. Do not break cross-app hooks, shared Firebase schemas, protected files, folder conventions, or headless API contracts defined here.

---

## 1. Core Philosophy & Lineage Rules

- **Brand & Vibe:** **Fullvinyasa** (always one word). "Sincerely playful yoga." High commitment, low ego, High-Definition Analog aesthetic (clean lines, nature-rooted, zero fake corporate/Instagram polish).
- **YOGAFUNC Identity:** Always written in ALL CAPS (**YOGAFUNC**). Practitioners are called **Funksters**. Slogan: *"Have fun. Get fit. Never quit!"*
- **Visual & UX Direction (Are.na-Inspired Minimalism):** Quiet white-paper surfaces, crisp typography, generous whitespace, path-based breadcrumb navigation (`School of Lila / Shala`, `School of Lila / FV Studio`), and modular "blocks" rather than noisy social-media feeds.
- **Community First (Living Digital Shala):** The platform is a gathering space first and a toolbox second. The Shala (live streams, replays, Wall, 1:1 DMs, Mysore Group Chat) keeps people showing up; the Looper, Studio, and YOGAFUNC are instruments sitting on the table.
- **The Prime Directive:** *Inhale, Exhale, Move; Everything else is secondary.*
- **Student First:** You cannot teach if you do not study. Every Ambassador and Teacher is a practitioner first.
- **Rhythmic & Breath Foundation:**
  - **Active Vinyasa (`FV` Scene):** Practiced at **66–67 BPM** (8-beat breath cycle: 4 beats Inhale / 4 beats Out; ~3.6s per phase at 66 BPM).
  - **Nullvinyasa (`NV` Scene):** Recovery and integration method that always concludes a Fullvinyasa or Halfvinyasa class. Double-length breath (16-beat cycle: 8 beats Inhale / 8 beats Out; ~7.2s per phase at 66 BPM), Yin-like depth, 3 poses (~10 minutes).
  - **Pranayama Sanctuary (`BOX`, `NADI`, `KUMBHAKA`):** Dedicated breathwork engines with procedural breath synthesis and binaural drone support.
- **The Three Movement Methods:**
  1. **Fullvinyasa:** Traditional; returning to standing (`Samasthiti`) between every seated pose (~9 poses in 60 mins).
  2. **Halfvinyasa:** High-volume flow; practitioner stays down between sides/poses (~12 poses in 60 mins; Sun Salutations → Standing → Seated → Nullvinyasa).
  3. **Nullvinyasa:** Slow integration (~10 mins) concluding every practice.
- **The Daily Thematic Cycle (`#FV30plus` — 6 to 12):**
  - **Mon (`6ABC`):** Hip Openings
  - **Tue (`7ABC`):** Core Strength *(short standing)*
  - **Wed (`8ABC`):** Arm Balances *(short standing)*
  - **Thu (`9ABC`):** Forward Folds
  - **Fri (`10ABC`):** Twists
  - **Sat (`11ABC`):** Deep Hip Openings (Pigeon, Swan, Butterfly)
  - **Sun (`12ABC`):** Backbends *(short standing)*
- **Sequencing Lineage Rules (A → B → C Progression):**
  - Poses are tiered `A` (foundational), `B` (intermediate), and `C` (advanced). Never jump cold into a `C` pose without its `A`/`B` preparation.
  - **Three Teaching/Sequencing Structures:**
    1. **Blocks:** Complete a full family before moving on (`6A → 6B → 6C`).
    2. **Chaining:** Wave across families by tier (`6A → 7A → 8A → 9A`, then `6B → 7B → 8B → 9B`).
    3. **Pairs:** Alternate two families tier-by-tier (`6A → 7A → 6B → 7B`, then `8A → 9A → 8B → 9B`).

---

## 2. Ecosystem Map (Live & Planned Modules)

### Front Door: Minimal AI Concierge & Live Pulse (`public/index.html` + `public/frontpage/`)
- **Live URL:** `https://theschooloflila.com/`
- **Concept:** A pure, uncluttered white page with a quiet corner `Log in` button, centered intro, and an **"Ask anything"** AI Practice Guide powered by Cloud Functions (`functions/practiceGuide.js` + `functions/guideKnowledge.json`).
- **Real-Time Live Indicator:** Listens to `status/live` in Firestore. Whenever a live stream is active, a minimal blinking red `● LIVE` indicator appears and links directly into The Shala.

### Module 1: The Shala (`public/shala/`) — *Primary Live Streaming & Community Hub*
- **Live URL:** `https://theschooloflila.com/shala/`
- **Role:** The **single** live-streaming destination for the entire ecosystem (Mysore, Fullvinyasa, YOGAFUNC). No other module duplicates live streaming.
- **Core Capabilities:**
  - **LiveKit Streaming:** Host broadcasting + companion cameras, authenticated via `functions/getLiveKitToken.js`.
  - **Sessions & Replays (`shala_sessions/{sessionId}`):** Live & scheduled classes, restream waves, persistent live chat (`messages/`), and real-time *"On the mat"* presence (`presence/`). Supports authenticated members and valid guest passes.
  - **The Shala Wall (`shala_wall/{postId}`):** Unified community check-ins and session announcements.
  - **Private 1:1 Alignment Notes & DMs (`shala_dm_threads/{threadId}`):** Private Teacher ↔ Student threads.
  - **Modular Tier-Gated Group Chats (`group_chats/{groupId}`):**
    - First room: `group_chats/mysore` (gated by `monthlyPaceEUR >= 50`, `monthlyPaceEUR == '70_local'`, `mysoreAccess == true`, or teacher/ambassador/admin role).
    - **In-App Notifications Only:** Unread badge (`lastMessageAt` vs `readStatus/{uid}`), pinned host cancellation/announcement banner at the top of Shala, and live in-app toast notifications.

### Module 2: Profile & Practice Diary (`public/profile/`)
- **Live URL:** `https://theschooloflila.com/profile/`
- **Role:** Shared user account hub, Stripe membership & equity ledger management (`functions/stripe.js`), and personal practice tracking.
- **Core Capabilities:**
  - **Native `#justdidit` Practice Diary (`users/{uid}/practice_diary/{dateId}`):** Owner-only daily practice logs (`YYYY-MM-DD`, `sources` array, optional `note` and `metrics`), backed by `functions/practiceDiary.js`.
  - **Legacy YouTube Archive (`legacy_justdidit/{channelId}`):** Server-only historical check-in migration.
  - **Billing Link Requests (`billing_link_requests/{uid}`):** Links mismatched Stripe billing emails to Firebase Auth accounts.

### Module 3: Fullvinyasa Looper (`v4.5.7`) (`public/looper/`) — *Audio DSP & Master Clock*
- **Live URL:** `https://theschooloflila.com/looper/`
- **Files:** `index.html`, `looper.4.5.7.js`, `manifest.json`, `notifications.js`, `js/NoSleep.min.js`.
- **Role:** Standalone rhythm/breath/drone PWA **AND** the headless Master Clock (`audioCtx.currentTime`) and embeddable audio engine powering **FV Studio**, **Prana Studio**, and Teacher Sub-Rooms.
- **Architecture Notes:**
  - Retains Firebase v8 SDK pointed at `the-school-of-lila` for engine stability.
  - Saved scenes/presets stored in `users/{uid}/looperScenes_v4_2/{presetId}`.
  - `loadUnifiedEngine()` scans directly under `Samples/` (`Kick`, `Clack`, `Perc`, `Ambient`).
- **Key Rule:** All core audio scheduling, BPM math, scene transitions (`FV` → `NV` → `RELAX`), and mixer gain controls must remain callable via JavaScript API hooks without requiring physical clicks on the Looper DOM.

### Module 4: FV Studio & Prana Studio (`public/studio/`) — *Modular Practice & Breathwork Players*
- **Live URL:** `https://theschooloflila.com/studio/`
- **Role:** Interactive practice generator and modular video/audio player for personal practice, class prep, and live broadcasting.
- **Smart Playlist Architecture:** Pre-fetches and queues modular, silent video blocks synced to whole-block verbal instruction audio files and the Looper engine (Sun Sal A 3×, Sun Sal B 2×, optional Standing, Primary/Extra Pose blocks `6A–12C`, Nullvinyasa `NV` → `RELAX`).
- **Audio Mixing:** Dedicated **Instruction Voice Slider (0%–100%)** blends verbal guidance or mutes it for self-led practice / live teaching.

### Module 5: YOGAFUNC (`public/yogafunc/`) — *In Development / Evolving*
- **Live URL:** `https://theschooloflila.com/yogafunc/`
- **Role:** Standalone YOGAFUNC hub (co-created by Jocke & Ingelise) plugged into the shared Firebase Auth, `lila-nav.js`, and `#justdidit` practice diary.
- **Hard Copyright Guardrail:** **Never** store commercial music in Firebase Storage, even behind a login. **Spotify** (Web Playback SDK for Premium instructors + Embed fallback) handles commercial music playback; **Firebase Storage** (`/yogafunc/` or `/Studio/`) stores only original choreography videos, voiceover audio, and JSON scripts.
- **Core Areas Under Exploration:**
  - **Spotify-Synced Release Catalog:** Syncing 51+ YOGAFUNC release playlists from Spotify into Firestore.
  - **Mix & Match Class Builder + Format Presets:**
    - **Full (12 tracks):** Slots `1–12`
    - **YOGAFUNC Lite (10 tracks):** Drop any 2 tracks from slots `6, 7, 8, 9`
    - **YOGAFUNC Stretch — Odds (7 tracks):** `1, 3, 5, 7, 9, 11, 12`
    - **YOGAFUNC Stretch — Evens (7 tracks):** `1, 2, 4, 6, 8, 10, 12`
    - One-click export to the user's own Spotify account.
  - **Synced Player & JSON Choreo Scripts:** Beat/section-driven JSON timelines (`V`, `Pre`, `C`, `B`, bar counts, `startSec` anchors, pose cues) synced to choreography video + Spotify + Voiceover/Music balance slider.
  - **The New Release Lab (*Työpöytä*):** Collaborative 12-slot workbench for building new releases, community song suggestions with built-in BPM Tapper, live Tap-to-Script mapper, and Left/Right symmetry checker.

### Module 6: Mat Remote — *Cross-Device Real-Time Controller*
- **Backend:** Firestore collection `remote_sessions/{sessionId}` (4-digit room code / QR `?remote=XXXX`).
- **Role:** Phone on the mat (`controller`) controls the laptop/TV (`host`) across Looper and FV Studio (Play/Pause, Tempo, Scene, Voice Volume, Stage progression).

### Module 7: "Shala Equity" Ledger, Pillar Status & Progression
- **Zero Tiered Paywalls for Core Tools:** Every member gets access to the digital Shala ecosystem, with Mysore-specific group chat/rooms gated to active Mysore tiers (`€50` / `€70_local` / `€100` or manual `mysoreAccess: true`).
- **Equity Ledger (€15 / €50 / €100):** Every payment builds permanent equity toward a **€1,500 Lifetime Milestone**. Local Tallinn Mysore students (`70_local`) are grandfathered in.
- **Pillar Status & The €5 "Firewood Fee":** At **€1,500** cumulative equity (plus practice milestones), practitioners achieve **Pillar** status (unlocking teacher mentorship and Sub-Room/Node hosting), transitioning to a symbolic **€5/month** fee.

---

## 3. Shared Infrastructure (`the-school-of-lila`)

- **Primary Domain:** `https://theschooloflila.com`
- **Firebase Project:** `the-school-of-lila`
- **Storage Bucket:** `the-school-of-lila.firebasestorage.app`

### Hosting & Cloud Functions Folder Structure

    the-school-of-lila/
    ├── public/
    │   ├── index.html                                 # Front Door entry
    │   ├── fullvinyasa_ecosystem_master_architecture.md
    │   ├── core/
    │   │   ├── firebase-init.js                       # Shared Firebase v13 init, Auth & Firestore helpers
    │   │   └── lila-nav.js                            # Shared global navigation bar (DO NOT EDIT from feature builders)
    │   ├── frontpage/                                 # AI Concierge & Live Pulse assets
    │   ├── images/                                    # Shared icons, logos & PWA assets
    │   ├── looper/                                    # Fullvinyasa Looper PWA (v4.5.7)
    │   ├── profile/                                   # Account, Equity Ledger & #justdidit Diary
    │   ├── shala/                                     # Primary Live Streaming, Wall, DMs & Group Chats
    │   ├── studio/                                    # FV Studio & Prana Studio
    │   └── yogafunc/                                  # YOGAFUNC Hub (Class Builder, Player, Release Lab)
    └── functions/
        ├── index.js                                   # Cloud Functions entry point
        ├── getLiveKitToken.js                         # LiveKit room token generation for Shala
        ├── practiceDiary.js                           # #justdidit diary & legacy claim logic
        ├── practiceGuide.js                           # AI Concierge backend
        ├── guideKnowledge.json                        # AI Concierge knowledge base
        └── stripe.js                                  # Stripe webhooks, tiers & equity ledger

### Protected Files (Do Not Modify Without Explicit Approval)
- `public/core/lila-nav.js`
- `public/core/firebase-init.js`
- `public/looper/looper.4.5.7.js`
- `looper-bridge.js` & `shala-stream-wire.js`
- `public/studio/*`

### Production Firestore Collections (`firestore.rules`)
- `users/{userId}` — Authenticated read; owner-only write with server-protected fields (`legacyJustDidItClaimed`, `legacyYoutubeHandle`, `legacyJustDidItImportedCount`, `stripeCustomerId`, `stripeSubscriptionId`, `mysoreAccess`, `equityLedgerEUR`, `isPillar`, `isAmbassador`, `role`, `subscriptionStatus`, `tier`).
  - `practice_diary/{dateId}` — Owner-only (`YYYY-MM-DD`).
  - `looperScenes_v4_2/{presetId}` — Owner-only.
- `legacy_justdidit/{channelId}` — Strictly server-only.
- `billing_link_requests/{userId}` — Owner/admin read & write.
- `shared_sessions/{sessionId}` — Public read; authenticated create; owner update/delete.
- `remote_sessions/{sessionId}` — Authenticated read/write.
- `status/live` — Public read; admin write.
- `shala_sessions/{sessionId}` — Public read; admin write (`messages/` and `presence/` subcollections allow signed-in users + valid guest tokens).
- `shala_wall/{postId}` — Public read; authenticated create/update; owner/host delete.
- `shala_dm_threads/{threadId}` — Participant/admin read & write (`messages/` subcollection).
- `group_chats/{groupId}` — Tier-gated read/write (`messages/` and `readStatus/{uid}` subcollections; `mysore` gated by `hasMysoreAccess()`).

---

## 4. Cross-App Technical Contract (`LooperEngine` <-> `FV Studio`)

1. **Master Clock Authority:** `looper.4.5.7.js` owns the Web Audio `AudioContext` and master loop/beat clock. FV Studio subscribes to loop-seam (`onLoopSeam`) and beat (`onBeat`) events.
2. **Instruction Audio Bus:** FV Studio routes verbal instruction audio through a dedicated `instructionGainNode` controlled by the Voice Volume slider (`0.0` to `1.0`).
3. **Automated Scene Switching:** FV Studio's playlist manifest programmatically transitions Looper scenes (`FV` → `NV` → `RELAX`) and Flow Chain stages (`A`–`H`) at block boundaries.
4. **DOM-Safe Headless Execution:** All DOM queries inside `looper.4.5.7.js` engine/scheduler functions must be null-guarded so the engine runs headlessly inside FV Studio.

---

## 5. Upcoming Modules & Exploratory Roadmap

- **Workshops Module:** Dedicated section for upcoming in-person/online workshops and Koskenpää retreats (including joint healthy-aging workshops with Terje).
- **Student Training Program:** Dedicated home for the ongoing, application-based Student Training System (no graduation date; self-practice and lineage mentorship) and Ambassador/Teacher Nodes.
- **Quiet Community & Mysore Enhancements:** *"On the Mat Right Now"* ambient pulse, automatic Moon Day mode, student *"Current Practice"* cards linked to 1:1 DMs, printable analog sequence cards, and collective community practice tallies.
- **Global Check-In Map & AI-Readable Transcript Archive:** Visual check-in map and searchable lineage archive from live sessions.
- **Analog–Digital Physical Bridges:** Breath-synced ambient studio lighting and standalone wooden acoustic rhythm/breath-pacer hardware.