import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import { getStorage, ref, getDownloadURL } from 'firebase/storage';
import {
  type ShalaUserProfile,
  type LiveStatusDoc,
  type ShalaSession,
  type ChatMessage,
  type MatPresence,
  type ShalaWallPost,
  type WallComment,
  generateShortToken,
} from '../types/shala';

// Mirrors public/core/firebase-init.js for project: the-school-of-lila
const firebaseConfig = {
  apiKey: 'AIzaSyDV8vMiT0ObOg2MuIL9zRmeFO5N7L2SNf8',
  authDomain: 'the-school-of-lila.firebaseapp.com',
  projectId: 'the-school-of-lila',
  storageBucket: 'the-school-of-lila.firebasestorage.app',
  messagingSenderId: '650704390791',
  appId: '1:650704390791:web:de7c451c7b2103cb218622',
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Founder / Lead Teacher emails recognized automatically alongside Firestore role fields
const FOUNDER_TEACHER_EMAILS = new Set(['jockesalokorpi@gmail.com']);

// ============================================================================
// LOCAL CACHE / SEAMLESS FALLBACK (Zero placeholder seeds! Starts completely clean.)
// Used automatically if firestore.rules for shala_* collections aren't published yet.
// ============================================================================
const LS_KEYS = {
  sessions: 'shala_v2_sessions',
  liveStatus: 'shala_v2_status_live',
  wall: 'shala_v2_wall_posts',
  messagesPrefix: 'shala_v2_msgs_',
  presencePrefix: 'shala_v2_presence_',
};

let cloudSyncWarningFlag = false;
const syncModeListeners = new Set<(isLocalFallback: boolean) => void>();

export function onCloudSyncModeChange(cb: (isLocalFallback: boolean) => void) {
  syncModeListeners.add(cb);
  cb(cloudSyncWarningFlag);
  return () => syncModeListeners.delete(cb);
}

function markLocalFallback() {
  if (!cloudSyncWarningFlag) {
    cloudSyncWarningFlag = true;
    syncModeListeners.forEach((cb) => cb(true));
  }
}

function toMillis(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'number') return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
  return Date.now();
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('shala-local-sync', { detail: { key } }));
  } catch {
    // ignore storage quota errors
  }
}

function getLocalSessions(): ShalaSession[] {
  const existing = readLocal<ShalaSession[] | null>(LS_KEYS.sessions, null);
  return Array.isArray(existing) ? existing : [];
}

function getLocalWall(): ShalaWallPost[] {
  const existing = readLocal<ShalaWallPost[] | null>(LS_KEYS.wall, null);
  return Array.isArray(existing) ? existing : [];
}

