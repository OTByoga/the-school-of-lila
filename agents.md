# The School of Lila — Antigravity Workspace Rules (`AGENTS.md`)

## 1. Single Source of Truth
- Before making any architectural or cross-module decision, read `fullvinyasa_ecosystem_master_architecture.md`.
- Do not duplicate or contradict its schemas, design tokens (`#F7F6F2`, `#181A18`, `#2E4A3E`, Fraunces + Plus Jakarta Sans + IBM Plex Mono), or API contracts.

## 2. Module Map & Strict Edit Boundaries
Every chat is locked to ONE active module. You may **read** other modules and root config files for context, but **never edit outside your active module** without explicit approval.

| Module | Editable Path(s) | Notes |
| :--- | :--- | :--- |
| **The Shala** | `shala-src/` → `public/shala/` | Verify build pipeline before editing. React 19 + LiveKit + Firebase 13.4.0-compat. |
| **YOGAFUNC / Release Lab** | `public/yogafunc/` | 12-slot workbench (Työpöytä), Spotify PKCE OAuth, `yogafunc_lab` Firestore collection. |
| **FV Studio** | `public/studio/` | Modular video/voiceover player; embeds `looper.4.5.7.js` headlessly. |
| **Fullvinyasa Looper** | `public/looper/` | Master clock & Web Audio DSP (`looper.4.5.7.js`). Keep all engine calls DOM-safe/null-guarded. |
| **Profile & Equity** | `public/profile/` | Member Profile, Equity Ledger, Stripe Portal, Mysore Sketches. |
| **Shared Core** | `public/core/` | `firebase-init.js` (13.4.0 modular) & `lila-nav.js` (`<lila-header>`). High blast radius—edit only in Core chats. |
| **Backend & Rules** | `functions/`, `firebase.json`, `firestore.rules`, `storage.rules` | `europe-west1` Functions (LiveKit + Stripe). |

## 3. Non-Negotiable Technical Contracts
- **Navigation:** Never duplicate `lila-nav.js` or build custom top navbars. Load `<script src="/core/lila-nav.js" defer></script>` and use `<lila-header>`.
- **Firebase SDK:** Standardized on **Firebase 13.4.0** (modular in `/core/` and `/profile/`; `13.4.0-compat` in `/shala/`, `/studio/`, `/looper/`). Mandatory login via `/profile/`—no anonymous guests.
- **Media Storage:**
  - **Cloudflare R2** = 720p MP4 video clips & custom MP3 voiceovers (HTML5 `<video>` / `<audio>`).
  - **Firebase Storage** = Strictly `/Samples/` (Looper) and `/Studio/` (read-only). Never put commercial music in Firebase Storage.
- **Looper ↔ Studio Contract:** `looper.4.5.7.js` owns `AudioContext` and master beat clock (`onLoopSeam`, `onBeat`). Do not break headless execution or `instructionGainNode`.
- **Host-Side Audio (Shala):** All live room audio is mixed on the host side into LiveKit. No participant-side audio syncing.
- **Brand Spelling:** `Fullvinyasa` (one word), `YOGAFUNC` (all caps).

## 4. Windows / PowerShell & Deploy Safety
- **Never run `firebase deploy`** (or delete files) without explicit confirmation.
- **PowerShell Quoting:** Always quote comma-separated deploy targets:
  - `firebase deploy --only "hosting,firestore:rules"`
  - `firebase deploy --only "hosting,storage"` (no `:rules` suffix for storage)
- **Git Safety:** Do not touch `.git` history or force-push. Respect `.gitignore` (ignore `node_modules/`, `.firebase/`, `*.mp4`, `*.mp3`, `*.wav`).