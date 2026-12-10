# FULLVINYASA ECOSYSTEM — MASTER ARCHITECTURE & CONTEXT (`MASTER.md`)

> **Instructions for AI Assistants (Architect & Builder Chats):**
> This file is the high-level "Single Source of Truth" for the Fullvinyasa digital ecosystem (**The School of Lila**).
> - **If you are in an Architect Chat:** Use this document to maintain system-wide coherence, data schemas, business logic, and cross-app API contracts.
> - **If you are in a Builder Chat (e.g., Google AI Studio):** Read this to understand how the specific module you are coding fits into the larger suite. Do not break cross-app hooks, shared Firebase schemas, folder conventions, `<lila-header>` integration, or headless API contracts defined here.

---

## 1. Core Philosophy & Lineage Rules
- **Brand & Vibe:** **Fullvinyasa** (always one word). "Sincerely playful yoga." High commitment, low ego, High-Definition Analog aesthetic (`#F7F6F2`, `#181A18`, `#2E4A3E`, Fraunces + Plus Jakarta Sans + IBM Plex Mono, zero static pills, zero fake corporate/Instagram polish).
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
  - **Tue (`7ABC`):** Core Strength
  - **Wed (`8ABC`):** Arm Balances
  - **Thu (`9ABC`):** Forward Folds
  - **Fri (`10ABC`):** Twists
  - **Sat (`11ABC`):** Deep Hip Openings (Pigeon, Swan, Butterfly)
  - **Sun (`12ABC`):** Backbends
- **Sequencing Lineage Rules (A → B → C Progression):**
  - Poses are tiered `A` (foundational), `B` (intermediate), and `C` (advanced). Never jump cold into a `C` pose without its `A`/`B` preparation.
  - **Three Teaching/Sequencing Structures:**
    1. **Blocks:** Complete a full family before moving on (`6A → 6B → 6C`).
    2. **Chaining:** Wave across families by tier (`6A → 7A → 8A → 9A`, then `6B → 7B → 8B → 9B`).
    3. **Pairs:** Alternate two families tier-by-tier (`6A → 7A → 6B → 7B`, then `8A → 9A → 8B → 9B`).

---

## 2. Ecosystem Map (The 7 Connected Modules)

### Module 1: Fullvinyasa Looper (`v4.5.7`) — *Audio DSP & Master Clock*
- **Location:** `public/looper/` (Live URL: `https://theschooloflila.com/looper/`)
- **Files:** `index.html`, `looper.4.5.7.js`, `manifest.json`, `notifications.js`, `js/NoSleep.min.js`.
- **Role:** Standalone rhythm/breath/drone PWA **AND** the headless Master Clock (`audioCtx.currentTime`) and audio engine powering **FV Studio** and **The Shala** (both embed `looper.4.5.7.js` directly, not `/looper/index.html`).
- **Architecture Notes:**
  - Upgraded to **Firebase 13.4.0-compat** + shared `/profile/` login.
  - `./sw.js` is scoped strictly to `/looper/` (does not cache `/core/`).
  - Uses `<lila-header id="lilaHeader" sticky="false" compact="true"></lila-header>` at the top of `<body>` (old `.shalaTopHeader` removed), syncing Light and Dark Sanctuary (`body.theme-dark`) palettes via `--lila-*` CSS vars, and wiring `beforeNavigate` to `window.LooperBridge?.getState?.()?.isPlaying || (window.remoteRole === 'controller' && window.remoteHostIsPlaying)` with an in-app confirmation modal.
  - `loadUnifiedEngine()` scans directly under `Samples/` (`Kick`, `Clack`, `Perc`, `Ambient`) with no legacy `Loops/` folder fallbacks.
- **Key Rule:** All core audio scheduling, BPM math, scene transitions (`FV` → `NV` → `RELAX`), and mixer gain controls must remain callable via JavaScript API hooks without requiring physical clicks on the Looper DOM.