// ============================================================================
// REAL FIREBASE GOOGLE AUTHENTICATION (Matches public/core/firebase-init.js)
// ============================================================================
export async function loginWithGoogle(): Promise<ShalaUserProfile | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return await fetchOrProvisionUserProfile(result.user);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
    if (code === 'auth/popup-blocked' && !isInIframe) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function completeRedirectLogin(): Promise<ShalaUserProfile | null> {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) {
      return await fetchOrProvisionUserProfile(result.user);
    }
  } catch {
    // ignore if no pending redirect
  }
  return null;
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export async function fetchOrProvisionUserProfile(user: User): Promise<ShalaUserProfile> {
  const emailLower = (user.email || '').toLowerCase();
  const isFounder = FOUNDER_TEACHER_EMAILS.has(emailLower);
  const userRef = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const initialDoc = {
        username: user.displayName || (user.email ? user.email.split('@')[0] : 'Practitioner'),
        email: user.email || '',
        photoURL: user.photoURL || '',
        tier: isFounder ? 'teacher' : 'free',
        role: isFounder ? ('teacher' as const) : ('member' as const),
        isAmbassador: isFounder,
        isPillar: isFounder,
        monthlyPaceEUR: isFounder ? (100 as const) : (15 as const),
        equityLedgerEUR: 0,
        createdAt: serverTimestamp(),
      };
      await setDoc(userRef, initialDoc);
      return {
        uid: user.uid,
        username: initialDoc.username,
        email: initialDoc.email,
        photoURL: initialDoc.photoURL,
        role: initialDoc.role,
        isAmbassador: initialDoc.isAmbassador,
        isPillar: initialDoc.isPillar,
        monthlyPaceEUR: initialDoc.monthlyPaceEUR,
        equityLedgerEUR: 0,
      };
    }

    const d = snap.data();
    const inferredRole = isFounder
      ? 'teacher'
      : d.role === 'teacher' || d.role === 'ambassador'
      ? d.role
      : d.isAmbassador
      ? 'ambassador'
      : 'member';

    return {
      uid: user.uid,
      username: d.username || user.displayName || (user.email ? user.email.split('@')[0] : 'Practitioner'),
      email: d.email || user.email || '',
      photoURL: d.photoURL || user.photoURL || '',
      role: inferredRole,
      isAmbassador: Boolean(isFounder || d.isAmbassador || inferredRole === 'ambassador'),
      isPillar: Boolean(isFounder || d.isPillar),
      monthlyPaceEUR:
        d.monthlyPaceEUR === '70_local'
          ? '70_local'
          : d.monthlyPaceEUR === 100
          ? 100
          : d.monthlyPaceEUR === 50
          ? 50
          : isFounder
          ? 100
          : 15,
      equityLedgerEUR: Number(d.equityLedgerEUR || 0),
      nodeRoomId: d.nodeRoomId || undefined,
    };
  } catch {
    return {
      uid: user.uid,
      username: user.displayName || (user.email ? user.email.split('@')[0] : 'Practitioner'),
      email: user.email || '',
      photoURL: user.photoURL || '',
      role: isFounder ? 'teacher' : 'member',
      isAmbassador: isFounder,
      isPillar: isFounder,
      monthlyPaceEUR: isFounder ? 100 : 15,
      equityLedgerEUR: 0,
    };
  }
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function getFirebaseIdToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

export async function resolveShalaMediaUrl(pathOrUrl?: string): Promise<string> {
  if (!pathOrUrl) return '';
  if (/^(https?:|blob:|data:|\/)/i.test(pathOrUrl)) return pathOrUrl;
  try {
    return await getDownloadURL(ref(storage, pathOrUrl));
  } catch {
    return '';
  }
}

// ============================================================================
// STATUS/LIVE (Single Doc powering Front-Page Live Indicator)
// ============================================================================
export function subscribeLiveStatus(cb: (status: LiveStatusDoc | null) => void): () => void {
  const emitLocal = () => {
    const local = readLocal<LiveStatusDoc | null>(LS_KEYS.liveStatus, null);
    cb(local);
  };

  const localListener = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (!detail || detail.key === LS_KEYS.liveStatus) emitLocal();
  };
  window.addEventListener('shala-local-sync', localListener);

  const unsub = onSnapshot(
    doc(db, 'status', 'live'),
    (snap) => {
      if (!snap.exists()) {
        emitLocal();
        return;
      }
      const d = snap.data();
      cb({
        isLive: Boolean(d.isLive),
        activeSessionId: d.activeSessionId || null,
        title: d.title || '',
        mode: d.mode || 'mysore',
        hostName: d.hostName || '',
        updatedAt: toMillis(d.updatedAt),
      });
    },
    () => {
      markLocalFallback();
      emitLocal();
    }
  );

  return () => {
    unsub();
    window.removeEventListener('shala-local-sync', localListener);
  };
}

export async function syncLiveStatusDoc(status: LiveStatusDoc): Promise<void> {
  writeLocal(LS_KEYS.liveStatus, status);
  try {
    await setDoc(doc(db, 'status', 'live'), {
      ...status,
      updatedAt: serverTimestamp(),
    });
  } catch {
    markLocalFallback();
  }
}

