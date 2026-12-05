import { useId } from 'react';
import { Globe, Link2, Mail, Phone, UtensilsCrossed } from 'lucide-react';
import { resolveEffectivePlatformName } from '../lib/qrLogic';
import type { UpiAppId } from '../lib/upi';

interface BrandPlatformIconProps {
  platform: string;
  url?: string;
  label?: string;
  size?: 'sm' | 'md';
}

export function BrandPlatformIcon({ platform, url, label, size = 'md' }: BrandPlatformIconProps) {
  const gradId = useId();
  const effectivePlatform = resolveEffectivePlatformName(platform, url, label);
  const p = effectivePlatform.trim().toLowerCase();
  const boxClass = size === 'sm' ? 'h-8 w-8 rounded-lg' : 'h-11 w-11 rounded-xl';
  const svgClass = size === 'sm' ? 'h-5 w-5' : 'h-6 w-6';
  const lucideClass = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';

  // WhatsApp Group (distinct community/group bubble in WhatsApp green)
  if (p.includes('whatsapp group') || p.includes('wa group') || p === 'whatsapp_group') {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#25D366] text-white shadow-xs`}
      >
        <svg viewBox="0 0 24 24" className={svgClass} fill="none">
          {/* Outer WhatsApp speech bubble contour */}
          <path
            d="M12 2.5C6.75 2.5 2.5 6.45 2.5 11.35c0 1.85.62 3.57 1.66 4.99L3 20.5l4.35-1.12c1.38.75 2.97 1.18 4.65 1.18 5.25 0 9.5-3.95 9.5-8.85S17.25 2.5 12 2.5Z"
            fill="#128C7E"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          {/* Dual-person group silhouette */}
          <circle cx="9.6" cy="9.6" r="1.85" fill="#FFFFFF" />
          <circle cx="14.7" cy="10.1" r="1.5" fill="#DCF8C6" />
          <path
            d="M6.3 15.1c0-1.75 1.48-2.95 3.3-2.95s3.3 1.2 3.3 2.95"
            stroke="#FFFFFF"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <path
            d="M13.6 15.1c.2-1.25 1.15-2.15 2.45-2.15 1.18 0 2.05.78 2.15 2.15"
            stroke="#DCF8C6"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  // WhatsApp Chat (official green WhatsApp speech bubble + handset)
  if (p.includes('whatsapp')) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#25D366] text-white shadow-xs`}
      >
        <svg viewBox="0 0 32 32" className={svgClass} fill="none">
          <path
            d="M16.02 4C9.4 4 4.02 9.38 4.02 16c0 2.12.56 4.19 1.61 6.01L4 28l6.17-1.6A11.96 11.96 0 0 0 16.02 28C22.64 28 28 22.62 28 16S22.64 4 16.02 4Z"
            fill="#FFFFFF"
          />
          <path
            d="M16.02 6.1c-5.46 0-9.9 4.44-9.9 9.9 0 1.88.53 3.71 1.54 5.29l.24.38-.99 3.63 3.73-.97.37.22a9.86 9.86 0 0 0 5.01 1.36c5.46 0 9.9-4.44 9.9-9.91 0-5.46-4.44-9.9-9.9-9.9Z"
            fill="#25D366"
          />
          <path
            d="M20.92 18.67c-.27-.14-1.59-.78-1.84-.87-.25-.09-.43-.14-.61.14-.18.27-.7.87-.86 1.05-.16.18-.32.2-.59.07-.27-.14-1.15-.42-2.18-1.35-.81-.72-1.35-1.61-1.51-1.88-.16-.27-.02-.42.12-.55.12-.12.27-.32.41-.48.14-.16.18-.27.27-.45.09-.18.05-.34-.02-.48-.07-.14-.61-1.47-.84-2.01-.22-.53-.45-.46-.61-.47h-.52c-.18 0-.48.07-.73.34-.25.27-.95.93-.95 2.27 0 1.34.97 2.63 1.11 2.81.14.18 1.91 2.92 4.63 4.09.65.28 1.15.45 1.54.57.65.21 1.24.18 1.71.11.52-.08 1.59-.65 1.81-1.28.23-.63.23-1.17.16-1.28-.07-.11-.25-.18-.52-.32Z"
            fill="#FFFFFF"
          />
        </svg>
      </span>
    );
  }

  // Google Reviews (Official 4-color Google G + gold star accent)
  if (p.includes('google review') || p === 'google_review') {
    return (
      <span
        aria-hidden="true"
        className={`relative flex ${boxClass} shrink-0 items-center justify-center bg-white border border-zinc-200 shadow-xs`}
      >
        <svg viewBox="0 0 24 24" className={svgClass}>
          <path
            fill="#4285F4"
            d="M21.6 12.23c0-.71-.06-1.4-.18-2.05H12v3.87h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.89-1.74 2.98-4.31 2.98-7.35z"
          />
          <path
            fill="#34A853"
            d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.06v2.59A10 10 0 0 0 12 22z"
          />
          <path
            fill="#FBBC05"
            d="M6.41 13.91A5.99 5.99 0 0 1 6.1 12c0-.66.11-1.31.31-1.91V7.5H3.06A10 10 0 0 0 2 12c0 1.61.39 3.14 1.06 4.5l3.35-2.59z"
          />
          <path
            fill="#EA4335"
            d="M12 5.97c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 2.99 14.7 2 12 2a10 10 0 0 0-8.94 5.5l3.35 2.59C7.2 7.73 9.4 5.97 12 5.97z"
          />
        </svg>
        <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#FBBC05] text-[9px] font-bold text-white shadow-xs">
          ★
        </span>
      </span>
    );
  }

  // Google Maps (Official 4-color Maps Pin)
  if (p.includes('maps') || p.includes('location') || p.includes('direction')) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-white border border-zinc-200 shadow-xs`}
      >
        <svg viewBox="0 0 24 24" className={svgClass}>
          <path fill="#1A73E8" d="M12 2a7 7 0 0 0-6.25 3.87l4.65 3.9 4.52-5.38A6.96 6.96 0 0 0 12 2Z" />
          <path fill="#EA4335" d="M5.75 5.87A6.97 6.97 0 0 0 5 9c0 2.13 1.07 3.88 2.29 5.33l3.11-4.56-4.65-3.9Z" />
          <path fill="#FBBC05" d="M14.92 4.39 10.4 9.77l4.62 3.88c2.29-2.7 3.98-4.53 3.98-6.65 0-.98-.2-1.9-.55-2.74l-3.53.13Z" />
          <path fill="#34A853" d="M10.4 9.77 7.29 14.33C8.82 16.16 10.75 18.2 12 22c1.25-3.8 3.18-5.84 4.71-7.67l-1.69-.68-4.62-3.88Z" />
          <circle cx="12" cy="9" r="2.5" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }

  // Instagram (Official full-color multi-stop radial gradient)
  if (p.includes('instagram')) {
    return (
      <span aria-hidden="true" className={`flex ${boxClass} shrink-0 items-center justify-center overflow-hidden shadow-xs`}>
        <svg viewBox="0 0 24 24" className="h-full w-full">
          <defs>
            <radialGradient id={`${gradId}-ig`} cx="30%" cy="107%" r="150%">
              <stop offset="0%" stopColor="#FDF497" />
              <stop offset="10%" stopColor="#FDF497" />
              <stop offset="45%" stopColor="#FD5949" />
              <stop offset="65%" stopColor="#D6249F" />
              <stop offset="92%" stopColor="#285AEB" />
            </radialGradient>
          </defs>
          <rect width="24" height="24" rx="5.5" fill={`url(#${gradId}-ig)`} />
          <rect x="5" y="5" width="14" height="14" rx="4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="3.4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
          <circle cx="16.4" cy="7.6" r="1.05" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }

  // Facebook (Official #1877F2 blue rounded icon + white f)
  if (p.includes('facebook')) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#1877F2] text-white shadow-xs`}
      >
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M13.5 21v-8.1h2.72l.41-3.16H13.5V7.72c0-.91.25-1.54 1.56-1.54h1.67V3.36c-.29-.04-1.28-.12-2.43-.12-2.4 0-4.05 1.47-4.05 4.16v2.34H7.53v3.16h2.72V21h3.25Z" />
        </svg>
      </span>
    );
  }

  // YouTube (Official #FF0000 red play button)
  if (p.includes('youtube')) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#FF0000] text-white shadow-xs`}
      >
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M21.58 7.19a2.75 2.75 0 0 0-1.94-1.95C17.93 4.78 12 4.78 12 4.78s-5.93 0-7.64.46A2.75 2.75 0 0 0 2.42 7.2 28.8 28.8 0 0 0 2 12a28.8 28.8 0 0 0 .42 4.81 2.75 2.75 0 0 0 1.94 1.95c1.71.46 7.64.46 7.64.46s5.93 0 7.64-.46a2.75 2.75 0 0 0 1.94-1.95A28.8 28.8 0 0 0 22 12a28.8 28.8 0 0 0-.42-4.81ZM10 15.2V8.8l5.6 3.2L10 15.2Z" />
        </svg>
      </span>
    );
  }

  // LinkedIn (Official #0A66C2 blue square + white in)
  if (p.includes('linkedin')) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#0A66C2] text-white shadow-xs`}
      >
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M6.94 8.5H3.56V19.5h3.38V8.5Zm.22-3.19a1.96 1.96 0 1 0-3.92 0 1.96 1.96 0 0 0 3.92 0ZM20.44 13.02c0-3.44-1.84-5.04-4.29-5.04-1.98 0-2.86 1.09-3.36 1.85V8.5H9.42c.04.96 0 11 0 11h3.37v-6.14c0-.33.02-.66.12-.89.26-.66.86-1.34 1.86-1.34 1.31 0 1.84 1.01 1.84 2.49v5.88H20l.44-6.48Z" />
        </svg>
      </span>
    );
  }

  // X / Twitter (Official #09090B black badge with crisp white X mark)
  if (p === 'x' || p.includes('twitter')) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#09090B] text-white shadow-xs`}
      >
        <svg viewBox="0 0 24 24" className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} fill="currentColor">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      </span>
    );
  }

  // Website (Vibrant sky-blue globe badge)
  if (p.includes('website') || p === 'globe') {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#0284C7] text-white shadow-xs`}
      >
        <Globe className={lucideClass} />
      </span>
    );
  }

  // Phone (Vibrant emerald phone badge)
  if (p.includes('phone') || p.includes('call')) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#16A34A] text-white shadow-xs`}
      >
        <Phone className={lucideClass} />
      </span>
    );
  }

  // Email (Vibrant Gmail coral-red envelope badge)
  if (p.includes('email') || p.includes('mail')) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#EA4335] text-white shadow-xs`}
      >
        <Mail className={lucideClass} />
      </span>
    );
  }

  // Virtual Menu (Rich hospitality saffron-amber badge)
  if (p.includes('menu')) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#D97706] text-white shadow-xs`}
      >
        <UtensilsCrossed className={lucideClass} />
      </span>
    );
  }

  // Custom URL fallback (Clean royal indigo badge)
  return (
    <span
      aria-hidden="true"
      className={`flex ${boxClass} shrink-0 items-center justify-center bg-[#4F46E5] text-white shadow-xs`}
    >
      <Link2 className={lucideClass} />
    </span>
  );
}

