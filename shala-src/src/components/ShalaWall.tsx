import React, { useState } from 'react';
import { ArrowUpRight, MessageCircle, Trash2, Sparkles, Plus } from 'lucide-react';
import {
  type ShalaWallPost,
  type ShalaSession,
  type ShalaUserProfile,
  type WallFilter,
  type WallTag,
  canHostOfficial,
  getModeLabel,
  getTagLabel,
  formatLocalTime,
  formatRelativeTime,
} from '../types/shala';

interface ShalaWallProps {
  posts: ShalaWallPost[];
  sessions: ShalaSession[];
  user: ShalaUserProfile | null;
  onCreatePost: (input: {
    tag: WallTag;
    text: string;
    linkedSession?: ShalaSession;
  }) => Promise<void>;
  onToggleAck: (postId: string, currentlyAcked: boolean) => Promise<void>;
  onAddComment: (postId: string, text: string) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onJumpToSession: (sessionId: string) => void;
  onGoogleLogin: () => Promise<void>;
}

const FILTER_OPTIONS: Array<{ id: WallFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'fv', label: 'Fullvinyasa' },
  { id: 'ashtanga', label: 'Ashtanga' },
  { id: 'yf', label: 'YOGAFUNC' },
  { id: 'sessions', label: 'Invitations' },
];

const LINEAGE_ACCENT: Record<WallTag, { bar: string; label: string }> = {
  fv: { bar: 'border-l-[#C89D54]', label: 'text-[#C89D54]' },
  ashtanga: { bar: 'border-l-[#4A7C59]', label: 'text-[#7EB892]' },
  yf: { bar: 'border-l-[#B86B52]', label: 'text-[#E3A691]' },
  general: { bar: 'border-l-[#72716A]', label: 'text-[#A5A39B]' },
};

