import React from 'react';
import { CardBack } from './Card';

export type GauchoVariant = 'tata' | 'facundo' | 'charrua' | 'rosa' | 'juan' | 'martin';

interface GauchoBustProps {
  name: string;
  avatar: string;
  seatIndex: number;
  teamSide: 'my' | 'opp';
  cardsCount: number;
  isTurn: boolean;
  isMano: boolean;
  positionRole?: 'top' | 'left' | 'right' | 'top-left' | 'top-right';
  compact?: boolean;
  mobileChip?: boolean;
  chipAlign?: 'left' | 'right' | 'center';
}

const VARIANT_ORDER: GauchoVariant[] = ['facundo', 'charrua', 'tata', 'rosa', 'juan', 'martin'];

function pickVariant(avatar: string, seatIndex: number): GauchoVariant {
  if (avatar === '🤠') return 'tata';
  if (avatar === '😎') return 'charrua';
  if (avatar === '🧉') return 'facundo';
  if (avatar === '😼') return 'juan';
  if (avatar === '🐎') return 'rosa';
  if (avatar === '🎭') return 'martin';
  return VARIANT_ORDER[seatIndex % VARIANT_ORDER.length];
}

/**
 * Ilustración vectorial estilo cómic criollo de un jugador gaucho sentado a la mesa.
 * El pañuelo/chaleco se colorea dinámicamente según el bando (Azul Nosotros / Rojo Ellos).
 */
