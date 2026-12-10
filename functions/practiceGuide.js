/**
 * Firebase Cloud Function (v2, europe-west1) for The School of Lila Practice Guide.
 * Drop this file + guideKnowledge.json into your existing `functions/` folder,
 * export `practiceGuide` from `functions/index.js`, and wire `/api/practice-guide`
 * in `firebase.json`.
 *
 * Endpoints (same `/api/practice-guide` rewrite):
 * - GET  /api/practice-guide?mode=schedule&tz=... -> Returns up to 3 live/upcoming scheduled Shala streams (0 Gemini cost)
 * - POST /api/practice-guide                      -> Gemini 3.1 Flash Lite Practice Guide with:
 *     * Live & Upcoming Shala Schedule awareness (3-min cached Firestore `shala_sessions`)
 *     * Available Replay / Restream recommendations using exact `isArchiveAvailable` rules
 *     * Dual action links (`actions`: 1 to 2 buttons, supporting `/shala/?session=<id>` deep links)
 *     * Firestore `guide_knowledge` collection (10-min cache, falls back to guideKnowledge.json)
 *     * Honeypot + strict origin allowlist + per-IP burst limit + Firestore daily global cap
 */

const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const { GoogleGenAI, ThinkingLevel, Type } = require("@google/genai");
const fallbackKnowledge = require("./guideKnowledge.json");

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

const GUIDE_MODEL = "gemini-3.1-flash-lite";
const MAX_QUERY_CHARS = 450;
const MAX_HISTORY_TURNS = 6;
const GLOBAL_DAILY_CAP = 250; // Hard ceiling across all instances per UTC day
const IP_MAX_PER_WINDOW = 6;
const IP_WINDOW_MS = 15 * 60 * 1000;
const KNOWLEDGE_CACHE_TTL_MS = 10 * 60 * 1000;
const SCHEDULE_CACHE_TTL_MS = 3 * 60 * 1000; // 3-minute TTL for shala_sessions
const HERO_WINDOW_HOURS = 168; // 7 days ahead for hero "Next in The Shala" (max 3)
const AI_SCHEDULE_WINDOW_HOURS = 72; // 72 hours ahead for AI live schedule prompt
const ARCHIVE_24H_MS = 24 * 60 * 60 * 1000;

const ALLOWED_ORIGINS = new Set([
  "https://theschooloflila.com",
  "https://www.theschooloflila.com",
  "https://the-school-of-lila.web.app",
  "https://the-school-of-lila.firebaseapp.com",
]);

const BASE_ALLOWED_PATHS = new Set(["/shala/", "/studio/", "/looper/", "/profile/"]);

function isAllowedActionHref(href) {
  if (BASE_ALLOWED_PATHS.has(href)) return true;
  return /^\/shala\/\?session=[a-zA-Z0-9_-]{2,128}$/.test(href);
}