### Module 2: FV Studio — *Dynamic Sequence Builder & Smart Modular Player*
- **Location:** `public/studio/` (Live URL: `https://theschooloflila.com/studio/`)
- **Role:** Interactive practice generator and modular video/audio player used by all members, Ambassadors, and Teachers for personal practice, class prep, and hybrid broadcasting.
- **Architecture Notes:**
  - Upgraded to **Firebase 13.4.0-compat** + shared `/profile/` login; `sw.js` bypasses `/core/`, `/profile/`, `/api/`, `/__/`.
  - Keeps `.studio-topbar` and Fullvinyasa STUDIO logo intact; mounts `<lila-header theme="dark" width="full" compact="true" sticky="false"></lila-header>` above `.studio-topbar` (leaving `.studio-bottom-bar` and fullscreen `z-index: 9999` untouched), with optional `beforeNavigate` / `lila-navigate` guard during active playback.
- **How Sequences are Built:**
  - Prompts user with the day's `#FV30plus` focus + optional extra poses filtered by intent (Strength vs. Mobility/Flexibility) and validated by the **Sequencing Dependency Graph** (Blocks, Chaining, or Pairs).
- **Smart Playlist Architecture (No Single-File Video Rendering):**
  - Pre-fetches and queues **modular, silent video blocks** synced to **whole-block verbal instruction audio files** and the **Looper engine**:
    1. **Sun Salutation A (3×):** Fixed block — 1 continuous silent video + 1 continuous verbal instruction audio file.
    2. **Sun Salutation B (2×):** Fixed block — 1 continuous silent video + 1 continuous verbal instruction audio file.
    3. **Standing Sequence:** Optional toggleable block — 1 continuous silent video + 1 continuous verbal instruction audio file.
    4. **Primary & Extra Pose Blocks (`6A`, `6B`, etc.):** Individual modular blocks starting and ending in `Samasthiti`.
    5. **Nullvinyasa & Relaxation:** Concluding slow-breath Yin blocks (`NV` 16-beat scene → `RELAX` scene).
- **Audio Mixing & Self-Led Flexibility:**
  - Dedicated **Instruction Voice Slider (0%–100%)** blends Jocke's verbal guidance up/down—or mutes voice (`0%`) for self-led practice or live teaching.

### Module 3: Mat Remote — *Cross-Device Real-Time Controller*
- **Backend:** Firestore collection `remote_sessions` (4-digit room code / QR code `?remote=XXXX`, plus PeerJS P2P / MQTT-over-WSS fallback).
- **Role:** Allows a phone on the mat (`controller`) to control the main session on a laptop/TV (`host`) across both the Looper and FV Studio (Play/Pause, Tempo, Scene, Voice Volume slider, Stage progression).

### Module 4: Ambassador & Teacher Nodes — *Personal Sub-Rooms inside the Mothership*
- **Ambassador `#FV30plus` Broadcast Workflow:**
  1. **Live Intro:** Ambassador welcomes community on mic.
  2. **Recorded Core:** FV Studio plays the active Fullvinyasa/Halfvinyasa video + Jocke's instruction audio.
  3. **Live Nullvinyasa Hand-off:** When the active core finishes, FV Studio mutes the recorded teacher voice, switches the Looper to `NV` (16-beat breath), and lets the Ambassador teach the ~10-minute Nullvinyasa (3 Yin poses) live.
- **Teacher Sub-Rooms ("Nodes"):**
  - Certified teachers/Pillars receive their own personalized digital Studio (Sub-Room / Node) inside the School of Lila online shala, equipped with FV Studio, Looper, Mat Remote sync, and student practice logs.

### Module 5: "Shala Equity" Ledger, Profile & Stripe Billing (`public/profile/`)
- **Zero Tiered Paywalls (Full Access Day 1):** Every member gets complete access to the digital Shala ecosystem from day one, regardless of monthly contribution size.
- **The Personal Equity Ledger & Live Monthly Paces:**
  - Every payment builds permanent equity toward a **€1,500 Lifetime Milestone**.
  - **6 Live Stripe Price IDs:** `10`, `25`, `50`, `70_local` (grandfathered Tallinn Mysore), `100`, and `pillar_5` (€5/month lifetime "Firewood Fee" once €1,500 is reached).
  - **Four Non-Hierarchical Hairline Standing Marks:**
    - **Practitioner** (plain)
    - **€500 Student** (Single Leaf)
    - **€1,000 Apprentice** (Twin Leaves)
    - **€1,500 Lifetime / Pillar** (Three-Petal Hearth Flame)