// ============================================================================
// SHALA SESSIONS CRUD (Live, Scheduled & Synced Restreams — Zero Seed Data)
// ============================================================================
export function subscribeSessions(cb: (sessions: ShalaSession[]) => void): () => void {
  const emitLocal = () => {
    const list = getLocalSessions().sort((a, b) => a.scheduledAt - b.scheduledAt);
    cb(list);
  };

  const localListener = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (!detail || detail.key === LS_KEYS.sessions) emitLocal();
  };
  window.addEventListener('shala-local-sync', localListener);

  const q = query(collection(db, 'shala_sessions'), orderBy('scheduledAt', 'asc'), limit(60));
  const unsub = onSnapshot(
    q,
    (snap) => {
      const items: ShalaSession[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        items.push({
          id: docSnap.id,
          title: d.title || 'Untitled Session',
          mode: d.mode || 'mysore',
          status: d.status || 'scheduled',
          hostUid: d.hostUid || '',
          hostName: d.hostName || 'Host',
          scheduledAt: toMillis(d.scheduledAt),
          startedAt: d.startedAt ? toMillis(d.startedAt) : undefined,
          endedAt: d.endedAt ? toMillis(d.endedAt) : undefined,
          durationMin: d.durationMin ? Number(d.durationMin) : undefined,
          videoUrl: d.videoUrl || '',
          keepArchive: d.keepArchive === '24h' || d.keepArchive === 'permanent' ? d.keepArchive : false,
          allowCompanionCams: d.allowCompanionCams !== false,
          guestToken: d.guestToken || generateShortToken(),
          maxParticipants: Number(d.maxParticipants || 15),
          youtubeEgress: Boolean(d.youtubeEgress),
          dailyFocus: d.dailyFocus || '',
          notes: d.notes || '',
        });
      });

      writeLocal(LS_KEYS.sessions, items);
      cb(items);
    },
    () => {
      markLocalFallback();
      emitLocal();
    }
  );

  return () => {
    unsub();
    window.removeEventListener('shala-local-sync', localListener);
  };
}

export async function createSession(
  input: Omit<ShalaSession, 'id' | 'guestToken'> & { guestToken?: string }
): Promise<ShalaSession> {
  const guestToken = input.guestToken || generateShortToken(8);
  const localId = `sess_${Date.now().toString(36)}_${generateShortToken(4)}`;
  const created: ShalaSession = {
    ...input,
    id: localId,
    guestToken,
  };

  try {
    const docRef = await addDoc(collection(db, 'shala_sessions'), {
      title: created.title,
      mode: created.mode,
      status: created.status,
      hostUid: created.hostUid,
      hostName: created.hostName,
      scheduledAt: Timestamp.fromMillis(created.scheduledAt),
      startedAt: created.startedAt ? Timestamp.fromMillis(created.startedAt) : null,
      durationMin: created.durationMin || 45,
      videoUrl: created.videoUrl || '',
      keepArchive: created.keepArchive,
      allowCompanionCams: created.allowCompanionCams,
      guestToken: created.guestToken,
      maxParticipants: created.maxParticipants,
      youtubeEgress: created.youtubeEgress,
      dailyFocus: created.dailyFocus || '',
      notes: created.notes || '',
      createdAt: serverTimestamp(),
    });
    created.id = docRef.id;
  } catch {
    markLocalFallback();
  }

  const current = getLocalSessions().filter((s) => s.id !== created.id);
  writeLocal(LS_KEYS.sessions, [...current, created]);

  if (created.status === 'live') {
    await syncLiveStatusDoc({
      isLive: true,
      activeSessionId: created.id,
      title: created.title,
      mode: created.mode,
      hostName: created.hostName,
      updatedAt: Date.now(),
    });
  }

  return created;
}

