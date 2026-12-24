import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { useCloudSync } from '../context/CloudSyncContext';
import { ThemeMode } from '../utils/theme';

export type StudioNavRoute = 'studio' | 'library' | 'api' | 'kids';

interface HeaderProps {
  activeRoute: StudioNavRoute;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onNavigate: (route: StudioNavRoute) => void;
  onTriggerUpload: () => void;
  onOpenPreferences: () => void;
  onManualSync?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeRoute,
  theme,
  onToggleTheme,
  onNavigate,
  onTriggerUpload,
  onOpenPreferences,
  onManualSync,
}) => {
  const { user, syncStatus, lastSyncedAt, lastError, signInWithGoogle, signOut } = useCloudSync();
  const [accountOpen, setAccountOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [accountOpen]);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch {
      // Handled by context error state
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <header className="h-14 shrink-0 border-b border-[#DED8CC] dark:border-[#252932] bg-[#F6F4EF] dark:bg-[#14171D] px-4 sm:px-5 lg:px-7 flex items-center justify-between gap-4 sm:gap-8">
      {/* Zone 1: Brand or Back to Library */}
      <div className="flex items-center gap-4 min-w-0">
        {activeRoute === 'studio' ? (
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4A4740] dark:text-[#A3AAB8] hover:text-[#1A1916] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded-md py-1.5 px-2 -ml-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Library</span>
          </button>
        ) : (
          <a
            href="/studio"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('studio');
            }}
            className="font-display text-base font-bold tracking-tight text-[#1A1916] dark:text-[#F1EFEA] whitespace-nowrap shrink-0"
          >
            WhiteboardAnimation.ai
          </a>
        )}
      </div>

      {/* Zone 2: Clean single-line navigation links */}
      <nav aria-label="Primary" className="hidden sm:flex items-center gap-6 lg:gap-7 text-sm font-medium text-[#5C5952] dark:text-[#9CA3AF]">
        <button
          type="button"
          onClick={() => onNavigate('studio')}
          className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
            activeRoute === 'studio'
              ? 'text-[#1A1916] dark:text-white border-[#1A1916] dark:border-white'
              : 'border-transparent hover:text-[#1A1916] dark:hover:text-white'
          }`}
        >
          Studio
        </button>
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
            activeRoute === 'library'
              ? 'text-[#1A1916] dark:text-white border-[#1A1916] dark:border-white'
              : 'border-transparent hover:text-[#1A1916] dark:hover:text-white'
          }`}
        >
          Library
        </button>
        <button
          type="button"
          onClick={() => onNavigate('kids')}
          className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
            activeRoute === 'kids'
              ? 'text-[#2563EB] dark:text-[#60A5FA] border-[#2563EB] dark:border-[#60A5FA]'
              : 'border-transparent text-[#2563EB] dark:text-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#93C5FD]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Kids Studio</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('api')}
          className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
            activeRoute === 'api'
              ? 'text-[#1A1916] dark:text-white border-[#1A1916] dark:border-white'
              : 'border-transparent hover:text-[#1A1916] dark:hover:text-white'
          }`}
        >
          API
        </button>
        <button
          type="button"
          onClick={onOpenPreferences}
          className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-[#1A1916] dark:hover:text-white transition-colors cursor-pointer"
        >
          Preferences
        </button>
      </nav>

      {/* Zone 3: Cloud Sync + Theme Toggle + Primary Action */}
      <div className="flex items-center gap-2 shrink-0">
        {user ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((prev) => !prev)}
              title="Cloud Sync account"
              className="inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-[#1A1916] dark:text-[#F1EFEA] bg-white dark:bg-[#1E222B] border border-[#DED8CC] dark:border-[#2E3440] hover:bg-[#EFECE6] dark:hover:bg-[#272C37] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {syncStatus === 'syncing' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
              ) : syncStatus === 'error' ? (
                <CloudOff className="w-3.5 h-3.5 text-red-500" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  className="w-4 h-4 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : null}
              <span className="hidden lg:inline max-w-[96px] truncate">
                {user.displayName?.split(' ')[0] || 'Synced'}
              </span>
            </button>

            {accountOpen && (
              <div className="absolute right-0 mt-1.5 w-60 rounded-xl border border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#1A1E26] shadow-lg p-3 z-50 space-y-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] truncate">
                    {user.displayName || 'Cloud Account'}
                  </div>
                  <div className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF] truncate">
                    {user.email}
                  </div>
                </div>
                <div className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF] border-t border-[#EAE6DC] dark:border-[#252932] pt-2">
                  {syncStatus === 'syncing'
                    ? 'Syncing projects to cloud...'
                    : syncStatus === 'error'
                    ? lastError || 'Cloud sync paused.'
                    : lastSyncedAt
                    ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : 'Connected to Cloud Sync'}
                </div>
                <div className="flex flex-col gap-1.5">
                  {onManualSync && (
                    <button
                      type="button"
                      onClick={() => {
                        onManualSync();
                        setAccountOpen(false);
                      }}
                      className="w-full py-1.5 px-2.5 rounded-lg bg-[#EFF6FF] dark:bg-blue-950/50 border border-[#BFDBFE] dark:border-blue-800 text-[#1D4ED8] dark:text-blue-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#DBEAFE] dark:hover:bg-blue-950/80"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Sync Now</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      void signOut();
                      setAccountOpen(false);
                    }}
                    className="w-full py-1.5 px-2.5 rounded-lg border border-[#DED8CC] dark:border-[#2E3440] text-[#4A4740] dark:text-[#D1D5DB] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#F3F0E8] dark:hover:bg-[#252A34]"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={signingIn}
            onClick={handleSignIn}
            title="Sign in with Google to sync projects & templates to the cloud"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#4A4740] dark:text-[#D1D5DB] bg-white dark:bg-[#1E222B] border border-[#DED8CC] dark:border-[#2E3440] hover:bg-[#EFECE6] dark:hover:bg-[#272C37] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {signingIn ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
            ) : (
              <Cloud className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            )}
            <span className="hidden md:inline">Cloud Sync</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#4A4740] dark:text-[#D1D5DB] bg-white dark:bg-[#1E222B] border border-[#DED8CC] dark:border-[#2E3440] hover:bg-[#EFECE6] dark:hover:bg-[#272C37] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden md:inline">Light</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-[#4A4740]" />
              <span className="hidden md:inline">Dark</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('kids')}
          className="sm:hidden inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Kids</span>
        </button>
        <button
          type="button"
          onClick={onTriggerUpload}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1A1916] hover:bg-[#2F2D28] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Upload Image</span>
        </button>
      </div>
    </header>
  );
};