export const ShalaWall: React.FC<ShalaWallProps> = ({
  posts,
  sessions,
  user,
  onCreatePost,
  onToggleAck,
  onAddComment,
  onDeletePost,
  onJumpToSession,
  onGoogleLogin,
}) => {
  const [filter, setFilter] = useState<WallFilter>('all');
  const [composerOpen, setComposerOpen] = useState(false);
  const [text, setText] = useState('');
  const [tag, setTag] = useState<WallTag>('fv');
  const [linkedSessionId, setLinkedSessionId] = useState<string>('');
  const [posting, setPosting] = useState(false);
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  const activeOrUpcomingSessions = sessions.filter((s) => s.status !== 'ended');

  const filteredPosts = posts.filter((p) => {
    if (filter === 'all') return true;
    if (filter === 'sessions') return Boolean(p.linkedSessionId);
    return p.tag === filter;
  });

  const handleSubmitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !text.trim()) return;
    setPosting(true);
    try {
      const linked = activeOrUpcomingSessions.find((s) => s.id === linkedSessionId);
      await onCreatePost({
        tag,
        text: text.trim(),
        linkedSession: linked,
      });
      setText('');
      setLinkedSessionId('');
      setComposerOpen(false);
    } finally {
      setPosting(false);
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent, postId: string) => {
    e.preventDefault();
    if (!user || !commentDraft.trim()) return;
    await onAddComment(postId, commentDraft.trim());
    setCommentDraft('');
  };

  return (
    <section id="wall" className="space-y-6 pt-6 border-t border-[#E8E6DF]/[0.09]">
      {/* Section Header + Minimal Segmented Lineage Filter */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] text-[#C89D54]">
            The Shala Wall
          </span>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#E8E6DF] tracking-tight mt-0.5">
            Practice Log &amp; Invitations
          </h2>
        </div>

        <div
          className="inline-flex items-center gap-1 p-1 rounded-[10px] bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] overflow-x-auto max-w-full"
          role="tablist"
          aria-label="Filter wall"
        >
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={filter === opt.id}
              onClick={() => setFilter(opt.id)}
              className={`min-h-[34px] px-3 text-xs font-medium rounded-[7px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === opt.id
                  ? 'bg-[#222624] text-[#C89D54]'
                  : 'text-[#A5A39B] hover:text-[#E8E6DF]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Studio Note Bar (Single calm line that opens smoothly when posting) */}
      {user ? (
        <div className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[16px] p-3.5 sm:p-4 transition-colors focus-within:border-[#C89D54]/45">
          {!composerOpen ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="w-full min-h-[44px] px-3 flex items-center justify-between gap-3 text-left text-sm text-[#A5A39B] hover:text-[#E8E6DF] transition-colors cursor-pointer"
            >
              <span>Leave a practice note, intention, or room invitation...</span>
              <span className="inline-flex items-center gap-1 text-xs font-display font-semibold text-[#C89D54] px-3 py-1.5 rounded-[8px] bg-[#222624] border border-[#C89D54]/30 shrink-0">
                <Plus className="w-3.5 h-3.5" />
                <span>Post</span>
              </span>
            </button>
          ) : (
            <form onSubmit={handleSubmitPost} className="space-y-3.5">
              <textarea
                rows={3}
                autoFocus
                required
                maxLength={1200}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Write a brief reflection after practice or invite others to a session..."
                className="w-full p-3 text-sm sm:text-[15px] bg-[#141716] text-[#E8E6DF] placeholder:text-[#72716A] border border-[#E8E6DF]/[0.09] focus:border-[#C89D54] rounded-[10px] resize-none leading-relaxed"
              />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'fv', label: 'Fullvinyasa' },
                      { id: 'ashtanga', label: 'Ashtanga' },
                      { id: 'yf', label: 'YOGAFUNC' },
                      { id: 'general', label: 'Note' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTag(item.id)}
                      className={`min-h-[34px] px-3 text-xs font-medium rounded-[8px] border transition-colors cursor-pointer ${
                        tag === item.id
                          ? 'bg-[#C89D54]/[0.14] border-[#C89D54] text-[#C89D54]'
                          : 'bg-[#222624] border-[#E8E6DF]/[0.08] text-[#A5A39B] hover:text-[#E8E6DF]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}

                  {activeOrUpcomingSessions.length > 0 && (
                    <select
                      value={linkedSessionId}
                      onChange={(e) => setLinkedSessionId(e.target.value)}
                      aria-label="Attach session invitation"
                      className="min-h-[34px] px-2.5 text-xs bg-[#222624] text-[#E8E6DF] border border-[#E8E6DF]/[0.1] rounded-[8px] max-w-[230px]"
                    >
                      <option value="">Attach room (optional)</option>
                      {activeOrUpcomingSessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          Room: {s.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="min-h-[38px] px-3.5 text-xs text-[#A5A39B] hover:text-[#E8E6DF] bg-[#222624] border border-[#E8E6DF]/[0.08] rounded-[8px] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={posting || !text.trim()}
                    className="min-h-[38px] px-4 text-xs font-display font-bold bg-[#C89D54] text-[#111312] rounded-[8px] hover:opacity-90 disabled:opacity-40 cursor-pointer"
                  >
                    {posting ? 'Pinning...' : 'Pin to Wall'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] rounded-[16px] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs sm:text-sm text-[#A5A39B]">
            Sign in with Google to leave a practice note or pin a session invitation.
          </span>
          <button
            type="button"
            onClick={() => onGoogleLogin().catch(() => {})}
            className="min-h-[36px] px-3.5 rounded-[8px] bg-[#222624] border border-[#C89D54]/40 hover:border-[#C89D54] text-[#C89D54] font-display text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Google Sign-In
          </button>
        </div>
      )}

      {/* Editorial Masonry Wall (No rigid 2004 forum rows; zero placeholders) */}
      {filteredPosts.length === 0 ? (
        <div className="py-14 px-6 text-center rounded-[16px] bg-[#1A1D1C]/60 border border-[#E8E6DF]/[0.07] space-y-2">
          <p className="font-display text-sm font-medium text-[#E8E6DF]">
            {filter === 'all' ? 'The Shala Wall is clear.' : 'Nothing pinned in this view yet.'}
          </p>
          <p className="text-xs text-[#72716A] max-w-sm mx-auto">
            {user
              ? 'Step off the mat and leave a short note, or schedule a stream with a wall invitation.'
              : 'Sign in with Google to pin the first practice note.'}
          </p>
        </div>
      ) : (
        <div className="columns-1 md:columns-2 lg:columns-3 gap-4 space-y-4">
          {filteredPosts.map((post) => {
            const isAcked = Boolean(user && post.acknowledgements.includes(user.uid));
            const isCommentsOpen = openCommentsId === post.id;
            const canDelete = Boolean(user && (post.uid === user.uid || canHostOfficial(user)));
            const lineage = LINEAGE_ACCENT[post.tag] || LINEAGE_ACCENT.general;
            const isShortPullQuote = !post.linkedSessionId && post.text.length <= 130;

            return (
              <article
                key={post.id}
                className={`break-inside-avoid rounded-[16px] bg-[#1A1D1C] border border-[#E8E6DF]/[0.09] hover:border-[#E8E6DF]/[0.18] transition-colors overflow-hidden ${
                  post.linkedSessionId
                    ? 'border-t-2 border-t-[#C89D54]'
                    : `border-l-2 ${lineage.bar}`
                }`}
              >
                {/* Invitation Poster Top Block (only when linked to a live/scheduled session) */}
                {post.linkedSessionId && (
                  <button
                    type="button"
                    onClick={() => onJumpToSession(post.linkedSessionId!)}
                    className="w-full px-5 pt-4 pb-3.5 bg-[#141716] border-b border-[#E8E6DF]/[0.08] text-left group cursor-pointer transition-colors hover:bg-[#1E2220]"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono-tabular text-[11px] text-[#C89D54]">
                      <span>
                        {post.linkedSessionMode ? getModeLabel(post.linkedSessionMode).toUpperCase() : 'SESSION'}
                        {post.linkedSessionTime ? ` · ${formatLocalTime(post.linkedSessionTime)}` : ''}
                      </span>
                      <ArrowUpRight className="w-4 h-4 text-[#C89D54] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0" />
                    </div>
                    <div className="font-display text-base font-semibold text-[#E8E6DF] mt-1 leading-snug">
                      {post.linkedSessionTitle || 'Open Room'}
                    </div>
                  </button>
                )}

                <div className="p-5 space-y-4">
                  {/* Quiet Lineage Label (no heavy forum header bar) */}
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono-tabular text-[10px] uppercase tracking-[0.14em] ${lineage.label}`}>
                      {getTagLabel(post.tag)}
                    </span>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeletePost(post.id)}
                        className="p-1 text-[#72716A] hover:text-[#E8B4A2] transition-colors cursor-pointer"
                        aria-label="Remove note"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Editorial Note Body */}
                  <p
                    className={`whitespace-pre-wrap break-words ${
                      isShortPullQuote
                        ? 'font-display text-[17px] leading-[1.45] font-medium text-[#E8E6DF]'
                        : 'text-sm leading-relaxed text-[#D8D5CC]'
                    }`}
                  >
                    {post.text}
                  </p>

                  {/* Signed Footer (Replaces noisy forum chrome) */}
                  <div className="pt-3 border-t border-[#E8E6DF]/[0.07] flex items-center justify-between gap-3">
                    <div className="min-w-0 text-xs text-[#A5A39B] truncate">
                      <span className="text-[#E8E6DF] font-medium">{post.authorName}</span>
                      <span className="mx-1.5 text-[#72716A]">·</span>
                      <span className="font-mono-tabular text-[11px] text-[#72716A]">
                        {formatRelativeTime(post.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={!user}
                        onClick={() => onToggleAck(post.id, isAcked)}
                        title="Acknowledge on the mat"
                        className={`min-h-[32px] px-2.5 inline-flex items-center gap-1.5 rounded-[8px] border text-xs transition-colors cursor-pointer disabled:opacity-45 ${
                          isAcked
                            ? 'bg-[#4A7C59]/25 border-[#4A7C59] text-[#A9D9BA]'
                            : 'bg-[#222624] border-[#E8E6DF]/[0.08] text-[#A5A39B] hover:border-[#4A7C59]/60 hover:text-[#E8E6DF]'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        {post.acknowledgements.length > 0 && (
                          <span className="font-mono-tabular text-[11px]">
                            {post.acknowledgements.length}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setOpenCommentsId((cur) => (cur === post.id ? null : post.id))
                        }
                        title="Notes"
                        className={`min-h-[32px] px-2.5 inline-flex items-center gap-1.5 rounded-[8px] border text-xs transition-colors cursor-pointer ${
                          isCommentsOpen
                            ? 'bg-[#222624] border-[#C89D54]/50 text-[#C89D54]'
                            : 'bg-[#222624] border-[#E8E6DF]/[0.08] text-[#A5A39B] hover:text-[#E8E6DF]'
                        }`}
                      >
                        <MessageCircle className="w-3 h-3" />
                        {post.comments.length > 0 && (
                          <span className="font-mono-tabular text-[11px]">{post.comments.length}</span>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Calm Expandable Notes Drawer */}
                  {isCommentsOpen && (
                    <div className="pt-3 border-t border-[#E8E6DF]/[0.07] space-y-2.5">
                      {post.comments.length > 0 && (
                        <div className="space-y-2">
                          {post.comments.map((c) => (
                            <div key={c.id} className="text-xs leading-relaxed">
                              <span className="font-medium text-[#E8E6DF]">{c.authorName}</span>{' '}
                              <span className="text-[#A5A39B]">{c.text}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {user && (
                        <form
                          onSubmit={(e) => handleCommentSubmit(e, post.id)}
                          className="flex gap-1.5"
                        >
                          <input
                            type="text"
                            value={commentDraft}
                            onChange={(e) => setCommentDraft(e.target.value)}
                            maxLength={280}
                            placeholder="Add a brief note..."
                            className="flex-1 min-h-[36px] px-3 text-xs bg-[#141716] text-[#E8E6DF] placeholder:text-[#72716A] border border-[#E8E6DF]/[0.09] focus:border-[#C89D54] rounded-[8px]"
                          />
                          <button
                            type="submit"
                            disabled={!commentDraft.trim()}
                            className="min-h-[36px] px-3 text-xs font-display font-bold bg-[#C89D54] text-[#111312] rounded-[8px] disabled:opacity-40 cursor-pointer"
                          >
                            Send
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
