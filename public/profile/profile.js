import {
  loginWithGoogle,
  sendEmailMagicLink,
  isEmailMagicLink,
  getSavedMagicLinkEmail,
  completeEmailMagicLink,
  logoutUser,
  onAuthChange,
  ensureUserProfile,
  updateMemberDisplayName,
  subscribeToUserProfile,
  syncStripeOnLogin,
  createCheckoutSession,
  switchMonthlyPace,
  createPortalSession,
  submitBillingEmailLinkRequest,
  fetchMyMysoreSketches,
  MEMBER_MILESTONES,
  BETA_OPEN_ACCESS,
  getMemberStanding,
  getAccessFlags,
  createStandingMarkElement,
  getReturnToPath,
  rememberReturnToPath,
  consumeReturnToPath,
  getLocalDateStr,
  getLocalTimeStr,
  logPracticeDay,
  unlogManualPracticeDay,
  subscribeToPracticeDiary,
  updateWeeklyPracticeGoal,
  claimLegacyJustDidIt,
  computePracticeStats
} from "../core/firebase-init.js";

// ============================================================================
// CONFIG: Drop your live custom-amount Stripe Payment Link URL here
// ============================================================================
const WORKSHOP_PAYMENT_LINK_URL = ""; // e.g., "https://buy.stripe.com/your_custom_amount_link"
const LIFETIME_CAP_EUR = 1500;

const MONTHLY_PACES = [
  {
    key: "10",
    amountEUR: 10,
    title: "Member Pace",
    desc: "Full digital Shala (Looper, FV Studio, Community, group broadcasts) · 1 private Studio stream / mo"
  },
  {
    key: "25",
    amountEUR: 25,
    title: "Steady Pace",
    desc: "Full digital Shala · 2 private Studio streams / mo · Steady path toward €500 Student standing"
  },
  {
    key: "50",
    amountEUR: 50,
    title: "Online Mysore & Student Training",
    desc: "Live Online Mysore + ongoing Student Training + 4 private Studio streams / mo"
  },
  {
    key: "70_local",
    amountEUR: 70,
    title: "Tallinn Studio & Online Mysore",
    desc: "In-person Tallinn Mysore + Online Mysore + ongoing Student Training + 4 private streams / mo"
  },
  {
    key: "100",
    amountEUR: 100,
    title: "Supporter Pace",
    desc: "Full access + Online Mysore + ongoing Student Training + 8 private streams / mo · €1,500 cap in 15 months"
  }
];

// DOM References
const bannerSlot = document.getElementById("bannerSlot");
const headerSignOutBtn = document.getElementById("headerSignOutBtn");
const loadingView = document.getElementById("loadingView");
const authView = document.getElementById("authView");
const profileView = document.getElementById("profileView");

const googleSignInBtn = document.getElementById("googleSignInBtn");
const magicLinkForm = document.getElementById("magicLinkForm");
const magicEmailInput = document.getElementById("magicEmailInput");
const magicLinkBtn = document.getElementById("magicLinkBtn");
const completeLinkForm = document.getElementById("completeLinkForm");
const completeEmailInput = document.getElementById("completeEmailInput");
const completeLinkBtn = document.getElementById("completeLinkBtn");
const authFeedback = document.getElementById("authFeedback");

const avatarFrame = document.getElementById("avatarFrame");
const memberName = document.getElementById("memberName");
const memberStandingSlot = document.getElementById("memberStandingSlot");
const editNameBtn = document.getElementById("editNameBtn");
const editNameForm = document.getElementById("editNameForm");
const editNameInput = document.getElementById("editNameInput");
const saveNameBtn = document.getElementById("saveNameBtn");
const cancelNameBtn = document.getElementById("cancelNameBtn");
const editNameFeedback = document.getElementById("editNameFeedback");
const memberMeta = document.getElementById("memberMeta");
const syncBillingBtn = document.getElementById("syncBillingBtn");

const equityAmountValue = document.getElementById("equityAmountValue");
const equityPercentText = document.getElementById("equityPercentText");
const equityProgressBar = document.getElementById("equityProgressBar");
const equityProgressFill = document.getElementById("equityProgressFill");
const milestoneRow = document.getElementById("milestoneRow");
const equityNarrative = document.getElementById("equityNarrative");

const metricStatus = document.getElementById("metricStatus");
const metricPace = document.getElementById("metricPace");
const metricTraining = document.getElementById("metricTraining");
const metricStreams = document.getElementById("metricStreams");
const accessList = document.getElementById("accessList");
const renewalMeta = document.getElementById("renewalMeta");

const activeBillingBox = document.getElementById("activeBillingBox");
const activeBillingSummary = document.getElementById("activeBillingSummary");
const managePortalBtn = document.getElementById("managePortalBtn");
const toggleSwitchPaceBtn = document.getElementById("toggleSwitchPaceBtn");
const pillarSwitchBtn = document.getElementById("pillarSwitchBtn");
const switchPacePanel = document.getElementById("switchPacePanel");
const switchPaceGrid = document.getElementById("switchPaceGrid");
const confirmSwitchPaceBtn = document.getElementById("confirmSwitchPaceBtn");
const cancelSwitchPaceBtn = document.getElementById("cancelSwitchPaceBtn");

const choosePaceBox = document.getElementById("choosePaceBox");
const paceGrid = document.getElementById("paceGrid");
const startCheckoutBtn = document.getElementById("startCheckoutBtn");
const billingFeedback = document.getElementById("billingFeedback");

const workshopLinkBtn = document.getElementById("workshopLinkBtn");
const billingEmailRequestForm = document.getElementById("billingEmailRequestForm");
const altBillingEmail = document.getElementById("altBillingEmail");
const altBillingNote = document.getElementById("altBillingNote");
const submitBillingLinkBtn = document.getElementById("submitBillingLinkBtn");
const altEmailFeedback = document.getElementById("altEmailFeedback");

const sketchCountText = document.getElementById("sketchCountText");
const sketchesContainer = document.getElementById("sketchesContainer");

const sketchModal = document.getElementById("sketchModal");
const modalTitle = document.getElementById("modalTitle");
const modalMeta = document.getElementById("modalMeta");
const modalImage = document.getElementById("modalImage");
const modalNote = document.getElementById("modalNote");
const modalOpenOriginal = document.getElementById("modalOpenOriginal");
const closeModalBtn = document.getElementById("closeModalBtn");

// Practice Diary (#justdidit) DOM References
const weeklyGoalGroup = document.getElementById("weeklyGoalGroup");
const diaryCheckInBtn = document.getElementById("diaryCheckInBtn");
const diaryNoteForm = document.getElementById("diaryNoteForm");
const diaryNoteInput = document.getElementById("diaryNoteInput");
const diarySaveNoteBtn = document.getElementById("diarySaveNoteBtn");
const diaryToggleDetailsBtn = document.getElementById("diaryToggleDetailsBtn");
const diaryDetailsHint = document.getElementById("diaryDetailsHint");
const diaryDetailsPanel = document.getElementById("diaryDetailsPanel");
const diaryEditorDateTitle = document.getElementById("diaryEditorDateTitle");
const diaryBackToTodayBtn = document.getElementById("diaryBackToTodayBtn");
const diaryDatePicker = document.getElementById("diaryDatePicker");
const diaryDetailsForm = document.getElementById("diaryDetailsForm");
const diaryTimeInput = document.getElementById("diaryTimeInput");
const diaryTimeNowBtn = document.getElementById("diaryTimeNowBtn");
const diaryDurationGroup = document.getElementById("diaryDurationGroup");
const diaryMethodGroup = document.getElementById("diaryMethodGroup");
const diaryDetailNoteInput = document.getElementById("diaryDetailNoteInput");
const diarySaveDetailsBtn = document.getElementById("diarySaveDetailsBtn");
const diaryCloseDetailsBtn = document.getElementById("diaryCloseDetailsBtn");
const diaryFeedback = document.getElementById("diaryFeedback");
const weekRhythmBar = document.getElementById("weekRhythmBar");
const diaryStreakValue = document.getElementById("diaryStreakValue");
const diaryVelocityValue = document.getElementById("diaryVelocityValue");
const diaryVelocityDelta = document.getElementById("diaryVelocityDelta");
const diaryMonthValue = document.getElementById("diaryMonthValue");
const diaryMonthLabel = document.getElementById("diaryMonthLabel");
const diaryPaceValue = document.getElementById("diaryPaceValue");
const diaryPaceStatus = document.getElementById("diaryPaceStatus");
const diaryPatternsLine = document.getElementById("diaryPatternsLine");
const diaryTotalCount = document.getElementById("diaryTotalCount");
const diaryHistoryList = document.getElementById("diaryHistoryList");
const diaryShowAllBtn = document.getElementById("diaryShowAllBtn");
const legacyClaimedNotice = document.getElementById("legacyClaimedNotice");
const legacyImportDetails = document.getElementById("legacyImportDetails");
const legacyClaimForm = document.getElementById("legacyClaimForm");
const legacyHandleInput = document.getElementById("legacyHandleInput");
const legacyClaimBtn = document.getElementById("legacyClaimBtn");
const legacyClaimFeedback = document.getElementById("legacyClaimFeedback");

