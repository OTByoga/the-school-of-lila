import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signOut,
  onAuthStateChanged,
  updateProfile
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  getDocs,
  onSnapshot,
  arrayUnion,
  arrayRemove,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyDV8vMiT0ObOg2MuIL9zRmeFO5N7L2SNf8",
  authDomain: "the-school-of-lila.firebaseapp.com",
  projectId: "the-school-of-lila",
  storageBucket: "the-school-of-lila.firebasestorage.app",
  messagingSenderId: "650704390791",
  appId: "1:650704390791:web:de7c451c7b2103cb218622"
};

export const FUNCTIONS_BASE_URL =
  "https://europe-west1-the-school-of-lila.cloudfunctions.net";

const EMAIL_LINK_STORAGE_KEY = "lila_pending_magic_link_email";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export { doc, onSnapshot };

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/**
 * Ensures every authenticated user has a complete Firestore profile at users/{uid}
 * without overwriting any existing membership, role, or equity fields.
 */
export async function ensureUserProfile(user) {
  if (!user || !user.uid) return null;
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);

  const normalizedEmail = (user.email || "").trim().toLowerCase();
  const fallbackName =
    user.displayName || (normalizedEmail ? normalizedEmail.split("@")[0] : "Practitioner");

  if (!snap.exists()) {
    const initialDoc = {
      username: fallbackName,
      email: normalizedEmail,
      photoURL: user.photoURL || "",
      tier: "free",
      subscriptionStatus: "free",
      equityLedgerEUR: 0,
      equityStripeEUR: 0,
      equityManualOffsetEUR: 0,
      monthlyPaceEUR: 0,
      privateStreamsRemaining: 0,
      isPillar: false,
      isAmbassador: false,
      role: "member",
      createdAt: serverTimestamp()
    };
    await setDoc(userRef, initialDoc);
    return initialDoc;
  }

  const existing = snap.data();
  const patch = {};
  if (!existing.email && normalizedEmail) patch.email = normalizedEmail;
  if (!existing.username && fallbackName) patch.username = fallbackName;
  if (!existing.photoURL && user.photoURL) patch.photoURL = user.photoURL;
  if (typeof existing.equityLedgerEUR !== "number") patch.equityLedgerEUR = 0;
  if (typeof existing.isPillar !== "boolean") patch.isPillar = false;
  if (typeof existing.isAmbassador !== "boolean") patch.isAmbassador = false;
  if (!existing.role) patch.role = "member";
  if (!existing.subscriptionStatus) {
    patch.subscriptionStatus = existing.tier && existing.tier !== "free" ? "active" : "free";
  }

  if (Object.keys(patch).length > 0) {
    await setDoc(userRef, patch, { merge: true });
    return { ...existing, ...patch };
  }
  return existing;
}

/**
 * Updates the signed-in member's display name in Firestore users/{uid}.username
 * and syncs Firebase Auth displayName so Shala, Studio, Looper, and Profile match.
 */
export async function updateMemberDisplayName(uid, rawName) {
  const user = auth.currentUser;
  const targetUid = uid || (user && user.uid);
  if (!targetUid) {
    throw new Error("Please sign in first.");
  }

  const cleanName = String(rawName || "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (cleanName.length < 1) {
    throw new Error("Please enter a display name.");
  }

  await setDoc(doc(db, "users", targetUid), { username: cleanName }, { merge: true });

  if (user && user.uid === targetUid) {
    try {
      await updateProfile(user, { displayName: cleanName });
    } catch {
      // Non-fatal: Firestore username is the source of truth across apps
    }
  }

  return cleanName;
}

/**
 * Internal helper to call authenticated Firebase Functions v2 endpoints in europe-west1.
 */
