/**
 * Firebase Cloud Functions (v2): Practice Diary (#justdidit) Legacy YouTube Import
 * Deploy to Firebase project: the-school-of-lila (region: europe-west1)
 *
 * Endpoint:
 *   POST https://europe-west1-the-school-of-lila.cloudfunctions.net/claimLegacyJustDidIt
 *   Headers: Authorization: Bearer <Firebase ID Token>
 *   Body: { "handle": "@juliettebutler8799" }
 *
 * Deploy alongside existing functions (quote comma-separated flags in PowerShell):
 *   firebase deploy --only functions:claimLegacyJustDidIt
 */

const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const { FieldValue } = admin.firestore;

const REGION = 'europe-west1';
const BATCH_CHUNK_SIZE = 400;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const HANDLE_REGEX = /^@[a-zA-Z0-9._-]{1,63}$/;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://theschooloflila.com',
  'https://www.theschooloflila.com',
  'https://the-school-of-lila.web.app',
  'https://the-school-of-lila.firebaseapp.com',
  'https://ais-dev-hvndc6hriginav5yzbjyih-2414582319.europe-west2.run.app',
  'https://ais-pre-hvndc6hriginav5yzbjyih-2414582319.europe-west2.run.app',
  'https://ais-dev-hfcv5qp7iavacoxmcbrtzb-2414582319.europe-west2.run.app',
  'https://ais-pre-hfcv5qp7iavacoxmcbrtzb-2414582319.europe-west2.run.app',
  'http://localhost:3000',
  'http://localhost:5173',
];

function getAllowedOrigins() {
  const extra = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra])];
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  const allowed = getAllowedOrigins();
  if (origin && allowed.includes(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
  }
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Access-Control-Max-Age', '3600');

  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return true;
  }
  return false;
}

async function verifyBearerToken(req) {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) {
    const err = new Error('Missing Authorization Bearer token.');
    err.status = 401;
    throw err;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    const err = new Error('Empty Firebase ID token.');
    err.status = 401;
    throw err;
  }
  try {
    return await admin.auth().verifyIdToken(idToken);
  } catch {
    const err = new Error('Invalid or expired sign-in session. Please sign in again.');
    err.status = 401;
    throw err;
  }
}

function normalizeHandle(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const prefixed = trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
  if (!HANDLE_REGEX.test(prefixed)) return '';
  return prefixed;
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Finds a legacy_justdidit document by displayName.
 * 1) Fast path: exact match query on displayName (and lowercase variant).
 * 2) Fallback: case-insensitive scan across the small legacy_justdidit collection.
 */
async function findLegacyDocByHandle(normalizedHandle) {
  const targetLower = normalizedHandle.toLowerCase();
  const colRef = db.collection('legacy_justdidit');

  const exactSnap = await colRef
    .where('displayName', '==', normalizedHandle)
    .limit(1)
    .get();
  if (!exactSnap.empty) {
    return exactSnap.docs[0];
  }

  if (targetLower !== normalizedHandle) {
    const lowerSnap = await colRef
      .where('displayName', '==', targetLower)
      .limit(1)
      .get();
    if (!lowerSnap.empty) {
      return lowerSnap.docs[0];
    }
  }

  // Case-insensitive fallback scan (collection is small, well under a few hundred docs)
  const allSnap = await colRef.get();
  for (const docSnap of allSnap.docs) {
    const data = docSnap.data() || {};
    const rawName = String(data.displayName || '').trim();
    if (!rawName) continue;
    const candidate = rawName.startsWith('@') ? rawName.toLowerCase() : `@${rawName.toLowerCase()}`;
    if (candidate === targetLower) {
      return docSnap;
    }
  }

  return null;
}

/**
 * POST /claimLegacyJustDidIt
 * Authenticates the caller, atomically reserves their legacy YouTube #justdidit
 * record, and merges all historical practice dates into users/{uid}/practice_diary/{YYYY-MM-DD}
 * without overwriting any existing notes, metrics, or sources.
 */