export function UpiAppBrandMark({ appId }: { appId: UpiAppId }) {
  if (appId === 'phonepe') {
    return (
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#5F259F] text-white font-bold text-sm tracking-tight shadow-xs"
      >
        Pe
      </span>
    );
  }
  if (appId === 'gpay') {
    return (
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white border border-zinc-200 shadow-xs"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5">
          <path
            fill="#4285F4"
            d="M21.6 12.23c0-.71-.06-1.4-.18-2.05H12v3.87h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.89-1.74 2.98-4.31 2.98-7.35z"
          />
          <path
            fill="#34A853"
            d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.06v2.59A10 10 0 0 0 12 22z"
          />
          <path
            fill="#FBBC05"
            d="M6.41 13.91A5.99 5.99 0 0 1 6.1 12c0-.66.11-1.31.31-1.91V7.5H3.06A10 10 0 0 0 2 12c0 1.61.39 3.14 1.06 4.5l3.35-2.59z"
          />
          <path
            fill="#EA4335"
            d="M12 5.97c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 2.99 14.7 2 12 2a10 10 0 0 0-8.94 5.5l3.35 2.59C7.2 7.73 9.4 5.97 12 5.97z"
          />
        </svg>
      </span>
    );
  }
  if (appId === 'paytm') {
    return (
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00BAF2] text-[#002970] font-extrabold text-[10px] tracking-tight shadow-xs"
      >
        Paytm
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white border border-zinc-200 shadow-xs"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
        <path d="M12.5 5 18 12l-5.5 7H8.8l5.5-7L8.8 5h3.7Z" fill="#FF9933" />
        <path d="M8.5 5 14 12l-5.5 7H5l5.5-7L5 5h3.5Z" fill="#138808" />
      </svg>
    </span>
  );
}