async function callAuthenticatedFunction(endpointName, payload = {}) {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Please sign in first.");
  }
  const idToken = await user.getIdToken();
  const response = await fetch(`${FUNCTIONS_BASE_URL}/${endpointName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.payload = data;
    throw err;
  }
  return data;
}

/**
 * Checks Stripe (read-only) for an existing customer matching the logged-in user's email
 * and syncs active subscription + historical monthly equity into users/{uid}.
 */
export async function syncStripeOnLogin() {
  return callAuthenticatedFunction("syncStripeOnLogin", {});
}

/**
 * Starts a Stripe Checkout session for one of the configured monthly paces:
 * '10' | '25' | '50' | '70_local' | '100' | 'pillar_5'
 */
export async function createCheckoutSession(paceKey, options = {}) {
  return callAuthenticatedFunction("createCheckoutSession", {
    paceKey,
    ...(options && options.switchExisting ? { switchExisting: true } : {})
  });
}

/**
 * Switches an active member's Stripe subscription in-place to a new monthly pace.
 */
export async function switchMonthlyPace(paceKey) {
  return createCheckoutSession(paceKey, { switchExisting: true });
}

/**
 * Generates a Stripe Customer Portal URL for an existing member.
 */
export async function createPortalSession() {
  return callAuthenticatedFunction("createPortalSession", {});
}

/**
 * Google Sign-In (provisions users/{uid} and triggers Stripe sync silently).
 */
export async function loginWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  await ensureUserProfile(user);
  syncStripeOnLogin().catch((err) => {
    console.warn("Background Stripe sync skipped:", err.message);
  });
  return user;
}

/**
 * Passwordless Email Magic Link — Step 1: Send link to email.
 */
export async function sendEmailMagicLink(rawEmail, continueUrl) {
  const email = String(rawEmail || "").trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Please enter a valid email address.");
  }

  const targetUrl =
    continueUrl || `${window.location.origin}${window.location.pathname}`;

  await sendSignInLinkToEmail(auth, email, {
    url: targetUrl,
    handleCodeInApp: true
  });

  try {
    window.localStorage.setItem(EMAIL_LINK_STORAGE_KEY, email);
  } catch {
    // Storage may be unavailable in private browsing; user can confirm email on return.
  }
  return email;
}

export function isEmailMagicLink(url = window.location.href) {
  return isSignInWithEmailLink(auth, url);
}

export function getSavedMagicLinkEmail() {
  try {
    return window.localStorage.getItem(EMAIL_LINK_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

/**
 * Passwordless Email Magic Link — Step 2: Complete sign-in on return.
 */
export async function completeEmailMagicLink(emailInput, url = window.location.href) {
  const email = String(emailInput || getSavedMagicLinkEmail() || "").trim().toLowerCase();
  if (!email) {
    throw new Error("Please enter the email address you requested the sign-in link with.");
  }
  const result = await signInWithEmailLink(auth, email, url);
  try {
    window.localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }

  const user = result.user;
  await ensureUserProfile(user);
  syncStripeOnLogin().catch((err) => {
    console.warn("Background Stripe sync skipped:", err.message);
  });
  return user;
}

export async function logoutUser() {
  await signOut(auth);
  window.location.reload();
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

/**
 * Live listener for the signed-in user's Firestore profile document.
 */
export function subscribeToUserProfile(uid, onData, onError) {
  const userRef = doc(db, "users", uid);
  return onSnapshot(
    userRef,
    (snap) => {
      onData(snap.exists() ? snap.data() : null);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/**
 * Records a verified member's request to link a different Stripe billing email.
 * Never allows unverified self-claiming of another customer's subscription.
 */
export async function submitBillingEmailLinkRequest(billingEmail, note = "") {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in first.");

  const cleanEmail = String(billingEmail || "").trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid Stripe billing email address.");
  }

  const reqRef = doc(db, "billing_link_requests", user.uid);
  await setDoc(
    reqRef,
    {
      uid: user.uid,
      loginEmail: (user.email || "").trim().toLowerCase(),
      billingEmail: cleanEmail,
      note: String(note || "").trim().slice(0, 500),
      status: "pending",
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

function isSafeHttpsUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Fetches Mysore alignment sketches sent to this user from The Shala.
 * Reads live Firestore structure: shala_dm_threads/{threadId}/messages where attachmentType === 'image'.
 */
export async function fetchMyMysoreSketches(uid) {
  if (!uid) return [];

  const threadsQuery = query(
    collection(db, "shala_dm_threads"),
    where("participants", "array-contains", uid)
  );
  const threadsSnap = await getDocs(threadsQuery);
  const sketches = [];

  await Promise.all(
    threadsSnap.docs.map(async (threadDoc) => {
      const threadData = threadDoc.data() || {};
      const msgsSnap = await getDocs(
        collection(db, "shala_dm_threads", threadDoc.id, "messages")
      );

      msgsSnap.forEach((msgDoc) => {
        const msg = msgDoc.data() || {};
        if (msg.attachmentType === "image" && isSafeHttpsUrl(msg.attachmentUrl)) {
          const createdMs =
            msg.createdAt && typeof msg.createdAt.toMillis === "function"
              ? msg.createdAt.toMillis()
              : 0;
          sketches.push({
            id: `${threadDoc.id}_${msgDoc.id}`,
            threadId: threadDoc.id,
            attachmentUrl: msg.attachmentUrl,
            senderName:
              msg.senderName ||
              (threadData.participantNames && threadData.participantNames[msg.senderUid]) ||
              "The Shala",
            senderUid: msg.senderUid || "",
            sessionId: msg.sessionId || "",
            sessionTitle: msg.sessionTitle || "Mysore Practice",
            text: msg.text || "",
            createdAtMs: createdMs
          });
        }
      });
    })
  );

  sketches.sort((a, b) => b.createdAtMs - a.createdAtMs);
  return sketches;
}

export const MEMBER_MILESTONES = [
  { key: "student", amountEUR: 500, label: "Student", note: "Student Training" },
  { key: "apprentice", amountEUR: 1000, label: "Apprentice", note: "Deepening study" },
  { key: "lifetime", amountEUR: 1500, label: "Lifetime", note: "€5/mo digital Shala" }
];

/**
 * Computes a member's calm, non-hierarchical standing and Student Training access
 * from their Firestore users/{uid} document.
 */
export function getMemberStanding(profile = {}) {
  const data = profile || {};
  const totalEUR = Math.max(0, Number(data.equityLedgerEUR || 0));
  const isPillar = Boolean(data.isPillar);
  const paceVal = data.monthlyPaceEUR || 0;
  const numericPace = paceVal === "70_local" ? 70 : Number(paceVal || 0);
  const role = data.role || "member";
  const isAmbassador = Boolean(data.isAmbassador);

  let key = "practitioner";
  let label = "Practitioner";
  let markLabel = "";
  let nextMilestoneEUR = 500;

  if (isPillar || totalEUR >= 1500) {
    key = "lifetime";
    label = "Lifetime Member";
    markLabel = "Lifetime Member — tending the Shala hearth";
    nextMilestoneEUR = null;
  } else if (totalEUR >= 1000) {
    key = "apprentice";
    label = "Apprentice";
    markLabel = "Apprentice — €1,000+ lifetime support";
    nextMilestoneEUR = 1500;
  } else if (totalEUR >= 500) {
    key = "student";
    label = "Student";
    markLabel = "Student — €500+ lifetime support";
    nextMilestoneEUR = 1000;
  }

  const hasStudentTrainingAccess = Boolean(
    isPillar ||
      totalEUR >= 500 ||
      paceVal === "70_local" ||
      numericPace >= 50 ||
      role === "teacher" ||
      role === "ambassador" ||
      isAmbassador
  );

  let studentTrainingLabel = "At €50/mo or €500";
  if (role === "teacher" || role === "ambassador" || isAmbassador) {
    studentTrainingLabel = "Included";
  } else if (isPillar || totalEUR >= 1500) {
    studentTrainingLabel = "Included (Lifetime)";
  } else if (paceVal === "70_local" || numericPace >= 50) {
    studentTrainingLabel = "Included";
  } else if (totalEUR >= 500) {
    studentTrainingLabel = "Unlocked (€500+)";
  }

  return {
    key,
    label,
    markLabel,
    totalEUR,
    nextMilestoneEUR,
    hasStudentTrainingAccess,
    studentTrainingLabel
  };
}

const STANDING_MARK_PATHS = {
  student: [
    "M7.2 14V7.8",
    "M7.2 10.2C7.2 5.6 10.1 3 13 3.2C12.8 7.3 10.4 10.2 7.2 10.2Z",
    "M7.2 10.2L10.4 6.2"
  ],
  apprentice: [
    "M8 14V5.5",
    "M8 10.8C5.2 10.8 3.2 8.9 3 5.8C5.9 5.6 8 7.6 8 10.8Z",
    "M8 8.5C8 5.3 10.1 3.3 13 3.5C12.8 6.6 10.8 8.5 8 8.5Z"
  ],
  lifetime: [
    "M8 2.2C9.8 4.8 10.4 6.8 10.4 8.6C10.4 10.4 9.3 11.6 8 11.6C6.7 11.6 5.6 10.4 5.6 8.6C5.6 6.8 6.2 4.8 8 2.2Z",
    "M5.6 10.5C3.5 9.9 2.5 8.1 2.8 5.8C4.4 6.3 5.5 7.5 5.8 9.2",
    "M10.4 10.5C12.5 9.9 13.5 8.1 13.2 5.8C11.6 6.3 10.5 7.5 10.2 9.2",
    "M4.5 13.6H11.5"
  ]
};

const STANDING_MARK_TITLES = {
  student: "Student — €500+ lifetime support",
  apprentice: "Apprentice — €1,000+ lifetime support",
  lifetime: "Lifetime Member — tending the Shala hearth"
};

/**
 * Returns a subtle 15px hairline SVG mark element (or null for Practitioner)
 * ready to sit quietly beside a member's name on Profile, Shala Wall, or Chats.
 */
export function createStandingMarkElement(standingKey, options = {}) {
  const paths = STANDING_MARK_PATHS[standingKey];
  if (!paths) return null;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const size = Number(options.size || 15);
  const titleText = options.title || STANDING_MARK_TITLES[standingKey] || "";

  const wrapper = document.createElement("span");
  wrapper.className = `standing-mark standing-mark--${standingKey}`;
  if (titleText) {
    wrapper.title = titleText;
    wrapper.setAttribute("aria-label", titleText);
    wrapper.setAttribute("role", "img");
  } else {
    wrapper.setAttribute("aria-hidden", "true");
  }

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.35");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  paths.forEach((d) => {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  });

  wrapper.appendChild(svg);
  return wrapper;
}

export const BETA_OPEN_ACCESS = true;

const RETURN_TO_STORAGE_KEY = "lila_post_login_return_to";
const SESSION_SYNC_KEY_PREFIX = "lila_stripe_synced_";

/**
 * Validates that a returnTo target is a safe, same-origin relative path
 * (preventing open redirects and /profile/ redirect loops).
 */
export function sanitizeReturnToPath(rawPath) {
  const candidate = String(rawPath || "").trim();
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//") || candidate.startsWith("/\\")) {
    return "";
  }
  try {
    const parsed = new URL(candidate, window.location.origin);
    if (parsed.origin !== window.location.origin) return "";
    const normalizedPath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (/^\/profile(\/|$)/i.test(parsed.pathname)) return "";
    return normalizedPath;
  } catch {
    return "";
  }
}

export function rememberReturnToPath(rawPath) {
  const safe = sanitizeReturnToPath(rawPath);
  if (!safe) return "";
  try {
    window.sessionStorage.setItem(RETURN_TO_STORAGE_KEY, safe);
  } catch {
    // Ignore restricted storage
  }
  return safe;
}

export function getReturnToPath(search = window.location.search) {
  try {
    const params = new URLSearchParams(search || "");
    const fromQuery = sanitizeReturnToPath(params.get("returnTo"));
    if (fromQuery) return fromQuery;
  } catch {
    // Ignore malformed query string
  }
  try {
    return sanitizeReturnToPath(window.sessionStorage.getItem(RETURN_TO_STORAGE_KEY));
  } catch {
    return "";
  }
}

export function consumeReturnToPath(search = window.location.search) {
  const safe = getReturnToPath(search);
  try {
    window.sessionStorage.removeItem(RETURN_TO_STORAGE_KEY);
  } catch {
    // Ignore restricted storage
  }
  return safe;
}

/**
 * Single source of truth for feature access across Profile, Looper, Studio, Shala, and Student Training.
 */
export function getAccessFlags(profile = {}, options = {}) {
  const data = profile || {};
  const betaOpen =
    typeof options.betaOpenAccess === "boolean" ? options.betaOpenAccess : BETA_OPEN_ACCESS;
  const standing = getMemberStanding(data);
  const status = data.subscriptionStatus || (data.tier === "member" ? "active" : "free");
  const isPillar = Boolean(data.isPillar);
  const paceVal = data.monthlyPaceEUR || 0;
  const numericPace = paceVal === "70_local" ? 70 : Number(paceVal || 0);
  const equityEUR = standing.totalEUR;
  const remainingEUR = Math.max(0, 1500 - equityEUR);
  const isStaff =
    data.role === "teacher" || data.role === "ambassador" || Boolean(data.isAmbassador);
  const isPaidMember = status === "active" || status === "grandfathered" || isPillar || isStaff;

  return {
    status,
    isStaff,
    isPaidMember,
    hasDigitalShala: Boolean(betaOpen || isPaidMember),
    hasStudentTraining: standing.hasStudentTrainingAccess,
    hasOnlineMysore: Boolean(paceVal === "70_local" || numericPace >= 50 || isStaff),
    hasTallinnStudio: Boolean(
      paceVal === "70_local" || status === "grandfathered" || data.role === "teacher"
    ),
    hasLifetimeCap: Boolean(isPillar || remainingEUR <= 0),
    privateStreamsRemaining: Math.max(0, Number(data.privateStreamsRemaining || 0)),
    remainingTowardCapEUR: remainingEUR,
    standing
  };
}

const LOGIN_REDIRECT_GUARD_KEY = "lila_login_redirect_guard";

function canAutoRedirectTo(key, target, windowMs = 8000) {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.target === target && Date.now() - Number(parsed.at || 0) < windowMs) {
        return false;
      }
    }
    window.sessionStorage.setItem(key, JSON.stringify({ target, at: Date.now() }));
  } catch {
    // Ignore restricted storage
  }
  return true;
}

/**
 * Resolves once Firebase v13 IndexedDB auth persistence has finished hydrating.
 * Returns { user, profile, access, standing } if signed in, or null if signed out.
 */
export async function waitForShalaAuth() {
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const user = auth.currentUser;
  if (!user) return null;
  let profile = {};
  try {
    profile = (await ensureUserProfile(user)) || {};
  } catch (err) {
    console.error("Could not load Shala profile:", err);
  }
  const access = getAccessFlags(profile);
  return { user, profile, access, standing: access.standing };
}

/**
 * Shared drop-in login & live access guard for Looper, FV Studio, and The Shala.
 *
 * Accepts either:
 *   1) An options object:
 *      requireShalaLogin({
 *        onReady: ({ user, profile, access, standing }) => { ... },
 *        onUpdate: ({ user, profile, access, standing }) => { ... },
 *        onSignedOut: ({ loginUrl, redirectBlocked }) => { ... },
 *        redirect: true,
 *        syncStripe: true,
 *        profilePath: "/profile/"
 *      })
 *   2) A callback function directly:
 *      requireShalaLogin(({ user, profile, access, standing }) => { ... })
 *
 * Returns an unsubscribe() cleanup function.
 */
export function requireShalaLogin(optionsOrCallback) {
  const opts =
    typeof optionsOrCallback === "function"
      ? { onReady: optionsOrCallback, onUpdate: optionsOrCallback }
      : optionsOrCallback && typeof optionsOrCallback === "object"
      ? optionsOrCallback
      : {};

  const {
    profilePath = "/profile/",
    redirect = true,
    syncStripe = true,
    onReady,
    onUpdate,
    onSignedOut
  } = opts;

  let disposed = false;
  let unsubProfile = null;
  let unsubAuth = null;
  let readyFired = false;

  const start = async () => {
    if (typeof auth.authStateReady === "function") {
      try {
        await auth.authStateReady();
      } catch {
        // Continue to onAuthStateChanged fallback
      }
    }
    if (disposed) return;

    unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (disposed) return;

      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      if (!user) {
        readyFired = false;
        const currentTarget = sanitizeReturnToPath(
          `${window.location.pathname}${window.location.search}${window.location.hash}`
        );
        const loginUrl = currentTarget
          ? `${profilePath}?returnTo=${encodeURIComponent(currentTarget)}`
          : profilePath;

        const allowedToRedirect = redirect && canAutoRedirectTo(LOGIN_REDIRECT_GUARD_KEY, loginUrl);
        if (typeof onSignedOut === "function") {
          onSignedOut({ loginUrl, redirectBlocked: redirect && !allowedToRedirect });
        }
        if (allowedToRedirect) {
          window.location.replace(loginUrl);
        }
        return;
      }

      try {
        window.sessionStorage.removeItem(LOGIN_REDIRECT_GUARD_KEY);
      } catch {
        // Ignore restricted storage
      }

      let initialProfile = null;
      try {
        initialProfile = await ensureUserProfile(user);
      } catch (err) {
        console.error("Could not load Shala profile:", err);
        initialProfile = {};
      }
      if (disposed) return;

      const emit = (profileData) => {
        if (disposed) return;
        const safeProfile = profileData || initialProfile || {};
        const access = getAccessFlags(safeProfile);
        const payload = {
          user,
          profile: safeProfile,
          access,
          standing: access.standing,
          profileUrl: profilePath
        };
        if (!readyFired) {
          readyFired = true;
          if (typeof onReady === "function") onReady(payload);
        } else if (typeof onUpdate === "function") {
          onUpdate(payload);
        }
      };

      emit(initialProfile);

      unsubProfile = subscribeToUserProfile(
        user.uid,
        (liveProfile) => {
          if (liveProfile) emit(liveProfile);
        },
        (err) => {
          console.error("Live profile listener error:", err);
        }
      );

      if (syncStripe) {
        const syncKey = `${SESSION_SYNC_KEY_PREFIX}${user.uid}`;
        let alreadySynced = false;
        try {
          alreadySynced = window.sessionStorage.getItem(syncKey) === "1";
        } catch {
          alreadySynced = false;
        }
        if (!alreadySynced) {
          try {
            window.sessionStorage.setItem(syncKey, "1");
          } catch {
            // Ignore storage blocks
          }
          syncStripeOnLogin().catch(() => {
            // Silent background sync
          });
        }
      }
    });
  };

  start();

  return () => {
    disposed = true;
    if (unsubProfile) unsubProfile();
    if (unsubAuth) unsubAuth();
  };
}

// ============================================================================
// PRACTICE DIARY (#justdidit) — SHARED ACROSS /profile/, /shala/, /studio/, /looper/
// ============================================================================
// Future-proof Firestore document schema at:
//   users/{uid}/practice_diary/{YYYY-MM-DD}
//
//   {
//     date: "2026-11-30",             // Local YYYY-MM-DD string (matches document ID)
//     sources: ["manual"],            // arrayUnion: "manual" | "shala" | "shala_wall" | "shala_live" | "studio" | "looper" | "youtube_legacy"
//     note: "",                       // Optional 1-line reflection (max 400 chars)
//     metrics: {                      // Optional training diary details (all fields optional):
//       practiceTime: "07:15",        //   Local HH:MM 24h string
//       durationMin: 45,              //   Minutes practiced (e.g., 15, 30, 45, 60, 90)
//       method: "Fullvinyasa",        //   "Fullvinyasa" | "Halfvinyasa" | "Nullvinyasa" | "Mysore" | "Pranayama"
//       sleep: 4,                     //   1–5: How rested did you wake up?
//       stress: 2,                    //   1–5: Stress level (1 calm -> 5 high)
//       focus: 4,                     //   1–5: Focus / presence during practice
//       feelingAfter: 5               //   1–5: How do you feel after practice?
//     },
//     createdAt: serverTimestamp(),
//     updatedAt: serverTimestamp()
//   }
//
// User-level preference stored on users/{uid}:
//   weeklyPracticeGoal: 5             // Integer 3–7 (default 5), synced across devices
//   legacyJustDidItClaimed: false     // Set server-side by claimLegacyJustDidIt Cloud Function
//   legacyYoutubeHandle: ""           // Set server-side by claimLegacyJustDidIt Cloud Function

export const PRACTICE_SOURCES = [
  "manual",
  "shala",
  "shala_wall",
  "shala_live",
  "shala_replay",
  "shala_map",
  "studio",
  "looper",
  "youtube_legacy"
];

export const PRACTICE_METHODS = [
  "Fullvinyasa",
  "Halfvinyasa",
  "Nullvinyasa",
  "Mysore",
  "Pranayama"
];

export const PRACTICE_DURATIONS = [15, 30, 45, 60, 90];

const PRACTICE_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Formats a Date into a local YYYY-MM-DD string (never UTC-shifted).
 */
export function getLocalDateStr(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date into a local HH:MM 24-hour string.
 */
export function getLocalTimeStr(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function isValidLocalDateStr(dateStr) {
  if (typeof dateStr !== "string" || !PRACTICE_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function sanitizePracticeMetricsPatch(rawMetrics) {
  if (!rawMetrics || typeof rawMetrics !== "object" || Array.isArray(rawMetrics)) return null;
  const clean = {};
  for (const [rawKey, val] of Object.entries(rawMetrics)) {
    const key = String(rawKey || "").trim().slice(0, 40);
    if (!key || key.startsWith("__")) continue;
    if (val === null || val === "") {
      clean[key] = null; // Explicit removal when merging
    } else if (typeof val === "number" && Number.isFinite(val)) {
      clean[key] = val;
    } else if (typeof val === "boolean") {
      clean[key] = val;
    } else if (typeof val === "string") {
      const trimmed = val.trim().slice(0, 80);
      if (trimmed) clean[key] = trimmed;
      else clean[key] = null;
    }
  }
  return clean;
}

function mergeMetricsMap(existingMetrics, patch) {
  const merged =
    existingMetrics && typeof existingMetrics === "object" && !Array.isArray(existingMetrics)
      ? { ...existingMetrics }
      : {};
  if (!patch) return merged;
  for (const [key, val] of Object.entries(patch)) {
    if (val === null) {
      delete merged[key];
    } else {
      merged[key] = val;
    }
  }
  return merged;
}

function normalizePracticeEntry(docSnap) {
  const data = docSnap.data() || {};
  const date = isValidLocalDateStr(data.date) ? data.date : docSnap.id;
  const sources = Array.isArray(data.sources)
    ? Array.from(new Set(data.sources.filter((s) => typeof s === "string" && s.trim())))
    : [];
  return {
    date,
    sources,
    note: typeof data.note === "string" ? data.note : "",
    metrics:
      data.metrics && typeof data.metrics === "object" && !Array.isArray(data.metrics)
        ? data.metrics
        : {},
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null
  };
}

const SHALA_WEEKLY_LEADERBOARD_SESSION = "daymap_week_rolling";

/**
 * Mirrors ONLY the practice calendar date (YYYY-MM-DD) and public display identity
 * to The Shala's shared "Active This Week" leaderboard doc.
 * NEVER copies private diary notes, metrics, or personal goals.
 */
async function mirrorPracticeDayToShalaLeaderboard(targetUid, cleanDate, profileHint = null) {
  try {
    let profile = profileHint;
    if (!profile || typeof profile !== "object") {
      const userSnap = await getDoc(doc(db, "users", targetUid));
      profile = userSnap.exists() ? userSnap.data() || {} : {};
    }

    const anonymous = Boolean(profile.mapAnonymous);
    const fallbackName =
      auth.currentUser && auth.currentUser.uid === targetUid
        ? auth.currentUser.displayName || ""
        : "";
    const rawDisplayName = String(profile.username || fallbackName || "").trim();
    const displayName = anonymous ? "Practitioner" : rawDisplayName || "Practitioner";

    const payload = {
      uid: targetUid,
      displayName,
      anonymous,
      days: arrayUnion(cleanDate),
      lastPracticedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    if (anonymous) {
      payload.city = "";
      payload.country = "";
    } else {
      if (typeof profile.homeCity === "string" && profile.homeCity.trim()) {
        payload.city = profile.homeCity.trim().slice(0, 80);
      }
      if (typeof profile.homeCountry === "string" && profile.homeCountry.trim()) {
        payload.country = profile.homeCountry.trim().slice(0, 80);
      }
    }

    await setDoc(
      doc(db, "shala_sessions", SHALA_WEEKLY_LEADERBOARD_SESSION, "presence", targetUid),
      payload,
      { merge: true }
    );
  } catch (err) {
    console.warn("Shala weekly leaderboard mirror skipped:", err && err.message ? err.message : err);
  }
}

/**
 * Removes a calendar date from The Shala's weekly leaderboard when that entire
 * practice day is deleted from the member's diary.
 */
async function removePracticeDayFromShalaLeaderboard(targetUid, cleanDate) {
  try {
    await updateDoc(
      doc(db, "shala_sessions", SHALA_WEEKLY_LEADERBOARD_SESSION, "presence", targetUid),
      {
        days: arrayRemove(cleanDate),
        updatedAt: serverTimestamp()
      }
    );
  } catch (err) {
    // Silently ignore if the leaderboard presence doc does not exist yet
    if (!err || err.code !== "not-found") {
      console.warn(
        "Shala weekly leaderboard removal skipped:",
        err && err.message ? err.message : err
      );
    }
  }
}

/**
 * Logs (or merges into) a practice day at users/{uid}/practice_diary/{YYYY-MM-DD}.
 * Safe to call from /profile/, /shala/, /studio/, or /looper/:
 * - Uses arrayUnion(source) so multiple sources on the same day combine cleanly.
 * - Preserves existing notes, metrics, and createdAt when omitted.
 * - Pass null/"" for a specific metrics key to remove just that key without touching others.
 * - Mirrors only the YYYY-MM-DD date to shala_sessions/daymap_week_rolling/presence/{uid}.
 */
export async function logPracticeDay({
  dateStr = getLocalDateStr(),
  source = "manual",
  note,
  metrics,
  uid,
  profileHint,
  mirrorLeaderboard = true
} = {}) {
  const targetUid = uid || (auth.currentUser && auth.currentUser.uid);
  if (!targetUid) {
    throw new Error("Please sign in first.");
  }

  const cleanDate = String(dateStr || "").trim();
  if (!isValidLocalDateStr(cleanDate)) {
    throw new Error("Invalid practice date format (expected YYYY-MM-DD).");
  }

  const cleanSource = PRACTICE_SOURCES.includes(source) ? source : "manual";
  const dayRef = doc(db, "users", targetUid, "practice_diary", cleanDate);
  const existingSnap = await getDoc(dayRef);
  const existing = existingSnap.exists() ? existingSnap.data() || {} : null;

  const payload = {
    date: cleanDate,
    sources: arrayUnion(cleanSource),
    updatedAt: serverTimestamp()
  };

  const metricsPatch = sanitizePracticeMetricsPatch(metrics);

  if (!existing) {
    payload.createdAt = serverTimestamp();
    payload.note = typeof note === "string" ? note.trim().slice(0, 400) : "";
    payload.metrics = mergeMetricsMap({}, metricsPatch);
  } else {
    if (typeof note === "string") {
      payload.note = note.trim().slice(0, 400);
    }
    if (metricsPatch && Object.keys(metricsPatch).length > 0) {
      payload.metrics = mergeMetricsMap(existing.metrics, metricsPatch);
    }
  }

  await setDoc(dayRef, payload, { merge: true });

  if (mirrorLeaderboard) {
    await mirrorPracticeDayToShalaLeaderboard(targetUid, cleanDate, profileHint);
  }

  return { date: cleanDate, source: cleanSource };
}

/**
 * Removes ONLY the "manual" source from users/{uid}/practice_diary/{YYYY-MM-DD}.
 * Never deletes auto-logged sources ("shala", "shala_wall", "shala_live", "shala_replay", "shala_map", "studio", "looper", "youtube_legacy").
 * If "manual" was the sole source on that day, removes the empty day document cleanly
 * and also removes that date from shala_sessions/daymap_week_rolling/presence/{uid}.
 */
export async function unlogManualPracticeDay(dateStr, uid) {
  const targetUid = uid || (auth.currentUser && auth.currentUser.uid);
  if (!targetUid) {
    throw new Error("Please sign in first.");
  }

  const cleanDate = String(dateStr || "").trim();
  if (!isValidLocalDateStr(cleanDate)) {
    throw new Error("Invalid practice date format (expected YYYY-MM-DD).");
  }

  const dayRef = doc(db, "users", targetUid, "practice_diary", cleanDate);
  const snap = await getDoc(dayRef);
  if (!snap.exists()) {
    return { removed: false, deletedDoc: false, remainingSources: [] };
  }

  const data = snap.data() || {};
  const existingSources = Array.isArray(data.sources) ? data.sources : [];
  const remainingSources = existingSources.filter((s) => s !== "manual");

  if (remainingSources.length === 0) {
    await deleteDoc(dayRef);
    await removePracticeDayFromShalaLeaderboard(targetUid, cleanDate);
    return { removed: true, deletedDoc: true, remainingSources: [] };
  }

  await setDoc(
    dayRef,
    {
      sources: arrayRemove("manual"),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
  return { removed: true, deletedDoc: false, remainingSources };
}

/**
 * Fetches all logged practice diary entries for a user, sorted newest-first.
 */
export async function fetchPracticeDiary(uid) {
  const targetUid = uid || (auth.currentUser && auth.currentUser.uid);
  if (!targetUid) return [];

  const q = query(
    collection(db, "users", targetUid, "practice_diary"),
    orderBy("date", "desc")
  );
  const snap = await getDocs(q);
  const entries = [];
  snap.forEach((docSnap) => {
    const entry = normalizePracticeEntry(docSnap);
    if (isValidLocalDateStr(entry.date) && entry.sources.length > 0) {
      entries.push(entry);
    }
  });
  entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return entries;
}

/**
 * Real-time subscription to users/{uid}/practice_diary, sorted newest-first.
 */
export function subscribeToPracticeDiary(uid, onData, onError) {
  const targetUid = uid || (auth.currentUser && auth.currentUser.uid);
  if (!targetUid) return () => {};

  const q = query(
    collection(db, "users", targetUid, "practice_diary"),
    orderBy("date", "desc")
  );

  return onSnapshot(
    q,
    (snap) => {
      const entries = [];
      snap.forEach((docSnap) => {
        const entry = normalizePracticeEntry(docSnap);
        if (isValidLocalDateStr(entry.date) && entry.sources.length > 0) {
          entries.push(entry);
        }
      });
      entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      onData(entries);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/**
 * Persists the member's weekly practice target (3–7 days/week) on users/{uid}.
 */
export async function updateWeeklyPracticeGoal(uid, goal) {
  const targetUid = uid || (auth.currentUser && auth.currentUser.uid);
  if (!targetUid) {
    throw new Error("Please sign in first.");
  }

  const parsed = Math.round(Number(goal));
  if (!Number.isFinite(parsed) || parsed < 3 || parsed > 7) {
    throw new Error("Weekly practice target must be between 3 and 7 days.");
  }

  await setDoc(
    doc(db, "users", targetUid),
    { weeklyPracticeGoal: parsed },
    { merge: true }
  );
  return parsed;
}

/**
 * One-time import of historical YouTube #justdidit dates via authenticated Cloud Function.
 */
export async function claimLegacyJustDidIt(handle) {
  const cleanHandle = String(handle || "").trim();
  if (!cleanHandle) {
    throw new Error("Please enter your YouTube @handle.");
  }
  return callAuthenticatedFunction("claimLegacyJustDidIt", { handle: cleanHandle });
}

function addLocalDays(baseDate, offsetDays) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  d.setDate(d.getDate() + offsetDays);
  return d;
}

function avgNumber(values, decimals = 1) {
  if (!values.length) return null;
  const mean = values.reduce((sum, n) => sum + n, 0) / values.length;
  const factor = Math.pow(10, decimals);
  return Math.round(mean * factor) / factor;
}

/**
 * Pure client-side analytics for the Practice Diary UI:
 * Active Streak, 7-Day Velocity, This Month, Weekly Pace, Mon–Sun Rhythm Bar,
 * and optional 30-day personal patterns across logged training details.
 */
export function computePracticeStats(entries = [], weeklyGoalRaw = 5, todayDate = new Date()) {
  const weeklyGoal = Math.min(7, Math.max(3, Math.round(Number(weeklyGoalRaw) || 5)));
  const todayLocal = new Date(
    todayDate.getFullYear(),
    todayDate.getMonth(),
    todayDate.getDate()
  );
  const todayStr = getLocalDateStr(todayLocal);

  const byDate = new Map();
  (entries || []).forEach((entry) => {
    if (entry && isValidLocalDateStr(entry.date) && Array.isArray(entry.sources) && entry.sources.length > 0) {
      byDate.set(entry.date, entry);
    }
  });

  const todayEntry = byDate.get(todayStr) || null;
  const isTodayLogged = Boolean(todayEntry);

  // Active Streak: consecutive days up to today (or yesterday if not yet logged today)
  let activeStreak = 0;
  let cursorOffset = isTodayLogged ? 0 : -1;
  while (byDate.has(getLocalDateStr(addLocalDays(todayLocal, cursorOffset)))) {
    activeStreak += 1;
    cursorOffset -= 1;
  }

  // 7-Day Velocity: last 7 days vs. previous 7 days
  let last7Count = 0;
  let prev7Count = 0;
  for (let i = 0; i < 7; i += 1) {
    if (byDate.has(getLocalDateStr(addLocalDays(todayLocal, -i)))) last7Count += 1;
    if (byDate.has(getLocalDateStr(addLocalDays(todayLocal, -(i + 7))))) prev7Count += 1;
  }
  const velocityDelta = last7Count - prev7Count;

  // This Month
  const monthPrefix = todayStr.slice(0, 7);
  let thisMonthCount = 0;
  byDate.forEach((_val, dateKey) => {
    if (dateKey.startsWith(monthPrefix)) thisMonthCount += 1;
  });
  const thisMonthLabel = todayLocal.toLocaleDateString("en-GB", { month: "long" });

  // Current Week Rhythm Bar (Mon–Sun)
  const dayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const daysSinceMonday = (todayLocal.getDay() + 6) % 7;
  const monday = addLocalDays(todayLocal, -daysSinceMonday);

  const weekDays = [];
  let weekCount = 0;
  let remainingPossibleDays = 0;

  for (let i = 0; i < 7; i += 1) {
    const d = addLocalDays(monday, i);
    const dateStr = getLocalDateStr(d);
    const entry = byDate.get(dateStr) || null;
    const isToday = dateStr === todayStr;
    const isFuture = dateStr > todayStr;
    const isLogged = Boolean(entry);
    const sources = entry ? entry.sources : [];
    const hasManual = sources.includes("manual");
    const hasAuto = sources.some((s) => s !== "manual");

    if (isLogged) weekCount += 1;
    if (isFuture || (isToday && !isLogged)) remainingPossibleDays += 1;

    weekDays.push({
      dateStr,
      dayShort: dayLabels[i],
      dayNum: d.getDate(),
      isToday,
      isFuture,
      isLogged,
      hasManual,
      hasAuto,
      sources,
      entry
    });
  }

  let weekStatusLabel = "Keep Moving";
  if (weekCount >= weeklyGoal) {
    weekStatusLabel = "Target Met";
  } else if (weekCount + remainingPossibleDays >= weeklyGoal) {
    weekStatusLabel = "On Track";
  }

  // Quiet 30-day personal patterns (only from entries that have training details)
  const cutoff30 = getLocalDateStr(addLocalDays(todayLocal, -29));
  const durations = [];
  const sleeps = [];
  const stresses = [];
  const focuses = [];
  const feelingsAfter = [];
  const methodCounts = {};
  let detailedCount = 0;

  byDate.forEach((entry, dateKey) => {
    if (dateKey < cutoff30 || dateKey > todayStr) return;
    const m = entry.metrics && typeof entry.metrics === "object" ? entry.metrics : {};
    let hasDetail = false;
    if (typeof m.durationMin === "number" && m.durationMin > 0) {
      durations.push(m.durationMin);
      hasDetail = true;
    }
    if (typeof m.sleep === "number" && m.sleep >= 1 && m.sleep <= 5) {
      sleeps.push(m.sleep);
      hasDetail = true;
    }
    if (typeof m.stress === "number" && m.stress >= 1 && m.stress <= 5) {
      stresses.push(m.stress);
      hasDetail = true;
    }
    if (typeof m.focus === "number" && m.focus >= 1 && m.focus <= 5) {
      focuses.push(m.focus);
      hasDetail = true;
    }
    if (typeof m.feelingAfter === "number" && m.feelingAfter >= 1 && m.feelingAfter <= 5) {
      feelingsAfter.push(m.feelingAfter);
      hasDetail = true;
    }
    if (typeof m.method === "string" && m.method.trim()) {
      const key = m.method.trim();
      methodCounts[key] = (methodCounts[key] || 0) + 1;
      hasDetail = true;
    }
    if (typeof m.practiceTime === "string" && m.practiceTime.trim()) {
      hasDetail = true;
    }
    if (hasDetail) detailedCount += 1;
  });

  let topMethod = "";
  let topMethodCount = 0;
  for (const [methodName, count] of Object.entries(methodCounts)) {
    if (count > topMethodCount) {
      topMethod = methodName;
      topMethodCount = count;
    }
  }

  return {
    todayStr,
    todayEntry,
    isTodayLogged,
    activeStreak,
    last7Count,
    prev7Count,
    velocityDelta,
    thisMonthCount,
    thisMonthLabel,
    weekDays,
    weekCount,
    weeklyGoal,
    weekStatusLabel,
    totalDays: byDate.size,
    recentPatterns: {
      detailedCount,
      avgDurationMin: avgNumber(durations, 0),
      avgSleep: avgNumber(sleeps, 1),
      avgStress: avgNumber(stresses, 1),
      avgFocus: avgNumber(focuses, 1),
      avgFeelingAfter: avgNumber(feelingsAfter, 1),
      topMethod
    }
  };
}