let selectedPaceKey = "25";
let selectedSwitchPaceKey = "50";
let currentMemberPaceValue = 0;
let currentDisplayName = "Practitioner";
let currentAuthUser = null;
let unsubscribeProfile = null;
let unsubscribeDiary = null;
let lastSyncedUid = null;

// Practice Diary state
let practiceEntries = [];
let practiceDiaryLoaded = false;
let currentWeeklyGoal = 5;
let showAllHistory = false;
let diaryBusy = false;
let lastLoadedTodayNote = "";
let detailsOpen = false;
let editingDateStr = getLocalDateStr();
let detailDraft = {
  practiceTime: "",
  durationMin: null,
  method: "",
  sleep: null,
  stress: null,
  focus: null,
  feelingAfter: null,
  note: ""
};

const DIARY_SOURCE_LABELS = {
  manual: "Manual",
  shala: "Shala",
  shala_wall: "Shala Wall",
  shala_live: "Shala Live",
  shala_replay: "Shala Replay",
  shala_map: "Shala Map",
  studio: "Studio",
  looper: "Looper",
  youtube_legacy: "YouTube"
};

function showBanner(text, variant = "") {
  bannerSlot.textContent = text;
  bannerSlot.className = `banner${variant ? ` is-${variant}` : ""}`;
  bannerSlot.hidden = false;
}

function setFeedback(el, text, isError = false) {
  if (!text) {
    el.hidden = true;
    el.textContent = "";
    el.classList.remove("is-error");
    return;
  }
  el.textContent = text;
  el.classList.toggle("is-error", isError);
  el.hidden = false;
}

function formatEur(amount) {
  const num = Number(amount || 0);
  return `€${Number.isInteger(num) ? num.toLocaleString("en-IE") : num.toFixed(2)}`;
}

function formatPaceLabel(monthlyPaceEUR) {
  if (monthlyPaceEUR === "70_local") return "€70 Studio";
  const num = Number(monthlyPaceEUR || 0);
  if (num <= 0) return "None";
  if (num === 5) return "€5 Firewood";
  return `€${num} / mo`;
}

function formatStatusLabel(status, isPillar) {
  if (isPillar && status === "active") return "Lifetime";
  switch (status) {
    case "active":
      return "Active";
    case "grandfathered":
      return "Grandfathered";
    case "past_due":
      return "Needs attention";
    default:
      return BETA_OPEN_ACCESS ? "Open Beta" : "Not active";
  }
}

function formatDateFromTimestamp(ts) {
  if (!ts) return "";
  let date = null;
  if (typeof ts.toDate === "function") {
    date = ts.toDate();
  } else if (typeof ts === "number" && ts > 0) {
    date = new Date(ts);
  }
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

function renderPaceOptions() {
  paceGrid.textContent = "";
  MONTHLY_PACES.forEach((pace) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pace-option";
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(pace.key === selectedPaceKey));

    const left = document.createElement("span");
    const title = document.createElement("span");
    title.className = "pace-option-title";
    title.textContent = pace.title;
    const desc = document.createElement("span");
    desc.className = "pace-option-desc";
    desc.textContent = pace.desc;
    left.appendChild(title);
    left.appendChild(desc);

    const price = document.createElement("span");
    price.className = "pace-option-price";
    price.textContent = `€${pace.amountEUR}/mo`;

    btn.appendChild(left);
    btn.appendChild(price);
    btn.addEventListener("click", () => {
      selectedPaceKey = pace.key;
      renderPaceOptions();
      startCheckoutBtn.textContent = `Start €${pace.amountEUR}/month in Stripe`;
    });

    paceGrid.appendChild(btn);
  });

  const activePace = MONTHLY_PACES.find((p) => p.key === selectedPaceKey) || MONTHLY_PACES[0];
  startCheckoutBtn.textContent = `Start €${activePace.amountEUR}/month in Stripe`;
}

function getCurrentPaceKey(paceVal) {
  if (paceVal === "70_local") return "70_local";
  const num = Number(paceVal || 0);
  if (num === 10 || num === 25 || num === 50 || num === 100) return String(num);
  return "";
}

function renderSwitchPaceOptions() {
  switchPaceGrid.textContent = "";
  const currentKey = getCurrentPaceKey(currentMemberPaceValue);
  const currentNum = currentMemberPaceValue === "70_local" ? 70 : Number(currentMemberPaceValue || 0);

  MONTHLY_PACES.forEach((pace) => {
    const isCurrent = pace.key === currentKey;
    const isSelected = pace.key === selectedSwitchPaceKey;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pace-option";
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(isSelected));

    const left = document.createElement("span");
    const title = document.createElement("span");
    title.className = "pace-option-title";
    title.textContent = isCurrent ? `${pace.title} (Current)` : pace.title;
    const desc = document.createElement("span");
    desc.className = "pace-option-desc";
    desc.textContent = pace.desc;
    left.appendChild(title);
    left.appendChild(desc);

    const price = document.createElement("span");
    price.className = "pace-option-price";
    price.textContent = `€${pace.amountEUR}/mo`;

    btn.appendChild(left);
    btn.appendChild(price);
    btn.addEventListener("click", () => {
      selectedSwitchPaceKey = pace.key;
      renderSwitchPaceOptions();
    });

    switchPaceGrid.appendChild(btn);
  });

  const targetPace = MONTHLY_PACES.find((p) => p.key === selectedSwitchPaceKey) || MONTHLY_PACES[0];
  const sameAsCurrent = targetPace.key === currentKey;
  confirmSwitchPaceBtn.disabled = sameAsCurrent;
  if (sameAsCurrent) {
    confirmSwitchPaceBtn.textContent = "Already on this pace";
  } else if (targetPace.amountEUR > currentNum) {
    confirmSwitchPaceBtn.textContent = `Upgrade to €${targetPace.amountEUR}/month`;
  } else {
    confirmSwitchPaceBtn.textContent = `Switch to €${targetPace.amountEUR}/month`;
  }
}

function renderAvatar(name, photoURL) {
  avatarFrame.textContent = "";
  if (photoURL && photoURL.startsWith("https://")) {
    const img = document.createElement("img");
    img.src = photoURL;
    img.alt = name;
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => {
      avatarFrame.textContent = (name || "P").trim().charAt(0).toUpperCase();
    });
    avatarFrame.appendChild(img);
  } else {
    avatarFrame.textContent = (name || "P").trim().charAt(0).toUpperCase();
  }
}

