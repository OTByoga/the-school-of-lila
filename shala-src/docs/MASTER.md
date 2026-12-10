# FULLVINYASA ECOSYSTEM — MASTER ARCHITECTURE & CONTEXT (`MASTER.md`)

> **Instructions for AI Assistants (Architect & Builder Chats):**
> This file is the high-level "Single Source of Truth" for the Fullvinyasa digital ecosystem (**The School of Lila**).
>
> * **If you are in an Architect Chat:** Use this document to maintain system-wide coherence, data schemas, business logic, and cross-app API contracts.
> * **If you are in a Builder Chat (e.g., Google AI Studio):** Read this to understand how the specific module you are coding fits into the larger suite. Do not break cross-app hooks, shared Firebase schemas, folder conventions, or headless API contracts defined here.

## 1. Core Philosophy & Lineage Rules

* **Brand & Vibe:** **Fullvinyasa** (always one word). "Sincerely playful yoga." High commitment, low ego, High-Definition Analog aesthetic (clean lines, nature-rooted, zero fake corporate/Instagram polish).
* **Visual & UX Direction (Are.na-Inspired Minimalism):** Quiet white-paper surfaces (`#FFFFFF` / `#FAFAFA`), crisp typography, razor-thin borders (`1px solid #E5E5E5`), generous whitespace, path-based breadcrumb navigation (`School of Lila / The Shala`, `School of Lila / FV Studio`), and modular "blocks" rather than noisy social-media feeds or dark club aesthetics.
* **Community First (Living Digital Shala):** The platform is a gathering space first and a toolbox second. **The Shala** (Live Stream Space + Shala Wall) and collaborative creation keep people showing up; the Looper and Studios are instruments sitting on the table.
* **The Prime Directive:** *Inhale, Exhale, Move; Everything else is secondary.*
* **Student First:** You cannot teach if you do not study. Every Ambassador and Teacher is a practitioner first.
* **Rhythmic & Breath Foundation:**
  * **Active Vinyasa (`FV` Scene):** Practiced at **66–67 BPM** (8-beat breath cycle: 4 beats Inhale / 4 beats Out; ~3.6s per phase at 66 BPM).
  * **Nullvinyasa (`NV` Scene):** Recovery and integration method that always concludes a Fullvinyasa or Halfvinyasa class. Double-length breath (16-beat cycle: 8 beats Inhale / 8 beats Out; ~7.2s per phase at 66 BPM), Yin-like depth, 3 poses (~10 minutes).
  * **Pranayama Sanctuary (`BOX`, `NADI`, `KUMBHAKA`):** Dedicated breathwork engines with procedural breath synthesis and binaural drone support.
* **The Three Movement Methods:**
  1. **Fullvinyasa:** Traditional; returning to standing (`Samasthiti`) between every seated pose (~9 poses in 60 mins).
  2. **Halfvinyasa:** High-volume flow; practitioner stays down between sides/poses (~12 poses in 60 mins; Sun Salutations → Standing → Seated → Nullvinyasa).
  3. **Nullvinyasa:** Slow integration (~10 mins) concluding every practice.
* **The Daily Thematic Cycle (`#FV30plus` — 6 to 12):**
  * **Mon (`6ABC`):** Hip Openings
  * **Tue (`7ABC`):** Core Strength
  * **Wed (`8ABC`):** Arm Balances
  * **Thu (`9ABC`):** Forward Folds
  * **Fri (`10ABC`):** Twists
  * **Sat (`11ABC`):** Deep Hip Openings (Pigeon, Swan, Butterfly)
  * **Sun (`12ABC`):** Backbends
* **Sequencing Lineage Rules (A → B → C Progression):**
  * Poses are tiered `A` (foundational), `B` (intermediate), and `C` (advanced). Never jump cold into a `C` pose without its `A`/`B` preparation.
  * **Three Teaching/Sequencing Structures:**
    1. **Blocks:** Complete a full family before moving on (`6A → 6B → 6C`).
    2. **Chaining:** Wave across families by tier (`6A → 7A → 8A → 9A`, then `6B → 7B → 8B → 9B`).
    3. **Pairs:** Alternate two families tier-by-tier (`6A → 7A → 6B → 7B`, then `8A → 9A → 8B → 9B`).

