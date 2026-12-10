/**
 * Firebase Cloud Functions (v2): Shared Stripe Billing & Shala Equity Ledger
 * Deploy to Firebase project: the-school-of-lila (region: europe-west1)
 *
 * Set secrets once via Firebase CLI (NEVER put these in frontend code):
 *   firebase functions:secrets:set STRIPE_SECRET_KEY
 *   firebase functions:secrets:set STRIPE_WEBHOOK_SECRET
 *
 * Configure Stripe Webhook in Stripe Dashboard (Live Mode):
 *   Endpoint URL: https://europe-west1-the-school-of-lila.cloudfunctions.net/stripeWebhook
 *   Events to listen to:
 *     - checkout.session.completed
 *     - invoice.paid
 *     - customer.subscription.updated
 *     - customer.subscription.deleted
 *
 * Deploy alongside getLiveKitToken:
 *   firebase deploy --only functions:syncStripeOnLogin,functions:createCheckoutSession,functions:createPortalSession,functions:stripeWebhook
 */

const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const Stripe = require('stripe');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const { FieldValue, Timestamp } = admin.firestore;

const REGION = 'europe-west1';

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

// ============================================================================
// CENTRALIZED BILLING & EQUITY POLICY (Drop in your Live Stripe Price IDs here)
// ============================================================================
const STRIPE_BILLING_CONFIG = {
  mode: 'live',
  betaOpenAccess: true, // Keep true during beta build; flip to false when launch begins
  trialPeriodDays: 0, // Set to 7 when enabling 7-day free trial on new Checkout signups
  pillarMilestoneEUR: 1500,

  // Monthly membership paces. Replace placeholder priceId strings with your Live Stripe Price IDs.
  // Legacy LaunchPass / existing Stripe prices are ALSO recognized automatically on syncStripeOnLogin.
  paces: {
    '10': {
      key: '10',
      label: 'Member Pace',
      amountEUR: 10,
      monthlyPaceEUR: 10,
      privateStreamsPerCycle: 1,
      priceId: 'price_1UgPeXKbi6DBaXUQyPuJIjHo',
    },
    '25': {
      key: '25',
      label: 'Steady Pace',
      amountEUR: 25,
      monthlyPaceEUR: 25,
      privateStreamsPerCycle: 2,
      priceId: 'price_1UgPfmKbi6DBaXUQc0KxZ8Bu',
    },
    '50': {
      key: '50',
      label: 'Online Mysore Pace',
      amountEUR: 50,
      monthlyPaceEUR: 50,
      privateStreamsPerCycle: 4,
      priceId: 'price_1UgPgQKbi6DBaXUQfOweK5E6',
    },
    '70_local': {
      key: '70_local',
      label: 'Tallinn Studio & Online Mysore',
      amountEUR: 70,
      monthlyPaceEUR: '70_local',
      privateStreamsPerCycle: 4,
      priceId: 'price_1UgPhKKbi6DBaXUQevt55Zbb',
    },
    '100': {
      key: '100',
      label: 'Fast-Track Pace',
      amountEUR: 100,
      monthlyPaceEUR: 100,
      privateStreamsPerCycle: 8,
      priceId: 'price_1UgPhmKbi6DBaXUQw1q7Y8qt',
    },
    pillar_5: {
      key: 'pillar_5',
      label: 'Pillar Firewood Fee',
      amountEUR: 5,
      monthlyPaceEUR: 5,
      privateStreamsPerCycle: 4,
      pillarOnly: true,
      priceId: 'price_1UgQMaKbi6DBaXUQJLeH4rMI',
    },
  },
};

// ============================================================================
// INTERNAL HELPERS
// ============================================================================
function getStripeClient() {
  const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY secret is not configured');
  }
  return new Stripe(secretKey);
}

async function verifyBearerUser(req, res) {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  try {
    return await admin.auth().verifyIdToken(idToken);
  } catch {
    res.status(401).json({ error: 'Invalid or expired sign-in session. Please sign in again.' });
    return null;
  }
}

function resolveSafeReturnBase(req) {
  const origin = String(req.headers.origin || '').trim();
  const allowed = getAllowedOrigins();
  if (origin && allowed.includes(origin)) {
    return origin;
  }
  return 'https://the-school-of-lila.web.app';
}