exports.claimLegacyJustDidIt = onRequest(
  {
    region: REGION,
    memory: '256MiB',
    timeoutSeconds: 60,
  },
  async (req, res) => {
    if (applyCors(req, res)) return;

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    try {
      const decoded = await verifyBearerToken(req);
      const uid = decoded.uid;

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const normalizedHandle = normalizeHandle(body.handle);
      if (!normalizedHandle) {
        res.status(400).json({
          error: 'Please enter a valid YouTube @handle (letters, numbers, dots, hyphens, or underscores).',
        });
        return;
      }

      const matchedDoc = await findLegacyDocByHandle(normalizedHandle);
      if (!matchedDoc) {
        res.status(404).json({
          error: `No #justdidit YouTube history found for ${normalizedHandle}. Double-check your YouTube @handle and try again.`,
        });
        return;
      }

      // Atomically verify & claim the legacy record to prevent concurrent claims
      const legacyRef = matchedDoc.ref;
      const userRef = db.collection('users').doc(uid);

      const claimOutcome = await db.runTransaction(async (tx) => {
        const [freshLegacySnap, userSnap] = await Promise.all([
          tx.get(legacyRef),
          tx.get(userRef),
        ]);

        if (!freshLegacySnap.exists) {
          const err = new Error('Legacy record no longer exists.');
          err.status = 404;
          throw err;
        }

        const legacyData = freshLegacySnap.data() || {};
        const existingClaimer = String(legacyData.claimedBy || '').trim();

        if (existingClaimer && existingClaimer !== uid) {
          const err = new Error(
            'This YouTube #justdidit history has already been claimed by another account.'
          );
          err.status = 409;
          throw err;
        }

        const userData = userSnap.exists ? userSnap.data() || {} : {};
        if (
          userData.legacyJustDidItClaimed === true &&
          existingClaimer !== uid
        ) {
          const err = new Error(
            'A YouTube #justdidit history has already been imported into this profile.'
          );
          err.status = 409;
          throw err;
        }

        const matchedDisplayName =
          String(legacyData.displayName || normalizedHandle).trim() || normalizedHandle;
        const rawPractices = Array.isArray(legacyData.practices)
          ? legacyData.practices
          : [];

        const uniqueValidDates = Array.from(
          new Set(
            rawPractices
              .map((d) => String(d || '').trim())
              .filter(isValidDateString)
          )
        ).sort();

        if (!existingClaimer) {
          tx.update(legacyRef, {
            claimedBy: uid,
            claimedAt: FieldValue.serverTimestamp(),
          });
        }

        return {
          alreadyClaimedBySelf: existingClaimer === uid,
          matchedDisplayName,
          validDates: uniqueValidDates,
        };
      });

      // Merge all historical dates into users/{uid}/practice_diary/{YYYY-MM-DD} in chunks of 400
      const diaryColRef = userRef.collection('practice_diary');
      const dates = claimOutcome.validDates;

      for (let i = 0; i < dates.length; i += BATCH_CHUNK_SIZE) {
        const chunk = dates.slice(i, i + BATCH_CHUNK_SIZE);
        const batch = db.batch();
        for (const dateStr of chunk) {
          const dayRef = diaryColRef.doc(dateStr);
          batch.set(
            dayRef,
            {
              date: dateStr,
              sources: FieldValue.arrayUnion('youtube_legacy'),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }
        await batch.commit();
      }

      // Record claim completion on users/{uid}
      await userRef.set(
        {
          legacyJustDidItClaimed: true,
          legacyYoutubeHandle: claimOutcome.matchedDisplayName,
          legacyJustDidItImportedCount: dates.length,
        },
        { merge: true }
      );

      res.status(200).json({
        importedCount: dates.length,
        handle: claimOutcome.matchedDisplayName,
        alreadyClaimedBySelf: claimOutcome.alreadyClaimedBySelf,
      });
    } catch (err) {
      const status = err && err.status ? err.status : 500;
      if (status >= 500) {
        console.error('claimLegacyJustDidIt error:', err);
      }
      res.status(status).json({
        error:
          status >= 500
            ? 'Could not import your YouTube history right now. Please try again.'
            : err.message,
      });
    }
  }
);
