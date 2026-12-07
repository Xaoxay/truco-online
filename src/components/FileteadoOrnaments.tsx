// ─── Fileteado Porteño Vector Ornaments (Buenos Aires Traditional Art) ──────────
import React from 'react';

interface CornerProps {
  position: 'tl' | 'tr' | 'bl' | 'br';
  className?: string;
}

/** Esquinero tradicional de Fileteado Porteño con hojas de acanto, rulos dorados y perlas celestes/carmesí */
export function FileteadoCorner({ position, className = '' }: CornerProps) {
  const transformMap: Record<CornerProps['position'], string> = {
    tl: '',
    tr: 'scale(-1, 1)',
    bl: 'scale(1, -1)',
    br: 'scale(-1, -1)',
  };

  return (
    <svg
      className={`fileteado-corner fileteado-corner-${position} ${className}`}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      style={{ transform: transformMap[position] }}
    >
      <defs>
        <linearGradient id={`fGold-${position}`} x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF3B0" />
          <stop offset="45%" stopColor="#F4C430" />
          <stop offset="100%" stopColor="#9A6B0C" />
        </linearGradient>
        <linearGradient id={`fCeleste-${position}`} x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9ED2FF" />
          <stop offset="60%" stopColor="#60A5FA" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
      </defs>

      {/* Outer L-frame shadow + gold double filet */}
      <path
        d="M8 108 V28 C8 15 15 8 28 8 H108"
        stroke={`url(#fGold-${position})`}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M14 102 V30 C14 19 19 14 30 14 H102"
        stroke={`url(#fCeleste-${position})`}
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.9"
      />

      {/* Main Acanthus S-Scroll */}
      <path
        d="M18 82 C16 56 32 42 52 38 C68 35 78 24 88 18"
        stroke={`url(#fGold-${position})`}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M82 18 C56 16 42 32 38 52 C35 68 24 78 18 88"
        stroke={`url(#fGold-${position})`}
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Inner curls (volutes) */}
      <path
        d="M28 58 C24 44 35 30 48 31 C56 32 60 39 55 45 C51 49 44 47 45 41"
        stroke="#FFF6D6"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M58 28 C44 24 30 35 31 48 C32 56 39 60 45 55 C49 51 47 44 41 45"
        stroke={`url(#fCeleste-${position})`}
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Stylized Porteño Acanthus Leaf & Tulip Bud */}
      <path
        d="M20 20 C31 19 42 25 46 34 C36 33 25 28 20 20 Z"
        fill={`url(#fCeleste-${position})`}
        stroke="#FFF7DF"
        strokeWidth="1"
      />
      <path
        d="M20 20 C19 31 25 42 34 46 C33 36 28 25 20 20 Z"
        fill={`url(#fGold-${position})`}
        stroke="#FFF7DF"
        strokeWidth="1"
      />

      {/* Fileteado Flower Rosette in corner nexus */}
      <circle cx="22" cy="22" r="6.5" fill="#7F1D1D" stroke="#F4C430" strokeWidth="1.6" />
      <circle cx="22" cy="22" r="2.6" fill="#FFF3B0" />

      {/* Traditional Drops (gotas / perlas) along curves */}
      <circle cx="66" cy="23" r="2.4" fill="#FFF3B0" />
      <circle cx="23" cy="66" r="2.4" fill="#FFF3B0" />
      <circle cx="95" cy="18" r="1.8" fill="#75AADB" />
      <circle cx="18" cy="95" r="1.8" fill="#75AADB" />
      <circle cx="52" cy="52" r="2.1" fill="#EF4444" stroke="#FDE68A" strokeWidth="0.9" />
    </svg>
  );
}