- **Member Profile Page (`public/profile/` — Live):**
  - Files: `public/profile/index.html`, `public/profile/profile.css`, `public/profile/profile.js`.
  - Uses `<lila-header active="profile">` with `#headerSignOutBtn` in `slot="actions"`.
  - Displays standing marks, Equity Ledger progress, Student Training & "What's Included" disclosures, `privateStreamsRemaining`, Stripe Checkout / Customer Portal ("Manage Membership"), Mysore Sketches, and a 10-second `lila_profile_return_guard` redirect loop breaker.
- **Stripe Cloud Functions (`functions/` — Live in `europe-west1`):**
  - Files: `functions/index.js`, `functions/stripe.js`, `functions/package.json`.
  - Configured with all 6 live Stripe Price IDs, Stripe Secrets, Snapshot webhook, in-place monthly pace switching, and CORS / checkout return URLs whitelisting `https://theschooloflila.com` and `https://www.theschooloflila.com`.
  - `syncStripeOnLogin` auto-matches existing paying Stripe customers by email on login; `stripeWebhook` updates `equityLedgerEUR`, `equityStripeEUR`, `monthlyPaceEUR`, `subscriptionStatus`, and resets `privateStreamsRemaining` on `invoice.paid`.
- **Firestore User Schema (`users/{uid}`):**
  - Auto-created/backfilled without overwriting membership, role, or equity fields:
  - `username`, `email`, `photoURL`, `tier`, `stripeCustomerId`, `subscriptionStatus`, `equityLedgerEUR`, `equityStripeEUR`, `equityManualOffsetEUR`, `monthlyPaceEUR`, `privateStreamsRemaining`, `isPillar`, `isAmbassador`, `role`, `nodeRoomId`.

### Module 6: Shared Infrastructure & Core (`the-school-of-lila`)
- **Domain, Hosting & Auth (Live):**
  - **Firebase Project:** `the-school-of-lila` (`europe-west1` Functions).
  - **Live Custom Domain:** `https://theschooloflila.com` (root) and `https://www.theschooloflila.com` (redirects to root). Legacy `https://the-school-of-lila.web.app` remains active.
  - **Firebase Auth Authorized Domains:** Includes `theschooloflila.com` and `www.theschooloflila.com`.
  - **Cross-App Firebase SDK Standard:** Standardized on **Firebase 13.4.0** across all apps (modular SDK in `/core/` and `/profile/`; `13.4.0 -compat.js` CDN scripts in legacy non-module apps `/shala/`, `/studio/`, `/looper/`) so auth sessions share cleanly across the entire domain.
  - **Mandatory Login (No Anonymous Guests):** Google Sign-In + Firebase Email Link (Passwordless Magic Link).
- **Shared Core (`/public/core/`):**
  - **`/public/core/firebase-init.js`:**
    - Modular Firebase 13.4.0 client (`app`, `auth`, `db`, `storage`, plus re-exported `doc` and `onSnapshot`).
    - Exports `MEMBER_MILESTONES`, `BETA_OPEN_ACCESS`, `getMemberStanding`, `getAccessFlags`, `createStandingMarkElement`.
    - Hardened Auth Guard exports: `waitForShalaAuth`, `requireShalaLogin(optionsOrCallback)` (awaits `auth.authStateReady()`, accepts `{ onReady, onUpdate }` or direct callback, 8-second redirect loop guard), `sanitizeReturnToPath`, `getReturnToPath`, `rememberReturnToPath`, `consumeReturnToPath`.
  - **`/public/core/lila-nav.js` (`<lila-header>` — Single Source of Truth):**
    - Centralized Shadow DOM Web Component for top navigation (`LILA_NAV_ITEMS`: Shala, Studio, Looper, Profile). Updating `lila-nav.js` + `firebase deploy --only hosting` updates every app automatically.
    - **Rule for all apps:** Never duplicate `lila-nav.js` locally; always load `<script src="/core/lila-nav.js" defer></script>` root-relative, with a tiny `lila-header:not(:defined)` fallback for isolated AI Studio previews.
    - Zero timers/polling, zero extra Firestore listeners, `z-index: var(--lila-z-index, 40)`, respects `env(safe-area-inset-top, 0px)` for PWAs, auto-hides inside same-origin iframes (overrideable via `allow-iframe="true"`).
    - Attributes: `theme="light" | "dark"`, `width="contained" | "full"`, `sticky="true" | "false"`, `compact="true" | "false"`, `active="..."`.
    - CSS API: Publishes `--lila-header-height` on `<html>` (`0px` when `sticky="false"` or hidden); accepts `--lila-bg`, `--lila-border`, `--lila-ink`, `--lila-muted`, `--lila-accent`, `--lila-max-width`, `--lila-z-index`.
    - Actions slot: `<slot name="actions">` (no `overflow: hidden` so dropdowns never clip).
    - Mid-class audio guard: Dispatches cancelable `lila-navigate` event and supports sync/async `headerEl.beforeNavigate(meta)` (or `window.lilaHeaderBeforeNavigate`) returning `false` to cancel navigation.