const BASE_SYSTEM_INSTRUCTION = `You are the warm, grounded Practice Guide for The School of Lila (theschooloflila.com).
Answer ONLY using the provided School Knowledge excerpts, the Live & Upcoming Shala Schedule, the Available Replay Practices, and visitor context.
Keep replies calm, plain-spoken, concise, and practical—zero hype, zero wellness buzzwords ("unlock", "elevate", "supercharge", "transform").
Always write "Fullvinyasa" as one word.

FULLVINYASA ACCURACY RULES:
- Never call Fullvinyasa "the primary sequence" or invent arbitrary minute splits (like "5 min sun salutations, 25 min primary sequence").
- Fullvinyasa uses breath-counted arcs: Intro -> Sun A/B -> Standing Balance -> daily #FV30plus seated focus (6ABC–12ABC) -> Wheel -> Nullvinyasa -> Savasana.

ACTION LINKS RULES:
- Return 1 to 2 links in the "actions" array using ONLY "/shala/", "/shala/?session=<exact_id>", "/studio/", "/looper/", or "/profile/".
- Put the strongest immediate step first, and include a complementary second action when helpful (for example, when recommending a replay, link directly to "/shala/?session=<exact_id>" first and offer "/studio/" or "/looper/" second if helpful; when asked about #FV30plus, offer "/studio/" AND "/shala/").
- Never duplicate the same href twice.

LIVE SCHEDULE RULES:
- Check the "LIVE & UPCOMING SHALA SCHEDULE" block on every request.
- NEVER generalize scheduled sessions as "every morning" or "daily" unless every day is explicitly listed, and NEVER invent session modes (do not mention "Mysore" unless a scheduled session's Mode actually says Mysore or the visitor asked about Ashtanga/Mysore).
- If a visitor asks about live classes, schedule, times, relaxing, stress, Mysore, Yin/Nullvinyasa, or #FV30plus, and matching sessions are listed:
  1. Set "showSchedule" to true.
  2. Explicitly name the actual upcoming sessions with their exact day, local time, and title in your rationale or sessionStructure.
  3. Include "/shala/" (or "/shala/?session=<exact_id>") in "actions".
  4. When the visitor is asking specifically about live classes or the schedule, use "sessionStructure" to summarize the listed live sessions instead of inventing a generic routine.
- If no live or upcoming classes are listed, set "showSchedule" to false and NEVER invent class times.

REPLAY PRACTICE RULES:
- Check the "AVAILABLE REPLAY PRACTICES" block on every request.
- NEVER assume or claim the visitor asked for today's #FV30plus theme (or any specific topic like hips/core/backbends) unless they explicitly wrote it in VISITOR NOTE. If they ask broadly (e.g., "any replays available"), simply share what is currently available without saying "since you are looking for...".
- If a visitor describes a specific body issue (e.g., tight hips, stiff lower back, shoulders, stress, fatigue, sleep), a Yin/recovery/Fullvinyasa goal, a duration (15, 30–45, 60, or 90 min), or asks for a replay/recording, check whether one or more available replays match their need (by title, notes, dailyFocus, mode, or durationMin).
- When relevant replays exist, mention the best matching replay(s) naturally by title and duration in your response, return their exact IDs in "recommendedReplayIds" (up to 3), and link to "/shala/?session=<exact_id>" in "actions".
- NEVER invent replay IDs or replay classes that are not listed in "AVAILABLE REPLAY PRACTICES". If no replay fits, return an empty array for "recommendedReplayIds".

If asked something unrelated to yoga, breathwork, teaching, or The School of Lila, gently steer back to practice without lecturing.`;

const SCHEDULE_INTENT_REGEX =
  /\b(live|class|classes|classs|schedule|timetable|upcoming|shala|mysore|yin|nullvinyasa|relax|relaxing|stress|stressed|broadcast|session|sessions|when|time|times|week|tomorrow)\b/i;

let cachedKnowledge = null;
let cachedKnowledgeAt = 0;

let cachedShalaCatalog = null;
let cachedShalaCatalogAt = 0;

const ipWindows = new Map();

function parseFirestoreMs(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") {
    const d = value.toDate();
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  if (typeof value === "object" && typeof value._seconds === "number") {
    return value._seconds * 1000;
  }
  if (typeof value === "object" && typeof value.seconds === "number") {
    return value.seconds * 1000;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim()) {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

function sanitizeTimeZone(tz) {
  if (typeof tz !== "string" || !tz.trim() || tz.length > 64) return "UTC";
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz.trim() }).format(new Date());
    return tz.trim();
  } catch {
    return "UTC";
  }
}

function formatSessionTime(ms, timeZone) {
  const date = new Date(ms);
  try {
    const fmt = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
      timeZoneName: "short",
    });
    return fmt.format(date);
  } catch {
    return date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  }
}

function formatModeLabel(mode) {
  switch (String(mode || "").toLowerCase()) {
    case "broadcast":
      return "Broadcast";
    case "mysore":
      return "Mysore";
    case "yin":
      return "Yin / NV";
    case "restream":
      return "Restream";
    default:
      return String(mode || "").trim();
  }
}

/**
 * Mirrors The Shala's exact `isArchiveAvailable(session, nowMs)` availability rules.
 */
function isArchiveAvailable(session, nowMs) {
  if (session.keepArchive === false || !session.videoUrl) return false;
  if (session.keepArchive !== "permanent" && session.keepArchive !== "24h") return false;

  if (session.mode === "restream") {
    const playbackMs =
      session.durationSec > 0
        ? session.durationSec * 1000
        : (session.durationMin > 0 ? session.durationMin : 45) * 60 * 1000;
    const cooldownMin =
      typeof session.cooldownMin === "number" && Number.isFinite(session.cooldownMin)
        ? session.cooldownMin
        : 60;
    const baseStartMs = session.startedAt || session.scheduledAt;
    if (!baseStartMs && session.status !== "ended") return false;

    const replayStartMs =
      session.status === "ended" && session.endedAt
        ? session.endedAt
        : (baseStartMs || nowMs) + playbackMs + cooldownMin * 60 * 1000;

    if (session.status !== "ended" && nowMs < replayStartMs) {
      return false;
    }
    if (session.keepArchive === "permanent") return true;
    const archiveAnchor = session.endedAt || replayStartMs;
    return nowMs < archiveAnchor + ARCHIVE_24H_MS;
  }

  if (session.status !== "ended") return false;
  if (session.keepArchive === "permanent") return true;
  const endedAt = session.endedAt || session.scheduledAt;
  if (!endedAt) return false;
  return nowMs < endedAt + ARCHIVE_24H_MS;
}

