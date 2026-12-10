export type RoomMode = 'mysore' | 'broadcast' | 'popup' | 'restream';
export type SessionStatus = 'scheduled' | 'live' | 'ended';
export type KeepArchiveOption = false | '24h' | 'permanent';
export type WallTag = 'ashtanga' | 'fv' | 'yf' | 'general';
export type WallFilter = 'all' | 'ashtanga' | 'fv' | 'yf' | 'sessions';
export type UserRole = 'member' | 'ambassador' | 'teacher';
export type MonthlyPace = 15 | 50 | 100 | '70_local';
export type HostSceneId = 'live_camera' | 'instrument_core' | 'live_integration';
export type InstrumentHook = 'fv_studio' | 'yf_studio';

export interface ShalaUserProfile {
  uid: string;
  username: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  isAmbassador?: boolean;
  isPillar: boolean;
  monthlyPaceEUR: MonthlyPace;
  equityLedgerEUR: number;
  nodeRoomId?: string;
  isSimulated?: boolean;
}

export interface GuestIdentity {
  guestId: string;
  displayName: string;
  sessionId: string;
  guestToken: string;
}

export interface LiveStatusDoc {
  isLive: boolean;
  activeSessionId: string | null;
  title: string;
  mode: RoomMode;
  hostName: string;
  updatedAt: number;
}

export interface ShalaSession {
  id: string;
  title: string;
  mode: RoomMode;
  status: SessionStatus;
  hostUid: string;
  hostName: string;
  scheduledAt: number; // Unix ms
  startedAt?: number;  // Unix ms
  endedAt?: number;    // Unix ms
  durationMin?: number;
  videoUrl?: string;
  keepArchive: KeepArchiveOption;
  allowCompanionCams: boolean;
  guestToken: string;
  maxParticipants: number;
  youtubeEgress: boolean;
  dailyFocus?: string;
  notes?: string;
}

export interface ChatMessage {
  id: string;
  uid: string; // uid or 'guest'
  displayName: string;
  text: string;
  createdAt: number;
  isHost?: boolean;
  guestToken?: string;
}

export interface MatPresence {
  id: string;
  uid: string;
  displayName: string;
  isGuest?: boolean;
  guestToken?: string;
  isHost?: boolean;
  camOn?: boolean;
  joinedAt: number;
}

export interface WallComment {
  id: string;
  uid: string;
  authorName: string;
  text: string;
  createdAt: number;
}

export interface ShalaWallPost {
  id: string;
  uid: string;
  authorName: string;
  tag: WallTag;
  text: string;
  linkedSessionId?: string;
  linkedSessionTitle?: string;
  linkedSessionTime?: number;
  linkedSessionMode?: RoomMode;
  createdAt: number;
  acknowledgements: string[]; // array of uids
  comments: WallComment[];
}

export interface LiveKitConfig {
  wsUrl: string;
  tokenEndpoint: string;
}

export interface DailyTheme {
  dayIndex: number;
  dayName: string;
  code: string;
  focus: string;
}

export const DAILY_FV30_THEMES: Record<number, DailyTheme> = {
  1: { dayIndex: 1, dayName: 'Monday', code: '6ABC', focus: 'Hip Openings' },
  2: { dayIndex: 2, dayName: 'Tuesday', code: '7ABC', focus: 'Core Strength' },
  3: { dayIndex: 3, dayName: 'Wednesday', code: '8ABC', focus: 'Arm Balances' },
  4: { dayIndex: 4, dayName: 'Thursday', code: '9ABC', focus: 'Forward Folds' },
  5: { dayIndex: 5, dayName: 'Friday', code: '10ABC', focus: 'Twists' },
  6: { dayIndex: 6, dayName: 'Saturday', code: '11ABC', focus: 'Deep Hip Openings' },
  0: { dayIndex: 0, dayName: 'Sunday', code: '12ABC', focus: 'Backbends' },
};

export function getTodayFV30Theme(): DailyTheme {
  return DAILY_FV30_THEMES[new Date().getDay()] || DAILY_FV30_THEMES[1];
}

export const ADMIN_EMAILS = new Set(['jockesalokorpi@gmail.com']);

// While building and testing core streaming, keep hosting/scheduling locked strictly to Admin.
// Flip to false when ready to unlock Ambassador & High-Tier Pop-Up hosting.
export const ADMIN_LOCKDOWN_MODE = true;

export function isAdmin(user: ShalaUserProfile | null): boolean {
  if (!user || !user.email) return false;
  return ADMIN_EMAILS.has(user.email.trim().toLowerCase());
}

export function canHostOfficial(user: ShalaUserProfile | null): boolean {
  if (!user) return false;
  if (isAdmin(user)) return true;
  if (ADMIN_LOCKDOWN_MODE) return false;
  return (
    user.role === 'teacher' ||
    user.role === 'ambassador' ||
    user.isAmbassador === true ||
    user.isPillar === true
  );
}

