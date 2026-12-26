// ─── Naipes Españoles Tradicionales de Truco (Estilo Fournier Auténtico) ────
import React, { useState, useEffect, useId } from 'react';
import type { Card as CardType } from '../engine/types';

interface CardProps {
  card: CardType;
  onClick?: () => void;
  disabled?: boolean;
  small?: boolean;
  className?: string;
}

/** Obtiene URL pública compatible tanto con localhost como con GitHub Pages (/truco-online/) */
export function getPublicUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\.?\//, '');
  if (typeof window !== 'undefined') {
    const loc = window.location;
    if (loc.hostname.includes('github.io') || loc.pathname.includes('/truco-online')) {
      return `/truco-online/${clean}`;
    }
  }
  return `./${clean}`;
}

/** Obtiene la URL exacta de la carta de alta definición (WebP ultra liviano con fallback SVG/JPG) */
export function getCardUrl(suit: string, num: number | string): string {
  return getPublicUrl(`cards/${suit}-${num}.webp`);
}

export function getCardBackUrl(): string {
  return getPublicUrl('cards/back.webp');
}

const suitSymbols: Record<string, string> = {
  espada: '⚔️',
  basto: '🌿',
  oro: '🪙',
  copa: '🏆',
};

const suitColors: Record<string, string> = {
  espada: '#1e3a8a',
  basto: '#15803d',
  oro: '#b45309',
  copa: '#b91c1c',
};

/** Frente del Naipe Español (Imágenes Oficiales Fournier con Triple Fallback) */
export const CardFace = React.memo(function CardFace({ card, onClick, disabled, small, className = '' }: CardProps) {
  const isMacho = card.num === 1 && card.suit === 'espada';
  const isHembra = card.num === 1 && card.suit === 'basto';
  const isSieteBravo = card.num === 7 && (card.suit === 'espada' || card.suit === 'oro');
  const isBrava = isMacho || isHembra || isSieteBravo;

  const [currentSrc, setCurrentSrc] = useState(() => getCardUrl(card.suit, card.num));
  const [attempt, setAttempt] = useState(0);

  // Cuando cambie la carta (nuevas rondas o tiradas), reiniciar al enlace primario
  useEffect(() => {
    setCurrentSrc(getCardUrl(card.suit, card.num));
    setAttempt(0);
  }, [card.suit, card.num]);

  const handleError = () => {
    if (attempt === 0) {
      setAttempt(1);
      // Alternar ruta relativa o absoluta de WebP
      if (currentSrc.includes('/truco-online/')) {
        setCurrentSrc(`./cards/${card.suit}-${card.num}.webp`);
      } else {
        setCurrentSrc(`/truco-online/cards/${card.suit}-${card.num}.webp`);
      }
    } else if (attempt === 1) {
      setAttempt(2);
      // Fallback a JPG ultra liviano (4-8 KB, instantáneo sin trabas)
      setCurrentSrc(`./cards/${card.suit}-${card.num}.jpg`);
    } else {
      // Fallback visual criollo garantizado sin bloquear el hilo
      setAttempt(3);
    }
  };

  const handlePointerUp = (e: React.SyntheticEvent) => {
    if (disabled || !onClick) return;
    e.stopPropagation();
    onClick();
  };

  const symbol = suitSymbols[card.suit] || '🃏';
  const color = suitColors[card.suit] || '#222';
  const isTableCard = className.includes('table-played-card');

  return (
    <button
      type="button"
      className={`truco-card-argentina ${isBrava ? 'carta-brava' : ''} ${disabled && !isTableCard ? 'disabled' : ''} ${small ? 'small-card' : ''} ${className}`}
      onClick={handlePointerUp}
      onTouchEnd={(e) => {
        if (!disabled && onClick) {
          e.preventDefault();
          handlePointerUp(e);
        }
      }}
      disabled={isTableCard ? false : disabled}
      title={card.label}
      aria-label={card.label}
    >
      {attempt < 3 ? (
        <img
          src={currentSrc}
          alt={card.label}
          className="card-fournier-img"
          loading="eager"
          decoding="sync"
          draggable={false}
          onError={handleError}
        />
      ) : (
        /* Fallback visual criollo que NUNCA queda en blanco en el celular */
        <div
          className="card-fallback-face"
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: small ? '2px 4px' : '5px 7px',
            background: '#ffffff',
            color: color,
            border: '1px solid rgba(0,0,0,0.25)',
            borderRadius: 'inherit',
            boxSizing: 'border-box',
            userSelect: 'none',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', lineHeight: 1 }}>
            <span style={{ fontSize: small ? 11 : 16, fontWeight: 900, fontFamily: 'Georgia, serif' }}>{card.num}</span>
            <span style={{ fontSize: small ? 10 : 13 }}>{symbol}</span>
          </div>
          <div style={{ textAlign: 'center', fontSize: small ? 18 : 28, lineHeight: 1 }}>
            {symbol}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', lineHeight: 1, transform: 'rotate(180deg)' }}>
            <span style={{ fontSize: small ? 11 : 16, fontWeight: 900, fontFamily: 'Georgia, serif' }}>{card.num}</span>
            <span style={{ fontSize: small ? 10 : 13 }}>{symbol}</span>
          </div>
        </div>
      )}
      {isBrava && <div className="card-brava-glow-border" aria-hidden="true" />}
    </button>
  );
});

/** Dorso del Naipe Español (Negro mate con X roja nítida en SVG vectorial) */
export const CardBack = React.memo(function CardBack({ small, className = '' }: { small?: boolean; className?: string }) {
  const uid = useId();
  const bgId = `cbBg-${uid}`;
  const xId = `cbX-${uid}`;
  return (
    <div className={`card-back-argentina ${small ? 'small-back' : ''} ${className}`} aria-hidden="true">
      <svg
        className="card-back-svg"
        viewBox="0 0 100 154"
        preserveAspectRatio="none"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={bgId} x1="0" y1="0" x2="100" y2="154" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#16161b" />
            <stop offset="50%" stopColor="#09090c" />
            <stop offset="100%" stopColor="#040406" />
          </linearGradient>
          <linearGradient id={xId} x1="12" y1="12" x2="88" y2="142" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ff3b3b" />
            <stop offset="50%" stopColor="#dc2626" />
            <stop offset="100%" stopColor="#991b1b" />
          </linearGradient>
        </defs>

        {/* Borde exterior fino claro y fondo negro profundo */}
        <rect x="0" y="0" width="100" height="154" rx="8" fill="#eceae4" />
        <rect x="4" y="4" width="92" height="146" rx="5" fill={`url(#${bgId})`} />

        {/* Filete interior rojo oscuro */}
        <rect x="9" y="9" width="82" height="136" rx="3" stroke="#991b1b" strokeWidth="1.6" opacity="0.85" />

        {/* X roja central nítida y marcada */}
        <line x1="18" y1="22" x2="82" y2="132" stroke={`url(#${xId})`} strokeWidth="13" strokeLinecap="round" />
        <line x1="82" y1="22" x2="18" y2="132" stroke={`url(#${xId})`} strokeWidth="13" strokeLinecap="round" />

        {/* Brillo fino interior sobre la X roja */}
        <line x1="18" y1="22" x2="82" y2="132" stroke="#fca5a5" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
        <line x1="82" y1="22" x2="18" y2="132" stroke="#fca5a5" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />

        {/* Rombo central sutil en el cruce */}
        <polygon points="50,69 57,77 50,85 43,77" fill="#09090c" stroke="#ef4444" strokeWidth="2" />
      </svg>
    </div>
  );
});