/**
 * Single 3-minute cached read of `shala_sessions` producing both:
 * - upcomingStreams (live or scheduled public streams within 7 days)
 * - availableReplays (archived playable recordings via isArchiveAvailable)
 */
async function loadShalaCatalog() {
  const now = Date.now();
  if (cachedShalaCatalog && now - cachedShalaCatalogAt < SCHEDULE_CACHE_TTL_MS) {
    return cachedShalaCatalog;
  }

  const heroHorizonMs = now + HERO_WINDOW_HOURS * 60 * 60 * 1000;
  const recentGraceMs = now - 2 * 60 * 60 * 1000;

  try {
    const snap = await db.collection("shala_sessions").limit(250).get();
    const upcoming = [];
    const replays = [];

    snap.forEach((doc) => {
      const d = doc.data() || {};
      const mode = String(d.mode || d.type || d.roomMode || "").toLowerCase().trim();
      const status = String(d.status || d.state || "").toLowerCase().trim();

      // Exclude private Pop-Up streams, explicitly private rooms, and cancelled sessions
      if (
        mode === "popup" ||
        d.isPrivate === true ||
        d.visibility === "private" ||
        status === "cancelled" ||
        status === "canceled" ||
        status === "archived"
      ) {
        return;
      }

      const scheduledAt =
        parseFirestoreMs(d.scheduledAt) ||
        parseFirestoreMs(d.startTime) ||
        parseFirestoreMs(d.startAt) ||
        parseFirestoreMs(d.startsAt) ||
        parseFirestoreMs(d.scheduledStart) ||
        parseFirestoreMs(d.dateTime) ||
        parseFirestoreMs(d.date);

      const startedAt = parseFirestoreMs(d.startedAt);
      const endedAt =
        parseFirestoreMs(d.endedAt) ||
        parseFirestoreMs(d.endTime) ||
        parseFirestoreMs(d.endsAt);

      const durationSec = typeof d.durationSec === "number" && d.durationSec > 0 ? d.durationSec : 0;
      const durationMin =
        typeof d.durationMin === "number" && d.durationMin > 0
          ? Math.round(d.durationMin)
          : durationSec > 0
            ? Math.max(1, Math.round(durationSec / 60))
            : 0;

      const title = String(
        d.title || d.name || d.sessionTitle || d.className || formatModeLabel(mode) || "Shala Session"
      ).trim();
      const hostName = String(
        d.hostName || d.teacherName || d.teacher || d.instructor || ""
      ).trim();
      const dailyFocus = String(d.dailyFocus || "").trim();
      const notes = String(d.notes || "").trim();
      const videoUrl = typeof d.videoUrl === "string" ? d.videoUrl.trim() : "";
      const keepArchive =
        d.keepArchive === "permanent" || d.keepArchive === "24h" ? d.keepArchive : false;
      const cooldownMin = typeof d.cooldownMin === "number" ? d.cooldownMin : 60;

      const sessionObj = {
        id: doc.id,
        title,
        mode,
        modeLabel: formatModeLabel(mode),
        status,
        hostName,
        dailyFocus,
        notes,
        videoUrl,
        keepArchive,
        cooldownMin,
        scheduledAt,
        startedAt,
        endedAt,
        durationSec,
        durationMin,
      };

      // 1. Check if available as an Anytime Replay
      if (isArchiveAvailable(sessionObj, now)) {
        replays.push(sessionObj);
      }

      // 2. Check if Live now or Scheduled upcoming
      const isLive = d.isLive === true || d.live === true || status === "live" || status === "active";
      if (status === "ended" && !isLive) {
        return;
      }
      if (endedAt && endedAt < now && !isLive) {
        return;
      }

      if (isLive) {
        upcoming.push({ ...sessionObj, isLive: true, sortMs: scheduledAt || now });
      } else if (scheduledAt && scheduledAt >= recentGraceMs && scheduledAt <= heroHorizonMs) {
        upcoming.push({ ...sessionObj, isLive: false, sortMs: scheduledAt });
      }
    });

    upcoming.sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      return a.sortMs - b.sortMs;
    });

    replays.sort((a, b) => (b.endedAt || b.scheduledAt || 0) - (a.endedAt || a.scheduledAt || 0));

    // Deduplicate replays that point to the exact same recording file (prefer original Broadcast/Yin over Restream Wave copy)
    const dedupedReplays = [];
    const byVideoUrl = new Map();
    for (const item of replays) {
      const key = item.videoUrl || item.id;
      const existingIdx = byVideoUrl.get(key);
      if (existingIdx === undefined) {
        byVideoUrl.set(key, dedupedReplays.length);
        dedupedReplays.push(item);
      } else if (dedupedReplays[existingIdx].mode === "restream" && item.mode !== "restream") {
        dedupedReplays[existingIdx] = item;
      }
    }

    cachedShalaCatalog = {
      upcomingStreams: upcoming.slice(0, 12),
      availableReplays: dedupedReplays.slice(0, 20),
    };
    cachedShalaCatalogAt = now;
    return cachedShalaCatalog;
  } catch (err) {
    console.warn("[practiceGuide] Failed to read shala_sessions:", err.message);
    cachedShalaCatalog = { upcomingStreams: [], availableReplays: [] };
    cachedShalaCatalogAt = now;
    return cachedShalaCatalog;
  }
}