function resolveProfilePath(returnBase) {
  // On Firebase Hosting (custom domain or web.app), profile lives at /profile/
  // On localhost / AI Studio preview, root / renders the profile view directly
  if (
    returnBase.includes('theschooloflila.com') ||
    returnBase.includes('the-school-of-lila.web.app') ||
    returnBase.includes('the-school-of-lila.firebaseapp.com')
  ) {
    return `${returnBase}/profile/`;
  }
  return `${returnBase}/`;
}

function roundEur(amount) {
  return Math.round(Number(amount || 0) * 100) / 100;
}

function inferPrivateStreamsForPace(monthlyPaceEUR, isPillar) {
  if (isPillar) return STRIPE_BILLING_CONFIG.paces.pillar_5.privateStreamsPerCycle;
  if (monthlyPaceEUR === '70_local') return STRIPE_BILLING_CONFIG.paces['70_local'].privateStreamsPerCycle;
  const num = Number(monthlyPaceEUR || 0);
  if (num >= 100) return STRIPE_BILLING_CONFIG.paces['100'].privateStreamsPerCycle;
  if (num >= 70) return STRIPE_BILLING_CONFIG.paces['70_local'].privateStreamsPerCycle;
  if (num >= 50) return STRIPE_BILLING_CONFIG.paces['50'].privateStreamsPerCycle;
  if (num >= 20) return STRIPE_BILLING_CONFIG.paces['25'].privateStreamsPerCycle;
  if (num >= 5) return STRIPE_BILLING_CONFIG.paces['10'].privateStreamsPerCycle;
  return 0;
}

function mapStripeSubscriptionToPace(subscription) {
  if (!subscription || !subscription.items || !Array.isArray(subscription.items.data)) {
    return { monthlyPaceEUR: 0, privateStreamsPerCycle: 0 };
  }

  const firstItem = subscription.items.data[0];
  const price = firstItem && firstItem.price ? firstItem.price : null;
  if (!price) {
    return { monthlyPaceEUR: 0, privateStreamsPerCycle: 0 };
  }

  // 1. Exact match against configured Live Stripe Price IDs
  const paces = Object.values(STRIPE_BILLING_CONFIG.paces);
  for (const pace of paces) {
    if (pace.priceId && !pace.priceId.startsWith('REPLACE_') && pace.priceId === price.id) {
      return {
        monthlyPaceEUR: pace.monthlyPaceEUR,
        privateStreamsPerCycle: pace.privateStreamsPerCycle,
      };
    }
  }

  // 2. Graceful fallback for pre-existing LaunchPass / legacy Stripe recurring prices
  if (String(price.currency || '').toLowerCase() === 'eur' && typeof price.unit_amount === 'number') {
    const quantity = Number(firstItem.quantity || 1);
    const interval = price.recurring && price.recurring.interval;
    const intervalCount = (price.recurring && price.recurring.interval_count) || 1;
    let monthlyEur = (price.unit_amount * quantity) / 100;
    if (interval === 'year') {
      monthlyEur = monthlyEur / (12 * intervalCount);
    } else if (interval === 'month' && intervalCount > 1) {
      monthlyEur = monthlyEur / intervalCount;
    }
    const rounded = Math.round(monthlyEur);
    const paceVal = rounded === 70 ? '70_local' : rounded;
    return {
      monthlyPaceEUR: paceVal,
      privateStreamsPerCycle: inferPrivateStreamsForPace(paceVal, false),
    };
  }

  return { monthlyPaceEUR: 0, privateStreamsPerCycle: 0 };
}

function mapStripeStatus(stripeSubStatus, existingStatus) {
  if (existingStatus === 'grandfathered') {
    // Preserve grandfathered status unless explicitly active in Stripe
    if (stripeSubStatus === 'active' || stripeSubStatus === 'trialing') {
      return 'active';
    }
    return 'grandfathered';
  }
  switch (stripeSubStatus) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
    case 'unpaid':
      return 'past_due';
    default:
      return 'free';
  }
}

/**
 * Determine whether a paid Stripe invoice counts toward the €1,500 Shala Equity Ledger.
 * RULE: Only recurring monthly support/membership invoices count.
 * One-time workshop payments or custom one-off payment links are strictly EXCLUDED.
 */
