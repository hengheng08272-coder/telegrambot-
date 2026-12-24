import { useState } from 'react';
import { Film } from 'lucide-react';

interface BrandLogoProps {
  className?: string;
  size?: number;
  showWordmark?: boolean;
  wordmark?: string;
}

/**
 * Anajak Donghua brand mark — a circular gold-and-crimson dragon emblem.
 * Falls back to a clean SVG crest when the raster asset is missing, so the
 * UI never shows a broken image.
 */
export default function BrandLogo({ className = '', size = 32, showWordmark = false, wordmark = 'Anajak Donghua' }: BrandLogoProps) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      {!broken ? (
        <img
          src="/assets/images/anajak-logo.png"
          alt="Anajak Donghua"
          width={size}
          height={size}
          onError={() => setBroken(true)}
          className="shrink-0 rounded-full object-cover ring-1 ring-[#E5B84B]/40"
          style={{ width: size, height: size }}
        />
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 64 64"
          className="shrink-0"
          aria-label="Anajak Donghua"
          role="img"
        >
          <defs>
            <radialGradient id="ad-bg" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#1D0B10" />
              <stop offset="100%" stopColor="#090A0F" />
            </radialGradient>
            <linearGradient id="ad-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FCE8A6" />
              <stop offset="50%" stopColor="#E5B84B" />
              <stop offset="100%" stopColor="#B88A2A" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="30" fill="url(#ad-bg)" stroke="url(#ad-gold)" strokeWidth="2" />
          <circle cx="32" cy="32" r="24" fill="none" stroke="rgba(229,184,75,0.22)" strokeWidth="1" />
          <text
            x="32"
            y="40"
            textAnchor="middle"
            fontFamily='"Kantumruy Pro","Noto Sans Khmer",system-ui,sans-serif'
            fontWeight="900"
            fontSize="26"
            fill="url(#ad-gold)"
          >
            AD
          </text>
          <path
            d="M14 22 Q32 10 50 22"
            fill="none"
            stroke="url(#ad-gold)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      )}
      {showWordmark && (
        <span className="font-display text-[15px] font-black tracking-wide text-[#F5F1E8]">
          {wordmark}
          <span className="ml-1 text-[#E5B84B]">· អាណាចក្រ</span>
        </span>
      )}
    </span>
  );
}