function renderMilestones(totalEUR, isPillar) {
  milestoneRow.textContent = "";
  MEMBER_MILESTONES.forEach((step) => {
    const reached = isPillar ? true : totalEUR >= step.amountEUR;
    const li = document.createElement("li");
    li.className = `milestone-step${reached ? " is-reached" : ""}`;

    const head = document.createElement("span");
    head.className = "milestone-head";

    const mark = createStandingMarkElement(step.key, { size: 14 });
    if (mark) head.appendChild(mark);

    const text = document.createElement("span");
    text.textContent = `€${step.amountEUR.toLocaleString("en-IE")} · ${step.label}`;
    head.appendChild(text);

    const note = document.createElement("span");
    note.className = "milestone-note";
    note.textContent = step.note;

    li.appendChild(head);
    li.appendChild(note);
    milestoneRow.appendChild(li);
  });
}

function renderAccessSummary(data, standing) {
  if (!accessList) return;
  accessList.textContent = "";

  const access = getAccessFlags(data);

  const items = [
    {
      title: "Digital Shala",
      sub: "Looper, FV Studio, Community & group broadcasts",
      state: access.hasDigitalShala
        ? access.isPaidMember
          ? "Included"
          : "Included (Open Beta)"
        : "From €10/mo",
      included: access.hasDigitalShala
    },
    {
      title: "Ongoing Student Training",
      sub: "Full teaching know-how & ongoing study space",
      state: standing.studentTrainingLabel,
      included: access.hasStudentTraining
    },
    {
      title: "Live Online Mysore",
      sub: "Daily guided practice room in The Shala",
      state: access.hasOnlineMysore ? "Included" : "At €50+/mo",
      included: access.hasOnlineMysore
    },
    {
      title: "Tallinn Studio Mysore",
      sub: "In-person studio practice in Tallinn",
      state: access.hasTallinnStudio ? "Included" : "€70 Studio pace",
      included: access.hasTallinnStudio
    },
    {
      title: "€1,500 Lifetime Digital Cap",
      sub: "Digital Shala & Student Training drop to €5/mo",
      state: access.hasLifetimeCap
        ? "Reached (€5/mo optional)"
        : `${formatEur(access.remainingTowardCapEUR)} remaining`,
      included: access.hasLifetimeCap
    }
  ];

  items.forEach((item) => {
    const li = document.createElement("li");
    li.className = "access-row";

    const left = document.createElement("div");
    const title = document.createElement("span");
    title.className = "access-title";
    title.textContent = item.title;
    const sub = document.createElement("span");
    sub.className = "access-sub";
    sub.textContent = item.sub;
    left.appendChild(title);
    left.appendChild(sub);

    const state = document.createElement("span");
    state.className = `access-state${item.included ? " is-included" : ""}`;
    state.textContent = item.state;

    li.appendChild(left);
    li.appendChild(state);
    accessList.appendChild(li);
  });
}

function renderProfileData(user, profile) {
  const data = profile || {};
  const displayName = data.username || user.displayName || user.email.split("@")[0];
  const email = data.email || user.email || "";
  const status = data.subscriptionStatus || (data.tier === "member" ? "active" : "free");
  const isPillar = Boolean(data.isPillar);
  const equityEUR = Math.max(0, Number(data.equityLedgerEUR || 0));
  const paceVal = data.monthlyPaceEUR || 0;
  const streamsLeft = Number(data.privateStreamsRemaining || 0);
  const standing = getMemberStanding(data);

  const identityRole =
    data.role === "teacher"
      ? "Teacher"
      : data.role === "ambassador" || data.isAmbassador
      ? "Ambassador"
      : standing.label;

  currentDisplayName = displayName;
  renderAvatar(displayName, data.photoURL || user.photoURL || "");
  memberName.textContent = displayName;

  memberStandingSlot.textContent = "";
  const standingMark = createStandingMarkElement(standing.key, { size: 18 });
  if (standingMark) {
    memberStandingSlot.appendChild(standingMark);
    memberStandingSlot.hidden = false;
  } else {
    memberStandingSlot.hidden = true;
  }

  memberMeta.textContent = `${email} · ${identityRole} · ${formatStatusLabel(status, isPillar)}`;

  // Support & Lifetime Digital Cap Progress
  const pct = Math.min(100, Math.round((equityEUR / LIFETIME_CAP_EUR) * 100));
  equityAmountValue.textContent = formatEur(equityEUR);
  equityPercentText.textContent = `${pct}%`;
  equityProgressBar.setAttribute("aria-valuenow", String(Math.min(equityEUR, LIFETIME_CAP_EUR)));
  equityProgressFill.style.width = `${pct}%`;
  renderMilestones(equityEUR, isPillar);

  const remainingEUR = Math.max(0, LIFETIME_CAP_EUR - equityEUR);
  const numericPace = paceVal === "70_local" ? 70 : Number(paceVal || 0);

  if (isPillar || remainingEUR <= 0) {
    equityNarrative.textContent =
      "You have reached the €1,500 lifetime digital cap. Your ongoing Student Training and digital Shala access continue permanently for the €5/month Firewood Fee. Live online and Tallinn studio Mysore remain separate.";
  } else if (numericPace > 0) {
    const monthsLeft = Math.ceil(remainingEUR / numericPace);
    equityNarrative.textContent = `${formatEur(remainingEUR)} remaining toward the €1,500 lifetime digital cap (about ${monthsLeft} month${monthsLeft === 1 ? "" : "s"} at €${numericPace}/mo). At €1,500, digital Shala drops to €5/month forever—live online and Tallinn studio Mysore remain separate. Monthly support counts; one-time workshops do not.`;
  } else {
    equityNarrative.textContent = `${formatEur(remainingEUR)} remaining toward the €1,500 lifetime digital cap. Every monthly contribution counts toward €1,500, after which digital Shala drops to €5/month forever (live online and Tallinn studio Mysore remain separate). Ongoing Student Training opens at €50+/mo or €500 total support.`;
  }

  // Metric Strip
  metricStatus.textContent = formatStatusLabel(status, isPillar);
  metricPace.textContent = formatPaceLabel(paceVal);
  metricTraining.textContent = standing.studentTrainingLabel;
  metricTraining.classList.toggle("is-muted", !standing.hasStudentTrainingAccess);
  metricStreams.textContent = String(streamsLeft);
  renderAccessSummary(data, standing);

  // Renewal / Cancel Meta
  const renewalDate = formatDateFromTimestamp(data.currentPeriodEnd);
  if (renewalDate && status === "active") {
    renewalMeta.textContent = data.cancelAtPeriodEnd
      ? `Ends on ${renewalDate}`
      : `Renews ${renewalDate}`;
  } else {
    renewalMeta.textContent = "";
  }

  // Billing Controls
  currentMemberPaceValue = paceVal;
  const hasStripeManagedSub = status === "active" || status === "past_due";
  if (hasStripeManagedSub || status === "grandfathered") {
    activeBillingBox.hidden = false;
    choosePaceBox.hidden = true;

    if (status === "grandfathered" && !data.stripeCustomerId) {
      activeBillingSummary.textContent =
        "Your Tallinn local studio membership is grandfathered into full School of Lila access.";
      managePortalBtn.hidden = true;
      toggleSwitchPaceBtn.hidden = true;
      switchPacePanel.hidden = true;
    } else {
      managePortalBtn.hidden = false;
      const canSwitchInApp = status === "active" && Boolean(data.stripeCustomerId);
      toggleSwitchPaceBtn.hidden = !canSwitchInApp;
      if (!canSwitchInApp) switchPacePanel.hidden = true;
      activeBillingSummary.textContent =
        status === "past_due"
          ? "Your last Stripe renewal needs attention. Open Manage Membership to update your card."
          : `You are currently on ${formatPaceLabel(paceVal)}. Use Manage Membership to update your card, download invoices, or cancel—or change your monthly pace directly below.`;
    }

    pillarSwitchBtn.hidden = !(isPillar && numericPace !== 5);
    if (!switchPacePanel.hidden) {
      renderSwitchPaceOptions();
    }
  } else {
    activeBillingBox.hidden = true;
    switchPacePanel.hidden = true;
    choosePaceBox.hidden = false;
  }

  // Practice Diary preferences & legacy claim status
  const savedGoal = Number(data.weeklyPracticeGoal);
  currentWeeklyGoal =
    Number.isFinite(savedGoal) && savedGoal >= 3 && savedGoal <= 7 ? Math.round(savedGoal) : 5;
  renderWeeklyGoalButtons();
  renderPracticeDiary();

  if (data.legacyJustDidItClaimed) {
    const handleText = data.legacyYoutubeHandle ? ` (${data.legacyYoutubeHandle})` : "";
    legacyClaimedNotice.textContent = `YouTube #justdidit history imported${handleText}.`;
    legacyClaimedNotice.hidden = false;
    legacyImportDetails.hidden = true;
  } else {
    legacyClaimedNotice.hidden = true;
    legacyImportDetails.hidden = false;
  }
}

