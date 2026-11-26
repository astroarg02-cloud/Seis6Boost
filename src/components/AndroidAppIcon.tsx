import React from 'react';
import { Gamepad2, MessageCircle, Music, Play, Globe, Smartphone } from 'lucide-react';

interface AndroidAppIconProps {
  packageName: string;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; icon: string; text: string }> = {
  sm: { box: 'w-8 h-8 rounded-xl', icon: 'w-4 h-4', text: 'text-[11px]' },
  md: { box: 'w-10 h-10 rounded-[13px]', icon: 'w-5 h-5', text: 'text-[12.5px]' },
  lg: { box: 'w-11 h-11 rounded-[14px]', icon: 'w-5 h-5', text: 'text-[14px]' }
};

const FALLBACK_PALETTES = [
  'from-blue-600 to-indigo-700 border-blue-400/30',
  'from-emerald-600 to-teal-700 border-emerald-400/30',
  'from-amber-500 to-orange-700 border-amber-300/30',
  'from-rose-600 to-red-700 border-rose-400/30',
  'from-cyan-600 to-sky-700 border-cyan-400/30',
  'from-zinc-700 to-zinc-800 border-white/15'
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function getInitials(pkg: string, label?: string): string {
  const cleanLabel = (label || '').trim();
  if (cleanLabel.length >= 2) {
    const words = cleanLabel.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    return cleanLabel.slice(0, 2).toUpperCase();
  }
  const parts = pkg.split('.').filter(Boolean);
  const last = parts[parts.length - 1] || 'AP';
  return last.slice(0, 2).toUpperCase();
}

export const AndroidAppIcon: React.FC<AndroidAppIconProps> = ({
  packageName,
  label,
  size = 'md',
  className = ''
}) => {
  const pkg = packageName.trim().toLowerCase();
  const dim = SIZE_CLASSES[size];
  const baseBox = `${dim.box} shrink-0 relative overflow-hidden flex items-center justify-center border shadow-sm select-none ${className}`;

  // Free Fire & Free Fire MAX
  if (pkg === 'com.dts.freefireth' || pkg === 'com.dts.freefiremax') {
    const isMax = pkg === 'com.dts.freefiremax';
    return (
      <div
        className={`${baseBox} ${
          isMax
            ? 'bg-gradient-to-br from-rose-600 via-orange-600 to-amber-500 border-amber-300/40'
            : 'bg-gradient-to-br from-orange-500 via-amber-600 to-red-700 border-amber-300/40'
        }`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={`${dim.icon} text-white drop-shadow`} fill="currentColor">
          <path d="M12.8 2.2c.3 2.5-1.1 4.2-2.6 5.7-1.3 1.3-2.5 2.5-2.5 4.4 0 1.4.8 2.6 2 3.2-.5-1.1-.4-2.4.5-3.4.9-.9 1.6-1.9 1.8-3.3 1.4 1.3 2.3 3.1 2.3 5 0 .7-.1 1.4-.4 2 1.8-.9 3-2.8 3-5 0-3.5-2.2-6.5-4.1-8.6zM7 14.5c0 3.3 2.3 6 5.5 6 3 0 5.5-2.3 5.5-5.3 0-1.1-.3-2.1-.9-3-.2 2.4-2 4.3-4.6 4.3-2.4 0-4.2-1.7-4.5-4-.6.6-1 1.3-1 2z" />
        </svg>
        {isMax && (
          <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/75 text-[7px] font-mono font-bold text-amber-300 leading-tight">
            MAX
          </span>
        )}
      </div>
    );
  }

  // Call of Duty Mobile
  if (pkg === 'com.activision.callofduty.shooter') {
    return (
      <div
        className={`${baseBox} bg-gradient-to-br from-zinc-800 via-zinc-900 to-amber-950 border-amber-400/40`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={`${dim.icon} text-amber-400`} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="7.5" />
          <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" />
          <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
        </svg>
      </div>
    );
  }

  // PUBG Mobile
  if (pkg === 'com.tencent.ig') {
    return (
      <div
        className={`${baseBox} bg-gradient-to-br from-amber-600 via-yellow-700 to-zinc-900 border-amber-300/35`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={`${dim.icon} text-white`} fill="currentColor">
          <path d="M12 3a7 7 0 0 0-7 7v5.5A2.5 2.5 0 0 0 7.5 18H9v-3.5h6V18h1.5a2.5 2.5 0 0 0 2.5-2.5V10a7 7 0 0 0-7-7zm-3.5 8.5h7v1.8h-7v-1.8z" />
        </svg>
      </div>
    );
  }

  // Mobile Legends
  if (pkg === 'com.mobile.legends') {
    return (
      <div
        className={`${baseBox} bg-gradient-to-br from-sky-500 via-blue-700 to-indigo-900 border-amber-300/40`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={`${dim.icon} text-amber-300`} fill="currentColor">
          <path d="M12 2.5 4.5 6v6.2c0 4.6 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5.2 7.5-9.8V6L12 2.5zm0 4.2 3.2 5.3-3.2 5.3-3.2-5.3L12 6.7z" />
        </svg>
      </div>
    );
  }

  // Roblox
  if (pkg === 'com.roblox.client') {
    return (
      <div
        className={`${baseBox} bg-gradient-to-br from-zinc-700 to-zinc-950 border-white/20`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={`${dim.icon} text-white`} fill="currentColor">
          <path d="M6.2 3.3 20.7 7l-3.7 14.5L2.5 17.8 6.2 3.3zm4.5 6.8-.9 3.6 3.6.9.9-3.6-3.6-.9z" />
        </svg>
      </div>
    );
  }

  // WhatsApp
  if (pkg === 'com.whatsapp' || pkg === 'com.whatsapp.w4b') {
    return (
      <div
        className={`${baseBox} bg-gradient-to-br from-[#25D366] to-[#128C7E] border-emerald-300/40`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={`${dim.icon} text-white`} fill="currentColor">
          <path d="M12 3a8.8 8.8 0 0 0-7.6 13.2L3 21l5-1.3A8.8 8.8 0 1 0 12 3zm4.7 12.2c-.2.6-1.1 1-1.6 1.1-.4.1-1 .1-1.6-.1a14 14 0 0 1-5.6-4.9c-.6-.8-1.4-2-1.4-3.3 0-1.1.6-1.7.9-2 .2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.4l.7 1.8c.1.2.1.4 0 .6l-.4.5c-.2.2-.3.4-.1.7.4.8 1.2 1.7 2.2 2.2.3.2.5.1.7-.1l.6-.7c.2-.2.4-.2.6-.1l1.7.8c.2.1.4.2.4.4 0 .2 0 .8-.2 1.1z" />
        </svg>
      </div>
    );
  }

  // Instagram
  if (pkg === 'com.instagram.android') {
    return (
      <div
        className={`${baseBox} bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#515BD4] border-pink-300/35`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={`${dim.icon} text-white`} fill="none" stroke="currentColor" strokeWidth="2.1">
          <rect x="4" y="4" width="16" height="16" rx="5" />
          <circle cx="12" cy="12" r="3.6" />
          <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
        </svg>
      </div>
    );
  }

  // Spotify
  if (pkg === 'com.spotify.music') {
    return (
      <div
        className={`${baseBox} bg-[#121212] border-[#1DB954]/50`}
        aria-hidden="true"
      >
        <div className="w-full h-full flex items-center justify-center bg-[#1DB954]/15">
          <svg viewBox="0 0 24 24" className={`${dim.icon} text-[#1DB954]`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M5.5 9.2c4.4-1.3 9.4-1 13.3 1.1" />
            <path d="M6.8 13c3.5-1 7.6-.8 10.7.9" />
            <path d="M8.2 16.6c2.6-.7 5.6-.5 7.9.7" />
          </svg>
        </div>
      </div>
    );
  }

  // YouTube
  if (pkg === 'com.google.android.youtube' || pkg.includes('youtube')) {
    return (
      <div
        className={`${baseBox} bg-gradient-to-br from-[#FF0000] to-[#B91C1C] border-rose-300/40`}
        aria-hidden="true"
      >
        <Play className={`${dim.icon} text-white fill-white ml-0.5`} />
      </div>
    );
  }

  // TikTok
  if (pkg === 'com.zhiliaoapp.musically' || pkg === 'com.ss.android.ugc.trill') {
    return (
      <div
        className={`${baseBox} bg-zinc-950 border-cyan-400/35`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={`${dim.icon} text-white`} fill="currentColor">
          <path d="M14.5 3v10.2a3.3 3.3 0 1 1-2.5-3.2V7.2a6 6 0 1 0 5.3 6V8.3c1.1.8 2.4 1.2 3.7 1.2V6.8c-1.8-.1-3.3-1.6-3.7-3.8h-2.8z" />
        </svg>
      </div>
    );
  }

  // Discord
  if (pkg === 'com.discord') {
    return (
      <div
        className={`${baseBox} bg-[#5865F2] border-indigo-300/40`}
        aria-hidden="true"
      >
        <Gamepad2 className={`${dim.icon} text-white`} />
      </div>
    );
  }

  // Telegram
  if (pkg === 'org.telegram.messenger') {
    return (
      <div
        className={`${baseBox} bg-gradient-to-br from-[#2AABEE] to-[#229ED9] border-sky-300/40`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={`${dim.icon} text-white -ml-0.5`} fill="currentColor">
          <path d="M20.6 4.4 3.4 11c-1.1.4-1.1 1.1-.2 1.4l4.4 1.4 10.2-6.4c.5-.3.9-.1.6.2l-8.3 7.5-.3 4.6c.4 0 .6-.2.9-.5l2.2-2.1 4.5 3.3c.8.5 1.4.2 1.6-.8l2.9-13.9c.3-1.2-.5-1.7-1.3-1.3z" />
        </svg>
      </div>
    );
  }

  // Netflix
  if (pkg === 'com.netflix.mediaclient') {
    return (
      <div
        className={`${baseBox} bg-zinc-950 border-red-500/40`}
        aria-hidden="true"
      >
        <span className="font-black text-[16px] text-[#E50914] tracking-tighter">N</span>
      </div>
    );
  }

  // Chrome / Browser
  if (pkg.includes('chrome') || pkg.includes('browser')) {
    return (
      <div
        className={`${baseBox} bg-gradient-to-br from-blue-600 to-sky-700 border-sky-300/30`}
        aria-hidden="true"
      >
        <Globe className={`${dim.icon} text-white`} />
      </div>
    );
  }

  // Smart semantic / deterministic fallback for any custom or scanned Android package
  const palette = FALLBACK_PALETTES[hashString(pkg || label || 'app') % FALLBACK_PALETTES.length];
  if (pkg.includes('game') || pkg.includes('shooter') || pkg.includes('brawl') || pkg.includes('clash') || pkg.includes('genshin')) {
    return (
      <div className={`${baseBox} bg-gradient-to-br ${palette}`} aria-hidden="true">
        <Gamepad2 className={`${dim.icon} text-white`} />
      </div>
    );
  }
  if (pkg.includes('music') || pkg.includes('audio')) {
    return (
      <div className={`${baseBox} bg-gradient-to-br ${palette}`} aria-hidden="true">
        <Music className={`${dim.icon} text-white`} />
      </div>
    );
  }
  if (pkg.includes('chat') || pkg.includes('message') || pkg.includes('orca')) {
    return (
      <div className={`${baseBox} bg-gradient-to-br ${palette}`} aria-hidden="true">
        <MessageCircle className={`${dim.icon} text-white`} />
      </div>
    );
  }

  const initials = getInitials(pkg, label);
  return (
    <div className={`${baseBox} bg-gradient-to-br ${palette}`} aria-hidden="true">
      {initials ? (
        <span className={`font-bold text-white tracking-tight ${dim.text}`}>{initials}</span>
      ) : (
        <Smartphone className={`${dim.icon} text-white`} />
      )}
    </div>
  );
};