function extractRecurringMembershipEur(invoice) {
  if (!invoice || invoice.status !== 'paid') return 0;
  if (String(invoice.currency || '').toLowerCase() !== 'eur') return 0;

  const subscriptionId =
    invoice.subscription ||
    (invoice.parent &&
      invoice.parent.subscription_details &&
      invoice.parent.subscription_details.subscription) ||
    null;

  const billingReason = String(invoice.billing_reason || '');
  const isSubscriptionInvoice = Boolean(subscriptionId) || billingReason.startsWith('subscription_');
  if (!isSubscriptionInvoice) {
    return 0;
  }

  const lines = invoice.lines && Array.isArray(invoice.lines.data) ? invoice.lines.data : [];
  let recurringCents = 0;
  let sawRecurringLine = false;

  for (const line of lines) {
    const priceType = line.price && line.price.type;
    const isLineSubscription =
      line.type === 'subscription' ||
      priceType === 'recurring' ||
      Boolean(line.parent && line.parent.subscription_item_details);
    if (isLineSubscription) {
      sawRecurringLine = true;
      recurringCents += Number(line.amount || 0);
    }
  }

  const paidCents = Number(invoice.amount_paid || 0);
  if (paidCents <= 0) return 0;

  // Use the lower of paid amount vs recurring line sum so coupons/discounts reflect actual EUR paid
  // and any bundled one-time workshop line item on an invoice is excluded.
  const eligibleCents = sawRecurringLine ? Math.min(paidCents, Math.max(0, recurringCents)) : paidCents;
  return roundEur(eligibleCents / 100);
}

function pickBestSubscription(subscriptions) {
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) return null;
  const priority = { active: 1, trialing: 2, past_due: 3, unpaid: 4 };
  const sorted = [...subscriptions].sort((a, b) => {
    const pa = priority[a.status] || 99;
    const pb = priority[b.status] || 99;
    if (pa !== pb) return pa - pb;
    return Number(b.created || 0) - Number(a.created || 0);
  });
  return sorted[0];
}

function getPeriodEndSeconds(subscription) {
  if (!subscription) return null;
  if (typeof subscription.current_period_end === 'number') {
    return subscription.current_period_end;
  }
  const firstItem = subscription.items && subscription.items.data && subscription.items.data[0];
  if (firstItem && typeof firstItem.current_period_end === 'number') {
    return firstItem.current_period_end;
  }
  return null;
}

/**
 * Resolve a Firebase UID from Stripe metadata, customer ID, or email.
 */
async function resolveFirebaseUid({ hintedUid, stripeCustomerId, email }) {
  if (hintedUid && typeof hintedUid === 'string') {
    const direct = await db.collection('users').doc(hintedUid).get();
    if (direct.exists) return hintedUid;
  }

  if (stripeCustomerId) {
    const byCust = await db
      .collection('users')
      .where('stripeCustomerId', '==', stripeCustomerId)
      .limit(1)
      .get();
    if (!byCust.empty) return byCust.docs[0].id;
  }

  if (email) {
    const normalized = String(email).trim().toLowerCase();
    const byEmail = await db
      .collection('users')
      .where('email', '==', normalized)
      .limit(1)
      .get();
    if (!byEmail.empty) return byEmail.docs[0].id;

    // Fallback check via Firebase Auth in case email casing differs in Firestore
    try {
      const authUser = await admin.auth().getUserByEmail(normalized);
      if (authUser && authUser.uid) return authUser.uid;
    } catch {
      // User hasn't created a Firebase account yet; syncStripeOnLogin will link them on first sign-in.
    }
  }

  return null;
}

/**
 * Idempotently record one or more paid recurring Stripe invoices for a user
 * and recompute equityLedgerEUR = equityStripeEUR + equityManualOffsetEUR.
 */