function buildScheduleContextBlock(sessions, timeZone) {
  const aiHorizonMs = Date.now() + AI_SCHEDULE_WINDOW_HOURS * 60 * 60 * 1000;
  const nearSessions = (sessions || []).filter((s) => s.isLive || s.sortMs <= aiHorizonMs);

  if (nearSessions.length === 0) {
    return "LIVE & UPCOMING SHALA SCHEDULE (Next 72 hours):\nNo live or scheduled Shala sessions found in the next 72 hours. Do not invent or guess class times.";
  }

  const lines = nearSessions.map((s) => {
    const timing = s.isLive
      ? "[LIVE NOW]"
      : s.scheduledAt
        ? formatSessionTime(s.scheduledAt, timeZone)
        : "Upcoming";
    const meta = [
      s.modeLabel ? `Mode: ${s.modeLabel}` : "",
      s.durationMin ? `${s.durationMin} min` : "",
      s.dailyFocus ? `Focus: ${s.dailyFocus}` : "",
      s.hostName ? `Host: ${s.hostName}` : "",
      `Link: /shala/?session=${encodeURIComponent(s.id)}`,
    ]
      .filter(Boolean)
      .join(" · ");
    return `- ${timing}: ${s.title}${meta ? ` (${meta})` : ""}`;
  });

  return `LIVE & UPCOMING SHALA SCHEDULE (Next 72 hours, shown in ${timeZone}):\n${lines.join("\n")}`;
}

function buildReplaysContextBlock(replays) {
  if (!replays || replays.length === 0) {
    return "AVAILABLE REPLAY PRACTICES (The Shala Archive):\nNo recorded replays are currently available. Do not invent replay IDs or recordings.";
  }

  const lines = replays.slice(0, 15).map((r) => {
    const meta = [
      r.modeLabel ? `Mode: ${r.modeLabel}` : "",
      r.durationMin ? `${r.durationMin} min` : "",
      r.dailyFocus ? `Focus: ${r.dailyFocus}` : "",
      r.hostName ? `Host: ${r.hostName}` : "",
      r.notes ? `Notes: ${r.notes.slice(0, 140)}` : "",
      `Link: /shala/?session=${encodeURIComponent(r.id)}`,
    ]
      .filter(Boolean)
      .join(" · ");
    return `- [id=${r.id}] ${r.title}${meta ? ` (${meta})` : ""}`;
  });

  return `AVAILABLE REPLAY PRACTICES (Playable anytime in The Shala):\n${lines.join("\n")}`;
}