export const GauchoBust = React.memo(function GauchoBust({
  name,
  avatar,
  seatIndex,
  teamSide,
  cardsCount,
  isTurn,
  isMano,
  positionRole = 'top',
  compact = false,
  mobileChip = false,
  chipAlign = 'left',
}: GauchoBustProps) {
  const variant = pickVariant(avatar, seatIndex);
  const scarfFill = teamSide === 'my' ? '#2563eb' : '#dc2626';
  const scarfShade = teamSide === 'my' ? '#1d4ed8' : '#991b1b';
  const vestFill =
    variant === 'tata'
      ? '#7c2d12'
      : variant === 'facundo'
      ? '#44403c'
      : variant === 'charrua'
      ? '#57534e'
      : variant === 'rosa'
      ? '#9a3412'
      : '#3f2e21';

  const skin =
    variant === 'charrua'
      ? '#d69e72'
      : variant === 'juan'
      ? '#e2ac80'
      : '#ebb88e';
  const skinShadow = '#bf855a';

  const hairColor =
    variant === 'tata'
      ? '#e5e7eb'
      : variant === 'facundo'
      ? '#9ca3af'
      : variant === 'rosa'
      ? '#5c3317'
      : '#291a10';

  const hatColor =
    variant === 'facundo'
      ? '#4b5563'
      : variant === 'rosa'
      ? '#a16207'
      : variant === 'charrua'
      ? '#5c3a21'
      : '#7c512c';
  const hatBand = teamSide === 'my' ? '#3b82f6' : '#ef4444';

  const flipDir = positionRole === 'right' || positionRole === 'top-right' ? -1 : 1;

  const portraitSvg = (
    <svg viewBox="0 0 110 96" className="gaucho-bust-svg" aria-hidden="true">
      {/* Sombra corporal */}
      <ellipse cx="55" cy="92" rx="34" ry="5" fill="rgba(0,0,0,0.45)" />

      {/* Camisa y chaleco / poncho */}
      <path
        d="M22 92 C24 69, 34 62, 55 62 C76 62, 86 69, 88 92 Z"
        fill="#f5ead8"
        stroke="#2a1609"
        strokeWidth="2.2"
      />
      <path
        d="M22 92 C24 70, 34 63, 47 62 L49 92 Z"
        fill={vestFill}
        stroke="#2a1609"
        strokeWidth="2"
      />
      <path
        d="M88 92 C86 70, 76 63, 63 62 L61 92 Z"
        fill={vestFill}
        stroke="#2a1609"
        strokeWidth="2"
      />

      {/* Pañuelo al cuello con color de equipo */}
      <path
        d="M42 62 L55 77 L68 62 C61 60, 49 60, 42 62 Z"
        fill={scarfFill}
        stroke="#1f1006"
        strokeWidth="2"
      />
      <path d="M52 67 L55 78 L58 67 Z" fill={scarfShade} />
      <circle cx="55" cy="65" r="3.4" fill={scarfFill} stroke="#1f1006" strokeWidth="1.6" />

      {/* Cuello */}
      <rect x="49" y="51" width="12" height="13" rx="5" fill={skinShadow} />

      {/* Cabello / trenzas para Doña Rosa */}
      {variant === 'rosa' && (
        <>
          <path d="M35 42 C31 54, 32 68, 37 74" stroke={hairColor} strokeWidth="6" strokeLinecap="round" fill="none" />
          <path d="M75 42 C79 54, 78 68, 73 74" stroke={hairColor} strokeWidth="6" strokeLinecap="round" fill="none" />
        </>
      )}

      {/* Orejas */}
      <circle cx="38" cy="43" r="4.2" fill={skin} stroke="#2a1609" strokeWidth="1.8" />
      <circle cx="72" cy="43" r="4.2" fill={skin} stroke="#2a1609" strokeWidth="1.8" />

      {/* Rostro */}
      <path
        d="M39 33 C39 24, 71 24, 71 33 L70 46 C70 55, 62 59, 55 59 C48 59, 40 55, 40 46 Z"
        fill={skin}
        stroke="#2a1609"
        strokeWidth="2.1"
      />

      {/* Barba */}
      {(variant === 'tata' || variant === 'facundo' || variant === 'charrua') && (
        <path
          d="M40 46 C41 56, 48 61, 55 61 C62 61, 69 56, 70 46 C66 51, 61 52, 55 52 C49 52, 44 51, 40 46 Z"
          fill={hairColor}
          stroke="#2a1609"
          strokeWidth="1.6"
        />
      )}

      {/* Ojos y cejas */}
      <path d="M44 37 Q48 35 51 37" stroke="#241308" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M59 37 Q62 35 66 37" stroke="#241308" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="48" cy="41" r="2.1" fill="#1c0f06" />
      <circle cx="62" cy="41" r="2.1" fill="#1c0f06" />
      <path d="M55 41 L53.5 46.5 L56.5 47" stroke={skinShadow} strokeWidth="1.8" fill="none" strokeLinecap="round" />

      {/* Bigote / sonrisa */}
      {variant !== 'rosa' && (
        <path
          d="M46 49 Q51 45 55 48 Q59 45 64 49 Q59 51 55 49.5 Q51 51 46 49 Z"
          fill={hairColor}
        />
      )}
      {variant === 'rosa' && (
        <path d="M50 50 Q55 53 60 50" stroke="#991b1b" strokeWidth="2" fill="none" strokeLinecap="round" />
      )}

      {/* Sombrero / Boina */}
      {variant === 'juan' ? (
        <>
          <path
            d="M34 32 C34 19, 76 19, 75 31 C65 29, 44 29, 34 32 Z"
            fill="#1f2937"
            stroke="#111827"
            strokeWidth="2"
          />
          <path d="M40 31 C48 28, 63 28, 70 31" stroke={hatBand} strokeWidth="2.5" fill="none" />
        </>
      ) : (
        <>
          <ellipse cx="55" cy="30" rx="30" ry="7.2" fill={hatColor} stroke="#231207" strokeWidth="2.1" />
          <path
            d="M39 29 L42 13 C47 10, 63 10, 68 13 L71 29 Z"
            fill={hatColor}
            stroke="#231207"
            strokeWidth="2.1"
          />
          <path d="M40 26 Q55 29 70 26" stroke={hatBand} strokeWidth="3.2" fill="none" />
        </>
      )}
    </svg>
  );

  if (mobileChip) {
    return (
      <div className={`mobile-gaucho-chip align-${chipAlign} side-${teamSide} ${isTurn ? 'is-turn' : ''}`}>
        <div className={`mobile-portrait-medallion side-${teamSide} ${isTurn ? 'is-turn' : ''}`}>
          <div className="mobile-portrait-crop" style={{ transform: flipDir < 0 ? 'scaleX(-1)' : undefined }}>
            {portraitSvg}
          </div>
          {isMano && <span className="mobile-mano-hand" title="Mano">✋</span>}
        </div>

        <div className="mobile-chip-meta">
          <div className={`mobile-chip-namebar side-${teamSide}`}>
            <span>{name}</span>
          </div>
          {cardsCount > 0 && (
            <div className="mobile-chip-minicards">
              {Array.from({ length: cardsCount }).map((_, idx) => (
                <div key={idx} className="mobile-chip-card-slot">
                  <CardBack small />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`gaucho-seat-figure pos-${positionRole} ${compact ? 'is-compact' : ''} ${isTurn ? 'is-turn' : ''}`}>
      <div className="gaucho-bust-svg-wrap" style={{ transform: flipDir < 0 ? 'scaleX(-1)' : undefined }}>
        {isTurn && <div className="gaucho-turn-aura" aria-hidden="true" />}

        {portraitSvg}

        {/* Cartas sostenidas por el personaje al borde de la mesa */}
        {cardsCount > 0 && (
          <div className="gaucho-held-cards">
            {Array.from({ length: cardsCount }).map((_, cIdx) => {
              const angle =
                cardsCount === 3
                  ? cIdx === 0
                    ? -14
                    : cIdx === 1
                    ? 0
                    : 14
                  : cardsCount === 2
                  ? cIdx === 0
                    ? -9
                    : 9
                  : 0;
              return (
                <div
                  key={cIdx}
                  className="gaucho-held-card-mini"
                  style={{
                    transform: `rotate(${angle}deg)`,
                    zIndex: cIdx + 1,
                  }}
                >
                  <CardBack small />
                </div>
              );
            })}
          </div>
        )}

        {isMano && (
          <span
            className="gaucho-mano-tag"
            style={{ transform: flipDir < 0 ? 'scaleX(-1)' : undefined }}
            title="Mano de la ronda"
          >
            MANO
          </span>
        )}
      </div>

      {/* Etiqueta limpia de nombre y bando debajo/encima del personaje */}
      <div className={`gaucho-seat-label side-${teamSide}`}>
        <span className="gaucho-label-name">{name}</span>
        <span className="gaucho-label-team">
          {teamSide === 'my' ? 'Azul' : 'Rojo'}
        </span>
      </div>
    </div>
  );
});

/** Retrato mini ilustrado de Seña del Truco en estilo Gaucho */
export const GauchoSenaFace = React.memo(function GauchoSenaFace({ kind }: { kind: 'guino' | 'ceja' | 'beso' | 'boca' }) {
  return (
    <svg viewBox="0 0 64 56" className="gaucho-sena-face-svg" aria-hidden="true">
      {/* Pañuelo y cuello */}
      <path d="M12 56 C14 44, 50 44, 52 56 Z" fill={kind === 'ceja' ? '#4338ca' : kind === 'beso' ? '#0f766e' : kind === 'boca' ? '#b45309' : '#991b1b'} />
      {/* Cabeza */}
      <ellipse cx="32" cy="30" rx="14" ry="15" fill="#e6b08a" stroke="#2c1608" strokeWidth="1.8" />
      {/* Sombrero criollo */}
      <ellipse cx="32" cy="18" rx="22" ry="4.8" fill={kind === 'guino' ? '#5c3419' : kind === 'ceja' ? '#475569' : kind === 'beso' ? '#7c2d12' : '#78350f'} stroke="#231207" strokeWidth="1.6" />
      <path d="M20 18 L22 7 C26 5, 38 5, 42 7 L44 18 Z" fill={kind === 'guino' ? '#5c3419' : kind === 'ceja' ? '#475569' : kind === 'beso' ? '#7c2d12' : '#78350f'} stroke="#231207" strokeWidth="1.6" />

      {/* Cejas y ojos según la seña */}
      {kind === 'guino' && (
        <>
          <path d="M22 26 Q26 24 29 26" stroke="#1c1108" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M35 27 Q39 30 43 27" stroke="#1c1108" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <circle cx="26" cy="29" r="2.2" fill="#1c1108" />
          <path d="M26 37 Q32 41 38 37" stroke="#6b2b18" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="47" cy="23" r="4" fill="#ef4444" />
        </>
      )}
      {kind === 'ceja' && (
        <>
          <path d="M21 24 Q25 19 29 24" stroke="#1c1108" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M35 26 L42 26" stroke="#1c1108" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="25.5" cy="29" r="2.2" fill="#1c1108" />
          <circle cx="38.5" cy="29" r="2.2" fill="#1c1108" />
          <path d="M27 38 L37 37" stroke="#6b2b18" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      {kind === 'beso' && (
        <>
          <path d="M22 25 L29 26 M35 26 L42 25" stroke="#1c1108" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="25.5" cy="29" r="2.1" fill="#1c1108" />
          <circle cx="38.5" cy="29" r="2.1" fill="#1c1108" />
          <circle cx="32" cy="38" r="2.8" fill="#9f1239" stroke="#4c0519" strokeWidth="1.2" />
        </>
      )}
      {kind === 'boca' && (
        <>
          <path d="M22 24 L29 25 M35 25 L42 24" stroke="#1c1108" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="25.5" cy="29" r="2.2" fill="#1c1108" />
          <circle cx="38.5" cy="29" r="2.2" fill="#1c1108" />
          <ellipse cx="36" cy="38" rx="4.2" ry="3.2" fill="#3f1010" stroke="#1c1108" strokeWidth="1.2" />
        </>
      )}
    </svg>
  );
});
