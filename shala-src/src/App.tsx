/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  type ShalaUserProfile,
  type GuestIdentity,
  type LiveStatusDoc,
  type ShalaSession,
  type ShalaWallPost,
  type WallTag,
  canHostOfficial,
  generateShortToken,
} from './types/shala';
import {
  loginWithGoogle,
  completeRedirectLogin,
  logoutUser,
  fetchOrProvisionUserProfile,
  subscribeAuth,
  subscribeLiveStatus,
  subscribeSessions,
  createSession,
  updateSession,
  deleteSession,
  subscribeWallPosts,
  createWallPost,
  toggleWallAcknowledgement,
  addWallComment,
  deleteWallPost,
  onCloudSyncModeChange,
} from './lib/firebase';
import { TopBar } from './components/TopBar';
import { LiveStage } from './components/LiveStage';
import { ScheduleSection } from './components/ScheduleSection';
import { ScheduleModal, type ScheduleSessionInput } from './components/ScheduleModal';
import { ShalaWall } from './components/ShalaWall';
import { StudioLooperDrawer } from './components/StudioLooperDrawer';
import { GuestPassModal } from './components/GuestPassModal';

interface PendingGuestInvite {
  sessionId: string;
  guestToken: string;
}

function parseGuestInviteFromUrl(): PendingGuestInvite | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session');
    const guestToken = params.get('guest');
    if (sessionId && guestToken) {
      return { sessionId, guestToken };
    }
  } catch {
    // ignore malformed URLs
  }
  return null;
}

