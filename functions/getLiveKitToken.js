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
const { AccessToken, RoomServiceClient, TrackSource } = require('livekit-server-sdk');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const ADMIN_EMAILS = new Set(['jockesalokorpi@gmail.com']);

const BETA_OPEN_ACCESS = true;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://the-school-of-lila.web.app',
  'https://the-school-of-lila.firebaseapp.com',
  'https://theschooloflila.com',
  'https://www.theschooloflila.com',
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

// ============================================================================
// CENTRALIZED ACCESS & COST-CONTROL POLICY (Mirrors src/types/shala.ts)
// Tiers: 'everyone' | 'members' | 'pace_50_or_70' | 'pillars' | 'admin'
// ============================================================================
const SHALA_ACCESS_POLICY = {
  // Broadcast mode: who can publish a video-only camera into the side dock.
  broadcastViewerCam: 'everyone',

  // Live Online Mysore room: requires €50/mo pace, '70_local' (Tallinn Studio), or staff.
  // NOTE: Reaching the €1,500 lifetime digital cap (isPillar) lowers digital Shala & Student Training to €5/mo,
  // while Live Online & Tallinn Studio Mysore remain separate (isPillar alone does NOT grant Live Mysore).
  mysoreRoomEntry: 'pace_50_or_70',

  // Allow signed-in users arriving via a Host Invite Link (?session=...&invite=...) to bypass payment/tier gates
  allowInviteLinkPaymentBypass: true,

  // Restream mode: who can publish a Silent Companion Camera
  restreamCompanionCam: 'everyone',
};

function isAdminToken(decoded) {
  if (!decoded || !decoded.email) return false;
  return ADMIN_EMAILS.has(String(decoded.email).trim().toLowerCase());
}

function isStaffUser(userDoc, decoded) {
  if (isAdminToken(decoded)) return true;
  if (!userDoc) return false;
  return Boolean(
    userDoc.role === 'teacher' ||
      userDoc.role === 'ambassador' ||
      userDoc.isAmbassador === true
  );
}

function canAccessDigitalShala(userDoc, decoded) {
  if (BETA_OPEN_ACCESS) return true;
  if (isStaffUser(userDoc, decoded)) return true;
  if (!userDoc) return false;
  return Boolean(
    ['active', 'grandfathered'].includes(userDoc.subscriptionStatus || '') ||
      userDoc.isPillar === true
  );
}

function canAccessLiveMysore(userDoc, decoded) {
  if (isStaffUser(userDoc, decoded)) return true;
  if (!userDoc) return false;
  if (userDoc.mysoreAccess === true) return true;
  if (userDoc.monthlyPaceEUR === '70_local') return true;
  return Number(userDoc.monthlyPaceEUR || 0) >= 50;
}

