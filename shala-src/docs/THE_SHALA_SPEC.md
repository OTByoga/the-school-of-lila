# THE SHALA (`/shala/`) — PHASE 1 TECHNICAL & UX SPECIFICATION

> **Context for AI Studio (Builder):**
> This document specifies **The Shala**, the primary live streaming room and community wall for **The School of Lila** (`the-school-of-lila.web.app`).
> Refer to `MASTER.md` for global Firebase configuration (`public/core/firebase-init.js`), storage paths (`Samples/`, `Studio/`), and ecosystem philosophy.

## 1. Core Concept & Visual Direction

* **The Room vs. The Instruments:** **The Shala** is the shared gathering space (the Room). The **Looper**, **FV Studio**, and **YOGAFUNC Studio** are standalone Instruments that can be plugged into the Room when hosting a session. Do not duplicate or rebuild their engines from scratch inside `/shala/`.

* **Aesthetic (Are.na-Inspired Minimalism):**

  * Pure white-paper background (`#FFFFFF` / `#FAFAFA`), crisp black/charcoal typography, razor-thin borders (`1px solid #E5E5E5`), generous whitespace.

  * Path-based top breadcrumb bar: `School of Lila / The Shala` + quiet top-right user/login indicator.

  * Zero dark club aesthetics, zero flashy overlays, zero corporate fitness clutter.

* **Primary Destination:** The Shala replaces both **Discord** (two-way Mysore rooms) and **YouTube** (primary broadcast). YouTube becomes secondary (optional RTMP Egress).

## 2. Access Control & The Shala Equity Model

* **Zero Tiered Paywalls (Full Access Day 1):**

  * Every authenticated active member—regardless of their Equity Slider pace (**€15 / €50 / €100** toward the €1,500 milestone), **€70** local Tallinn Mysore membership, or **€5/month Pillar Firewood Fee**—has full access to enter The Shala, practice in live/restream waves, chat, check in "On the mat," and post on the Shala Wall.

* **Authentication:** Uses existing Google Sign-In from `public/core/firebase-init.js`.

* **Commitment & Hosting Perks (`users/{uid}`):**

  * **Official Hosting:** `role: 'teacher' | 'ambassador'` or `isPillar: true` can start/schedule **Mysore**, **Broadcast**, **Restream**, or **Pop-Up** sessions.

  * **Silent Companion Cameras (in Restreams) & Pop-Up Hosting:** Unlocked for members at the **€50+ Equity pace** (`monthlyPaceEUR >= 50`), **€70 local Mysore** (`70_local`), or **Pillar** (`isPillar: true`) status.

* **Frictionless Guest Pass Links:**

  * Every session generates a shareable **Guest Link** (`/shala/?session={sessionId}&guest={guestToken}`).

  * Guests do **not** need a Google account. Clicking the link prompts only for a display name (e.g., *"Anna"*), then drops them directly into the session as a viewer/participant.

## 3. Live Video Engine (LiveKit WebRTC) & Synced Restreams

* **Provider:** **LiveKit Cloud** (WebRTC for sub-second latency; supports both browser-native streaming and OBS Studio via WHIP/RTMP ingress).

* **Four Room Modes:**

  1. **Mysore Mode (Two-Way Grid):**

     * Everyone can enable their camera (clean, calm mat grid).

     * Host can unmute to give verbal cues; participants default to muted.

     * Host can open the embedded **Studio Looper** panel (e.g., subtle `Fire` ambient or drone) and mix it cleanly into the room.

  2. **Broadcast Mode (Main Stage):**

     * Only the Host (or Ambassador) publishes video/audio; everyone else watches and chats.

     * Supports OBS Studio input *or* browser-native webcam/mic.

     * Auto-records to Storage for optional **Scheduled Restreams** and **Replay Archive**.

     * Optional RTMP Egress toggle to simultaneously mirror the stream to YouTube Live.

  3. **Pop-Up / Friends Mode (Small Group):**

     * Member-hosted sessions (capped at 10–15 participants) for shared practice, breathwork hangouts, or YOGAFUNC/FV Studio group sessions.

  4. **Synced Restream Mode (Time-Zone Waves):**

     * Re-broadcasts a recorded live session at scheduled times (e.g., 4:30 AM Tallinn live → 6:00 AM EET wave, 7:00 AM EST wave, 7:00 AM PST wave) so practitioners across time zones build a shared routine.

     * **Synchronized Playback:** The main video plays from Storage via a standard HTML5 `<video>` element locked to `currentTime = (Date.now() - scheduledAt)`. No scrubbing ahead—everyone breathes together on the exact same second.

     * **Silent Companion Cameras (Video-Only):** Eligible members (`monthlyPaceEUR >= 50`, `70_local`, or `isPillar: true`) can toggle their camera **ON** during a restream so practitioners can see each other on the mat. **Microphone publishing is strictly disabled at the LiveKit JWT token level** (`canPublishSources: ['camera']`) so no one can accidentally interrupt the restream audio.

     * **Live Chat & Presence:** Firestore live chat and the **"On the mat"** list run live on top of the restream, allowing members from earlier waves to pop in and say hi.

     * **Optional Replay Archive:** Host can set `keepArchive` to `false` (waves only), `"24h"`, or `"permanent"`.