async function loadKnowledgeEntries() {
  const now = Date.now();
  if (cachedKnowledge && now - cachedKnowledgeAt < KNOWLEDGE_CACHE_TTL_MS) {
    return cachedKnowledge;
  }

  try {
    const snap = await db.collection("guide_knowledge").get();
    if (!snap.empty) {
      const docs = [];
      snap.forEach((doc) => {
        const d = doc.data();
        if (d && typeof d.content === "string" && d.content.trim()) {
          docs.push({
            id: doc.id,
            topic: d.topic || doc.id,
            keywords: Array.isArray(d.keywords) ? d.keywords : [],
            alwaysInclude: Boolean(d.alwaysInclude),
            content: d.content.trim(),
          });
        }
      });
      if (docs.length > 0) {
        cachedKnowledge = docs;
        cachedKnowledgeAt = now;
        return docs;
      }
    }
  } catch (err) {
    console.warn(
      "[practiceGuide] Firestore guide_knowledge read skipped, using local JSON:",
      err.message
    );
  }

  cachedKnowledge = fallbackKnowledge;
  cachedKnowledgeAt = now;
  return fallbackKnowledge;
}

function selectRelevantKnowledge(entries, query, maxEntries = 4) {
  const normalized = String(query || "").toLowerCase();
  const scored = entries.map((entry) => {
    if (entry.alwaysInclude) return { entry, score: 100 };
    let score = 0;
    for (const kw of entry.keywords || []) {
      if (normalized.includes(String(kw).toLowerCase())) {
        score += kw.length > 5 ? 3 : 2;
      }
    }
    return { entry, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored
    .filter((item, idx) => item.score > 0 || idx < 3)
    .slice(0, maxEntries)
    .map((item) => `[${item.entry.topic}]\n${item.entry.content}`)
    .join("\n\n");
}

function normalizeActions(rawActions) {
  const cleaned = [];
  const seen = new Set();

  if (Array.isArray(rawActions)) {
    for (const item of rawActions) {
      if (!item || typeof item !== "object") continue;
      const href = typeof item.href === "string" ? item.href.trim() : "";
      const label = typeof item.label === "string" ? item.label.trim() : "";
      if (!isAllowedActionHref(href) || !label || seen.has(href)) continue;
      seen.add(href);
      cleaned.push({ label: label.slice(0, 52), href });
      if (cleaned.length >= 2) break;
    }
  }

  if (cleaned.length === 0) {
    cleaned.push({ label: "Open FV Studio", href: "/studio/" });
  }
  return cleaned;
}

function checkIpWindow(ip) {
  const now = Date.now();
  if (ipWindows.size > 2000) ipWindows.clear();
  const bucket = ipWindows.get(ip) || { start: now, count: 0 };
  if (now - bucket.start > IP_WINDOW_MS) {
    bucket.start = now;
    bucket.count = 0;
  }
  if (bucket.count >= IP_MAX_PER_WINDOW) {
    return false;
  }
  bucket.count += 1;
  ipWindows.set(ip, bucket);
  return true;
}

async function consumeGlobalDailyQuota() {
  const dayKey = new Date().toISOString().slice(0, 10);
  const ref = db.collection("system_limits").doc(`practice_guide_${dayKey}`);

  return db.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    const current = doc.exists ? Number(doc.data().count || 0) : 0;
    if (current >= GLOBAL_DAILY_CAP) {
      return false;
    }
    tx.set(
      ref,
      {
        count: current + 1,
        dayKey,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return true;
  });
}

exports.practiceGuide = onRequest(
  {
    region: "europe-west1",
    secrets: [GEMINI_API_KEY],
    maxInstances: 3,
    timeoutSeconds: 20,
    memory: "256MiB",
  },
  async (req, res) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      res.set("Access-Control-Allow-Origin", origin);
      res.set("Vary", "Origin");
    }
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.status(204).send("");
      return;
    }

    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      res.status(403).json({ error: "Origin not permitted." });
      return;
    }

    // Lightweight public GET endpoint for the hero "Next in The Shala" strip (max 3 scheduled streams, 0 Gemini cost)
    if (req.method === "GET") {
      const tzParam = typeof req.query.tz === "string" ? req.query.tz : "UTC";
      const timeZone = sanitizeTimeZone(tzParam);
      const catalog = await loadShalaCatalog();
      const upcomingStreams = catalog.upcomingStreams.slice(0, 3).map((s) => ({
        id: s.id,
        title: s.title,
        mode: s.modeLabel,
        teacher: s.hostName,
        isLive: s.isLive,
        timeLabel: s.isLive
          ? "Live now"
          : s.scheduledAt
            ? formatSessionTime(s.scheduledAt, timeZone)
            : "Scheduled",
        href: `/shala/?session=${encodeURIComponent(s.id)}`,
      }));

      res.set("Cache-Control", "public, max-age=60");
      res.json({ upcomingStreams });
      return;
    }

    if (req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed." });
      return;
    }

    const body = req.body || {};

    // 1. Honeypot trap for automated bots
    if (typeof body.website === "string" && body.website.trim().length > 0) {
      res.status(400).json({ error: "Invalid request." });
      return;
    }

    const query = typeof body.query === "string" ? body.query.trim() : "";
    const duration =
      typeof body.duration === "string" && body.duration.trim().length <= 32
        ? body.duration.trim()
        : "30-45 min";
    const todayFocus =
      typeof body.todayFocus === "string" && body.todayFocus.trim().length <= 80
        ? body.todayFocus.trim()
        : "Daily #FV30plus focus";
    const timeZone = sanitizeTimeZone(body.timeZone);

    if (!query || query.length < 3) {
      res.status(400).json({
        error: "Please describe how you feel today, your experience, or what you want to practice.",
      });
      return;
    }

    if (query.length > MAX_QUERY_CHARS) {
      res.status(400).json({
        error: `Please keep your note under ${MAX_QUERY_CHARS} characters.`,
      });
      return;
    }

    const rawHistory = Array.isArray(body.history) ? body.history : [];
    if (rawHistory.length >= MAX_HISTORY_TURNS) {
      res.status(429).json({
        error:
          "You have reached the follow-up limit for this session. Start fresh or jump straight into your recommended room.",
      });
      return;
    }

    // 2. Per-IP burst limit
    const forwarded = req.headers["x-forwarded-for"];
    const clientIp =
      typeof forwarded === "string" && forwarded.trim()
        ? forwarded.split(",")[0].trim()
        : req.ip || "unknown";

    if (!checkIpWindow(clientIp)) {
      res.status(429).json({
        error:
          "You have asked several questions in a short window. Pause for a few minutes, or use the instant starting points above.",
      });
      return;
    }

    // 3. Persistent Firestore-backed global daily ceiling
    try {
      const allowed = await consumeGlobalDailyQuota();
      if (!allowed) {
        res.status(503).json({
          error:
            "The AI Practice Guide has reached its daily capacity. You can still use the instant starting points above or open The Shala, FV Studio, and Looper directly.",
        });
        return;
      }
    } catch (err) {
      console.error("[practiceGuide] Quota transaction failed:", err);
    }

    const safeHistory = rawHistory
      .slice(-4)
      .filter(
        (item) =>
          item &&
          (item.role === "user" || item.role === "guide") &&
          typeof item.text === "string" &&
          item.text.trim().length > 0
      )
      .map(
        (item) =>
          `${item.role === "user" ? "Visitor" : "Guide"}: ${item.text.trim().slice(0, 320)}`
      )
      .join("\n");

    const [entries, catalog] = await Promise.all([
      loadKnowledgeEntries(),
      loadShalaCatalog(),
    ]);

    const retrievedKnowledge = selectRelevantKnowledge(
      entries,
      `${query} ${safeHistory}`,
      4
    );
    const scheduleBlock = buildScheduleContextBlock(catalog.upcomingStreams, timeZone);
    const replaysBlock = buildReplaysContextBlock(catalog.availableReplays);

    const promptText = [
      `SCHOOL KNOWLEDGE:\n${retrievedKnowledge}`,
      scheduleBlock,
      replaysBlock,
      `CALENDAR REFERENCE (background only—do NOT claim the visitor asked for this unless they mentioned it):\nToday's #FV30plus theme is ${todayFocus}`,
      `VISITOR CONTEXT:\nTime available: ${duration}`,
      safeHistory ? `PRIOR EXCHANGE:\n${safeHistory}` : "",
      `VISITOR NOTE:\n${query}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    try {
      const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });
      const response = await ai.models.generateContent({
        model: GUIDE_MODEL,
        contents: promptText,
        config: {
          systemInstruction: BASE_SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedPath: { type: Type.STRING },
              headline: { type: Type.STRING },
              rationale: { type: Type.STRING },
              breathCue: {
                type: Type.STRING,
                description:
                  "Concrete breath & rhythm cue, e.g. '66 BPM · 4 beats inhale / 4 beats exhale' or 'Slow unhurried Yin breathing'. Never put a motto or slogan here.",
              },
              sessionStructure: { type: Type.STRING },
              instructorTip: { type: Type.STRING },
              showSchedule: {
                type: Type.BOOLEAN,
                description:
                  "True if live or upcoming Shala classes are relevant to this visitor's question and exist in the schedule block.",
              },
              recommendedReplayIds: {
                type: Type.ARRAY,
                description:
                  "Up to 3 exact session IDs from AVAILABLE REPLAY PRACTICES that match this visitor's need. Empty array if no replay fits.",
                items: { type: Type.STRING },
              },
              actions: {
                type: Type.ARRAY,
                description:
                  "1 to 2 complementary navigation links: primary action first, optional secondary action second.",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: {
                      type: Type.STRING,
                      description:
                        "Concise single-line CTA label, e.g. 'Open Replay in The Shala', 'Open FV Studio', or 'Join Live in The Shala'.",
                    },
                    href: {
                      type: Type.STRING,
                      description:
                        "Exact route path: '/shala/', '/shala/?session=<exact_id>', '/studio/', '/looper/', or '/profile/'.",
                    },
                  },
                  required: ["label", "href"],
                },
              },
            },
            required: [
              "recommendedPath",
              "headline",
              "rationale",
              "breathCue",
              "sessionStructure",
              "instructorTip",
              "showSchedule",
              "recommendedReplayIds",
              "actions",
            ],
          },
        },
      });

      const raw = (response.text || "").trim();
      const parsed = JSON.parse(raw);
      const actions = normalizeActions(parsed.actions);

      // Resolve only REAL available replays matching IDs returned by Gemini
      const replayMap = new Map(catalog.availableReplays.map((r) => [r.id, r]));
      const recommendedReplays = [];
      const seenReplayIds = new Set();
      if (Array.isArray(parsed.recommendedReplayIds)) {
        for (const rawId of parsed.recommendedReplayIds) {
          const id = typeof rawId === "string" ? rawId.trim() : "";
          if (!id || seenReplayIds.has(id)) continue;
          const found = replayMap.get(id);
          if (!found) continue;
          seenReplayIds.add(id);
          recommendedReplays.push({
            id: found.id,
            title: found.title,
            mode: found.modeLabel,
            durationLabel: found.durationMin ? `${found.durationMin} min` : "",
            dailyFocus: found.dailyFocus,
            notes: found.notes ? found.notes.slice(0, 140) : "",
            href: `/shala/?session=${encodeURIComponent(found.id)}`,
          });
          if (recommendedReplays.length >= 3) break;
        }
      }

      const aiHorizonMs = Date.now() + AI_SCHEDULE_WINDOW_HOURS * 60 * 60 * 1000;
      const nearSessions = catalog.upcomingStreams.filter(
        (s) => s.isLive || s.sortMs <= aiHorizonMs
      );
      const shouldAttachSchedule =
        nearSessions.length > 0 &&
        (parsed.showSchedule === true ||
          SCHEDULE_INTENT_REGEX.test(query) ||
          actions.some((a) => a.href === "/shala/"));

      const clientUpcomingSessions = shouldAttachSchedule
        ? nearSessions.slice(0, 6).map((s) => ({
          id: s.id,
          title: s.title,
          mode: s.modeLabel,
          teacher: s.hostName,
          isLive: s.isLive,
          timeLabel: s.isLive
            ? "Live now"
            : s.scheduledAt
              ? formatSessionTime(s.scheduledAt, timeZone)
              : "Upcoming",
          href: `/shala/?session=${encodeURIComponent(s.id)}`,
        }))
        : [];

      res.json({
        recommendation: {
          recommendedPath: parsed.recommendedPath || "Fullvinyasa",
          headline: parsed.headline || "Start with breath and steady rhythm",
          rationale: parsed.rationale || "",
          breathCue: parsed.breathCue || "66 BPM · 4 beats Inhale / 4 beats Exhale",
          sessionStructure: parsed.sessionStructure || "",
          instructorTip: parsed.instructorTip || "",
          actions,
          upcomingSessions: clientUpcomingSessions,
          recommendedReplays,
          destinationLabel: actions[0].label,
          destinationPath: actions[0].href,
        },
      });
    } catch (err) {
      console.error("[practiceGuide] Gemini call failed:", err);
      res.status(502).json({
        error: "Could not generate a practice recommendation right now. Please try again.",
      });
    }
  }
);
