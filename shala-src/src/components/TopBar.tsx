import React, { useState, useRef, useEffect } from 'react';
import { Sliders, LogOut } from 'lucide-react';
import {
  type ShalaUserProfile,
  type GuestIdentity,
  type LiveStatusDoc,
  isAdmin,
  canHostOfficial,
  canUseCompanionCam,
} from '../types/shala';

interface TopBarProps {
  user: ShalaUserProfile | null;
  guest: GuestIdentity | null;
  liveStatus: LiveStatusDoc | null;
  activeSection: 'stage' | 'schedule' | 'wall';
  onNavigate: (section: 'stage' | 'schedule' | 'wall') => void;
  onGoogleLogin: () => Promise<void>;
  onLogout: () => Promise<void>;
  onLeaveGuest: () => void;
  onOpenLooper: () => void;
  authError: string | null;
  onClearAuthError: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  user,
  guest,
  liveStatus,
  activeSection,
  onNavigate,
  onGoogleLogin,
  onLogout,
  onLeaveGuest,
  onOpenLooper,
  authError,
  onClearAuthError,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleSignIn = async () => {
    setAuthBusy(true);
    onClearAuthError();
    try {
      await onGoogleLogin();
      setMenuOpen(false);
    } catch {
      // error surfaced via authError prop
    } finally {
      setAuthBusy(false);
    }
  };

  const [copiedDomain, setCopiedDomain] = useState(false);