## 4. Programmatic "OBS in the Browser" (Host Console)

So Ambassadors and community hosts never need to install or configure OBS:

* **Browser-Native Scene Switcher (`Canvas.captureStream()` + Web Audio API):**

  * **Scene 1 — Live Camera:** Publishes host webcam + mic.

  * **Scene 2 — Instrument / Recorded Core (Phase 2 Hook):** Clean slot to pipe in **FV Studio** (recorded active flow) or **YF Studio** (Spotify + choreography video) while auto-muting the host mic.

  * **Scene 3 — Live Integration:** Switches cleanly back to host webcam + mic for live Nullvinyasa / Q&A (also usable at the end of a Synced Restream wave if an Ambassador is hosting).

* **Shared Studio Looper Component (Reuse, Do Not Rebuild):**

  * **CRITICAL:** Do **not** build a separate, simplified audio player for The Shala. Import and mount the **exact same Looper component/engine** already used in FV Studio (using the shared `Samples/` library, presets like `Self-Led 01`, `Fire`, breath synth, and mixer sliders) so teachers and students have identical controls everywhere in the ecosystem.

  * **The Shala Audio Routing Wire ("Mix into Stream" Toggle):** Add one Shala-specific toggle to the embedded Looper panel: **`Mix into Stream`**. When enabled, tap the Looper's Web Audio master output via `AudioContext.createMediaStreamDestination()` and route/mix it directly into the host's outgoing LiveKit audio track (so viewers hear crisp, studio-grade Looper audio without it bouncing through the host's microphone).

* **Minimal Programmatic Overlays:**

  * Optional clean text overlay drawn onto the canvas (e.g., session title or `#FV30plus` daily focus) without external scripts.

## 5. Page Layout (`/shala/index.html`)

The Shala and the Shala Wall live together in one unified vertical flow:

### Top Zone: The Stage / Schedule

* **When a Session or Restream Wave is LIVE:**

  * **Main Frame (Left/Center):** LiveKit video stage (Main Stage / Mysore Grid) or Synced Restream `<video>` player + minimal controls (Camera, Mute where allowed, Fullscreen, Leave).

  * **Silent Companion Strip (Restream Mode):** A quiet, minimal row of small muted mat-cam tiles underneath the main video for €50+/Pillar members who choose to practice visibly together.

  * **Side Column (Right):**

    * **"On the mat" Presence Strip:** Quiet, comma-separated or pill list of who is currently in the room (e.g., *On the mat: Jocke, Ana, Erica, Wendy*).

    * **Persistent Live Chat:** Clean, minimal text feed saved to Firestore (persists after the stream ends).

  * **Host Controls Bar (Visible to Host only):** Mode indicator, Copy Guest Link button, collapsible **Studio Looper** drawer (with `"Mix into Stream"` toggle), End Session button.

* **When OFFLINE:**

  * **Upcoming Schedule Strip:** Clean list of scheduled streams and restream waves (Official + Community Pop-Ups) showing Date/Time (auto-converted to viewer's local timezone), Title, Mode badge (`Mysore` | `Broadcast` | `Restream` | `Pop-Up`), Host name, and a copyable link.

  * **Action Bar:** `"Start a Session Now"` and `"Schedule a Session / Restream"` buttons (for authorized hosts/members).

### Bottom Zone: The Shala Wall

* An Are.na-style minimal grid/feed sitting right below the Stage/Schedule.

* **Filter Pills:** `All` | `Ashtanga` | `Fullvinyasa` | `YOGAFUNC` | `Sessions`.

* **Post Types:**

  * Quick practice check-in / note.

  * Session announcement card (e.g., *"Doing Release 51 at 18:00 — join me"* with a 1-click link to the scheduled room).

  * Lightweight comments/reactions without noisy social-media clutter.

## 6. Firebase & Backend Data Schema

### Firestore Collections

1. **`status/live` (Single Document — Powers Front-Page Blinking Red Dot):**

   ```
   {
     "isLive": true,
     "activeSessionId": "sess_abc123",
     "title": "Morning Mysore",
     "mode": "mysore",
     "hostName": "Jocke",
     "updatedAt": "timestamp"
   }
   
   ```

2. **`shala_sessions/{sessionId}`:**

   ```
   {
     "title": "Morning #FV30plus — 6ABC Hips",
     "mode": "restream", // "mysore" | "broadcast" | "popup" | "restream"
     "status": "scheduled", // "scheduled" | "live" | "ended"
     "hostUid": "uid_123",
     "hostName": "Jocke",
     "scheduledAt": "timestamp",
     "videoUrl": "https://.../recording.mp4", // Required for restream/archive
     "keepArchive": "24h", // false | "24h" | "permanent"
     "allowCompanionCams": true, // Video-only cams for €50+/local/Pillar in restreams
     "guestToken": "random_short_token",
     "maxParticipants": 15,
     "youtubeEgress": false
   }
   
   ```

3. **`shala_sessions/{sessionId}/messages/{msgId}`:**

   * `uid` (or `"guest"`), `displayName`, `text`, `createdAt`.

4. **`shala_wall/{postId}`:**

   * `uid`, `authorName`, `tag` (`ashtanga` | `fv` | `yf` | `general`), `text`, `linkedSessionId` (optional), `createdAt`.

### Cloud Function (Required for LiveKit Security)

* **`getLiveKitToken` (HTTPS Callable / Endpoint):**

  * Accepts `{ sessionId, guestToken, guestName }`.

  * Verifies either Firebase Auth token (checking `users/{uid}`) or valid `guestToken` against `shala_sessions/{sessionId}`.

  * Mints and returns a short-lived LiveKit JWT with strict grants:

    * **Host / Mysore / Pop-Up:** `canPublish: true`, `canSubscribe: true`.

    * **Restream (Eligible `monthlyPaceEUR >= 50` | `70_local` | `isPillar`):** `canPublish: true`, **`canPublishSources: ['camera']`** (microphone strictly blocked), `canSubscribe: true`.

    * **Standard Viewer / Guest:** `canPublish: false`, `canSubscribe: true`.

## 7. Phase 1 Build Scope (Start Here in AI Studio)

Build a clean, modular, working **v1** inside `public/shala/`:

1. **Are.na-minimal UI shell** (`index.html` + clean CSS) with Top Breadcrumb, Stage/Schedule Zone, and Shala Wall Zone.

2. **Firebase Auth + Guest Link flow** (Google Login via `../core/firebase-init.js` + `?session=&guest=` name prompt).

3. **LiveKit Client integration** supporting Mysore Grid, Broadcast Stage, Pop-Up, and **Synced Restream** (locked HTML5 `<video>` + video-only Companion Cam strip for eligible members), with a clean mock/preview state if LiveKit keys aren't connected yet.

4. **Firestore-backed Persistent Live Chat**, **"On the mat" presence**, **Upcoming Schedule CRUD** (with local timezone display), and **Shala Wall** posting/filtering.

5. **Host Console** with "Copy Guest Link", "Go Live / End Session" (syncing `status/live`), Restream scheduling + `keepArchive` toggle, and the **reused Studio Looper component** wired with a **`Mix into Stream`** (`MediaStreamDestination`) audio toggle.

6. *(Defer to Phase 2: Full FV Studio video injection and YOGAFUNC Spotify API integration—leave clean placeholder hooks in the Host Console.)*
