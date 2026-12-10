import React, { useState } from 'react';
import { Copy, Check, Sliders, Trash2, Calendar, Radio } from 'lucide-react';
import {
  type ShalaSession,
  type ShalaUserProfile,
  canHostOfficial,
  canHostPopUp,
  getModeLabel,
  formatLocalTime,
  getTodayFV30Theme,
} from '../types/shala';

interface ScheduleSectionProps {
  sessions: ShalaSession[];
  user: ShalaUserProfile | null;
  activeSessionId: string | null;
  onJoinSession: (session: ShalaSession) => void;
  onGoLiveSession: (session: ShalaSession) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onOpenStartNow: () => void;
  onOpenSchedule: () => void;
  onOpenLooper: () => void;
  onGoogleLogin: () => Promise<void>;
}

export const ScheduleSection: React.FC<ScheduleSectionProps> = ({
  sessions,
  user,
  activeSessionId,
  onJoinSession,
  onGoLiveSession,
  onDeleteSession,
  onOpenStartNow,
  onOpenSchedule,
  onOpenLooper,
  onGoogleLogin,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const todayTheme = getTodayFV30Theme();
  const canStartOrSchedule = Boolean(user && (canHostOfficial(user) || canHostPopUp(user)));

  const liveSessions = sessions.filter((s) => s.status === 'live');
  const upcomingSessions = sessions
    .filter((s) => s.status === 'scheduled')
    .sort((a, b) => a.scheduledAt - b.scheduledAt);
  const archiveSessions = sessions
    .filter((s) => s.status === 'ended' && s.keepArchive !== false)
    .sort((a, b) => (b.endedAt || b.scheduledAt) - (a.endedAt || a.scheduledAt));

  const copyGuestLink = (s: ShalaSession) => {
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}?session=${encodeURIComponent(s.id)}&guest=${encodeURIComponent(s.guestToken)}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedId(s.id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const canManageSession = (s: ShalaSession) => {
    if (!user) return false;
    return s.hostUid === user.uid || canHostOfficial(user);
  };

  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local time';

  return (
    <section id="schedule" className="space-y-5">
      {/* FV Studio Context Strip */}
      {!activeSessionId && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E8E6DF]/[0.09]">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#A5A39B]">
            <span>
              Today:{' '}
              <strong className="text-[#E8E6DF] font-semibold">
                {todayTheme.dayName} ({todayTheme.code} · {todayTheme.focus})
              </strong>
            </span>
            <span className="text-[#72716A]" aria-hidden="true">·</span>
            <span className="font-mono-tabular text-xs text-[#A5A39B]">{localTz}</span>
          </div>

          <div className="flex items-center gap-2">
            {canStartOrSchedule && (
              <>
                <button
                  type="button"
                  onClick={onOpenStartNow}
                  className="min-h-[38px] px-3.5 rounded-[10px] bg-[#C89D54] hover:opacity-90 text-[#111312] font-display text-xs font-bold transition-opacity cursor-pointer whitespace-nowrap"
                >
                  Go Live Now
                </button>
                <button
                  type="button"
                  onClick={onOpenSchedule}
                  className="min-h-[38px] px-3.5 rounded-[10px] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/50 text-[#E8E6DF] font-display text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  + Schedule Stream
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* FV Studio 2-Column Workspace Split (when not currently inside an active room) */}
      {!activeSessionId ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,0.95fr)] gap-5 items-start">
          {/* LEFT: 16:9 HIGH-DEFINITION ANALOG STAGE CARD */}
          <div className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[16px] overflow-hidden">
            <div className="relative aspect-video w-full shala-stage-backdrop flex flex-col justify-between p-5 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex items-center gap-2 font-mono-tabular text-[11px] uppercase tracking-[0.12em]">
                  {liveSessions.length > 0 ? (
                    <>
                      <span className="w-2 h-2 rounded-full bg-[#D9534F] shala-live-dot" />
                      <span className="text-[#F0C7B8] font-semibold">Live in The Shala</span>
                    </>
                  ) : (
                    <span className="text-[#C89D54]/85">The School of Lila · Main Room</span>
                  )}
                </div>

                {liveSessions.length > 0 && (
                  <span className="font-mono-tabular text-[11px] text-[#A5A39B]">
                    {getModeLabel(liveSessions[0].mode)} · {liveSessions[0].hostName}
                  </span>
                )}
              </div>

              <div className="my-auto py-4 max-w-lg space-y-3">
                <img
                  src="/assets/aistudio/fullvinyasa_logo_web_white_2028ac99.png"
                  alt="Fullvinyasa"
                  className="h-6 sm:h-8 w-auto opacity-90"
                  referrerPolicy="no-referrer"
                />

                <h1 className="text-xl sm:text-3xl font-bold text-[#E8E6DF] tracking-tight leading-tight">
                  {liveSessions.length > 0 ? liveSessions[0].title : 'The Shala'}
                </h1>

                <p className="text-xs sm:text-sm text-[#A5A39B] leading-relaxed">
                  {liveSessions.length > 0
                    ? `Hosted by ${liveSessions[0].hostName}. Step onto the mat whenever you are ready.`
                    : 'Live Mysore rooms, guided broadcasts, synced time-zone waves, and small-group practice pop-ups.'}
                </p>

                <div className="pt-2 flex flex-wrap items-center gap-2.5">
                  {liveSessions.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => onJoinSession(liveSessions[0])}
                      className="min-h-[44px] px-5 rounded-[10px] bg-[#C89D54] hover:opacity-90 text-[#111312] font-display text-sm font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Radio className="w-4 h-4" />
                      <span>Enter Live Room</span>
                    </button>
                  ) : user ? (
                    <>
                      {canStartOrSchedule && (
                        <button
                          type="button"
                          onClick={onOpenStartNow}
                          className="min-h-[44px] px-5 rounded-[10px] bg-[#C89D54] hover:opacity-90 text-[#111312] font-display text-sm font-bold cursor-pointer whitespace-nowrap"
                        >
                          Start Live Session
                        </button>
                      )}
                      {canStartOrSchedule && (
                        <button
                          type="button"
                          onClick={onOpenSchedule}
                          className="min-h-[44px] px-4 rounded-[10px] bg-[#222624]/90 border border-[#C89D54]/40 hover:border-[#C89D54] text-[#F4D599] font-display text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Schedule Stream
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onGoogleLogin().catch(() => {})}
                      className="min-h-[44px] px-5 rounded-[10px] bg-[#C89D54] hover:opacity-90 text-[#111312] font-display text-sm font-bold cursor-pointer whitespace-nowrap"
                    >
                      Sign in with Google
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onOpenLooper}
                    className="min-h-[44px] px-4 rounded-[10px] bg-[#1A1D1C]/80 border border-[#E8E6DF]/15 hover:border-[#C89D54]/60 text-[#E8E6DF] font-display text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Sliders className="w-4 h-4 text-[#C89D54]" />
                    <span>Looper &amp; Sound</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#72716A]">
                <span>66 BPM MASTER CLOCK READY</span>
                <span>{upcomingSessions.length} SCHEDULED</span>
              </div>
            </div>
          </div>

          {/* RIGHT: FV STUDIO BUILDER-STYLE SCHEDULE PANEL */}
          <aside className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[16px] p-5 space-y-4 min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#E8E6DF]">Schedule</h2>
                <p className="text-xs text-[#A5A39B] mt-0.5">
                  Auto-converted to {localTz}
                </p>
              </div>
              {canStartOrSchedule && (
                <button
                  type="button"
                  onClick={onOpenSchedule}
                  className="min-h-[34px] px-3 rounded-[8px] bg-[#222624] border border-[#C89D54]/35 hover:border-[#C89D54] text-[#C89D54] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  + Schedule
                </button>
              )}
            </div>

            {liveSessions.length === 0 && upcomingSessions.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-[12px] bg-[#141716] border border-[#E8E6DF]/[0.06] space-y-3">
                <Calendar className="w-5 h-5 text-[#72716A] mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[#E8E6DF]">No streams scheduled yet</p>
                  <p className="text-xs text-[#72716A] max-w-xs mx-auto">
                    {canStartOrSchedule
                      ? 'Schedule a Mysore room, live broadcast, synced restream wave, or pop-up whenever you are ready.'
                      : 'Sign in with Google to schedule a session or join upcoming rooms.'}
                  </p>
                </div>
                {canStartOrSchedule && (
                  <button
                    type="button"
                    onClick={onOpenSchedule}
                    className="min-h-[38px] px-4 rounded-[10px] bg-[#222624] border border-[#C89D54]/40 hover:border-[#C89D54] text-[#F4D599] text-xs font-semibold cursor-pointer"
                  >
                    Schedule your first stream
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#E8E6DF]/[0.08] border-t border-[#E8E6DF]/[0.08]">
                {[...liveSessions, ...upcomingSessions].map((s) => {
                  const isLive = s.status === 'live';
                  return (
                    <div key={s.id} className="py-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-tabular">
                            {isLive ? (
                              <span className="inline-flex items-center gap-1.5 text-[#F0C7B8] font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#D9534F] shala-live-dot" />
                                LIVE
                              </span>
                            ) : (
                              <span className="text-[#C89D54]">{formatLocalTime(s.scheduledAt)}</span>
                            )}
                            <span className="text-[#72716A]">·</span>
                            <span className="text-[#A5A39B]">{getModeLabel(s.mode)}</span>
                            <span className="text-[#72716A]">·</span>
                            <span className="text-[#A5A39B]">{s.hostName}</span>
                          </div>
                          <div className="text-sm font-semibold text-[#E8E6DF] mt-0.5 leading-snug">
                            {s.title}
                          </div>
                          {s.notes && (
                            <p className="text-xs text-[#A5A39B] mt-1 line-clamp-2">{s.notes}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {isLive ? (
                          <button
                            type="button"
                            onClick={() => onJoinSession(s)}
                            className="min-h-[36px] px-3.5 rounded-[8px] bg-[#C89D54] text-[#111312] font-display text-xs font-bold hover:opacity-90 cursor-pointer whitespace-nowrap"
                          >
                            Enter Room
                          </button>
                        ) : canManageSession(s) ? (
                          <button
                            type="button"
                            onClick={() => onGoLiveSession(s)}
                            className="min-h-[36px] px-3.5 rounded-[8px] bg-[#4A7C59] text-[#E8E6DF] font-display text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
                          >
                            Go Live
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onJoinSession(s)}
                            className="min-h-[36px] px-3.5 rounded-[8px] bg-[#222624] border border-[#E8E6DF]/[0.1] hover:border-[#C89D54]/50 text-[#E8E6DF] text-xs font-medium cursor-pointer whitespace-nowrap"
                          >
                            Open Room
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => copyGuestLink(s)}
                          className="min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-[8px] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/40 text-xs text-[#A5A39B] hover:text-[#E8E6DF] cursor-pointer whitespace-nowrap"
                        >
                          {copiedId === s.id ? (
                            <Check className="w-3.5 h-3.5 text-[#7EB892]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === s.id ? 'Copied' : 'Guest Link'}</span>
                        </button>

                        {canManageSession(s) && !isLive && (
                          <button
                            type="button"
                            onClick={() => onDeleteSession(s.id)}
                            className="min-h-[36px] min-w-[36px] ml-auto inline-flex items-center justify-center rounded-[8px] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#B86B52] text-[#72716A] hover:text-[#E8B4A2] cursor-pointer"
                            aria-label={`Remove ${s.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Replay Archive inside Panel */}
            {archiveSessions.length > 0 && (
              <div className="pt-3 border-t border-[#E8E6DF]/[0.09] space-y-2.5">
                <div className="text-xs font-semibold text-[#A5A39B] uppercase tracking-wider font-mono-tabular">
                  Replay Archive
                </div>
                <div className="space-y-2">
                  {archiveSessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] bg-[#222624] border border-[#E8E6DF]/[0.07]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#E8E6DF] truncate">{s.title}</div>
                        <div className="text-[11px] text-[#72716A] font-mono-tabular">
                          {s.hostName} · {s.keepArchive === '24h' ? '24h replay' : 'Permanent'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinSession(s)}
                        className="min-h-[32px] px-2.5 rounded-[7px] bg-[#1A1D1C] border border-[#E8E6DF]/10 hover:border-[#C89D54]/50 text-xs text-[#C89D54] cursor-pointer shrink-0"
                      >
                        Replay
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      ) : (
        /* Compact Upcoming Strip when user is currently inside a Live Room */
        (upcomingSessions.length > 0 || canStartOrSchedule) && (
          <div className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[16px] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-sm font-semibold text-[#E8E6DF]">
                Upcoming in The Shala
              </h2>
              {canStartOrSchedule && (
                <button
                  type="button"
                  onClick={onOpenSchedule}
                  className="text-xs font-medium text-[#C89D54] hover:underline cursor-pointer"
                >
                  + Schedule another
                </button>
              )}
            </div>

            {upcomingSessions.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {upcomingSessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-3.5 rounded-[10px] bg-[#222624] border border-[#E8E6DF]/[0.08] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono-tabular text-[#C89D54]">
                        {formatLocalTime(s.scheduledAt)} · {getModeLabel(s.mode)}
                      </div>
                      <div className="text-xs font-semibold text-[#E8E6DF] truncate mt-0.5">
                        {s.title}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyGuestLink(s)}
                      className="min-h-[32px] px-2.5 rounded-[7px] bg-[#1A1D1C] border border-[#E8E6DF]/10 text-[11px] text-[#A5A39B] hover:text-[#E8E6DF] cursor-pointer shrink-0"
                    >
                      {copiedId === s.id ? 'Copied' : 'Link'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}
    </section>
  );
};