  const handleCopyDomain = async () => {
    const host = window.location.hostname;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(host);
      } else {
        throw new Error('clipboard unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = host;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // user can copy directly from the selectable code chip
      }
      document.body.removeChild(ta);
    }
    setCopiedDomain(true);
    window.setTimeout(() => setCopiedDomain(false), 2500);
  };

  return (
    <header className="sticky top-0 z-40 h-14 bg-[#1A1D1C]/92 backdrop-blur-md border-b border-[#E8E6DF]/[0.09]">
      <div className="max-w-[1400px] mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-3 sm:gap-8">
        {/* Zone 1: FV Studio Brand Contract (Fullvinyasa Wordmark + SHALA Mono Tag) */}
        <a
          href="#stage"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('stage');
          }}
          className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 min-h-[44px]"
          title="The Shala — The School of Lila"
        >
          <img
            src="/assets/aistudio/fullvinyasa_logo_web_white_2028ac99.png"
            alt="Fullvinyasa"
            className="h-[20px] sm:h-[22px] w-auto object-contain opacity-95 block"
            referrerPolicy="no-referrer"
          />
          <span className="font-mono-tabular text-[10px] font-semibold tracking-[0.14em] text-[#C89D54] px-1.5 py-0.5 rounded-[4px] border border-[#C89D54]/35 bg-[#C89D54]/[0.08] hidden sm:inline-block">
            SHALA
          </span>
        </a>

        {/* Zone 2: Minimal Studio Navigation with Amber Active Indicator */}
        <nav className="flex items-center gap-5 sm:gap-7 h-full overflow-x-auto" aria-label="Shala navigation">
          <button
            type="button"
            onClick={() => onNavigate('stage')}
            className={`h-full inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'stage'
                ? 'text-[#C89D54] border-[#C89D54]'
                : 'text-[#A5A39B] border-transparent hover:text-[#E8E6DF]'
            }`}
          >
            {liveStatus?.isLive && (
              <span
                className="w-2 h-2 rounded-full bg-[#D9534F] shala-live-dot shrink-0"
                aria-label="Live now"
              />
            )}
            <span>Shala</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('schedule')}
            className={`h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'schedule'
                ? 'text-[#C89D54] border-[#C89D54]'
                : 'text-[#A5A39B] border-transparent hover:text-[#E8E6DF]'
            }`}
          >
            Schedule
          </button>

          <button
            type="button"
            onClick={() => onNavigate('wall')}
            className={`h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'wall'
                ? 'text-[#C89D54] border-[#C89D54]'
                : 'text-[#A5A39B] border-transparent hover:text-[#E8E6DF]'
            }`}
          >
            Wall
          </button>
        </nav>

        {/* Zone 3: Looper & Sound + Real Google Sign-In / Account */}
        <div className="flex items-center gap-2 shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={onOpenLooper}
            className="hidden md:inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-[10px] bg-[#222624] border border-[#C89D54]/35 text-[#C89D54] hover:bg-[#C89D54]/15 hover:border-[#C89D54] font-display text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Looper &amp; Sound</span>
          </button>

          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="min-h-[38px] px-2.5 inline-flex items-center gap-2 rounded-[10px] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/40 text-xs font-medium text-[#E8E6DF] transition-colors cursor-pointer whitespace-nowrap"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    className="w-5 h-5 rounded-full object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="w-5 h-5 rounded-full bg-[#C89D54]/20 text-[#C89D54] font-mono-tabular text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                    {user.username.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="max-w-[110px] sm:max-w-[150px] truncate">{user.username}</span>
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 bg-[#1A1D1C] border border-[#C89D54]/35 rounded-[14px] shadow-2xl p-4 z-50 space-y-3"
                >
                  <div className="flex items-center gap-3">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt=""
                        className="w-9 h-9 rounded-full object-cover border border-[#E8E6DF]/10 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded-full bg-[#C89D54]/15 text-[#C89D54] font-display font-bold text-sm inline-flex items-center justify-center shrink-0">
                        {user.username.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#E8E6DF] truncate">{user.username}</div>
                      <div className="text-xs text-[#A5A39B] truncate">{user.email}</div>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[#E8E6DF]/[0.09] text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-[#72716A]">Role</span>
                      <span className="font-medium capitalize text-[#E8E6DF]">
                        {isAdmin(user) ? 'Admin' : user.role}
                        {user.isPillar && !isAdmin(user) ? ' · Pillar' : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#72716A]">Access</span>
                      <span className="text-[#C89D54]">
                        {isAdmin(user)
                          ? 'Admin · Host all modes'
                          : canHostOfficial(user)
                          ? 'Host all modes'
                          : canUseCompanionCam(user)
                          ? 'Member · Companion Cam'
                          : 'Member access'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      await onLogout();
                      setMenuOpen(false);
                    }}
                    className="w-full min-h-[38px] px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#E8E6DF] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#B86B52] hover:text-[#E8B4A2] rounded-[10px] transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          ) : guest ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#A5A39B] hidden sm:inline">
                {guest.displayName} (Guest)
              </span>
              <button
                type="button"
                onClick={onLeaveGuest}
                className="min-h-[36px] px-3 text-xs font-medium text-[#E8E6DF] bg-[#222624] border border-[#E8E6DF]/[0.09] hover:border-[#C89D54]/50 rounded-[10px] cursor-pointer whitespace-nowrap"
              >
                Leave Guest
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="min-h-[38px] px-3.5 rounded-[10px] bg-[#C89D54] hover:opacity-90 active:scale-[0.98] text-[#111312] font-display text-xs font-bold transition-all whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {authBusy ? 'Signing in...' : 'Google Sign-In'}
            </button>
          )}
        </div>
      </div>

      {/* Actionable inline auth banner if Firebase rejects unauthorized preview domain */}
      {authError && (
        <div className="bg-[#222624] border-b border-[#B86B52]/50 px-4 py-2.5 text-xs text-[#E8E6DF] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-[#F0C7B8]">{authError}</span>
            {authError.includes('Authorized domains') && (
              <code className="px-2 py-0.5 rounded-[6px] bg-[#141716] border border-[#E8E6DF]/10 text-[#C89D54] font-mono-tabular text-[11px] select-all">
                {window.location.hostname}
              </code>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {authError.includes('Authorized domains') && (
              <>
                <button
                  type="button"
                  onClick={handleCopyDomain}
                  className="px-2.5 py-1 rounded-[6px] bg-[#1A1D1C] border border-[#C89D54]/45 text-[#C89D54] hover:border-[#C89D54] font-mono-tabular text-[11px] cursor-pointer"
                >
                  {copiedDomain ? 'Copied ✓' : 'Copy domain'}
                </button>
                <a
                  href="https://console.firebase.google.com/project/the-school-of-lila/authentication/settings"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-[6px] bg-[#C89D54] text-[#111312] font-display font-semibold text-[11px] hover:opacity-90 whitespace-nowrap"
                >
                  Firebase Auth Settings ↗
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClearAuthError}
              className="text-[#A5A39B] hover:text-[#E8E6DF] cursor-pointer px-1"
              aria-label="Dismiss message"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