## 2. Ecosystem Map (Connected Modules & Spaces)

### Front Door: The Minimal AI Concierge & Live Pulse (`public/index.html`)

* **Concept:** A pure, uncluttered white page with a quiet corner `Log in` button, a centered line (*"This is Terje's and Jocke's yoga site."*), and an **"Ask anything"** input bar.
* **Real-Time Live Indicator:** Listens to `status/live` in Firestore. Whenever a live stream or restream wave is active in The Shala, a minimal blinking red `● LIVE` dot appears on the front page and links directly into `/shala/`.
* **AI Guidance Engine (Firebase AI Logic + Gemini):**
  * Powered client-side by **Firebase AI Logic** (`gemini-3.5-flash-lite` or `gemini-3.1-flash-lite`) with **Firebase App Check** (reCAPTCHA) enforced to protect quota and **Server Prompt Templates** in the Firebase Console so site knowledge can be updated without redeploying code.
  * Uses **Function Calling** to actively shape the page instead of dumping plain text links:
    1. **Quiet "Door" Cards:** Renders 1–2 minimal Are.na-style clickable blocks below the prompt.
    2. **Unfolding Sections:** Calls local JS functions (e.g., `revealSection('about')`, `revealSection('workbench')`, `revealSection('live')`) to smoothly reveal content directly on the white page.
    3. **Pre-Configured Tool Routing:** Launches apps with parameters already dialed in (e.g., `openLooper({ scene: 'BOX' })` for a stressed visitor needing 10 minutes of breathing).

### Community Core: The Shala (`public/shala/`) — *Live Stream Space & Shala Wall*

* **Location:** `public/shala/` (Live URL: `https://the-school-of-lila.web.app/shala/`)
* **Role:** The primary live gathering space—replacing both **Discord** (two-way Mysore rooms) and **YouTube** (primary broadcast, with YouTube demoted to optional secondary RTMP Egress).
* **Video Engine:** **LiveKit Cloud** (WebRTC) supporting both OBS Studio (WHIP/RTMP ingress) and browser-native streaming (programmatic "OBS in the Browser" via `Canvas.captureStream()` + Web Audio API) so Ambassadors never need to install OBS.
* **Four Room Modes:**
  1. **Mysore Mode:** Two-way camera grid for morning Mysore practice; host can unmute to cue and mix in ambient Looper audio.
  2. **Broadcast Mode:** Main Stage for `#FV30plus` and classes; auto-records for restreams/archives; optional YouTube RTMP Egress.
  3. **Pop-Up / Friends Mode:** Small-group sessions (10–15 participants) hosted by members.
  4. **Synced Restream Mode (Time-Zone Waves):** Re-broadcasts recorded streams at scheduled times (e.g., 4:30 AM Tallinn → 6:00 AM EET, 7:00 AM EST, 7:00 AM PST) using a time-locked HTML5 `<video>` player (`currentTime = now - scheduledAt`) with live Firestore chat and **"On the mat"** presence.
     * **Silent Companion Cameras:** Eligible members (`monthlyPaceEUR >= 50`, `70_local`, or `isPillar: true`) can turn on video-only cameras during restreams (`canPublishSources: ['camera']` enforced in the LiveKit JWT so mics can never interrupt audio).
     * **Replay Archive Toggle:** `keepArchive` (`false` | `"24h"` | `"permanent"`).
* **Shared Studio Looper Integration:** Reuses the exact same Looper component/engine from FV Studio (never rebuilt from scratch), adding a **`Mix into Stream`** toggle (`AudioContext.createMediaStreamDestination()`) to route Looper audio cleanly into LiveKit.
* **Frictionless Guest Pass Links:** Every session generates a shareable Guest Link (`/shala/?session={sessionId}&guest={guestToken}`) allowing guests to join with just a display name (no Google login required).
* **The Shala Wall:** Lives directly underneath the Stage/Schedule on `/shala/`—an Are.na-style unified feed with filter pills (`All` | `Ashtanga` | `Fullvinyasa` | `YOGAFUNC` | `Sessions`) for practice check-ins and session announcements.

