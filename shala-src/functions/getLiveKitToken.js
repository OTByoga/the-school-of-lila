/**
 * Firebase Cloud Function (v2): getLiveKitToken
 * Deploy to Firebase project: the-school-of-lila
 *
 * Set secrets once via Firebase CLI:
 *   firebase functions:secrets:set LIVEKIT_API_KEY
 *   firebase functions:secrets:set LIVEKIT_API_SECRET
 *   firebase functions:secrets:set LIVEKIT_WS_URL
 *
 * Deploy:
 *   firebase deploy --only functions:getLiveKitToken
 */

const crypto = require('crypto');
const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { AccessToken, TrackSource } = require('livekit-server-sdk');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const ADMIN_EMAILS = new Set(['jockesalokorpi@gmail.com']);

const DEFAULT_ALLOWED_ORIGINS = [
  'https://the-school-of-lila.web.app',
  'https://the-school-of-lila.firebaseapp.com',
  'https://ais-dev-hvndc6hriginav5yzbjyih-2414582319.europe-west2.run.app',
  'https://ais-pre-hvndc6hriginav5yzbjyih-2414582319.europe-west2.run.app',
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

function isAdminToken(decoded) {
  if (!decoded || !decoded.email || decoded.email_verified !== true) return false;
  return ADMIN_EMAILS.has(String(decoded.email).trim().toLowerCase());
}

function isCompanionEligible(userDoc, decoded) {
  if (isAdminToken(decoded)) return true;
  if (!userDoc) return false;
  if (userDoc.monthlyPaceEUR === '70_local') return true;
  return Number(userDoc.monthlyPaceEUR || 0) >= 50;
}

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

exports.getLiveKitToken = onRequest(
  {
    region: 'europe-west1',
    cors: getAllowedOrigins(),
    secrets: ['LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET', 'LIVEKIT_WS_URL'],
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    try {
      const { sessionId, guestToken, guestName } = req.body || {};
      if (
        !sessionId ||
        typeof sessionId !== 'string' ||
        !/^[a-zA-Z0-9_-]{3,128}$/.test(sessionId)
      ) {
        res.status(400).json({ error: 'Valid sessionId is required' });
        return;
      }

      const apiKey = String(process.env.LIVEKIT_API_KEY || '').trim();
      const apiSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();
      const wsUrl = String(process.env.LIVEKIT_WS_URL || '').trim();

      if (!apiKey || !apiSecret || !wsUrl) {
        console.error('[getLiveKitToken] Missing LiveKit secrets configuration');
        res.status(503).json({ error: 'LiveKit server secrets are not configured yet' });
        return;
      }

      const sessionSnap = await db.collection('shala_sessions').doc(sessionId).get();
      if (!sessionSnap.exists) {
        res.status(404).json({ error: 'Session not found in Firestore (ensure Firestore rules are published)' });
        return;
      }
      const session = sessionSnap.data();

      // 1. Authenticate either via verified Firebase ID Token OR timing-safe Session Guest Token
      let uid = null;
      let displayName = 'Practitioner';
      let userProfile = null;
      let decodedToken = null;
      let isGuest = false;

      const authHeader = String(req.headers.authorization || '');
      if (authHeader.startsWith('Bearer ')) {
        const idToken = authHeader.slice(7).trim();
        decodedToken = await admin.auth().verifyIdToken(idToken);
        uid = decodedToken.uid;
        const userSnap = await db.collection('users').doc(uid).get();
        userProfile = userSnap.exists ? userSnap.data() : null;
        displayName =
          (userProfile && userProfile.username) ||
          decodedToken.name ||
          (decodedToken.email ? decodedToken.email.split('@')[0] : 'Member');
      } else if (
        typeof guestToken === 'string' &&
        session.guestToken &&
        timingSafeMatch(guestToken, session.guestToken)
      ) {
        isGuest = true;
        uid = `guest_${crypto.randomBytes(6).toString('hex')}`;
        displayName = String(guestName || 'Guest').trim().slice(0, 40) || 'Guest';
      } else {
        res.status(401).json({ error: 'Valid member login or guest pass token required' });
        return;
      }

      // 2. Compute strict LiveKit JWT grants per Room Mode (Admin-locked hosting for now)
      const isSessionHost = !isGuest && isAdminToken(decodedToken);
      let canPublish = false;
      let canPublishSources = undefined;
      let roleLabel = 'viewer';

      if (isSessionHost) {
        canPublish = true;
        roleLabel = 'host';
      } else if (session.mode === 'mysore') {
        canPublish = true;
        roleLabel = 'mysore_participant';
      } else if (session.mode === 'popup') {
        canPublish = true;
        roleLabel = 'popup_participant';
      } else if (session.mode === 'restream') {
        if (session.allowCompanionCams && !isGuest && isCompanionEligible(userProfile, decodedToken)) {
          canPublish = true;
          canPublishSources = [TrackSource.CAMERA];
          roleLabel = 'companion_cam';
        } else {
          canPublish = false;
          roleLabel = 'restream_viewer';
        }
      } else {
        // Broadcast mode: viewers watch & listen cleanly; invited guests can join via Guest Link
        canPublish = false;
        roleLabel = isGuest ? 'guest' : 'viewer';
      }

      const at = new AccessToken(apiKey, apiSecret, {
        identity: uid,
        name: displayName,
        metadata: JSON.stringify({ role: roleLabel, isGuest }),
        ttl: '4h',
      });

      const grant = {
        roomJoin: true,
        room: `shala_${sessionId}`,
        canSubscribe: true,
        canPublish,
        canPublishData: true,
      };
      if (canPublishSources) {
        grant.canPublishSources = canPublishSources;
      }

      at.addGrant(grant);
      const token = await at.toJwt();

      res.status(200).json({
        token,
        wsUrl,
        roomName: `shala_${sessionId}`,
        grants: {
          canPublish,
          canPublishSources: canPublishSources
            ? ['camera']
            : canPublish
            ? ['camera', 'microphone', 'screen_share', 'screen_share_audio']
            : [],
          canSubscribe: true,
          roleLabel,
        },
      });
    } catch (err) {
      console.error('[getLiveKitToken] error:', err);
      res.status(500).json({ error: 'Unable to mint LiveKit token' });
    }
  }
);