export async function updateSession(sessionId: string, patch: Partial<ShalaSession>): Promise<void> {
  const list = getLocalSessions();
  const updatedList = list.map((s) => (s.id === sessionId ? { ...s, ...patch } : s));
  writeLocal(LS_KEYS.sessions, updatedList);

  const firestorePatch: Record<string, unknown> = { ...patch };
  if (typeof patch.scheduledAt === 'number') {
    firestorePatch.scheduledAt = Timestamp.fromMillis(patch.scheduledAt);
  }
  if (typeof patch.startedAt === 'number') {
    firestorePatch.startedAt = Timestamp.fromMillis(patch.startedAt);
  }
  if (typeof patch.endedAt === 'number') {
    firestorePatch.endedAt = Timestamp.fromMillis(patch.endedAt);
  }
  delete firestorePatch.id;

  try {
    await updateDoc(doc(db, 'shala_sessions', sessionId), firestorePatch);
  } catch {
    markLocalFallback();
  }

  const target = updatedList.find((s) => s.id === sessionId);
  if (patch.status === 'live' && target) {
    await syncLiveStatusDoc({
      isLive: true,
      activeSessionId: target.id,
      title: target.title,
      mode: target.mode,
      hostName: target.hostName,
      updatedAt: Date.now(),
    });
  } else if (patch.status === 'ended') {
    const anyOtherLive = updatedList.find((s) => s.status === 'live' && s.id !== sessionId);
    if (anyOtherLive) {
      await syncLiveStatusDoc({
        isLive: true,
        activeSessionId: anyOtherLive.id,
        title: anyOtherLive.title,
        mode: anyOtherLive.mode,
        hostName: anyOtherLive.hostName,
        updatedAt: Date.now(),
      });
    } else {
      await syncLiveStatusDoc({
        isLive: false,
        activeSessionId: null,
        title: '',
        mode: 'mysore',
        hostName: '',
        updatedAt: Date.now(),
      });
    }
  }
}

export async function deleteSession(sessionId: string): Promise<void> {
  const list = getLocalSessions().filter((s) => s.id !== sessionId);
  writeLocal(LS_KEYS.sessions, list);
  try {
    await deleteDoc(doc(db, 'shala_sessions', sessionId));
  } catch {
    markLocalFallback();
  }
}

// ============================================================================
// PERSISTENT LIVE CHAT (shala_sessions/{sessionId}/messages)
// ============================================================================
export function subscribeSessionMessages(
  sessionId: string,
  cb: (messages: ChatMessage[]) => void
): () => void {
  const lsKey = `${LS_KEYS.messagesPrefix}${sessionId}`;

  const emitLocal = () => {
    const list = readLocal<ChatMessage[]>(lsKey, []);
    cb(list.sort((a, b) => a.createdAt - b.createdAt));
  };

  const localListener = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (!detail || detail.key === lsKey) emitLocal();
  };
  window.addEventListener('shala-local-sync', localListener);

  const q = query(
    collection(db, 'shala_sessions', sessionId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(150)
  );
  const unsub = onSnapshot(
    q,
    (snap) => {
      const msgs: ChatMessage[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        msgs.push({
          id: docSnap.id,
          uid: d.uid || 'guest',
          displayName: d.displayName || 'Practitioner',
          text: d.text || '',
          createdAt: toMillis(d.createdAt),
          isHost: Boolean(d.isHost),
        });
      });
      writeLocal(lsKey, msgs);
      cb(msgs);
    },
    () => {
      markLocalFallback();
      emitLocal();
    }
  );

  return () => {
    unsub();
    window.removeEventListener('shala-local-sync', localListener);
  };
}

export async function sendSessionMessage(
  sessionId: string,
  msg: Omit<ChatMessage, 'id' | 'createdAt'>
): Promise<void> {
  const lsKey = `${LS_KEYS.messagesPrefix}${sessionId}`;
  const localMsg: ChatMessage = {
    ...msg,
    id: `msg_${Date.now().toString(36)}_${generateShortToken(4)}`,
    createdAt: Date.now(),
  };

  const existing = readLocal<ChatMessage[]>(lsKey, []);
  writeLocal(lsKey, [...existing, localMsg]);

  try {
    await addDoc(collection(db, 'shala_sessions', sessionId, 'messages'), {
      uid: msg.uid,
      displayName: msg.displayName,
      text: msg.text,
      isHost: Boolean(msg.isHost),
      ...(msg.guestToken ? { guestToken: msg.guestToken } : {}),
      createdAt: serverTimestamp(),
    });
  } catch {
    markLocalFallback();
  }
}