function formatDiaryDateLabel(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const todayStr = getLocalDateStr();
  if (dateStr === todayStr) {
    return `Today · ${dt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
  }
  return dt.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: dt.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined
  });
}

function formatSourceTags(sources = []) {
  return sources
    .map((src) => DIARY_SOURCE_LABELS[src] || src)
    .join(" · ");
}

function renderWeeklyGoalButtons() {
  if (!weeklyGoalGroup) return;
  const buttons = weeklyGoalGroup.querySelectorAll(".goal-btn");
  buttons.forEach((btn) => {
    const val = Number(btn.dataset.goal);
    btn.setAttribute("aria-checked", String(val === currentWeeklyGoal));
  });
}

function formatEntryMetricsLine(metrics) {
  if (!metrics || typeof metrics !== "object") return "";
  const parts = [];
  if (typeof metrics.practiceTime === "string" && metrics.practiceTime.trim()) {
    parts.push(metrics.practiceTime.trim());
  }
  if (typeof metrics.durationMin === "number" && metrics.durationMin > 0) {
    parts.push(`${metrics.durationMin}m`);
  }
  if (typeof metrics.method === "string" && metrics.method.trim()) {
    parts.push(metrics.method.trim());
  }
  if (typeof metrics.sleep === "number") parts.push(`Rested ${metrics.sleep}/5`);
  if (typeof metrics.stress === "number") parts.push(`Stress ${metrics.stress}/5`);
  if (typeof metrics.focus === "number") parts.push(`Focus ${metrics.focus}/5`);
  if (typeof metrics.feelingAfter === "number") parts.push(`After ${metrics.feelingAfter}/5`);
  return parts.join(" · ");
}

function loadDetailsDraftForDate(dateStr, defaultTimeIfToday = false) {
  const todayStr = getLocalDateStr();
  editingDateStr = dateStr && dateStr <= todayStr ? dateStr : todayStr;
  const entry = practiceEntries.find((e) => e.date === editingDateStr) || null;
  const m = entry && entry.metrics && typeof entry.metrics === "object" ? entry.metrics : {};

  detailDraft = {
    practiceTime:
      typeof m.practiceTime === "string" && m.practiceTime.trim()
        ? m.practiceTime.trim()
        : defaultTimeIfToday && editingDateStr === todayStr
        ? getLocalTimeStr()
        : "",
    durationMin: typeof m.durationMin === "number" ? m.durationMin : null,
    method: typeof m.method === "string" ? m.method : "",
    sleep: typeof m.sleep === "number" ? m.sleep : null,
    stress: typeof m.stress === "number" ? m.stress : null,
    focus: typeof m.focus === "number" ? m.focus : null,
    feelingAfter: typeof m.feelingAfter === "number" ? m.feelingAfter : null,
    note: entry && typeof entry.note === "string" ? entry.note : ""
  };
  syncDetailsDrawerUI();
}

function syncDetailsDrawerUI() {
  const todayStr = getLocalDateStr();
  const isToday = editingDateStr === todayStr;

  diaryDetailsPanel.hidden = !detailsOpen;
  diaryToggleDetailsBtn.setAttribute("aria-expanded", String(detailsOpen));
  diaryToggleDetailsBtn.textContent = detailsOpen
    ? "− Hide practice details"
    : "+ Add practice details (optional)";

  diaryEditorDateTitle.textContent = isToday
    ? "Today’s practice details"
    : `Practice details · ${formatDiaryDateLabel(editingDateStr)}`;
  diaryBackToTodayBtn.hidden = isToday;
  diaryDatePicker.max = todayStr;
  diaryDatePicker.value = editingDateStr;

  diaryTimeInput.value = detailDraft.practiceTime || "";
  diaryDetailNoteInput.value = detailDraft.note || "";

  diaryDurationGroup.querySelectorAll(".chip-btn").forEach((btn) => {
    const val = Number(btn.dataset.duration);
    btn.setAttribute("aria-pressed", String(detailDraft.durationMin === val));
  });

  diaryMethodGroup.querySelectorAll(".chip-btn").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(detailDraft.method === btn.dataset.method));
  });

  diaryDetailsPanel.querySelectorAll(".diary-scale-row").forEach((row) => {
    const key = row.dataset.scaleKey;
    const currentVal = detailDraft[key];
    row.querySelectorAll(".scale-btn").forEach((btn) => {
      const val = Number(btn.dataset.val);
      btn.setAttribute("aria-pressed", String(currentVal === val));
    });
  });
}

function openDetailsEditorForDate(dateStr) {
  detailsOpen = true;
  loadDetailsDraftForDate(dateStr, dateStr === getLocalDateStr());
  setFeedback(diaryFeedback, "");
  diaryDetailsPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderPracticeDiary() {
  const stats = computePracticeStats(practiceEntries, currentWeeklyGoal);

  // 1-Tap Check-In Button
  diaryCheckInBtn.disabled = diaryBusy;
  diaryCheckInBtn.classList.toggle("is-logged", stats.isTodayLogged);
  diaryCheckInBtn.textContent = stats.isTodayLogged ? "Logged Today ✓" : "Just Did It Today";

  // Hint beside the details toggle
  const todayMetricsSummary = stats.todayEntry
    ? formatEntryMetricsLine(stats.todayEntry.metrics)
    : "";
  diaryDetailsHint.textContent = todayMetricsSummary || "Time, duration, sleep, stress, focus";

  // Keep note input synced with today's saved note unless user is actively typing
  const serverTodayNote = stats.todayEntry ? stats.todayEntry.note || "" : "";
  if (
    document.activeElement !== diaryNoteInput &&
    (diaryNoteInput.value === lastLoadedTodayNote || diaryNoteInput.value === "")
  ) {
    diaryNoteInput.value = serverTodayNote;
  }
  lastLoadedTodayNote = serverTodayNote;

  // Mon–Sun Week Rhythm Bar
  weekRhythmBar.textContent = "";
  stats.weekDays.forEach((day) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "week-day-btn";
    if (day.isToday) btn.classList.add("is-today");
    if (day.isLogged) btn.classList.add("is-logged");
    if (day.isFuture) btn.classList.add("is-future");
    btn.disabled = day.isFuture || diaryBusy;
    btn.setAttribute("aria-pressed", String(day.isLogged));
    btn.setAttribute(
      "aria-label",
      `${day.dayShort} ${day.dateStr}: ${day.isLogged ? "Logged" : "Not logged"}`
    );

    const shortEl = document.createElement("span");
    shortEl.className = "week-day-short";
    shortEl.textContent = day.dayShort;

    const numEl = document.createElement("span");
    numEl.className = "week-day-num";
    numEl.textContent = String(day.dayNum);

    const dotEl = document.createElement("span");
    dotEl.className = "week-day-dot";
    dotEl.setAttribute("aria-hidden", "true");

    btn.appendChild(shortEl);
    btn.appendChild(numEl);
    btn.appendChild(dotEl);

    if (!day.isFuture) {
      btn.addEventListener("click", () => handleToggleWeekDay(day));
    }
    weekRhythmBar.appendChild(btn);
  });

  // 4-Card Metric Strip
  diaryStreakValue.textContent = `${stats.activeStreak} ${stats.activeStreak === 1 ? "day" : "days"}`;

  diaryVelocityValue.textContent = `${stats.last7Count} ${stats.last7Count === 1 ? "day" : "days"}`;
  const deltaText =
    stats.velocityDelta > 0
      ? `+${stats.velocityDelta} vs prev 7d`
      : stats.velocityDelta < 0
      ? `${stats.velocityDelta} vs prev 7d`
      : "Steady vs prev 7d";
  diaryVelocityDelta.textContent = deltaText;
  diaryVelocityDelta.classList.toggle("is-positive", stats.velocityDelta > 0);

  diaryMonthValue.textContent = String(stats.thisMonthCount);
  diaryMonthLabel.textContent = stats.thisMonthLabel;

  diaryPaceValue.textContent = `${stats.weekCount}/${stats.weeklyGoal}`;
  diaryPaceStatus.textContent = stats.weekStatusLabel;
  diaryPaceStatus.classList.toggle("is-positive", stats.weekStatusLabel === "Target Met");

  // Quiet 30-Day Personal Patterns
  const p = stats.recentPatterns;
  if (p && p.detailedCount > 0) {
    const bits = [`Last 30d (${p.detailedCount} detailed)`];
    if (p.avgDurationMin !== null) bits.push(`Avg ${p.avgDurationMin} min`);
    if (p.topMethod) bits.push(p.topMethod);
    if (p.avgSleep !== null) bits.push(`Rested ${p.avgSleep}/5`);
    if (p.avgStress !== null) bits.push(`Stress ${p.avgStress}/5`);
    if (p.avgFocus !== null) bits.push(`Focus ${p.avgFocus}/5`);
    if (p.avgFeelingAfter !== null) bits.push(`After ${p.avgFeelingAfter}/5`);
    diaryPatternsLine.textContent = bits.join(" · ");
    diaryPatternsLine.hidden = false;
  } else {
    diaryPatternsLine.hidden = true;
  }

  // Practice History List
  diaryTotalCount.textContent = `${stats.totalDays} logged`;
  diaryHistoryList.textContent = "";

  if (!practiceDiaryLoaded) {
    const li = document.createElement("li");
    li.className = "diary-empty muted";
    li.textContent = "Loading your practice diary…";
    diaryHistoryList.appendChild(li);
    diaryShowAllBtn.hidden = true;
    return;
  }

  if (practiceEntries.length === 0) {
    const li = document.createElement("li");
    li.className = "diary-empty muted";
    li.textContent = "No sessions logged yet. Tap “Just Did It Today” after your next practice.";
    diaryHistoryList.appendChild(li);
    diaryShowAllBtn.hidden = true;
    return;
  }

  const visibleLimit = showAllHistory ? practiceEntries.length : 14;
  const visibleEntries = practiceEntries.slice(0, visibleLimit);

  visibleEntries.forEach((entry) => {
    const li = document.createElement("li");
    li.className = "diary-history-item";

    const top = document.createElement("div");
    top.className = "diary-history-top";

    const dateEl = document.createElement("span");
    dateEl.className = "diary-history-date";
    dateEl.textContent = formatDiaryDateLabel(entry.date);

    const right = document.createElement("span");
    right.className = "diary-history-right";

    const sourcesEl = document.createElement("span");
    sourcesEl.className = "diary-history-sources";
    sourcesEl.textContent = formatSourceTags(entry.sources);

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn-inline-link";
    editBtn.textContent = "Edit";
    editBtn.setAttribute("aria-label", `Edit practice details for ${entry.date}`);
    editBtn.addEventListener("click", () => openDetailsEditorForDate(entry.date));

    right.appendChild(sourcesEl);
    right.appendChild(editBtn);

    top.appendChild(dateEl);
    top.appendChild(right);
    li.appendChild(top);

    const metricsLine = formatEntryMetricsLine(entry.metrics);
    if (metricsLine) {
      const metricsEl = document.createElement("p");
      metricsEl.className = "diary-history-metrics";
      metricsEl.textContent = metricsLine;
      li.appendChild(metricsEl);
    }

    if (entry.note) {
      const noteEl = document.createElement("p");
      noteEl.className = "diary-history-note";
      noteEl.textContent = entry.note;
      li.appendChild(noteEl);
    }

    diaryHistoryList.appendChild(li);
  });

  if (practiceEntries.length > 14) {
    diaryShowAllBtn.hidden = false;
    diaryShowAllBtn.textContent = showAllHistory
      ? "Show recent 14 sessions"
      : `Show all ${practiceEntries.length} sessions`;
  } else {
    diaryShowAllBtn.hidden = true;
  }
}

async function handleToggleWeekDay(day) {
  if (!currentAuthUser || diaryBusy || day.isFuture) return;
  diaryBusy = true;
  setFeedback(diaryFeedback, "");
  renderPracticeDiary();

  try {
    if (day.hasManual) {
      const res = await unlogManualPracticeDay(day.dateStr, currentAuthUser.uid);
      if (!res.deletedDoc && res.remainingSources.length > 0) {
        setFeedback(
          diaryFeedback,
          `Removed manual check-in for ${day.dayShort}; your auto-logged ${formatSourceTags(res.remainingSources)} session remains.`
        );
      }
    } else if (day.hasAuto) {
      await logPracticeDay({ dateStr: day.dateStr, source: "manual", uid: currentAuthUser.uid });
      setFeedback(
        diaryFeedback,
        `Added manual check-in alongside your ${formatSourceTags(day.sources)} session.`
      );
    } else {
      await logPracticeDay({ dateStr: day.dateStr, source: "manual", uid: currentAuthUser.uid });
    }
  } catch (err) {
    setFeedback(diaryFeedback, err.message || "Could not update practice day.", true);
  } finally {
    diaryBusy = false;
    renderPracticeDiary();
  }
}

function openSketchModal(sketch) {
  modalTitle.textContent = sketch.sessionTitle || "Alignment sketch";
  const dateText = formatDateFromTimestamp(sketch.createdAtMs);
  modalMeta.textContent = dateText
    ? `${sketch.senderName} · ${dateText}`
    : sketch.senderName;
  modalImage.src = sketch.attachmentUrl;
  modalImage.alt = `${sketch.sessionTitle || "Mysore"} alignment sketch from ${sketch.senderName}`;
  modalOpenOriginal.href = sketch.attachmentUrl;
  if (sketch.text) {
    modalNote.textContent = sketch.text;
    modalNote.hidden = false;
  } else {
    modalNote.hidden = true;
  }
  sketchModal.hidden = false;
  closeModalBtn.focus();
}

function closeSketchModal() {
  sketchModal.hidden = true;
  modalImage.removeAttribute("src");
}

async function loadSketches(uid) {
  sketchesContainer.textContent = "";
  const loadingP = document.createElement("p");
  loadingP.className = "muted";
  loadingP.textContent = "Loading your sketches…";
  sketchesContainer.appendChild(loadingP);

  try {
    const sketches = await fetchMyMysoreSketches(uid);
    sketchCountText.textContent = String(sketches.length);
    sketchesContainer.textContent = "";

    if (sketches.length === 0) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent =
        "No Mysore alignment sketches yet. When Jocke or a teacher sends you a sketch in The Shala, it will appear here automatically.";
      sketchesContainer.appendChild(empty);
      return;
    }

    sketches.forEach((sketch) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "sketch-card";

      const thumb = document.createElement("div");
      thumb.className = "sketch-thumb";
      const img = document.createElement("img");
      img.src = sketch.attachmentUrl;
      img.alt = `${sketch.sessionTitle} sketch`;
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => {
        thumb.textContent = "Sketch unavailable";
      });
      thumb.appendChild(img);

      const body = document.createElement("div");
      body.className = "sketch-body";

      const title = document.createElement("p");
      title.className = "sketch-title";
      title.textContent = sketch.sessionTitle || "Mysore Practice";

      const meta = document.createElement("p");
      meta.className = "sketch-meta";
      const dateStr = formatDateFromTimestamp(sketch.createdAtMs);
      meta.textContent = dateStr
        ? `${sketch.senderName} · ${dateStr}`
        : sketch.senderName;

      body.appendChild(title);
      body.appendChild(meta);
      card.appendChild(thumb);
      card.appendChild(body);
      card.addEventListener("click", () => openSketchModal(sketch));
      sketchesContainer.appendChild(card);
    });
  } catch (err) {
    console.error("Failed to load sketches:", err);
    sketchesContainer.textContent = "";
    const errP = document.createElement("p");
    errP.className = "muted";
    errP.textContent = "Could not load Mysore sketches right now.";
    sketchesContainer.appendChild(errP);
  }
}

async function runStripeSync(showMessage = false) {
  syncBillingBtn.disabled = true;
  syncBillingBtn.textContent = "Syncing…";
  setFeedback(billingFeedback, "");

  try {
    const result = await syncStripeOnLogin();
    if (showMessage) {
      if (result.linked) {
        setFeedback(
          billingFeedback,
          `Stripe synced — ${formatEur(result.equityLedgerEUR)} credited toward your €1,500 lifetime cap.`
        );
      } else {
        setFeedback(
          billingFeedback,
          "No Stripe subscription found for this login email yet. If you pay under another email, use the link request below."
        );
      }
    }
  } catch (err) {
    if (showMessage) {
      setFeedback(billingFeedback, err.message || "Could not reach Stripe sync.", true);
    }
  } finally {
    syncBillingBtn.disabled = false;
    syncBillingBtn.textContent = "Sync Stripe status";
  }
}

// Configure Workshop Custom-Amount Link
if (WORKSHOP_PAYMENT_LINK_URL && WORKSHOP_PAYMENT_LINK_URL.startsWith("https://")) {
  workshopLinkBtn.href = WORKSHOP_PAYMENT_LINK_URL;
} else {
  workshopLinkBtn.addEventListener("click", (e) => {
    e.preventDefault();
    setFeedback(
      billingFeedback,
      "Set WORKSHOP_PAYMENT_LINK_URL in public/profile/profile.js to your live Stripe custom-amount link.",
      false
    );
  });
}

// Handle Checkout Return Banners & Post-Login Return Destination
const urlParams = new URLSearchParams(window.location.search);
const pendingReturnTo = rememberReturnToPath(getReturnToPath(window.location.search));

function describeReturnDestination(path) {
  if (!path) return "";
  if (/^\/looper(\/|$)/i.test(path)) return "The Looper";
  if (/^\/studio(\/|$)/i.test(path)) return "FV Studio";
  if (/^\/shala(\/|$)/i.test(path)) return "The Shala";
  if (/^\/training(\/|$)/i.test(path)) return "Student Training";
  return "your previous page";
}

if (urlParams.get("checkout") === "success") {
  showBanner("Thank you — your Stripe membership is confirmed. Updating your profile now.", "success");
  window.history.replaceState({}, document.title, window.location.pathname);
} else if (urlParams.get("checkout") === "cancelled") {
  showBanner("Stripe Checkout was cancelled. No charges were made.");
  window.history.replaceState({}, document.title, window.location.pathname);
}

// Handle Incoming Passwordless Email Magic Link
async function handlePossibleEmailMagicLink() {
  if (!isEmailMagicLink(window.location.href)) return false;

  const savedEmail = getSavedMagicLinkEmail();
  if (savedEmail) {
    try {
      await completeEmailMagicLink(savedEmail, window.location.href);
      window.history.replaceState({}, document.title, window.location.pathname);
      return true;
    } catch (err) {
      setFeedback(authFeedback, err.message || "Could not complete email sign-in.", true);
    }
  }

  // Opened on another device: prompt for email confirmation
  magicLinkForm.hidden = true;
  completeLinkForm.hidden = false;
  return false;
}

// Event Listeners
googleSignInBtn.addEventListener("click", async () => {
  googleSignInBtn.disabled = true;
  setFeedback(authFeedback, "");
  try {
    await loginWithGoogle();
  } catch (err) {
    const code = err && err.code ? err.code : "";
    if (code !== "auth/popup-closed-by-user") {
      setFeedback(authFeedback, err.message || "Google sign-in failed.", true);
    }
  } finally {
    googleSignInBtn.disabled = false;
  }
});

magicLinkForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  magicLinkBtn.disabled = true;
  setFeedback(authFeedback, "");
  try {
    const baseContinueUrl = `${window.location.origin}${window.location.pathname}`;
    const continueUrl = pendingReturnTo
      ? `${baseContinueUrl}?returnTo=${encodeURIComponent(pendingReturnTo)}`
      : baseContinueUrl;
    const sentEmail = await sendEmailMagicLink(magicEmailInput.value, continueUrl);
    setFeedback(
      authFeedback,
      `Sign-in link sent to ${sentEmail}. Open the email on this device to continue.`
    );
  } catch (err) {
    setFeedback(authFeedback, err.message || "Could not send sign-in link.", true);
  } finally {
    magicLinkBtn.disabled = false;
  }
});

completeLinkForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  completeLinkBtn.disabled = true;
  setFeedback(authFeedback, "");
  try {
    await completeEmailMagicLink(completeEmailInput.value, window.location.href);
    window.history.replaceState({}, document.title, window.location.pathname);
    completeLinkForm.hidden = true;
    magicLinkForm.hidden = false;
  } catch (err) {
    setFeedback(authFeedback, err.message || "Could not complete email sign-in.", true);
  } finally {
    completeLinkBtn.disabled = false;
  }
});

headerSignOutBtn.addEventListener("click", () => {
  logoutUser();
});

syncBillingBtn.addEventListener("click", () => {
  runStripeSync(true);
});

startCheckoutBtn.addEventListener("click", async () => {
  startCheckoutBtn.disabled = true;
  setFeedback(billingFeedback, "");
  try {
    const res = await createCheckoutSession(selectedPaceKey);
    if (res && res.url) {
      window.location.assign(res.url);
    } else {
      throw new Error("Stripe Checkout URL was not returned.");
    }
  } catch (err) {
    setFeedback(billingFeedback, err.message || "Unable to open Stripe Checkout.", true);
    startCheckoutBtn.disabled = false;
  }
});

managePortalBtn.addEventListener("click", async () => {
  managePortalBtn.disabled = true;
  setFeedback(billingFeedback, "");
  try {
    const res = await createPortalSession();
    if (res && res.url) {
      window.location.assign(res.url);
    } else {
      throw new Error("Stripe Portal URL was not returned.");
    }
  } catch (err) {
    setFeedback(billingFeedback, err.message || "Unable to open Customer Portal.", true);
    managePortalBtn.disabled = false;
  }
});

toggleSwitchPaceBtn.addEventListener("click", () => {
  const opening = switchPacePanel.hidden;
  if (opening) {
    const currentKey = getCurrentPaceKey(currentMemberPaceValue);
    const nextDefault = MONTHLY_PACES.find((p) => p.key !== currentKey) || MONTHLY_PACES[0];
    selectedSwitchPaceKey = nextDefault.key;
    renderSwitchPaceOptions();
    switchPacePanel.hidden = false;
    setFeedback(billingFeedback, "");
  } else {
    switchPacePanel.hidden = true;
  }
});

cancelSwitchPaceBtn.addEventListener("click", () => {
  switchPacePanel.hidden = true;
});

confirmSwitchPaceBtn.addEventListener("click", async () => {
  confirmSwitchPaceBtn.disabled = true;
  confirmSwitchPaceBtn.textContent = "Updating pace…";
  setFeedback(billingFeedback, "");
  try {
    const res = await switchMonthlyPace(selectedSwitchPaceKey);
    if (res && res.switchedInPlace) {
      switchPacePanel.hidden = true;
      setFeedback(
        billingFeedback,
        res.isUpgrade
          ? `Upgraded to €${res.amountEUR}/month. The prorated difference has been billed and credited toward your €1,500 lifetime cap.`
          : `Monthly pace updated to €${res.amountEUR}/month. Your new amount will take effect on your next renewal.`
      );
    } else {
      throw new Error("Could not update your monthly pace.");
    }
  } catch (err) {
    setFeedback(billingFeedback, err.message || "Unable to change your monthly pace.", true);
    renderSwitchPaceOptions();
  }
});

pillarSwitchBtn.addEventListener("click", async () => {
  pillarSwitchBtn.disabled = true;
  setFeedback(billingFeedback, "");
  try {
    const res = await switchMonthlyPace("pillar_5");
    if (res && res.switchedInPlace) {
      setFeedback(
        billingFeedback,
        "Switched to the €5/month Firewood Fee. Your next renewal will be €5."
      );
      pillarSwitchBtn.disabled = false;
    } else if (res && res.url) {
      window.location.assign(res.url);
    } else {
      throw new Error("Could not switch to the €5 Firewood Fee.");
    }
  } catch (err) {
    setFeedback(billingFeedback, err.message || "Unable to switch to the €5 Firewood Fee.", true);
    pillarSwitchBtn.disabled = false;
  }
});

billingEmailRequestForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  submitBillingLinkBtn.disabled = true;
  setFeedback(altEmailFeedback, "");
  try {
    await submitBillingEmailLinkRequest(altBillingEmail.value, altBillingNote.value);
    altBillingEmail.value = "";
    altBillingNote.value = "";
    setFeedback(
      altEmailFeedback,
      "Request saved. Jocke will verify your Stripe email and link your support history."
    );
  } catch (err) {
    setFeedback(altEmailFeedback, err.message || "Could not submit request.", true);
  } finally {
    submitBillingLinkBtn.disabled = false;
  }
});

closeModalBtn.addEventListener("click", closeSketchModal);
sketchModal.addEventListener("click", (e) => {
  if (e.target === sketchModal) closeSketchModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !sketchModal.hidden) closeSketchModal();
});

// Inline Edit Display Name Listeners
editNameBtn.addEventListener("click", () => {
  editNameInput.value = currentDisplayName;
  setFeedback(editNameFeedback, "");
  editNameForm.hidden = false;
  editNameBtn.hidden = true;
  editNameInput.focus();
  editNameInput.select();
});

cancelNameBtn.addEventListener("click", () => {
  editNameForm.hidden = true;
  editNameBtn.hidden = false;
  setFeedback(editNameFeedback, "");
});

editNameForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentAuthUser) return;
  const nextName = editNameInput.value.trim();
  if (!nextName) {
    setFeedback(editNameFeedback, "Please enter a display name.", true);
    return;
  }

  saveNameBtn.disabled = true;
  saveNameBtn.textContent = "Saving…";
  setFeedback(editNameFeedback, "");

  try {
    const saved = await updateMemberDisplayName(currentAuthUser.uid, nextName);
    currentDisplayName = saved;
    memberName.textContent = saved;
    editNameForm.hidden = true;
    editNameBtn.hidden = false;
  } catch (err) {
    setFeedback(editNameFeedback, err.message || "Could not update display name.", true);
  } finally {
    saveNameBtn.disabled = false;
    saveNameBtn.textContent = "Save";
  }
});

// Practice Diary Event Listeners
diaryToggleDetailsBtn.addEventListener("click", () => {
  detailsOpen = !detailsOpen;
  if (detailsOpen) {
    loadDetailsDraftForDate(editingDateStr || getLocalDateStr(), true);
  } else {
    syncDetailsDrawerUI();
  }
});

diaryCloseDetailsBtn.addEventListener("click", () => {
  detailsOpen = false;
  syncDetailsDrawerUI();
});

diaryBackToTodayBtn.addEventListener("click", () => {
  loadDetailsDraftForDate(getLocalDateStr(), true);
});

diaryDatePicker.addEventListener("change", () => {
  const picked = diaryDatePicker.value;
  if (!picked) return;
  loadDetailsDraftForDate(picked, picked === getLocalDateStr());
});

diaryTimeInput.addEventListener("input", () => {
  detailDraft.practiceTime = diaryTimeInput.value;
});

diaryTimeNowBtn.addEventListener("click", () => {
  detailDraft.practiceTime = getLocalTimeStr();
  diaryTimeInput.value = detailDraft.practiceTime;
});

diaryDurationGroup.addEventListener("click", (e) => {
  const btn = e.target.closest(".chip-btn");
  if (!btn) return;
  const val = Number(btn.dataset.duration);
  detailDraft.durationMin = detailDraft.durationMin === val ? null : val;
  syncDetailsDrawerUI();
});

diaryMethodGroup.addEventListener("click", (e) => {
  const btn = e.target.closest(".chip-btn");
  if (!btn) return;
  const val = btn.dataset.method || "";
  detailDraft.method = detailDraft.method === val ? "" : val;
  syncDetailsDrawerUI();
});

diaryDetailsPanel.addEventListener("click", (e) => {
  const btn = e.target.closest(".scale-btn");
  if (!btn) return;
  const row = btn.closest(".diary-scale-row");
  if (!row) return;
  const key = row.dataset.scaleKey;
  if (!key) return;
  const val = Number(btn.dataset.val);
  detailDraft[key] = detailDraft[key] === val ? null : val;
  syncDetailsDrawerUI();
});

diaryDetailNoteInput.addEventListener("input", () => {
  detailDraft.note = diaryDetailNoteInput.value;
});

diaryDetailsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentAuthUser || diaryBusy) return;

  const targetDate = editingDateStr || getLocalDateStr();
  const todayStr = getLocalDateStr();
  if (targetDate > todayStr) {
    setFeedback(diaryFeedback, "Please choose today or a past date.", true);
    return;
  }

  diaryBusy = true;
  diarySaveDetailsBtn.disabled = true;
  diarySaveDetailsBtn.textContent = "Saving…";
  setFeedback(diaryFeedback, "");

  try {
    const cleanNote = diaryDetailNoteInput.value.trim();
    const metricsPayload = {
      practiceTime: detailDraft.practiceTime ? detailDraft.practiceTime.trim() : null,
      durationMin: detailDraft.durationMin !== null ? detailDraft.durationMin : null,
      method: detailDraft.method ? detailDraft.method : null,
      sleep: detailDraft.sleep !== null ? detailDraft.sleep : null,
      stress: detailDraft.stress !== null ? detailDraft.stress : null,
      focus: detailDraft.focus !== null ? detailDraft.focus : null,
      feelingAfter: detailDraft.feelingAfter !== null ? detailDraft.feelingAfter : null
    };

    await logPracticeDay({
      dateStr: targetDate,
      source: "manual",
      note: cleanNote,
      metrics: metricsPayload,
      uid: currentAuthUser.uid
    });

    if (targetDate === todayStr) {
      diaryNoteInput.value = cleanNote;
      lastLoadedTodayNote = cleanNote;
    }

    detailsOpen = false;
    syncDetailsDrawerUI();
    setFeedback(
      diaryFeedback,
      targetDate === todayStr
        ? "Practice details saved for today."
        : `Practice details saved for ${formatDiaryDateLabel(targetDate)}.`
    );
  } catch (err) {
    setFeedback(diaryFeedback, err.message || "Could not save practice details.", true);
  } finally {
    diaryBusy = false;
    diarySaveDetailsBtn.disabled = false;
    diarySaveDetailsBtn.textContent = "Save details";
    renderPracticeDiary();
  }
});

weeklyGoalGroup.addEventListener("click", async (e) => {
  const btn = e.target.closest(".goal-btn");
  if (!btn || !currentAuthUser) return;
  const nextGoal = Number(btn.dataset.goal);
  if (!Number.isFinite(nextGoal) || nextGoal === currentWeeklyGoal) return;

  const previousGoal = currentWeeklyGoal;
  currentWeeklyGoal = nextGoal;
  renderWeeklyGoalButtons();
  renderPracticeDiary();
  setFeedback(diaryFeedback, "");

  try {
    await updateWeeklyPracticeGoal(currentAuthUser.uid, nextGoal);
  } catch (err) {
    currentWeeklyGoal = previousGoal;
    renderWeeklyGoalButtons();
    renderPracticeDiary();
    setFeedback(diaryFeedback, err.message || "Could not save weekly target.", true);
  }
});

diaryCheckInBtn.addEventListener("click", async () => {
  if (!currentAuthUser || diaryBusy) return;
  const stats = computePracticeStats(practiceEntries, currentWeeklyGoal);
  const todayStr = stats.todayStr;
  const todaySources = stats.todayEntry ? stats.todayEntry.sources : [];
  const hasManual = todaySources.includes("manual");

  diaryBusy = true;
  setFeedback(diaryFeedback, "");
  renderPracticeDiary();

  try {
    if (hasManual) {
      const res = await unlogManualPracticeDay(todayStr, currentAuthUser.uid);
      if (!res.deletedDoc && res.remainingSources.length > 0) {
        setFeedback(
          diaryFeedback,
          `Manual check-in removed; your ${formatSourceTags(res.remainingSources)} session for today remains recorded.`
        );
      }
    } else {
      const noteValue = diaryNoteInput.value.trim();
      await logPracticeDay({
        dateStr: todayStr,
        source: "manual",
        note: noteValue ? noteValue : undefined,
        uid: currentAuthUser.uid
      });
    }
  } catch (err) {
    setFeedback(diaryFeedback, err.message || "Could not update today's check-in.", true);
  } finally {
    diaryBusy = false;
    renderPracticeDiary();
  }
});

diaryNoteForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentAuthUser || diaryBusy) return;

  diaryBusy = true;
  diarySaveNoteBtn.disabled = true;
  setFeedback(diaryFeedback, "");

  try {
    const todayStr = getLocalDateStr();
    const noteText = diaryNoteInput.value.trim();
    await logPracticeDay({
      dateStr: todayStr,
      source: "manual",
      note: noteText,
      uid: currentAuthUser.uid
    });
    lastLoadedTodayNote = noteText;
    setFeedback(
      diaryFeedback,
      noteText ? "Reflection saved for today." : "Today's reflection cleared."
    );
  } catch (err) {
    setFeedback(diaryFeedback, err.message || "Could not save note.", true);
  } finally {
    diaryBusy = false;
    diarySaveNoteBtn.disabled = false;
    renderPracticeDiary();
  }
});

diaryShowAllBtn.addEventListener("click", () => {
  showAllHistory = !showAllHistory;
  renderPracticeDiary();
});

legacyClaimForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentAuthUser) return;
  const rawHandle = legacyHandleInput.value.trim();
  if (!rawHandle) {
    setFeedback(legacyClaimFeedback, "Please enter your YouTube @handle.", true);
    return;
  }

  legacyClaimBtn.disabled = true;
  legacyClaimBtn.textContent = "Importing…";
  setFeedback(legacyClaimFeedback, "");

  try {
    const res = await claimLegacyJustDidIt(rawHandle);
    legacyHandleInput.value = "";
    const count = Number(res && res.importedCount ? res.importedCount : 0);
    setFeedback(
      diaryFeedback,
      `Imported ${count} historical #justdidit ${count === 1 ? "day" : "days"} from ${res.handle || rawHandle}.`
    );
  } catch (err) {
    setFeedback(
      legacyClaimFeedback,
      err.message || "Could not import YouTube history right now.",
      true
    );
  } finally {
    legacyClaimBtn.disabled = false;
    legacyClaimBtn.textContent = "Claim History";
  }
});