### Module 1: Fullvinyasa Looper (`v4.5.7`) — *Audio DSP & Master Clock*

* **Location:** `public/looper/` (Live URL: `https://the-school-of-lila.web.app/looper/`)
* **Files:** `index.html` (migrated from `looper.4.5.7.html`), `looper.4.5.7.js`, `manifest.json`, `notifications.js`, `js/NoSleep.min.js`.
* **Role:** Standalone rhythm/breath/drone PWA **AND** the headless Master Clock (`audioCtx.currentTime`) and embeddable audio engine powering **FV Studio**, **Prana Studio**, and **The Shala**.
* **Architecture Notes:**
  * Currently retains Firebase v8 SDK pointed at `the-school-of-lila` to preserve engine stability.
  * Old slide-out menu (`menu.css`, `menu_2.js`, `.hamburgerIcon`, `#slideMenu`) is removed in favor of the new minimal navigation shell.
  * `loadUnifiedEngine()` scans directly under `Samples/` (`Kick`, `Clack`, `Perc`, `Ambient`) with no legacy `Loops/` folder fallbacks.
* **Key Rule:** All core audio scheduling, BPM math, scene transitions (`FV` → `NV` → `RELAX`), and mixer gain controls must remain callable via JavaScript API hooks without requiring physical clicks on the Looper DOM.

### Module 2: FV Studio & Prana Studio — *Modular Practice & Breathwork Players*

* **Location:** `public/studio/` (Live URL: `https://the-school-of-lila.web.app/studio/`)
* **Role:** Interactive practice generator and modular video/audio player used by individuals, small groups, Ambassadors, and Teachers for personal practice, class prep, and live broadcasting.
* **How Sequences are Built:**
  * Prompts user with the day's `#FV30plus` focus (e.g., Monday = `6ABC` Hips, Sunday = `12ABC` Backbends) + optional extra poses filtered by intent (Strength vs. Mobility/Flexibility) and validated by the **Sequencing Dependency Graph** (Blocks, Chaining, or Pairs).
* **Smart Playlist Architecture (No Single-File Video Rendering):**
  * Never exports or renders a single massive video file on the fly (avoids CPU bottlenecks and sync drift).
  * Pre-fetches and queues **modular, silent video blocks** synced to **whole-block verbal instruction audio files** and the **Looper engine**:
    1. **Sun Salutation A (3×):** Fixed block — 1 continuous silent video + 1 continuous verbal instruction audio file.
    2. **Sun Salutation B (2×):** Fixed block — 1 continuous silent video + 1 continuous verbal instruction audio file.
    3. **Standing Sequence:** Optional toggleable block — 1 continuous silent video + 1 continuous verbal instruction audio file.
    4. **Primary & Extra Pose Blocks (`6A`, `6B`, etc.):** Individual modular blocks starting in `Samasthiti` and ending in `Samasthiti`.
    5. **Nullvinyasa & Relaxation:** Concluding slow-breath Yin blocks (`NV` 16-beat scene → `RELAX` scene).
* **Audio Mixing & Self-Led Flexibility:**
  * Dedicated **Instruction Voice Slider (0%–100%)** blends verbal guidance up/down or mutes it (`0%`) for self-led practice or live teaching over the silent video.
* **Prana Studio:** Dedicated breathwork space powered by the Looper engine for guided breathing practices (*Ida/Pingala*, *Kumbhaka*, *Box Breathing*) and binaural drones.

### Module 3: YOGAFUNC Hub — *Työpöytä (Workbench) & YF Studio*

* **The *Työpöytä* (Release Workbench):**
  * An Are.na-style collaborative block board for building new YOGAFUNC releases in the open with the community (e.g., Jocke & Ingelise dropping candidate songs).
  * Supports Spotify track embeds, structural bar-count breakdowns, images, and short raw Vine-style phone clips of choreography tests.
  * Community members can upvote, downvote, and comment on tracks and transitions as a release takes shape.