// ============================================================================
// "ON THE MAT" PRESENCE (shala_sessions/{sessionId}/presence)
// ============================================================================
export function subscribeSessionPresence(
  sessionId: string,
  cb: (list: MatPresence[]) => void
): () => void {
  const lsKey = `${LS_KEYS.presencePrefix}${sessionId}`;

  const emitLocal = () => {
    const list = readLocal<MatPresence[]>(lsKey, []);
    cb(list.sort((a, b) => a.joinedAt - b.joinedAt));
  };

  const localListener = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (!detail || detail.key === lsKey) emitLocal();
  };
  window.addEventListener('shala-local-sync', localListener);

  const unsub = onSnapshot(
    collection(db, 'shala_sessions', sessionId, 'presence'),
    (snap) => {
      const items: MatPresence[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        items.push({
          id: docSnap.id,
          uid: d.uid || docSnap.id,
          displayName: d.displayName || 'Practitioner',
          isGuest: Boolean(d.isGuest),
          isHost: Boolean(d.isHost),
          camOn: Boolean(d.camOn),
          joinedAt: toMillis(d.joinedAt),
        });
      });
      writeLocal(lsKey, items);
      cb(items.sort((a, b) => a.joinedAt - b.joinedAt));
    },
    () => {
      markLocalFallback();
      emitLocal();
    }
  );

  return () => {
    unsub();
    window.removeEventListener('shala-local-sync', localListener);
  };
}

export async function setMatPresence(
  sessionId: string,
  entry: Omit<MatPresence, 'joinedAt'>
): Promise<void> {
  const lsKey = `${LS_KEYS.presencePrefix}${sessionId}`;
  const existing = readLocal<MatPresence[]>(lsKey, []).filter((p) => p.id !== entry.id);
  writeLocal(lsKey, [...existing, { ...entry, joinedAt: Date.now() }]);

  try {
    await setDoc(doc(db, 'shala_sessions', sessionId, 'presence', entry.id), {
      uid: entry.uid,
      displayName: entry.displayName,
      isGuest: Boolean(entry.isGuest),
      isHost: Boolean(entry.isHost),
      camOn: Boolean(entry.camOn),
      ...(entry.guestToken ? { guestToken: entry.guestToken } : {}),
      joinedAt: serverTimestamp(),
    });
  } catch {
    markLocalFallback();
  }
}

export async function removeMatPresence(sessionId: string, presenceId: string): Promise<void> {
  const lsKey = `${LS_KEYS.presencePrefix}${sessionId}`;
  const existing = readLocal<MatPresence[]>(lsKey, []).filter((p) => p.id !== presenceId);
  writeLocal(lsKey, existing);

  try {
    await deleteDoc(doc(db, 'shala_sessions', sessionId, 'presence', presenceId));
  } catch {
    markLocalFallback();
  }
}

