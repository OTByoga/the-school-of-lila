import React, { useState } from 'react';
import {
  type RoomMode,
  type KeepArchiveOption,
  type ShalaUserProfile,
  getAllowedModesForUser,
  getModeLabel,
  getTodayFV30Theme,
} from '../types/shala';

export interface ScheduleSessionInput {
  title: string;
  mode: RoomMode;
  startNow: boolean;
  scheduledAt: number;
  videoUrl?: string;
  keepArchive: KeepArchiveOption;
  allowCompanionCams: boolean;
  maxParticipants: number;
  youtubeEgress: boolean;
  notes?: string;
  announceOnWall: boolean;
  createTimezoneWaves?: boolean;
}

interface ScheduleModalProps {
  user: ShalaUserProfile;
  defaultStartNow: boolean;
  onClose: () => void;
  onSubmit: (input: ScheduleSessionInput) => Promise<void>;
}

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

export const ScheduleModal: React.FC<ScheduleModalProps> = ({
  user,
  defaultStartNow,
  onClose,
  onSubmit,
}) => {
  const allowedModes = getAllowedModesForUser(user);
  const todayTheme = getTodayFV30Theme();

  const [mode, setMode] = useState<RoomMode>(allowedModes[0] || 'popup');
  const [startNow, setStartNow] = useState<boolean>(defaultStartNow);
  const [title, setTitle] = useState<string>(
    allowedModes[0] === 'popup'
      ? `${user.username}'s Practice Pop-Up`
      : `Morning #FV30plus — ${todayTheme.code} ${todayTheme.focus}`
  );
  const [scheduledLocal, setScheduledLocal] = useState<string>(
    toDatetimeLocalValue(Date.now() + 60 * 60 * 1000)
  );
  const [videoUrl, setVideoUrl] = useState<string>('Studio/Video/SUN_A_2X.mp4');
  const [keepArchive, setKeepArchive] = useState<KeepArchiveOption>('24h');
  const [allowCompanionCams, setAllowCompanionCams] = useState<boolean>(true);
  const [maxParticipants, setMaxParticipants] = useState<number>(15);
  const [youtubeEgress, setYoutubeEgress] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');
  const [announceOnWall, setAnnounceOnWall] = useState<boolean>(true);
  const [createTimezoneWaves, setCreateTimezoneWaves] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleModeChange = (nextMode: RoomMode) => {
    setMode(nextMode);
    if (nextMode === 'mysore') setTitle('Morning Mysore Room');
    else if (nextMode === 'broadcast') setTitle(`#FV30plus Live — ${todayTheme.code} ${todayTheme.focus}`);
    else if (nextMode === 'restream') setTitle(`Morning #FV30plus Wave — ${todayTheme.code} ${todayTheme.focus}`);
    else setTitle(`Pop-Up Practice with ${user.username}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const parsedTime = startNow ? Date.now() : new Date(scheduledLocal).getTime() || Date.now();
      await onSubmit({
        title: title.trim(),
        mode,
        startNow,
        scheduledAt: parsedTime,
        videoUrl: mode === 'restream' ? videoUrl.trim() : undefined,
        keepArchive: mode === 'broadcast' || mode === 'restream' ? keepArchive : false,
        allowCompanionCams: mode === 'restream' ? allowCompanionCams : true,
        maxParticipants: mode === 'popup' ? maxParticipants : 100,
        youtubeEgress: mode === 'broadcast' ? youtubeEgress : false,
        notes: notes.trim(),
        announceOnWall,
        createTimezoneWaves: mode === 'restream' && !startNow && createTimezoneWaves,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scheduleModalTitle"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-[#1A1D1C] border-t sm:border border-[#C89D54]/35 rounded-t-[20px] sm:rounded-[16px] p-5 sm:p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E8E6DF]/[0.09]">
          <div>
            <h2 id="scheduleModalTitle" className="text-lg font-semibold text-[#E8E6DF]">
              {startNow ? 'Start Live Session' : 'Schedule Stream or Restream'}
            </h2>
            <p className="text-xs text-[#A5A39B] mt-0.5">
              Times automatically display in each practitioner&apos;s local timezone.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[38px] min-h-[38px] text-sm text-[#A5A39B] hover:text-[#E8E6DF] bg-[#222624] border border-[#E8E6DF]/[0.09] rounded-[10px] cursor-pointer"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Timing toggle */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#111312] border border-[#E8E6DF]/[0.09] rounded-[10px]">
            <button
              type="button"
              onClick={() => setStartNow(true)}
              className={`min-h-[38px] text-xs font-semibold rounded-[8px] transition-colors cursor-pointer ${
                startNow ? 'bg-[#C89D54] text-[#111312]' : 'text-[#A5A39B] hover:text-[#E8E6DF]'
              }`}
            >
              Start immediately
            </button>
            <button
              type="button"
              onClick={() => setStartNow(false)}
              className={`min-h-[38px] text-xs font-semibold rounded-[8px] transition-colors cursor-pointer ${
                !startNow ? 'bg-[#C89D54] text-[#111312]' : 'text-[#A5A39B] hover:text-[#E8E6DF]'
              }`}
            >
              Schedule for later
            </button>
          </div>

          {/* Room Mode */}
          <div>
            <span className="block text-xs font-medium text-[#A5A39B] mb-1.5">Room mode</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {allowedModes.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleModeChange(m)}
                  className={`min-h-[42px] px-2.5 text-xs font-semibold rounded-[10px] border transition-colors cursor-pointer whitespace-nowrap ${
                    mode === m
                      ? 'border-[#C89D54] bg-[#C89D54]/[0.14] text-[#C89D54]'
                      : 'border-[#E8E6DF]/[0.09] bg-[#222624] text-[#A5A39B] hover:border-[#C89D54]/40 hover:text-[#E8E6DF]'
                  }`}
                >
                  {getModeLabel(m)}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-[#72716A]">
              {mode === 'mysore' && 'Two-way calm mat grid. Cameras optional; mics default to muted.'}
              {mode === 'broadcast' && 'Main Stage. Only host publishes video & audio; viewers watch and chat.'}
              {mode === 'restream' && 'Time-locked recorded video with live chat & video-only Silent Companion Cams.'}
              {mode === 'popup' && 'Small-group practice room (10–15 participants).'}
            </p>
          </div>

          {/* Title */}
          <div>
            <label htmlFor="sessionTitleInput" className="block text-xs font-medium text-[#A5A39B] mb-1.5">
              Session title
            </label>
            <input
              id="sessionTitleInput"
              type="text"
              required
              maxLength={90}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[44px] px-3.5 text-sm bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.1] focus:border-[#C89D54] rounded-[10px]"
            />
          </div>

          {/* Date/Time when scheduled */}
          {!startNow && (
            <div>
              <label htmlFor="sessionTimeInput" className="block text-xs font-medium text-[#A5A39B] mb-1.5">
                Start date &amp; time (your local timezone)
              </label>
              <input
                id="sessionTimeInput"
                type="datetime-local"
                required
                value={scheduledLocal}
                onChange={(e) => setScheduledLocal(e.target.value)}
                className="w-full min-h-[44px] px-3.5 text-sm font-mono-tabular bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.1] focus:border-[#C89D54] rounded-[10px]"
              />
            </div>
          )}

          {/* Restream-specific fields */}
          {mode === 'restream' && (
            <div className="space-y-3 pt-3 border-t border-[#E8E6DF]/[0.09]">
              <div>
                <label htmlFor="restreamVideoInput" className="block text-xs font-medium text-[#A5A39B] mb-1.5">
                  Recorded video (Storage path or MP4 URL)
                </label>
                <input
                  id="restreamVideoInput"
                  type="text"
                  placeholder="Studio/Video/SUN_A_2X.mp4 or https://..."
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  className="w-full min-h-[42px] px-3 text-xs font-mono-tabular bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.1] focus:border-[#C89D54] rounded-[10px]"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs sm:text-sm text-[#E8E6DF] cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  checked={allowCompanionCams}
                  onChange={(e) => setAllowCompanionCams(e.target.checked)}
                  className="w-4 h-4 accent-[#C89D54]"
                />
                <span>Allow Silent Companion Cameras (video-only)</span>
              </label>

              {!startNow && (
                <label className="flex items-center gap-2.5 text-xs sm:text-sm text-[#E8E6DF] cursor-pointer min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={createTimezoneWaves}
                    onChange={(e) => setCreateTimezoneWaves(e.target.checked)}
                    className="w-4 h-4 accent-[#C89D54]"
                  />
                  <span>Also schedule +7h &amp; +10h timezone waves</span>
                </label>
              )}
            </div>
          )}

          {/* Replay archive toggle */}
          {(mode === 'broadcast' || mode === 'restream') && (
            <div>
              <span className="block text-xs font-medium text-[#A5A39B] mb-1.5">Replay archive</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { val: false, label: 'Waves only' },
                    { val: '24h', label: 'Keep 24h' },
                    { val: 'permanent', label: 'Permanent' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={String(opt.val)}
                    type="button"
                    onClick={() => setKeepArchive(opt.val)}
                    className={`min-h-[38px] px-2 text-xs font-semibold rounded-[8px] border transition-colors cursor-pointer ${
                      keepArchive === opt.val
                        ? 'border-[#C89D54] bg-[#C89D54]/[0.14] text-[#C89D54]'
                        : 'border-[#E8E6DF]/[0.09] bg-[#222624] text-[#A5A39B] hover:text-[#E8E6DF]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === 'broadcast' && (
            <label className="flex items-center gap-2.5 text-xs sm:text-sm text-[#E8E6DF] cursor-pointer min-h-[36px]">
              <input
                type="checkbox"
                checked={youtubeEgress}
                onChange={(e) => setYoutubeEgress(e.target.checked)}
                className="w-4 h-4 accent-[#C89D54]"
              />
              <span>Mirror to YouTube Live (optional RTMP egress)</span>
            </label>
          )}

          {mode === 'popup' && (
            <div>
              <label htmlFor="popupCapSelect" className="block text-xs font-medium text-[#A5A39B] mb-1.5">
                Small-group cap
              </label>
              <select
                id="popupCapSelect"
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(Number(e.target.value))}
                className="w-full min-h-[42px] px-3 text-sm bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.1] rounded-[10px]"
              >
                <option value={10}>10 practitioners</option>
                <option value={12}>12 practitioners</option>
                <option value={15}>15 practitioners (max)</option>
              </select>
            </div>
          )}

          <div>
            <label htmlFor="sessionNotesInput" className="block text-xs font-medium text-[#A5A39B] mb-1.5">
              Note (optional)
            </label>
            <input
              id="sessionNotesInput"
              type="text"
              maxLength={140}
              placeholder="Doors open 5 min early..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full min-h-[42px] px-3.5 text-sm bg-[#222624] text-[#E8E6DF] placeholder:text-[#72716A] border border-[#E8E6DF]/[0.1] focus:border-[#C89D54] rounded-[10px]"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs sm:text-sm text-[#E8E6DF] cursor-pointer min-h-[36px]">
            <input
              type="checkbox"
              checked={announceOnWall}
              onChange={(e) => setAnnounceOnWall(e.target.checked)}
              className="w-4 h-4 accent-[#C89D54]"
            />
            <span>Pin invitation card to The Shala Wall</span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E8E6DF]/[0.09]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 text-xs sm:text-sm text-[#A5A39B] hover:text-[#E8E6DF] bg-[#222624] border border-[#E8E6DF]/[0.09] rounded-[10px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="min-h-[42px] px-5 text-xs sm:text-sm font-display font-bold bg-[#C89D54] text-[#111312] rounded-[10px] hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {submitting ? 'Saving...' : startNow ? 'Go Live Now' : 'Schedule Stream'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