* **YF Studio (Spotify API + Modular Video Mix Builder):**
  * Connected to the **Spotify API** across all 51+ YOGAFUNC releases (51 Sun A songs, 51 Sun B songs, 51 Trikonasana songs, etc.).
  * Instructors and practitioners build custom playlists from the catalog; the corresponding modular choreography videos assemble automatically (mirroring FV Studio's smart playlist engine).
  * **Shareable Class Links:** Generates a clean shareable link so instructors can send their custom mix + Spotify playlist to students (*"Hey Funcsters! On Wednesday we do this class!"*) or run private streams inside The Shala.

### Module 4: Mat Remote — *Cross-Device Real-Time Controller*

* **Backend:** Firestore collection `remote_sessions` (migrated from legacy `looper_remotes`; 4-digit room code / QR code `?remote=XXXX`, plus PeerJS P2P / MQTT-over-WSS fallback).
* **Role:** Allows a practitioner's or teacher's phone on the mat (`controller`) to control the main session running on a laptop/TV (`host`) across both the Looper and FV Studio (Play/Pause, Tempo, Scene, Voice Volume slider, Stage progression).

### Module 5: Ambassador & Teacher Nodes — *Personal Sub-Rooms inside the Mothership*

* **Ambassador `#FV30plus` Broadcast Workflow:**
  1. **Live Intro:** Ambassador welcomes community on mic in The Shala.
  2. **Recorded Core:** FV Studio plays the active Fullvinyasa/Halfvinyasa video + Jocke's instruction audio.
  3. **Live Nullvinyasa Hand-off:** When the active core finishes, FV Studio automatically mutes the recorded teacher voice, switches the Looper engine to `NV` (16-beat double-length breath), and lets the Ambassador teach the ~10-minute Nullvinyasa (3 Yin poses) live on their microphone.
* **Teacher Sub-Rooms ("Nodes"):**
  * Certified teachers/Pillars receive their own personalized digital Studio inside the School of Lila equipped with The Shala hosting, FV Studio, YF Studio, the Looper, Mat Remote sync, and student practice logs.

### Module 6: "Shala Equity" Ledger, Pillar Status & Progression

* **Zero Tiered Paywalls (Full Access Day 1):** Every active member gets complete access to the entire digital Shala ecosystem from day one, regardless of monthly contribution size.
* **The Personal Equity Ledger & Slider (€15 / €50 / €100):**
  * Every payment builds permanent equity toward a **€1,500 Lifetime Milestone**.
  * Existing local Tallinn Mysore students (**€70/month**) are automatically grandfathered into full digital access.
  * Commitment perks (such as Pop-Up hosting and Silent Companion Cameras in Synced Restreams) unlock for **€50+ Equity pace**, **€70 local Mysore**, and **Pillar** members.
* **Pillar Status & The €5 "Firewood Fee":**
  * At **€1,500** cumulative equity (plus practice milestones), practitioners achieve **Pillar** status (unlocking teacher mentorship and Sub-Room/Node hosting), and their main subscription transitions permanently to a symbolic **€5/month "Firewood Fee"**.
* **Firestore User Schema (`users/{userId}`):** Tracks `username`, `email`, `photoURL`, `equityLedgerEUR`, `monthlyPaceEUR` (`15` | `50` | `100` | `70_local`), `isPillar`, `role` (`member` | `ambassador` | `teacher`), `nodeRoomId`, and practice consistency logs.

### Module 7: Shared Infrastructure (`the-school-of-lila`)

* **Firebase Project:** `the-school-of-lila` (migrated from legacy `yogionthebike-memberships`).
  * **Live Hosting:** `https://the-school-of-lila.web.app`
  * **Storage Bucket:** `the-school-of-lila.firebasestorage.app`
  * **Core Auth/DB Module:** `public/core/firebase-init.js` (Firebase v13 modular SDK; Google Sign-In auto-provisions `users/{uid}` on first login).
* **Clean Hosting & Project Folder Structure:**
  ```
  public/
  ├── index.html             # Minimal AI Concierge Front Door & Live Pulse
  ├── core/
  │   └── firebase-init.js   # Shared Firebase v13 init, Auth & Firestore helpers
  ├── shala/                 # The Shala (LiveKit Stream Space, Restreams & Shala Wall)
  ├── looper/                # Fullvinyasa Looper PWA (index.html, looper.4.5.7.js, etc.)
  ├── studio/                # FV Studio & Prana Studio
  ├── yf/                    # YOGAFUNC Workbench (Työpöytä) & YF Studio
  └── images/                # Shared icons, logos & PWA assets (referenced via ../images/)
  functions/                 # Firebase Cloud Functions (e.g., getLiveKitToken)
  ```
* **Simplified Firebase Storage Structure & Security:**
  ```
  Samples/                   # Public read-only (storage.rules) — Looper audio library
  ├── Kick/
  ├── Clack/
  ├── Perc/
  └── Ambient/
  Studio/                    # Public read-only (storage.rules) — FV/YF Studio video & voice blocks
  ```
  * **Storage Rules:** Public read (`allow read: if true; allow write: if false;`) explicitly scoped to `/Samples/{allPaths=**}` and `/Studio/{allPaths=**}`. No legacy fallback folders.
  * **Bucket CORS Policy:** Configured with `"origin": ["*"]`, `"method": ["GET", "HEAD"]`, `"maxAgeSeconds": 3600` on `gs://the-school-of-lila.firebasestorage.app` for production hosting, local dev servers, and Google AI Studio previews.
* **Firestore Collections (`firestore.rules`):**
  * `users/{userId}` — authenticated read; owner-only write.
  * `shared_sessions/{sessionId}` — public read; authenticated create; owner-only update/delete.
  * `remote_sessions/{sessionId}` — authenticated read/write for Mat Remote pairing.
  * `status/live` — public read; admin/teacher write (powers the front-page blinking red `● LIVE` indicator).
  * `shala_sessions/{sessionId}` & `.../messages/{msgId}` — live/scheduled streams, restream waves, and persistent chat.
  * `shala_wall/{postId}` — unified community check-ins and session announcements.
* **Offline-First Caching (`sw.js`):** Cache-First strategy for Firebase Storage audio stems, instruction tracks, and modular pose videos.

## 3. Cross-App Technical Contract (`LooperEngine` <-> `FV Studio` / `The Shala`)

To ensure `looper.4.5.7.js`, `FV Studio`, and `The Shala` communicate cleanly:

1. **Master Clock Authority:** `looper.4.5.7.js` owns the Web Audio `AudioContext` and master loop/beat clock. FV Studio subscribes to loop-seam (`onLoopSeam`) and beat (`onBeat`) events to trigger video/instruction blocks with sample-accurate precision.
2. **Instruction Audio Bus:** FV Studio routes verbal instruction audio tracks through a dedicated `instructionGainNode` inside the Web Audio graph, controlled by the user's Voice Volume slider (`0.0` to `1.0`).
3. **Stream Audio Bus (The Shala):** When embedded in The Shala's Host Console, the Looper exposes its master audio output via `AudioContext.createMediaStreamDestination()` so the host's **`Mix into Stream`** toggle can pipe Looper audio directly into LiveKit.
4. **Automated Scene Switching:** FV Studio's playlist manifest can programmatically call the Looper to transition scenes (`FV` → `NV` → `RELAX`) and Flow Chain stages (`A`–`H`) at exact block boundaries.
5. **DOM-Safe Headless Execution:** All DOM queries inside `looper.4.5.7.js` engine/scheduler functions must be null-guarded so the audio engine can run headlessly inside FV Studio or The Shala without throwing missing-element errors.

## 4. Emerging Ideas & Exploratory Roadmap (Work in Progress)

*These concepts are actively being explored and are not yet finalized specs. Keep them in mind so architectural decisions do not accidentally block them:*

* **Global Check-In Map:** A visual map of the worldwide shala showing where practitioners are checking in from.
* **AI-Readable Lineage & Transcript Archive:** An automated pipeline that extracts, categorizes, and publishes live stream transcripts as structured, searchable reference pages for students and teacher trainees.
* **Healthy Aging & Joint Offerings:** Integrating healthy-aging, longevity, and therapeutic movement perspectives (in collaboration with Terje) into the broader School of Lila curriculum.
* **Analog–Digital Physical Bridges:**
  * Syncing ambient room/studio lighting to the Looper's live breath cycle (inhale/exhale color & intensity shifts).
  * Exploring a standalone physical wooden acoustic rhythm and breath-pacer box with inhale/exhale indicator lights.