async function recordInvoicesAndSyncUser(uid, {
  stripeCustomerId,
  subscription,
  invoices = [],
  resetStreams = false,
  recomputeFromFullInvoiceHistory = false,
  email,
}) {
  const userRef = db.collection('users').doc(uid);

  return db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    const existing = userSnap.exists ? userSnap.data() : {};

    let stripeEquityDelta = 0;
    let fullHistoryStripeTotal = 0;
    const invoicesToWrite = [];

    for (const inv of invoices) {
      const eur = extractRecurringMembershipEur(inv);
      if (eur <= 0) continue;

      if (recomputeFromFullInvoiceHistory) {
        fullHistoryStripeTotal = roundEur(fullHistoryStripeTotal + eur);
      }

      const invRef = userRef.collection('equity_invoices').doc(inv.id);
      const invSnap = await tx.get(invRef);
      if (!invSnap.exists) {
        stripeEquityDelta = roundEur(stripeEquityDelta + eur);
        invoicesToWrite.push({
          ref: invRef,
          data: {
            invoiceId: inv.id,
            amountEUR: eur,
            paidAt: inv.status_transitions && inv.status_transitions.paid_at
              ? Timestamp.fromMillis(inv.status_transitions.paid_at * 1000)
              : FieldValue.serverTimestamp(),
            billingReason: inv.billing_reason || 'subscription_cycle',
            recordedAt: FieldValue.serverTimestamp(),
          },
        });
      }
    }

    const existingManualOffset = Number(existing.equityManualOffsetEUR || 0);
    const existingStripeTotal =
      typeof existing.equityStripeEUR === 'number'
        ? existing.equityStripeEUR
        : Math.max(0, Number(existing.equityLedgerEUR || 0) - existingManualOffset);

    const nextStripeTotal = recomputeFromFullInvoiceHistory
      ? Math.max(existingStripeTotal, fullHistoryStripeTotal)
      : roundEur(existingStripeTotal + stripeEquityDelta);

    const nextEquityLedgerEUR = roundEur(nextStripeTotal + existingManualOffset);
    const nextIsPillar = Boolean(
      existing.isPillar === true || nextEquityLedgerEUR >= STRIPE_BILLING_CONFIG.pillarMilestoneEUR
    );

    const updatePayload = {
      equityStripeEUR: nextStripeTotal,
      equityManualOffsetEUR: existingManualOffset,
      equityLedgerEUR: nextEquityLedgerEUR,
      isPillar: nextIsPillar,
      lastStripeSyncAt: FieldValue.serverTimestamp(),
    };

    if (stripeCustomerId) {
      updatePayload.stripeCustomerId = stripeCustomerId;
    }
    if (email && !existing.email) {
      updatePayload.email = String(email).trim().toLowerCase();
    }

    if (subscription) {
      const mappedStatus = mapStripeStatus(subscription.status, existing.subscriptionStatus);
      const { monthlyPaceEUR, privateStreamsPerCycle } = mapStripeSubscriptionToPace(subscription);
      const effectiveStreams = inferPrivateStreamsForPace(monthlyPaceEUR, nextIsPillar) || privateStreamsPerCycle;
      const periodEndSec = getPeriodEndSeconds(subscription);

      updatePayload.stripeSubscriptionId = subscription.id;
      updatePayload.subscriptionStatus = mappedStatus;
      updatePayload.cancelAtPeriodEnd = Boolean(subscription.cancel_at_period_end);
      if (periodEndSec) {
        updatePayload.currentPeriodEnd = Timestamp.fromMillis(periodEndSec * 1000);
      }

      if (mappedStatus === 'active' || mappedStatus === 'past_due') {
        updatePayload.monthlyPaceEUR = monthlyPaceEUR;
        updatePayload.tier = 'member';
        if (resetStreams || typeof existing.privateStreamsRemaining !== 'number') {
          updatePayload.privateStreamsRemaining = effectiveStreams;
        }
      } else {
        updatePayload.monthlyPaceEUR = existing.subscriptionStatus === 'grandfathered' ? '70_local' : 0;
        updatePayload.tier = existing.subscriptionStatus === 'grandfathered' || nextIsPillar ? 'member' : 'free';
        if (resetStreams) {
          updatePayload.privateStreamsRemaining = nextIsPillar
            ? STRIPE_BILLING_CONFIG.paces.pillar_5.privateStreamsPerCycle
            : 0;
        }
      }
    } else if (!existing.subscriptionStatus) {
      updatePayload.subscriptionStatus = 'free';
      updatePayload.tier = nextIsPillar ? 'member' : existing.tier || 'free';
      if (typeof existing.monthlyPaceEUR === 'undefined') {
        updatePayload.monthlyPaceEUR = 0;
      }
      if (typeof existing.privateStreamsRemaining !== 'number') {
        updatePayload.privateStreamsRemaining = 0;
      }
    }

    for (const item of invoicesToWrite) {
      tx.set(item.ref, item.data);
    }

    tx.set(userRef, updatePayload, { merge: true });
    return {
      ...existing,
      ...updatePayload,
    };
  });
}