function meetsAccessTier(tier, userDoc, decoded) {
  if (!decoded) return false;
  if (isAdminToken(decoded)) return true;
  switch (tier) {
    case 'everyone':
    case 'members':
      return canAccessDigitalShala(userDoc, decoded);
    case 'pace_50_or_70':
      // Live Mysore requires €50/mo pace, '70_local', or staff — NOT isPillar alone.
      return canAccessLiveMysore(userDoc, decoded);
    case 'pillars':
      return Boolean(isStaffUser(userDoc, decoded) || (userDoc && userDoc.isPillar === true));
    case 'admin':
    default:
      return false;
  }
}

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function toLiveKitHttpUrl(wsUrl) {
  return String(wsUrl || '')
    .trim()
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://');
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
      const {
        action,
        sessionId,
        roomName,
        mode,
        roomType,
        type,
        privateStream,
        isPrivateStream,
        targetIdentity,
        inviteToken,
        guestToken,
        studioDock,
        hostCompanion,
        deviceTag,
      } = req.body || {};

      const isPrivateStreamReq = Boolean(
        privateStream === true ||
          isPrivateStream === true ||
          mode === 'private_stream' ||
          roomType === 'private_stream' ||
          type === 'private_stream'
      );

      if (!isPrivateStreamReq) {
        if (
          !sessionId ||
          typeof sessionId !== 'string' ||
          !/^[a-zA-Z0-9_-]{3,128}$/.test(sessionId)
        ) {
          res.status(400).json({ error: 'Valid sessionId is required' });
          return;
        }
      }

      const apiKey = String(process.env.LIVEKIT_API_KEY || '').trim();
      const apiSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();
      const wsUrl = String(process.env.LIVEKIT_WS_URL || '').trim();

      if (!apiKey || !apiSecret || !wsUrl) {
        console.error('[getLiveKitToken] Missing LiveKit secrets configuration');
        res.status(503).json({ error: 'LiveKit server secrets are not configured yet' });
        return;
      }

      // 1. Mandatory Firebase Authentication (no anonymous guests)
      const authHeader = String(req.headers.authorization || '');
      if (!authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'Please sign in at /profile/ to enter The Shala.',
        });
        return;
      }

      const idToken = authHeader.slice(7).trim();
      let decodedToken;
      try {
        decodedToken = await admin.auth().verifyIdToken(idToken);
      } catch {
        res.status(401).json({ error: 'Invalid or expired sign-in session. Please sign in again.' });
        return;
      }

      if (decodedToken.firebase && decodedToken.firebase.sign_in_provider === 'anonymous') {
        res.status(401).json({ error: 'Anonymous access is disabled. Please sign in at /profile/.' });
        return;
      }

      const uid = decodedToken.uid;

      // 1b. FV Studio Private Stream token path: verify & decrement privateStreamsRemaining atomically
      if (isPrivateStreamReq) {
        const rawRoom =
          (typeof roomName === 'string' && roomName.trim()) ||
          (typeof sessionId === 'string' && sessionId.trim() ? `shala_${sessionId.trim()}` : '') ||
          `fv_private_${uid}`;
        if (!/^[a-zA-Z0-9_-]{3,128}$/.test(rawRoom)) {
          res.status(400).json({ error: 'Valid roomName or sessionId is required' });
          return;
        }

        const userRef = db.collection('users').doc(uid);
        let userProfile = null;
        let remainingAfter = null;

        try {
          await db.runTransaction(async (tx) => {
            const snap = await tx.get(userRef);
            userProfile = snap.exists ? snap.data() : null;
            const staff = isStaffUser(userProfile, decodedToken);
            if (staff) {
              remainingAfter = userProfile ? Number(userProfile.privateStreamsRemaining || 0) : 0;
              return;
            }
            const remaining = Number(
              userProfile && userProfile.privateStreamsRemaining !== undefined
                ? userProfile.privateStreamsRemaining
                : 0
            );
            if (!Number.isFinite(remaining) || remaining <= 0) {
              const err = new Error('NO_PRIVATE_STREAM_CREDITS');
              err.code = 'NO_PRIVATE_STREAM_CREDITS';
              throw err;
            }
            remainingAfter = remaining - 1;
            tx.update(userRef, {
              privateStreamsRemaining: remainingAfter,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
          });
        } catch (txErr) {
          if (txErr && txErr.code === 'NO_PRIVATE_STREAM_CREDITS') {
            res.status(403).json({
              error: 'No private stream credits remaining. Visit /profile/ to add private streams.',
            });
            return;
          }
          console.error('[getLiveKitToken] private stream transaction error:', txErr);
          res.status(500).json({ error: 'Unable to verify private stream credits.' });
          return;
        }

        const displayName =
          (userProfile && userProfile.username) ||
          decodedToken.name ||
          (decodedToken.email ? decodedToken.email.split('@')[0] : 'Member');

        const privateAt = new AccessToken(apiKey, apiSecret, {
          identity: uid,
          name: displayName,
          metadata: JSON.stringify({
            role: 'private_stream',
            isGuest: false,
            uid,
          }),
          ttl: '4h',
        });
        privateAt.addGrant({
          roomJoin: true,
          room: rawRoom,
          canSubscribe: true,
          canPublish: true,
          canPublishData: true,
        });
        const privateToken = await privateAt.toJwt();

        res.status(200).json({
          token: privateToken,
          wsUrl,
          roomName: rawRoom,
          privateStreamsRemaining: remainingAfter,
          grants: {
            canPublish: true,
            canPublishSources: ['camera', 'microphone', 'screen_share', 'screen_share_audio'],
            canSubscribe: true,
            roleLabel: 'private_stream',
          },
        });
        return;
      }

      let session = null;
      let isSessionHost = false;
      let mysoreSpaceScheduleState = null;

      if (sessionId === 'mysore_space') {
        const spaceSnap = await db.collection('status').doc('mysore_space').get();
        const spaceCfg = spaceSnap.exists ? spaceSnap.data() : {};
        const overrideMode =
          spaceCfg.overrideMode === 'open' || spaceCfg.overrideMode === 'closed'
            ? spaceCfg.overrideMode
            : 'schedule';
        const tz =
          typeof spaceCfg.timezone === 'string' && spaceCfg.timezone.trim()
            ? spaceCfg.timezone.trim()
            : 'Europe/Tallinn';
        const weekdayStartHour = Number.isFinite(Number(spaceCfg.weekdayStartHour))
          ? Number(spaceCfg.weekdayStartHour)
          : 5;
        const weekdayEndHour = Number.isFinite(Number(spaceCfg.weekdayEndHour))
          ? Number(spaceCfg.weekdayEndHour)
          : 9;
        const sundayStartHour = Number.isFinite(Number(spaceCfg.sundayStartHour))
          ? Number(spaceCfg.sundayStartHour)
          : 7;
        const sundayEndHour = Number.isFinite(Number(spaceCfg.sundayEndHour))
          ? Number(spaceCfg.sundayEndHour)
          : 10;

        // Evaluate current day & hour in shala timezone (Europe/Tallinn)
        let parts;
        try {
          parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: tz,
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).formatToParts(new Date());
        } catch {
          parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Tallinn',
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).formatToParts(new Date());
        }
        const wkMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
        const dayOfWeek = wkMap[parts.find((p) => p.type === 'weekday')?.value || 'Mon'] ?? 1;
        let curHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
        if (curHour === 24) curHour = 0;
        const curMin = curHour * 60 + Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

        let isWithinScheduledWindow = false;
        if (dayOfWeek >= 1 && dayOfWeek <= 5) {
          isWithinScheduledWindow = curMin >= weekdayStartHour * 60 && curMin < weekdayEndHour * 60;
        } else if (dayOfWeek === 0) {
          isWithinScheduledWindow = curMin >= sundayStartHour * 60 && curMin < sundayEndHour * 60;
        }

        const doorsOpen =
          overrideMode === 'open' || (overrideMode === 'schedule' && isWithinScheduledWindow);

        const userSnapQuick = await db.collection('users').doc(uid).get();
        const userProfileQuick = userSnapQuick.exists ? userSnapQuick.data() : null;
        isSessionHost = isAdminToken(decodedToken) || isStaffUser(userProfileQuick, decodedToken);

        mysoreSpaceScheduleState = {
          doorsOpen,
          overrideMode,
          closedReason:
            typeof spaceCfg.closedReason === 'string' ? spaceCfg.closedReason.trim() : '',
        };

        if (!isSessionHost && !doorsOpen) {
          const msg =
            overrideMode === 'closed'
              ? mysoreSpaceScheduleState.closedReason
                ? `Mysore Space is closed today (${mysoreSpaceScheduleState.closedReason}).`
                : 'Mysore Space is currently closed by the teacher.'
              : 'Mysore Space doors are currently closed. Open Mon–Fri 05:00–09:00 & Sun 07:00–10:00 (Tallinn time).';
          res.status(403).json({ error: msg });
          return;
        }

        session = {
          mode: 'mysore',
          hostUid: isSessionHost ? uid : 'mysore_space_host',
          allowCompanionCams: true,
          guestToken: '',
        };
      } else {
        const sessionSnap = await db.collection('shala_sessions').doc(sessionId).get();
        if (!sessionSnap.exists) {
          res.status(404).json({ error: 'Session not found in Firestore (ensure Firestore rules are published)' });
          return;
        }
        session = sessionSnap.data();
        isSessionHost = isAdminToken(decodedToken) || session.hostUid === uid;
      }

      // 2. Host-only Moderation Action: Remove / Disconnect a participant WITHOUT banning them
      if (action === 'removeParticipant') {
        if (!isSessionHost) {
          res.status(403).json({ error: 'Only the session host can remove participants.' });
          return;
        }
        const cleanTarget = String(targetIdentity || '').trim();
        if (!cleanTarget || cleanTarget.length > 160) {
          res.status(400).json({ error: 'Valid targetIdentity is required' });
          return;
        }
        const roomService = new RoomServiceClient(toLiveKitHttpUrl(wsUrl), apiKey, apiSecret);
        try {
          await roomService.removeParticipant(`shala_${sessionId}`, cleanTarget);
        } catch (kickErr) {
          const msg = String(kickErr?.message || '').toLowerCase();
          // Treat already-disconnected participants as a clean success
          if (!msg.includes('not found') && !msg.includes('404')) {
            console.error('[getLiveKitToken] removeParticipant error:', kickErr);
            res.status(500).json({ error: 'Unable to remove participant from LiveKit room.' });
            return;
          }
        }
        res.status(200).json({ ok: true, removed: cleanTarget });
        return;
      }

      // 3. Load Member Profile + Validate optional Host Invite Link (for payment/tier bypass)
      const userSnap = await db.collection('users').doc(uid).get();
      const userProfile = userSnap.exists ? userSnap.data() : null;
      const displayName =
        (userProfile && userProfile.username) ||
        decodedToken.name ||
        (decodedToken.email ? decodedToken.email.split('@')[0] : 'Member');

      const suppliedInviteToken =
        typeof inviteToken === 'string' && inviteToken
          ? inviteToken
          : typeof guestToken === 'string' && guestToken
          ? guestToken
          : '';
      const hasValidInvite = Boolean(
        SHALA_ACCESS_POLICY.allowInviteLinkPaymentBypass &&
          suppliedInviteToken &&
          session.guestToken &&
          timingSafeMatch(suppliedInviteToken, session.guestToken)
      );

      // Special case 1: Host's FV Studio tab connecting as a hidden receive-only dock for viewer cameras.
      if (studioDock === true) {
        if (!isSessionHost) {
          res.status(403).json({ error: 'Only the session host can connect the Studio Camera Dock.' });
          return;
        }
        const dockAt = new AccessToken(apiKey, apiSecret, {
          identity: `${uid}_studio_dock`,
          name: `${displayName} (Studio Dock)`,
          metadata: JSON.stringify({ role: 'studio_dock', isGuest: false, uid }),
          ttl: '4h',
        });
        dockAt.addGrant({
          roomJoin: true,
          room: `shala_${sessionId}`,
          canSubscribe: true,
          canPublish: false,
          canPublishData: false,
          hidden: true,
        });
        const dockToken = await dockAt.toJwt();
        res.status(200).json({
          token: dockToken,
          wsUrl,
          roomName: `shala_${sessionId}`,
          grants: {
            canPublish: false,
            canPublishSources: [],
            canSubscribe: true,
            roleLabel: 'studio_dock',
          },
        });
        return;
      }

      // Special case 2: Host's second device (e.g. mobile phone Companion / Viewer in Mysore)
      if (hostCompanion === true && isSessionHost) {
        const cleanTag =
          String(deviceTag || '')
            .replace(/[^a-zA-Z0-9]/g, '')
            .slice(0, 12) || crypto.randomBytes(3).toString('hex');
        const compAt = new AccessToken(apiKey, apiSecret, {
          identity: `${uid}__companion_${cleanTag}`,
          name: displayName,
          metadata: JSON.stringify({
            role: 'host_companion',
            ownerUid: uid,
            uid,
            isGuest: false,
          }),
          ttl: '4h',
        });
        compAt.addGrant({
          roomJoin: true,
          room: `shala_${sessionId}`,
          canSubscribe: true,
          canPublish: true,
          canPublishData: true,
        });
        const compToken = await compAt.toJwt();
        res.status(200).json({
          token: compToken,
          wsUrl,
          roomName: `shala_${sessionId}`,
          grants: {
            canPublish: true,
            canPublishSources: ['camera', 'microphone', 'screen_share', 'screen_share_audio'],
            canSubscribe: true,
            roleLabel: 'host_companion',
          },
        });
        return;
      }

      // 4. Compute strict LiveKit JWT grants per Room Mode + SHALA_ACCESS_POLICY
      let canPublish = false;
      let canPublishSources = undefined;
      let roleLabel = 'viewer';

      if (isSessionHost) {
        canPublish = true;
        roleLabel = 'host';
      } else if (session.mode === 'mysore') {
        const mysoreAllowed =
          hasValidInvite ||
          canAccessLiveMysore(userProfile, decodedToken);
        if (!mysoreAllowed) {
          res.status(403).json({
            error: 'Live Online Mysore is included with the €50/mo pace (or Tallinn Studio).',
          });
          return;
        }
        canPublish = true;
        roleLabel = 'mysore_participant';
      } else if (session.mode === 'private_stream' || session.isPrivateStream === true) {
        const staff = isStaffUser(userProfile, decodedToken);
        if (!staff && !hasValidInvite) {
          const userRef = db.collection('users').doc(uid);
          try {
            await db.runTransaction(async (tx) => {
              const snap = await tx.get(userRef);
              const d = snap.exists ? snap.data() : null;
              const remaining = Number(d && d.privateStreamsRemaining !== undefined ? d.privateStreamsRemaining : 0);
              if (!Number.isFinite(remaining) || remaining <= 0) {
                const err = new Error('NO_PRIVATE_STREAM_CREDITS');
                err.code = 'NO_PRIVATE_STREAM_CREDITS';
                throw err;
              }
              tx.update(userRef, {
                privateStreamsRemaining: remaining - 1,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              });
            });
          } catch (txErr) {
            if (txErr && txErr.code === 'NO_PRIVATE_STREAM_CREDITS') {
              res.status(403).json({
                error: 'No private stream credits remaining. Visit /profile/ to add private streams.',
              });
              return;
            }
            console.error('[getLiveKitToken] session private_stream transaction error:', txErr);
            res.status(500).json({ error: 'Unable to verify private stream credits.' });
            return;
          }
        }
        canPublish = true;
        roleLabel = 'private_stream';
      } else if (session.mode === 'popup') {
        if (!hasValidInvite && !canAccessDigitalShala(userProfile, decodedToken)) {
          res.status(403).json({
            error: 'Digital Shala access requires an active membership. Visit /profile/.',
          });
          return;
        }
        canPublish = true;
        roleLabel = 'popup_participant';
      } else if (session.mode === 'restream') {
        if (
          session.allowCompanionCams &&
          (hasValidInvite ||
            meetsAccessTier(SHALA_ACCESS_POLICY.restreamCompanionCam, userProfile, decodedToken))
        ) {
          canPublish = true;
          canPublishSources = [TrackSource.CAMERA];
          roleLabel = 'companion_cam';
        } else {
          canPublish = false;
          roleLabel = 'restream_viewer';
        }
      } else {
        // Broadcast & Yin / NV mode: Host has full stage + audio; eligible viewers can open a video-only dock camera
        const broadcastCamAllowed =
          session.allowCompanionCams !== false &&
          (hasValidInvite ||
            meetsAccessTier(SHALA_ACCESS_POLICY.broadcastViewerCam, userProfile, decodedToken));
        if (broadcastCamAllowed) {
          canPublish = true;
          canPublishSources = [TrackSource.CAMERA];
          roleLabel = 'viewer_dock_cam';
        } else {
          canPublish = false;
          roleLabel = 'viewer';
        }
      }

      // Always use authenticated Firebase uid as LiveKit identity so rejoining from a 2nd tab/device
      // automatically replaces any stale ghost connection instead of creating duplicate tiles!
      const at = new AccessToken(apiKey, apiSecret, {
        identity: uid,
        name: displayName,
        metadata: JSON.stringify({
          role: roleLabel,
          isGuest: false,
          uid,
          invited: hasValidInvite,
        }),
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