- **Hosting & Functions Folder Structure:**

      public/
      ├── index.html             # School of Lila Front Page & AI Guide (planned)
      ├── core/
      │   ├── firebase-init.js   # Shared Firebase 13.4.0 init, Auth Guard, Standing & Firestore helpers
      │   └── lila-nav.js        # Centralized <lila-header> Shadow DOM Web Component
      ├── looper/                # Fullvinyasa Looper PWA
      ├── studio/                # FV Studio Sequence Builder & Player
      ├── shala/                 # The Shala (LiveKit streaming rooms, Host Console, Sketching)
      ├── profile/               # Member Profile, Equity Ledger, Stripe Portal & Mysore Sketches
      └── images/                # Shared icons, logos & PWA assets
      functions/
      ├── index.js               # LiveKit Token Minting, Participant Removal & Function exports
      ├── stripe.js              # Stripe Checkout, Portal, Login Sync & Snapshot Webhook
      └── package.json

- **Firebase Storage & Security:**
  - Bucket: `the-school-of-lila.firebasestorage.app` (CORS enabled for `GET`/`HEAD` from `*`).
  - Public read-only (`storage.rules`) scoped strictly to `/Samples/{allPaths=**}` and `/Studio/{allPaths=**}`.
- **Firestore Collections (`firestore.rules`):**
  - `users/{userId}` — authenticated read; owner-only write (billing/equity fields updated by Cloud Functions).
  - `shared_sessions/{sessionId}` — public read; authenticated create; owner-only update/delete.
  - `remote_sessions/{sessionId}` — authenticated read/write for Mat Remote pairing.