// Boot
renderPaceOptions();
handlePossibleEmailMagicLink();

onAuthChange(async (user) => {
  loadingView.hidden = true;

  if (unsubscribeProfile) {
    unsubscribeProfile();
    unsubscribeProfile = null;
  }
  if (unsubscribeDiary) {
    unsubscribeDiary();
    unsubscribeDiary = null;
  }

  currentAuthUser = user || null;

  if (!user) {
    lastSyncedUid = null;
    practiceEntries = [];
    practiceDiaryLoaded = false;
    showAllHistory = false;
    detailsOpen = false;
    editingDateStr = getLocalDateStr();
    lastLoadedTodayNote = "";
    diaryNoteInput.value = "";
    editNameForm.hidden = true;
    editNameBtn.hidden = false;
    setFeedback(editNameFeedback, "");
    syncDetailsDrawerUI();
    headerSignOutBtn.hidden = true;
    profileView.hidden = true;
    authView.hidden = false;
    if (pendingReturnTo && bannerSlot.hidden) {
      showBanner(`Sign in to continue to ${describeReturnDestination(pendingReturnTo)}.`);
    }
    return;
  }

  try {
    const initial = await ensureUserProfile(user);
    const redirectTarget = consumeReturnToPath(window.location.search);
    if (redirectTarget) {
      const guardKey = "lila_profile_return_guard";
      let recentlyReturned = false;
      try {
        const raw = window.sessionStorage.getItem(guardKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (
            parsed &&
            parsed.target === redirectTarget &&
            Date.now() - Number(parsed.at || 0) < 10000
          ) {
            recentlyReturned = true;
          }
        }
      } catch {
        recentlyReturned = false;
      }

      if (!recentlyReturned) {
        try {
          window.sessionStorage.setItem(
            guardKey,
            JSON.stringify({ target: redirectTarget, at: Date.now() })
          );
        } catch {
          // Ignore restricted storage
        }
        window.location.replace(redirectTarget);
        return;
      }

      showBanner(
        `You are signed in. Automatic return to ${describeReturnDestination(
          redirectTarget
        )} was paused to avoid a reload loop—use the top bar link to open it.`
      );
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    headerSignOutBtn.hidden = false;
    authView.hidden = true;
    profileView.hidden = false;
    renderProfileData(user, initial);
  } catch (err) {
    console.error("Error provisioning profile:", err);
    headerSignOutBtn.hidden = false;
    authView.hidden = true;
    profileView.hidden = false;
  }

  unsubscribeProfile = subscribeToUserProfile(
    user.uid,
    (profile) => {
      renderProfileData(user, profile);
    },
    (err) => {
      console.error("Profile listener error:", err);
    }
  );

  practiceDiaryLoaded = false;
  renderPracticeDiary();
  unsubscribeDiary = subscribeToPracticeDiary(
    user.uid,
    (entries) => {
      practiceEntries = entries;
      practiceDiaryLoaded = true;
      renderPracticeDiary();
    },
    (err) => {
      console.error("Practice diary listener error:", err);
      practiceDiaryLoaded = true;
      renderPracticeDiary();
      setFeedback(diaryFeedback, "Could not load your practice diary right now.", true);
    }
  );

  loadSketches(user.uid);

  if (lastSyncedUid !== user.uid) {
    lastSyncedUid = user.uid;
    runStripeSync(false);
  }
});