// ============================================================================
// 1. syncStripeOnLogin (Authenticated POST — Strictly Read-Only Against Stripe)
// ============================================================================
exports.syncStripeOnLogin = onRequest(
  {
    region: REGION,
    cors: getAllowedOrigins(),
    secrets: ['STRIPE_SECRET_KEY'],
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const decoded = await verifyBearerUser(req, res);
    if (!decoded) return;

    const uid = decoded.uid;
    const email = String(decoded.email || '').trim().toLowerCase();

    if (!email) {
      res.status(400).json({ error: 'Your account does not have an email address attached.' });
      return;
    }

    try {
      const stripe = getStripeClient();
      const userSnap = await db.collection('users').doc(uid).get();
      const userDoc = userSnap.exists ? userSnap.data() : {};

      let matchedCustomer = null;
      let matchedSubscription = null;

      // 1. If already linked to a Stripe customer, inspect that customer first
      if (userDoc.stripeCustomerId) {
        try {
          const cust = await stripe.customers.retrieve(userDoc.stripeCustomerId);
          if (cust && !cust.deleted) {
            matchedCustomer = cust;
            const subs = await stripe.subscriptions.list({
              customer: cust.id,
              status: 'all',
              limit: 20,
            });
            matchedSubscription = pickBestSubscription(subs.data);
          }
        } catch (err) {
          console.warn('[syncStripeOnLogin] Existing stripeCustomerId lookup skipped:', err.message);
        }
      }

      // 2. Otherwise search Stripe by exact verified email (handles LaunchPass & existing supporters)
      if (!matchedCustomer) {
        const customers = await stripe.customers.list({
          email,
          limit: 10,
        });

        for (const cust of customers.data) {
          if (cust.deleted) continue;
          const subs = await stripe.subscriptions.list({
            customer: cust.id,
            status: 'all',
            limit: 20,
          });
          const best = pickBestSubscription(subs.data);
          if (best && (best.status === 'active' || best.status === 'trialing' || best.status === 'past_due')) {
            matchedCustomer = cust;
            matchedSubscription = best;
            break;
          }
          if (!matchedCustomer) {
            matchedCustomer = cust;
            matchedSubscription = best;
          }
        }
      }

      if (!matchedCustomer) {
        // Ensure default billing fields exist without disturbing existing profile data
        await db.collection('users').doc(uid).set(
          {
            subscriptionStatus: userDoc.subscriptionStatus || 'free',
            equityLedgerEUR: Number(userDoc.equityLedgerEUR || 0),
            monthlyPaceEUR: userDoc.monthlyPaceEUR || 0,
            privateStreamsRemaining:
              typeof userDoc.privateStreamsRemaining === 'number' ? userDoc.privateStreamsRemaining : 0,
            isPillar: Boolean(userDoc.isPillar),
            lastStripeSyncAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        res.status(200).json({
          linked: false,
          betaOpenAccess: STRIPE_BILLING_CONFIG.betaOpenAccess,
          subscriptionStatus: userDoc.subscriptionStatus || 'free',
          monthlyPaceEUR: userDoc.monthlyPaceEUR || 0,
          equityLedgerEUR: Number(userDoc.equityLedgerEUR || 0),
          privateStreamsRemaining: Number(userDoc.privateStreamsRemaining || 0),
          isPillar: Boolean(userDoc.isPillar),
        });
        return;
      }

      // 3. Collect historical paid recurring subscription invoices (strictly excluding one-time workshops)
      const allPaidInvoices = [];
      let startingAfter = undefined;
      for (let page = 0; page < 10; page += 1) {
        const pageRes = await stripe.invoices.list({
          customer: matchedCustomer.id,
          status: 'paid',
          limit: 100,
          ...(startingAfter ? { starting_after: startingAfter } : {}),
        });
        allPaidInvoices.push(...pageRes.data);
        if (!pageRes.has_more || pageRes.data.length === 0) break;
        startingAfter = pageRes.data[pageRes.data.length - 1].id;
      }

      const synced = await recordInvoicesAndSyncUser(uid, {
        stripeCustomerId: matchedCustomer.id,
        subscription: matchedSubscription,
        invoices: allPaidInvoices,
        resetStreams: typeof userDoc.privateStreamsRemaining !== 'number',
        recomputeFromFullInvoiceHistory: true,
        email,
      });

      res.status(200).json({
        linked: true,
        betaOpenAccess: STRIPE_BILLING_CONFIG.betaOpenAccess,
        subscriptionStatus: synced.subscriptionStatus,
        monthlyPaceEUR: synced.monthlyPaceEUR,
        equityLedgerEUR: synced.equityLedgerEUR,
        privateStreamsRemaining: synced.privateStreamsRemaining,
        isPillar: synced.isPillar,
      });
    } catch (err) {
      console.error('[syncStripeOnLogin] Error:', err);
      res.status(500).json({ error: 'Unable to sync Stripe billing right now.' });
    }
  }
);

// ============================================================================
// 2. createCheckoutSession (Authenticated POST)
// ============================================================================
exports.createCheckoutSession = onRequest(
  {
    region: REGION,
    cors: getAllowedOrigins(),
    secrets: ['STRIPE_SECRET_KEY'],
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const decoded = await verifyBearerUser(req, res);
    if (!decoded) return;

    const uid = decoded.uid;
    const email = String(decoded.email || '').trim().toLowerCase();
    const paceKey = String((req.body && req.body.paceKey) || '').trim();
    const switchExisting = Boolean(req.body && req.body.switchExisting);

    const paceConfig = STRIPE_BILLING_CONFIG.paces[paceKey];
    if (!paceConfig) {
      res.status(400).json({ error: 'Invalid monthly pace selected.' });
      return;
    }

    if (!paceConfig.priceId || paceConfig.priceId.startsWith('REPLACE_')) {
      res.status(503).json({
        error: `Stripe Live Price ID for the €${paceConfig.amountEUR} pace is not configured yet.`,
      });
      return;
    }

    try {
      const stripe = getStripeClient();
      const userSnap = await db.collection('users').doc(uid).get();
      const userDoc = userSnap.exists ? userSnap.data() : {};

      if (paceConfig.pillarOnly) {
        const isEligiblePillar =
          userDoc.isPillar === true ||
          Number(userDoc.equityLedgerEUR || 0) >= STRIPE_BILLING_CONFIG.pillarMilestoneEUR;
        if (!isEligiblePillar) {
          res.status(403).json({
            error: 'The €5 Firewood Fee unlocks automatically once your Equity Ledger reaches €1,500.',
          });
          return;
        }
      }

      // Check for existing Stripe subscriptions (prevents duplicate subs AND powers in-place pace switching)
      if (userDoc.stripeCustomerId) {
        const allSubs = await stripe.subscriptions.list({
          customer: userDoc.stripeCustomerId,
          status: 'all',
          limit: 10,
        });
        const liveSub = allSubs.data.find(
          (s) => s.status === 'active' || s.status === 'trialing'
        );
        const pastDueSub = allSubs.data.find(
          (s) => s.status === 'past_due' || s.status === 'unpaid'
        );

        if (!liveSub && pastDueSub) {
          res.status(409).json({
            error:
              'Your subscription has an overdue payment. Open Manage Membership to update your card first.',
            hasActiveSubscription: true,
          });
          return;
        }

        if (liveSub) {
          if (switchExisting || paceConfig.pillarOnly) {
            const firstItem = liveSub.items && liveSub.items.data && liveSub.items.data[0];
            if (!firstItem) {
              res.status(500).json({ error: 'Unable to locate your current Stripe subscription item.' });
              return;
            }

            const currentPrice = firstItem.price || {};
            if (currentPrice.id === paceConfig.priceId) {
              res.status(400).json({ error: 'You are already on this monthly pace.' });
              return;
            }

            const currentAmountEUR =
              typeof currentPrice.unit_amount === 'number'
                ? roundEur(currentPrice.unit_amount / 100)
                : 0;
            const oldPaceInfo = mapStripeSubscriptionToPace(liveSub);
            const isUpgrade =
              liveSub.status === 'active' &&
              !paceConfig.pillarOnly &&
              paceConfig.amountEUR > currentAmountEUR;

            const prorationBehavior = isUpgrade ? 'always_invoice' : 'none';

            let updatedSub;
            try {
              updatedSub = await stripe.subscriptions.update(liveSub.id, {
                items: [{ id: firstItem.id, price: paceConfig.priceId }],
                proration_behavior: prorationBehavior,
                ...(isUpgrade ? { payment_behavior: 'error_if_incomplete' } : {}),
                cancel_at_period_end: false,
                metadata: {
                  ...(liveSub.metadata || {}),
                  firebaseUid: uid,
                  paceKey: paceConfig.key,
                },
              });
            } catch (stripeErr) {
              console.error('[createCheckoutSession] In-place pace switch failed:', stripeErr);
              res.status(402).json({
                error:
                  'Your card could not complete the upgrade charge. Please check or update your card in Manage Membership and try again.',
              });
              return;
            }

            await recordInvoicesAndSyncUser(uid, {
              stripeCustomerId: userDoc.stripeCustomerId,
              subscription: updatedSub,
              invoices: [],
              resetStreams: false,
            });

            // On an upgrade, immediately top up privateStreamsRemaining by the positive difference
            // without ever letting downgrade/upgrade cycles generate free extra streams.
            if (isUpgrade) {
              const oldAllowance = oldPaceInfo.privateStreamsPerCycle || 0;
              const newAllowance = paceConfig.privateStreamsPerCycle || 0;
              const delta = Math.max(0, newAllowance - oldAllowance);
              if (delta > 0) {
                await db.collection('users').doc(uid).set(
                  {
                    privateStreamsRemaining: Math.min(
                      newAllowance,
                      Number(userDoc.privateStreamsRemaining || 0) + delta
                    ),
                  },
                  { merge: true }
                );
              }
            }

            res.status(200).json({
              switchedInPlace: true,
              monthlyPaceEUR: paceConfig.monthlyPaceEUR,
              amountEUR: paceConfig.amountEUR,
              isUpgrade,
              prorationBehavior,
            });
            return;
          }

          res.status(409).json({
            error:
              'You already have an active membership. Use Change monthly pace below to switch your pace.',
            hasActiveSubscription: true,
          });
          return;
        }
      }

      const returnBase = resolveSafeReturnBase(req);
      const profileUrl = resolveProfilePath(returnBase);

      const sessionParams = {
        mode: 'subscription',
        client_reference_id: uid,
        line_items: [
          {
            price: paceConfig.priceId,
            quantity: 1,
          },
        ],
        allow_promotion_codes: true,
        success_url: `${profileUrl}?checkout=success`,
        cancel_url: `${profileUrl}?checkout=cancelled`,
        metadata: {
          firebaseUid: uid,
          paceKey: paceConfig.key,
        },
        subscription_data: {
          metadata: {
            firebaseUid: uid,
            paceKey: paceConfig.key,
          },
          ...(STRIPE_BILLING_CONFIG.trialPeriodDays > 0 && !userDoc.stripeCustomerId
            ? { trial_period_days: STRIPE_BILLING_CONFIG.trialPeriodDays }
            : {}),
        },
      };

      if (userDoc.stripeCustomerId) {
        sessionParams.customer = userDoc.stripeCustomerId;
      } else if (email) {
        sessionParams.customer_email = email;
      }

      const session = await stripe.checkout.sessions.create(sessionParams);
      res.status(200).json({ url: session.url, sessionId: session.id });
    } catch (err) {
      console.error('[createCheckoutSession] Error:', err);
      res.status(500).json({ error: 'Unable to start Stripe Checkout right now.' });
    }
  }
);

// ============================================================================
// 3. createPortalSession (Authenticated POST)
// ============================================================================
exports.createPortalSession = onRequest(
  {
    region: REGION,
    cors: getAllowedOrigins(),
    secrets: ['STRIPE_SECRET_KEY'],
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const decoded = await verifyBearerUser(req, res);
    if (!decoded) return;

    const uid = decoded.uid;
    const email = String(decoded.email || '').trim().toLowerCase();

    try {
      const stripe = getStripeClient();
      const userSnap = await db.collection('users').doc(uid).get();
      const userDoc = userSnap.exists ? userSnap.data() : {};

      let customerId = userDoc.stripeCustomerId || null;
      if (!customerId && email) {
        const customers = await stripe.customers.list({ email, limit: 1 });
        if (customers.data.length > 0 && !customers.data[0].deleted) {
          customerId = customers.data[0].id;
          await db.collection('users').doc(uid).set({ stripeCustomerId: customerId }, { merge: true });
        }
      }

      if (!customerId) {
        res.status(404).json({
          error: 'No Stripe billing account is linked to this email yet.',
        });
        return;
      }

      const returnBase = resolveSafeReturnBase(req);
      const returnUrl = resolveProfilePath(returnBase);

      const portalSession = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: returnUrl,
      });

      res.status(200).json({ url: portalSession.url });
    } catch (err) {
      console.error('[createPortalSession] Error:', err);
      res.status(500).json({ error: 'Unable to open Stripe Customer Portal right now.' });
    }
  }
);