// ============================================================================
// THE SHALA WALL (shala_wall/{postId} — Zero Seed Data)
// ============================================================================
export function subscribeWallPosts(cb: (posts: ShalaWallPost[]) => void): () => void {
  const emitLocal = () => {
    const list = getLocalWall().sort((a, b) => b.createdAt - a.createdAt);
    cb(list);
  };

  const localListener = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (!detail || detail.key === LS_KEYS.wall) emitLocal();
  };
  window.addEventListener('shala-local-sync', localListener);

  const q = query(collection(db, 'shala_wall'), orderBy('createdAt', 'desc'), limit(80));
  const unsub = onSnapshot(
    q,
    (snap) => {
      const items: ShalaWallPost[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        items.push({
          id: docSnap.id,
          uid: d.uid || '',
          authorName: d.authorName || 'Member',
          tag: d.tag || 'general',
          text: d.text || '',
          linkedSessionId: d.linkedSessionId || undefined,
          linkedSessionTitle: d.linkedSessionTitle || undefined,
          linkedSessionTime: d.linkedSessionTime ? toMillis(d.linkedSessionTime) : undefined,
          linkedSessionMode: d.linkedSessionMode || undefined,
          createdAt: toMillis(d.createdAt),
          acknowledgements: Array.isArray(d.acknowledgements) ? d.acknowledgements : [],
          comments: Array.isArray(d.comments)
            ? d.comments.map((c: WallComment) => ({
                ...c,
                createdAt: toMillis(c.createdAt),
              }))
            : [],
        });
      });
      writeLocal(LS_KEYS.wall, items);
      cb(items);
    },
    () => {
      markLocalFallback();
      emitLocal();
    }
  );

  return () => {
    unsub();
    window.removeEventListener('shala-local-sync', localListener);
  };
}

export async function createWallPost(
  post: Omit<ShalaWallPost, 'id' | 'createdAt' | 'acknowledgements' | 'comments'>
): Promise<ShalaWallPost> {
  const localPost: ShalaWallPost = {
    ...post,
    id: `post_${Date.now().toString(36)}_${generateShortToken(4)}`,
    createdAt: Date.now(),
    acknowledgements: [],
    comments: [],
  };

  try {
    const docRef = await addDoc(collection(db, 'shala_wall'), {
      uid: post.uid,
      authorName: post.authorName,
      tag: post.tag,
      text: post.text,
      linkedSessionId: post.linkedSessionId || null,
      linkedSessionTitle: post.linkedSessionTitle || null,
      linkedSessionTime: post.linkedSessionTime ? Timestamp.fromMillis(post.linkedSessionTime) : null,
      linkedSessionMode: post.linkedSessionMode || null,
      acknowledgements: [],
      comments: [],
      createdAt: serverTimestamp(),
    });
    localPost.id = docRef.id;
  } catch {
    markLocalFallback();
  }

  const existing = getLocalWall().filter((p) => p.id !== localPost.id);
  writeLocal(LS_KEYS.wall, [localPost, ...existing]);
  return localPost;
}

export async function toggleWallAcknowledgement(
  postId: string,
  uid: string,
  currentlyAcked: boolean
): Promise<void> {
  const list = getLocalWall().map((p) => {
    if (p.id !== postId) return p;
    const set = new Set(p.acknowledgements);
    if (currentlyAcked) set.delete(uid);
    else set.add(uid);
    return { ...p, acknowledgements: Array.from(set) };
  });
  writeLocal(LS_KEYS.wall, list);

  try {
    await updateDoc(doc(db, 'shala_wall', postId), {
      acknowledgements: currentlyAcked ? arrayRemove(uid) : arrayUnion(uid),
    });
  } catch {
    markLocalFallback();
  }
}

export async function addWallComment(
  postId: string,
  comment: Omit<WallComment, 'id' | 'createdAt'>
): Promise<void> {
  const newComment: WallComment = {
    ...comment,
    id: `c_${Date.now().toString(36)}_${generateShortToken(3)}`,
    createdAt: Date.now(),
  };

  const list = getLocalWall().map((p) =>
    p.id === postId ? { ...p, comments: [...p.comments, newComment] } : p
  );
  writeLocal(LS_KEYS.wall, list);

  try {
    await updateDoc(doc(db, 'shala_wall', postId), {
      comments: arrayUnion(newComment),
    });
  } catch {
    markLocalFallback();
  }
}

export async function deleteWallPost(postId: string): Promise<void> {
  const list = getLocalWall().filter((p) => p.id !== postId);
  writeLocal(LS_KEYS.wall, list);
  try {
    await deleteDoc(doc(db, 'shala_wall', postId));
  } catch {
    markLocalFallback();
  }
}
