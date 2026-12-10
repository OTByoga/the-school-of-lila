// Firebase Cloud Functions entrypoint for The School of Lila (the-school-of-lila)
// LiveKit Shala token minter (existing — untouched)
exports.getLiveKitToken = require('./getLiveKitToken').getLiveKitToken;

// Shared Stripe Billing & Shala Equity Ledger functions
const stripeFunctions = require('./stripe');
exports.syncStripeOnLogin = stripeFunctions.syncStripeOnLogin;
exports.createCheckoutSession = stripeFunctions.createCheckoutSession;
exports.createPortalSession = stripeFunctions.createPortalSession;
exports.stripeWebhook = stripeFunctions.stripeWebhook;

// Native Practice Diary (#justdidit) legacy YouTube history claim
const practiceDiaryFunctions = require('./practiceDiary');
exports.claimLegacyJustDidIt = practiceDiaryFunctions.claimLegacyJustDidIt;