export function canUseCompanionCam(user: ShalaUserProfile | null): boolean {
  if (!user) return false;
  if (canHostOfficial(user)) return true;
  if (user.monthlyPaceEUR === '70_local') return true;
  return Number(user.monthlyPaceEUR) >= 50;
}

export function canHostPopUp(user: ShalaUserProfile | null): boolean {
  if (ADMIN_LOCKDOWN_MODE) return isAdmin(user);
  return canUseCompanionCam(user);
}

export function getAllowedModesForUser(user: ShalaUserProfile | null): RoomMode[] {
  if (canHostOfficial(user)) {
    return ['mysore', 'broadcast', 'restream', 'popup'];
  }
  if (canHostPopUp(user)) {
    return ['popup'];
  }
  return [];
}

export function getModeLabel(mode: RoomMode): string {
  switch (mode) {
    case 'mysore':
      return 'Mysore';
    case 'broadcast':
      return 'Broadcast';
    case 'restream':
      return 'Restream';
    case 'popup':
      return 'Pop-Up';
  }
}

export function getTagLabel(tag: WallTag): string {
  switch (tag) {
    case 'ashtanga':
      return 'Ashtanga';
    case 'fv':
      return 'Fullvinyasa';
    case 'yf':
      return 'YOGAFUNC';
    case 'general':
      return 'Practice';
  }
}

export function formatLocalTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

export function formatShortClock(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(ts));
}

export function generateShortToken(len = 8): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export interface LooperMixerPercent {
  Kick: number;
  Clack: number;
  Perc: number;
  Breath: number;
  Binaural: number;
  Drone: number;
  Nature: number;
  Instruction: number;
  mutes?: Record<string, boolean>;
}

export interface LooperStateSnapshot {
  isPlaying: boolean;
  bpm: number;
  scene: string;
  groove: string;
  stage: string;
  flowChainEnabled: boolean;
  carrierHz: number;
  drumVol: number;
  breathVol: number;
  binauralVol: number;
  droneVol: number;
  natureVol: number;
  droneWaveKey: string;
  modifiedScenes: Record<string, boolean>;
  assetsReady: boolean;
  mixer?: LooperMixerPercent;
}

export interface StreamMixState {
  enabled: boolean;
  tapped: boolean;
  gain: number;
  hasTrack: boolean;
  sampleRate: number;
  contextState: string;
}

export interface LooperBridgeAPI {
  init: () => void;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  togglePlay: () => Promise<void>;
  waitForAssetsReady: (timeoutMs?: number) => Promise<boolean>;
  getState: () => LooperStateSnapshot;
  getMixerPercent: () => LooperMixerPercent;
  setScene: (sceneKey: string, immediate?: boolean) => void;
  resetSceneToFactory: (sceneKey?: string) => boolean;
  setMasterGroove: (grooveKey: string) => void;
  setChannelPercent: (channel: string, value: number) => number;
  setChannelMuted: (channel: string, muted: boolean) => boolean;
  setQuickDrumLevel: (normVal: number) => void;
  toggleDrumSlotMute: (slot: string) => boolean | null;
  setDrumSlotEcho: (slot: string, normVal: number) => void;
  getDrumSlotsState: () => Record<string, { muted: boolean; echo: number }>;
  setDroneWave: (waveKey: string) => void;
  setDroneQuickMix: (presetLabel: string) => unknown;
  triggerNVChime: (type?: 'single' | 'double', startTime?: number | null) => void;
  getFlowChainConfig: () => {
    enabled: boolean;
    syncDrums: boolean;
    activeStage: string;
    stages: Record<string, { feel: string; freq: number; loops: number }>;
    carriers: Record<string, string>;
    feels: Record<string, string>;
  } | null;
  setFlowChainMeta: (enabled: boolean, syncDrums: boolean) => void;
  updateFlowChainStageConfig: (stageKey: string, field: string, val: string | number) => void;
  exportFlowChainCode: () => string;
  onStateChange: (cb: (state: LooperStateSnapshot) => void) => () => void;
  onSceneApplied: (cb: (payload: { scene: string; mixer: LooperMixerPercent }) => void) => () => void;
  getAudioContext: () => AudioContext | null;
  // Shala stream routing wire extensions
  setMixIntoStream?: (enabled: boolean) => MediaStream | null;
  setStreamMixGain?: (normVal: number) => number;
  getStreamMixState?: () => StreamMixState;
  getStreamAudioStream?: () => MediaStream | null;
  getStreamAudioTrack?: () => MediaStreamTrack | null;
  getMasterTapNode?: () => { ctx: AudioContext; node: AudioNode } | null;
  getAmbientTrackList?: () => Array<{ name: string; muted: boolean; level: number }>;
  setAmbientTrackMuted?: (name: string, muted: boolean) => boolean;
  setAmbientTrackPercent?: (name: string, pct: number) => number;
  onStreamMixChange?: (cb: (state: StreamMixState) => void) => () => void;
}

declare global {
  interface Window {
    LooperBridge?: LooperBridgeAPI;
  }
}