### Module 7: The Shala (`public/shala/`) — *LiveKit Streaming & Interactive Room*
- **Role:** Unified sub-second latency live streaming and community space replacing YouTube and Discord for Mysore, Fullvinyasa, Nullvinyasa (NV), Yin, and YOGAFUNC.
- **Cross-App Alignment:**
  - Upgraded to **Firebase 13.4.0-compat** + shared `/profile/` login.
  - Uses `<lila-header>` (default light theme, `z-index: 40` stays below Shala's `z-50` drawers/modals and `z-[60]` Sketch mode), minimal mobile `slot="actions"` (Notes + user avatar opening `ProfileMessagesDrawer`), a slim non-sticky `Shala · Schedule · Feed` + live dot sub-bar below `<lila-header>`, `authError` below `<lila-header>`, and React 19 `declare module 'react'` JSX typing for `'lila-header'`.
- **Three Room Modes + Synced Restreams:**
  1. **Mysore:** Interactive multi-camera practice room with teacher audio/visual cues and alignment sketching.
  2. **Broadcast:** One-to-many classes (FV, Yin, NV, YOGAFUNC). High-tier students (€50+ / Ambassadors) receive **Silent Companion Camera** tokens (`canPublishSources: ["camera"]`, microphone strictly locked at the LiveKit token level).
  3. **Pop-Up (Private Friend Streams):** Ambassadors and €50+ members spend their monthly `privateStreamsRemaining` allowance to open a private room and share a link with friends.
  4. **Synced Restreams:** Time-zone specific "waves" replaying archived recordings.
- **Host Console & Audio Routing:**
  - **Strictly Host-Side Audio:** All audio (Looper, local MP3/WAV lectures, Spotify from the host's computer, and transition bells) is mixed and streamed from the host's side into LiveKit. No participant-side audio syncing.
  - **Yin / Nullvinyasa Sequence Builder:** Lives directly inside The Shala's Host Console for silent, timed classes:
    - Optional local audio file drop (MP3/WAV/M4A) routed via Web Audio into the stream, with **manual override for total target class length** (e.g., a 53-minute lecture inside a 90-minute class).
    - Pose queue builder (name + duration in minutes, running total vs. target time, reorder/edit/delete).
    - Clean on-screen overlay: Current Pose + countdown, Next Pose (~40% opacity), Third Pose (~20% opacity), and Total Class Time in the corner.
    - **Movable Breathing Visual:** Toggleable, draggable minimalist breath pacer on screen (follows Looper beat or custom inhale/exhale count like 7s/7s).
    - **Transition Bell:** Plays the Studio bell directly into the outgoing LiveKit stream when a pose hits `00:00`.
- **Mysore UX, Moderation & Sketching:**
  - **Canvas-Filling Grid & Spotlight:** Click any participant tile to enlarge/spotlight; minimize UI chrome during active sessions; host self-view sits in a small floating corner tile (PiP) so participant videos fill the screen without wasted black space.
  - **High-Res Snapshot & Sketching:** Works inside full-screen mode (including Android); pulls highest available video resolution layer before snapping; supports **zoom & pan** on the snapshot, a **curved rotation/spin arrow** tool, and **45° angle-snapping** straight arrows.
  - **Moderation & Duplicate Prevention:** LiveKit participant identity is bound to Firebase `uid` to prevent duplicate ghost tiles; host has a server-side **"Remove / Disconnect"** (`removeParticipant`) button to kick extra streams without banning.
  - **iOS Safari Mic Handling:** `setMicrophoneEnabled(true)` and Web Audio resume must fire directly inside the user tap event handler with clear permission/in-app-browser error feedback.

---

## 3. Cross-App Technical Contract (`LooperEngine` <-> `FV Studio`)
To ensure `looper.4.5.7.js` and `FV Studio` communicate cleanly:
1. **Master Clock Authority:** `looper.4.5.7.js` owns the Web Audio `AudioContext` and master loop/beat clock. FV Studio subscribes to loop-seam (`onLoopSeam`) and beat (`onBeat`) events to trigger video/instruction blocks with sample-accurate precision.
2. **Instruction Audio Bus:** FV Studio routes verbal instruction audio tracks through a dedicated `instructionGainNode` inside the Web Audio graph, controlled by the user's Voice Volume slider (`0.0` to `1.0`).
3. **Automated Scene Switching:** FV Studio's playlist manifest can programmatically call the Looper to transition scenes (`FV` → `NV` → `RELAX`) and Flow Chain stages (`A`–`H`) at exact block boundaries.
4. **DOM-Safe Headless Execution:** All DOM queries inside `looper.4.5.7.js` engine/scheduler functions must be null-guarded so the audio engine can run headlessly inside FV Studio without throwing missing-element errors.

---

## 4. Emerging Ideas & Exploratory Roadmap (Work in Progress)
*These concepts are actively being explored and are not yet finalized specs. Keep them in mind so architectural decisions do not accidentally block them:*

- **Front Page (`public/index.html`) + AI Guide:** Dedicated landing page built in its own chat, loading `<script src="/core/lila-nav.js" defer></script>` + `<lila-header>`, featuring an interactive AI practice guide to route newcomers into Fullvinyasa, YOGAFUNC, or traditional Ashtanga Yoga.
- **Global Check-In Map:** Visualizing the live worldwide shala of practitioners.
- **AI-Readable Lineage & Transcript Archive:** An automated pipeline that extracts, categorizes, and publishes live stream transcripts as structured, searchable reference pages for students and teacher trainees.
- **Healthy Aging & Joint Offerings:** Integrating healthy-aging, longevity, and therapeutic movement perspectives (in collaboration with Terje) into the broader School of Lila curriculum.
- **Analog–Digital Physical Bridges:**
  - Syncing ambient room/studio lighting to the Looper's live breath cycle (inhale/exhale color & intensity shifts).
  - Exploring a standalone physical wooden acoustic rhythm and breath-pacer box with inhale/exhale indicator lights.