export default function App() {
  const initialInvite = useMemo(() => parseGuestInviteFromUrl(), []);

  // 100% Real Identity: Firebase Google Auth or Guest Pass (zero fake preview roles)
  const [authUser, setAuthUser] = useState<ShalaUserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [guest, setGuest] = useState<GuestIdentity | null>(null);
  const [pendingInvite, setPendingInvite] = useState<PendingGuestInvite | null>(initialInvite);

  // Real Shala data (zero seed placeholders)
  const [liveStatus, setLiveStatus] = useState<LiveStatusDoc | null>(null);
  const [sessions, setSessions] = useState<ShalaSession[]>([]);
  const [wallPosts, setWallPosts] = useState<ShalaWallPost[]>([]);
  const [isCloudFallback, setIsCloudFallback] = useState(false);

  // Active view & modals
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'stage' | 'schedule' | 'wall'>('stage');
  const [scheduleModalMode, setScheduleModalMode] = useState<'now' | 'later' | null>(null);
  const [looperOpen, setLooperOpen] = useState(false);
  const [isLooperMixActive, setIsLooperMixActive] = useState(false);
  const [looperSummary, setLooperSummary] = useState({
    isPlaying: false,
    label: 'FV Scene · Stage A (81 Hz) · 66 BPM',
  });

  const looperTrackHandlerRef = useRef<
    ((enabled: boolean, track: MediaStreamTrack | null) => void) | null
  >(null);

  const activeSession: ShalaSession | null = useMemo(() => {
    if (!activeSessionId) return null;
    return sessions.find((s) => s.id === activeSessionId) || null;
  }, [activeSessionId, sessions]);

  const isHostOfActiveSession = useMemo(() => {
    if (!activeSession || !authUser) return false;
    return activeSession.hostUid === authUser.uid || canHostOfficial(authUser);
  }, [activeSession, authUser]);

  // Complete any redirect login + subscribe to Firebase Auth
  useEffect(() => {
    completeRedirectLogin().then((profile) => {
      if (profile) {
        setAuthUser(profile);
        setGuest(null);
        setPendingInvite(null);
      }
    });

    const unsub = subscribeAuth(async (fbUser) => {
      if (!fbUser) {
        setAuthUser(null);
        return;
      }
      const profile = await fetchOrProvisionUserProfile(fbUser);
      setAuthUser(profile);
      setGuest(null);
      setPendingInvite(null);
    });
    return () => unsub();
  }, []);

  // Subscribe to Firestore collections (with clean local fallback if rules aren't deployed yet)
  useEffect(() => {
    const unsubLive = subscribeLiveStatus(setLiveStatus);
    const unsubSessions = subscribeSessions(setSessions);
    const unsubWall = subscribeWallPosts(setWallPosts);
    const unsubSync = onCloudSyncModeChange(setIsCloudFallback);
    return () => {
      unsubLive();
      unsubSessions();
      unsubWall();
      unsubSync();
    };
  }, []);

  const handleNavigate = useCallback(
    (section: 'stage' | 'schedule' | 'wall') => {
      setActiveSection(section);
      const targetId = section === 'stage' && !activeSessionId ? 'schedule' : section;
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [activeSessionId]
  );

  const handleGoogleLogin = async () => {
    setAuthError(null);
    try {
      const profile = await loginWithGoogle();
      if (profile) {
        setAuthUser(profile);
        setGuest(null);
        setPendingInvite(null);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Firebase blocked sign-in from this preview domain. Add "${window.location.hostname}" under Firebase Console → Authentication → Settings → Authorized domains, then refresh.`
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Your browser blocked the Google Sign-In popup. Allow popups for this site or open the app in a new tab and try again.'
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else {
        const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
        setAuthError(msg);
      }
      throw err;
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    setAuthUser(null);
  };

  const handleConfirmGuestPass = (displayName: string) => {
    if (!pendingInvite) return;
    const identity: GuestIdentity = {
      guestId: `guest_${generateShortToken(6)}`,
      displayName,
      sessionId: pendingInvite.sessionId,
      guestToken: pendingInvite.guestToken,
    };
    setGuest(identity);
    setPendingInvite(null);
    setActiveSessionId(pendingInvite.sessionId);
    setActiveSection('stage');
  };

  const handleDismissGuestPass = () => {
    setPendingInvite(null);
    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // ignore
    }
  };

  const handleCreateOrStartSession = async (input: ScheduleSessionInput) => {
    if (!authUser) return;
    const now = Date.now();

    const primarySession = await createSession({
      title: input.title,
      mode: input.mode,
      status: input.startNow ? 'live' : 'scheduled',
      hostUid: authUser.uid,
      hostName: authUser.username,
      scheduledAt: input.startNow ? now : input.scheduledAt,
      startedAt: input.startNow ? now : undefined,
      videoUrl: input.videoUrl,
      keepArchive: input.keepArchive,
      allowCompanionCams: input.allowCompanionCams,
      maxParticipants: input.maxParticipants,
      youtubeEgress: input.youtubeEgress,
      notes: input.notes,
    });

    if (input.createTimezoneWaves && input.mode === 'restream' && !input.startNow) {
      const hourMs = 60 * 60 * 1000;
      await Promise.all([
        createSession({
          title: `${input.title} (Americas East Wave)`,
          mode: 'restream',
          status: 'scheduled',
          hostUid: authUser.uid,
          hostName: authUser.username,
          scheduledAt: input.scheduledAt + 7 * hourMs,
          videoUrl: input.videoUrl,
          keepArchive: input.keepArchive,
          allowCompanionCams: input.allowCompanionCams,
          maxParticipants: input.maxParticipants,
          youtubeEgress: false,
          notes: input.notes || 'Synced time-zone wave (+7h).',
        }),
        createSession({
          title: `${input.title} (Americas West Wave)`,
          mode: 'restream',
          status: 'scheduled',
          hostUid: authUser.uid,
          hostName: authUser.username,
          scheduledAt: input.scheduledAt + 10 * hourMs,
          videoUrl: input.videoUrl,
          keepArchive: input.keepArchive,
          allowCompanionCams: input.allowCompanionCams,
          maxParticipants: input.maxParticipants,
          youtubeEgress: false,
          notes: input.notes || 'Synced time-zone wave (+10h).',
        }),
      ]);
    }

    if (input.announceOnWall) {
      const inferredTag: WallTag = input.title.toLowerCase().includes('yogafunc')
        ? 'yf'
        : input.mode === 'mysore'
        ? 'ashtanga'
        : 'fv';

      await createWallPost({
        uid: authUser.uid,
        authorName: authUser.username,
        tag: inferredTag,
        text: input.notes
          ? input.notes
          : input.startNow
          ? 'Doors are open now. Step onto the mat whenever you are ready.'
          : 'Join directly from this invitation card when doors open.',
        linkedSessionId: primarySession.id,
        linkedSessionTitle: primarySession.title,
        linkedSessionTime: primarySession.scheduledAt,
        linkedSessionMode: primarySession.mode,
      });
    }

    if (input.startNow) {
      setActiveSessionId(primarySession.id);
      setActiveSection('stage');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleGoLiveSession = async (session: ShalaSession) => {
    await updateSession(session.id, {
      status: 'live',
      startedAt: Date.now(),
    });
    setActiveSessionId(session.id);
    setActiveSection('stage');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEndSession = async (sessionId: string) => {
    await updateSession(sessionId, {
      status: 'ended',
      endedAt: Date.now(),
    });
    setActiveSessionId(null);
    setActiveSection('schedule');
  };

  const handleJoinSession = (session: ShalaSession) => {
    setActiveSessionId(session.id);
    setActiveSection('stage');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJumpToSession = (sessionId: string) => {
    const found = sessions.find((s) => s.id === sessionId);
    if (found) {
      setActiveSessionId(found.id);
      setActiveSection('stage');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      handleNavigate('schedule');
    }
  };

  const handleRegisterLooperTrackHandler = useCallback(
    (handler: (enabled: boolean, track: MediaStreamTrack | null) => void) => {
      looperTrackHandlerRef.current = handler;
    },
    []
  );

  const handleStreamMixToggled = useCallback(
    (enabled: boolean, track: MediaStreamTrack | null) => {
      setIsLooperMixActive(enabled);
      looperTrackHandlerRef.current?.(enabled, track);
    },
    []
  );

  const handleBottomQuickLooperPlay = async () => {
    if (!window.LooperBridge) return;
    await window.LooperBridge.togglePlay();
  };

  const pendingInviteSession = useMemo(() => {
    if (!pendingInvite) return null;
    return sessions.find((s) => s.id === pendingInvite.sessionId) || null;
  }, [pendingInvite, sessions]);

  return (
    <div className="min-h-screen bg-[#111312] text-[#E8E6DF] flex flex-col">
      <TopBar
        user={authUser}
        guest={guest}
        liveStatus={liveStatus}
        activeSection={activeSection}
        onNavigate={handleNavigate}
        onGoogleLogin={handleGoogleLogin}
        onLogout={handleLogout}
        onLeaveGuest={() => {
          setGuest(null);
          setActiveSessionId(null);
        }}
        onOpenLooper={() => setLooperOpen(true)}
        authError={authError}
        onClearAuthError={() => setAuthError(null)}
      />

      <main className="flex-1 w-full max-w-[1400px] mx-auto px-3 sm:px-5 pt-5 pb-24 space-y-10">
        {/* TOP ZONE: ACTIVE ROOM STAGE */}
        {activeSession && (
          <LiveStage
            session={activeSession}
            user={authUser}
            guest={guest}
            isHost={isHostOfActiveSession}
            isLooperMixActive={isLooperMixActive}
            isCloudFallback={isCloudFallback}
            onOpenLooper={() => setLooperOpen(true)}
            onEndSession={handleEndSession}
            onLeaveRoom={() => setActiveSessionId(null)}
            onUpdateSession={updateSession}
            onRegisterLooperTrackHandler={handleRegisterLooperTrackHandler}
          />
        )}

        {/* STAGE HERO + REAL SCHEDULE PANEL */}
        <ScheduleSection
          sessions={sessions}
          user={authUser}
          activeSessionId={activeSessionId}
          onJoinSession={handleJoinSession}
          onGoLiveSession={handleGoLiveSession}
          onDeleteSession={deleteSession}
          onOpenStartNow={() => setScheduleModalMode('now')}
          onOpenSchedule={() => setScheduleModalMode('later')}
          onOpenLooper={() => setLooperOpen(true)}
          onGoogleLogin={handleGoogleLogin}
        />

        {/* BOTTOM ZONE: THE SHALA WALL (Studio Noticeboard & Practice Log) */}
        <ShalaWall
          posts={wallPosts}
          sessions={sessions}
          user={authUser}
          onCreatePost={async ({ tag, text, linkedSession }) => {
            if (!authUser) return;
            await createWallPost({
              uid: authUser.uid,
              authorName: authUser.username,
              tag,
              text,
              linkedSessionId: linkedSession?.id,
              linkedSessionTitle: linkedSession?.title,
              linkedSessionTime: linkedSession?.scheduledAt,
              linkedSessionMode: linkedSession?.mode,
            });
          }}
          onToggleAck={async (postId, currentlyAcked) => {
            if (!authUser) return;
            await toggleWallAcknowledgement(postId, authUser.uid, currentlyAcked);
          }}
          onAddComment={async (postId, text) => {
            if (!authUser) return;
            await addWallComment(postId, {
              uid: authUser.uid,
              authorName: authUser.username,
              text,
            });
          }}
          onDeletePost={deleteWallPost}
          onJumpToSession={handleJumpToSession}
          onGoogleLogin={handleGoogleLogin}
        />
      </main>

      {/* FV Studio Sticky Bottom Transport & Looper Drawer Bar */}
      <footer className="fixed bottom-0 left-0 right-0 z-30 h-[58px] bg-[#1A1D1C]/92 backdrop-blur-md border-t border-[#E8E6DF]/[0.09] px-3 sm:px-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleBottomQuickLooperPlay}
            className={`min-h-[38px] px-3.5 rounded-[10px] border text-xs font-display font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              looperSummary.isPlaying
                ? 'bg-[#4A7C59]/25 border-[#65A879] text-[#B4E4C3]'
                : 'bg-[#222624] border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/50 text-[#E8E6DF]'
            }`}
          >
            {looperSummary.isPlaying ? 'Stop Looper' : 'Play Looper'}
          </button>

          <span className="hidden sm:inline font-mono-tabular text-xs text-[#A5A39B] truncate">
            {isLooperMixActive ? `Mixing into Stream · ${looperSummary.label}` : looperSummary.label}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden lg:flex items-center gap-4 text-xs text-[#72716A] mr-2">
            <a href="/looper/" className="hover:text-[#E8E6DF] transition-colors">
              Looper
            </a>
            <a href="/studio/" className="hover:text-[#E8E6DF] transition-colors">
              FV Studio
            </a>
            <a href="/yf/" className="hover:text-[#E8E6DF] transition-colors">
              YOGAFUNC
            </a>
          </div>

          <button
            type="button"
            onClick={() => setLooperOpen(true)}
            className={`min-h-[40px] px-4 rounded-[10px] border font-display text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              isLooperMixActive
                ? 'bg-[#4A7C59]/25 border-[#65A879] text-[#B4E4C3]'
                : 'bg-[#222624] border-[#C89D54]/35 hover:border-[#C89D54] text-[#C89D54]'
            }`}
          >
            <span>{isLooperMixActive ? 'Looper · Mixing' : 'Looper / Sound'}</span>
            <span aria-hidden="true">▴</span>
          </button>
        </div>
      </footer>

      {/* Always-mounted Studio Looper Drawer */}
      <StudioLooperDrawer
        isOpen={looperOpen}
        onClose={() => setLooperOpen(false)}
        canMixIntoStream={Boolean(activeSession && isHostOfActiveSession)}
        onStreamMixToggled={handleStreamMixToggled}
        onStateSummaryChange={setLooperSummary}
      />

      {/* Start Now / Schedule Modal */}
      {scheduleModalMode && authUser && (
        <ScheduleModal
          user={authUser}
          defaultStartNow={scheduleModalMode === 'now'}
          onClose={() => setScheduleModalMode(null)}
          onSubmit={handleCreateOrStartSession}
        />
      )}

      {/* Frictionless Guest Pass Modal (?session=...&guest=...) */}
      {pendingInvite && !authUser && !guest && (
        <GuestPassModal
          session={pendingInviteSession}
          sessionId={pendingInvite.sessionId}
          onConfirm={handleConfirmGuestPass}
          onDismiss={handleDismissGuestPass}
        />
      )}
    </div>
  );
}