// ============================================================================
// 4. stripeWebhook (Signed Stripe POST — Raw Body Signature Verified)
// ============================================================================
exports.stripeWebhook = onRequest(
  {
    region: REGION,
    secrets: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    const webhookSecret = String(process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    const signature = req.headers['stripe-signature'];
    if (!webhookSecret || !signature) {
      res.status(400).send('Missing Stripe webhook signature or secret');
      return;
    }

    let stripe;
    let event;
    try {
      stripe = getStripeClient();
      event = stripe.webhooks.constructEvent(req.rawBody, signature, webhookSecret);
    } catch (err) {
      console.error('[stripeWebhook] Signature verification failed:', err.message);
      res.status(400).send(`Webhook Error: ${err.message}`);
      return;
    }

    try {
      switch (event.type) {
        case 'checkout.session.completed': {
          const session = event.data.object;
          if (session.mode !== 'subscription') break;

          const uid = await resolveFirebaseUid({
            hintedUid: session.client_reference_id || (session.metadata && session.metadata.firebaseUid),
            stripeCustomerId: typeof session.customer === 'string' ? session.customer : null,
            email:
              (session.customer_details && session.customer_details.email) ||
              session.customer_email ||
              null,
          });
          if (!uid) break;

          let subscription = null;
          if (typeof session.subscription === 'string') {
            subscription = await stripe.subscriptions.retrieve(session.subscription);
          }

          await recordInvoicesAndSyncUser(uid, {
            stripeCustomerId: typeof session.customer === 'string' ? session.customer : null,
            subscription,
            invoices: [],
            resetStreams: true,
          });
          break;
        }

        case 'invoice.paid': {
          const invoice = event.data.object;
          const recurringEur = extractRecurringMembershipEur(invoice);
          if (recurringEur <= 0) {
            // One-time workshop payment or zero-euro invoice — intentionally excluded from Equity Ledger
            break;
          }

          const subscriptionId =
            invoice.subscription ||
            (invoice.parent &&
              invoice.parent.subscription_details &&
              invoice.parent.subscription_details.subscription) ||
            null;

          let subscription = null;
          if (typeof subscriptionId === 'string') {
            subscription = await stripe.subscriptions.retrieve(subscriptionId);
          }

          const hintedUid =
            (subscription && subscription.metadata && subscription.metadata.firebaseUid) ||
            (invoice.metadata && invoice.metadata.firebaseUid) ||
            null;

          const customerId = typeof invoice.customer === 'string' ? invoice.customer : null;
          const uid = await resolveFirebaseUid({
            hintedUid,
            stripeCustomerId: customerId,
            email: invoice.customer_email || null,
          });
          if (!uid) break;

          await recordInvoicesAndSyncUser(uid, {
            stripeCustomerId: customerId,
            subscription,
            invoices: [invoice],
            resetStreams: true,
            email: invoice.customer_email || null,
          });
          break;
        }

        case 'customer.subscription.updated': {
          const subscription = event.data.object;
          const customerId = typeof subscription.customer === 'string' ? subscription.customer : null;
          const uid = await resolveFirebaseUid({
            hintedUid: subscription.metadata && subscription.metadata.firebaseUid,
            stripeCustomerId: customerId,
          });
          if (!uid) break;

          await recordInvoicesAndSyncUser(uid, {
            stripeCustomerId: customerId,
            subscription,
            invoices: [],
            resetStreams: false,
          });
          break;
        }

        case 'customer.subscription.deleted': {
          const subscription = event.data.object;
          const customerId = typeof subscription.customer === 'string' ? subscription.customer : null;
          const uid = await resolveFirebaseUid({
            hintedUid: subscription.metadata && subscription.metadata.firebaseUid,
            stripeCustomerId: customerId,
          });
          if (!uid) break;

          const userRef = db.collection('users').doc(uid);
          await db.runTransaction(async (tx) => {
            const snap = await tx.get(userRef);
            const existing = snap.exists ? snap.data() : {};
            const keepGrandfathered = existing.subscriptionStatus === 'grandfathered';
            const isPillar = Boolean(existing.isPillar);

            // Permanently preserve equityLedgerEUR and isPillar even after cancellation
            tx.set(
              userRef,
              {
                subscriptionStatus: keepGrandfathered ? 'grandfathered' : 'free',
                monthlyPaceEUR: keepGrandfathered ? '70_local' : 0,
                tier: keepGrandfathered || isPillar ? 'member' : 'free',
                privateStreamsRemaining: isPillar
                  ? STRIPE_BILLING_CONFIG.paces.pillar_5.privateStreamsPerCycle
                  : 0,
                cancelAtPeriodEnd: false,
                lastStripeSyncAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          });
          break;
        }

        default:
          break;
      }

      res.status(200).json({ received: true });
    } catch (err) {
      console.error(`[stripeWebhook] Error processing ${event.type}:`, err);
      res.status(500).json({ error: 'Webhook processing error' });
    }
  }
);
