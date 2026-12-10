import React, { useState } from 'react';
import { type ShalaSession, getModeLabel } from '../types/shala';

interface GuestPassModalProps {
  session: ShalaSession | null;
  sessionId: string;
  onConfirm: (displayName: string) => void;
  onDismiss: () => void;
}

export const GuestPassModal: React.FC<GuestPassModalProps> = ({
  session,
  sessionId,
  onConfirm,
  onDismiss,
}) => {
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) return;
    onConfirm(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guestPassTitle"
    >
      <div className="w-full max-w-md bg-[#1A1D1C] border border-[#C89D54]/35 rounded-[16px] p-6 shadow-2xl">
        <div className="flex items-center gap-2 font-mono-tabular text-[11px] uppercase tracking-[0.12em] text-[#C89D54] mb-2">
          <span>The Shala</span>
          <span className="text-[#72716A]" aria-hidden="true">/</span>
          <span>Guest Pass</span>
        </div>

        <h2 id="guestPassTitle" className="text-xl font-semibold text-[#E8E6DF] tracking-tight">
          {session ? session.title : 'Enter The Shala'}
        </h2>

        <p className="mt-1.5 text-sm text-[#A5A39B] leading-relaxed">
          {session
            ? `${getModeLabel(session.mode)} hosted by ${session.hostName}. No account required — enter your name to step onto the mat.`
            : `Invited to session ${sessionId}. Enter your name to join directly.`}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="guestNameInput" className="block text-xs font-medium text-[#A5A39B] mb-1.5">
              Your name
            </label>
            <input
              id="guestNameInput"
              type="text"
              autoFocus
              required
              maxLength={36}
              placeholder="Your first name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 text-sm bg-[#222624] text-[#E8E6DF] placeholder:text-[#72716A] border border-[#E8E6DF]/[0.1] focus:border-[#C89D54] rounded-[10px]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[42px] px-4 text-sm text-[#A5A39B] hover:text-[#E8E6DF] bg-[#222624] border border-[#E8E6DF]/[0.09] rounded-[10px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="min-h-[42px] px-5 text-sm font-display font-bold bg-[#C89D54] text-[#111312] rounded-[10px] hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              Enter room
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