/** Cinta ondeante Argentina con Fileteado Porteño para la insignia superior */
export function FileteadoFlagRibbon() {
  return (
    <svg
      className="fileteado-flag-ribbon"
      viewBox="0 0 260 34"
      fill="none"
      aria-hidden="true"
    >
      {/* Golden filigree tips */}
      <path
        d="M4 17 C16 6 26 28 38 17"
        stroke="#F4C430"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M256 17 C244 6 234 28 222 17"
        stroke="#F4C430"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="8" cy="17" r="2.2" fill="#FFF3B0" />
      <circle cx="252" cy="17" r="2.2" fill="#FFF3B0" />

      {/* Ribbon stripes: Celeste - Blanco - Celeste */}
      <rect x="38" y="6" width="184" height="22" rx="11" fill="#1C0E08" stroke="#F4C430" strokeWidth="1.8" />
      <clipPath id="ribbonClip">
        <rect x="40" y="8" width="180" height="18" rx="9" />
      </clipPath>
      <g clipPath="url(#ribbonClip)">
        <rect x="40" y="8" width="180" height="6" fill="#63AEE8" />
        <rect x="40" y="14" width="180" height="6" fill="#FAF7F0" />
        <rect x="40" y="20" width="180" height="6" fill="#63AEE8" />
        {/* Dark glaze so gold/dark text pops cleanly */}
        <rect x="40" y="8" width="180" height="18" fill="rgba(16, 8, 4, 0.24)" />
      </g>

      {/* Sol de Mayo left & right accents */}
      <circle cx="53" cy="17" r="4.2" fill="#F4C430" stroke="#78350F" strokeWidth="0.9" />
      <circle cx="207" cy="17" r="4.2" fill="#F4C430" stroke="#78350F" strokeWidth="0.9" />
    </svg>
  );
}

/** Rulos simétricos laterales del título TRUCO en Fileteado Porteño */
export function FileteadoTitleWing({ side }: { side: 'left' | 'right' }) {
  return (
    <svg
      className={`fileteado-title-wing ${side}`}
      viewBox="0 0 68 36"
      fill="none"
      aria-hidden="true"
      style={side === 'right' ? { transform: 'scaleX(-1)' } : undefined}
    >
      <path
        d="M64 18 C48 18 42 7 28 7 C17 7 11 14 14 21 C16 26 23 26 25 21 C26 17 22 15 19 17"
        stroke="#F4C430"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <path
        d="M58 22 C44 22 39 30 26 30 C14 30 7 23 6 16"
        stroke="#75AADB"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="6" cy="16" r="2.3" fill="#FFF3B0" />
      <circle cx="38" cy="13" r="2" fill="#EF4444" stroke="#FDE68A" strokeWidth="0.8" />
    </svg>
  );
}

/** Divisoria ornamental Fileteado Porteño simétrica con flor central */
export function FileteadoDivider({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      className={`fileteado-divider ${compact ? 'compact' : ''}`}
      viewBox="0 0 320 26"
      fill="none"
      aria-hidden="true"
    >
      {/* Left wing */}
      <path
        d="M142 13 C114 13 102 5 76 5 C54 5 44 13 24 13 H6"
        stroke="#F4C430"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M138 15 C112 15 100 21 76 21 C56 21 44 16 24 16"
        stroke="#75AADB"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.9"
      />
      {/* Right wing (mirrored) */}
      <path
        d="M178 13 C206 13 218 5 244 5 C266 5 276 13 296 13 H314"
        stroke="#F4C430"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M182 15 C208 15 220 21 244 21 C264 21 276 16 296 16"
        stroke="#75AADB"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.9"
      />

      {/* Center Porteño Rosette */}
      <path d="M160 3 L167 13 L160 23 L153 13 Z" fill="#75AADB" stroke="#F4C430" strokeWidth="1.4" />
      <circle cx="160" cy="13" r="4.8" fill="#991B1B" stroke="#FFF3B0" strokeWidth="1.3" />
      <circle cx="160" cy="13" r="1.9" fill="#FFF3B0" />

      {/* Accent pearls */}
      <circle cx="122" cy="10" r="1.9" fill="#FFF3B0" />
      <circle cx="198" cy="10" r="1.9" fill="#FFF3B0" />
      <circle cx="76" cy="13" r="2.2" fill="#75AADB" />
      <circle cx="244" cy="13" r="2.2" fill="#75AADB" />
    </svg>
  );
}
