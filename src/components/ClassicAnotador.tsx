import React, { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, RotateCcw, Undo2 } from 'lucide-react';
import { PhaseDisplay } from './ScoreSheet';
import { soundButton, soundMatchWin } from '../engine/audio';

interface ClassicAnotadorProps {
  onBack: () => void;
}

interface ScoreSnapshot {
  nos: number;
  ellos: number;
}

const STORAGE_KEY = 'truco_solo_anotador_v1';

interface SavedAnotadorState {
  nos: number;
  ellos: number;
  goal: 15 | 30;
  nosName: string;
  ellosName: string;
  history: ScoreSnapshot[];
}

function loadSavedAnotador(): SavedAnotadorState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const goal: 15 | 30 = parsed?.goal === 30 ? 30 : 15;
      return {
        nos: Math.max(0, Math.min(goal, Number(parsed?.nos) || 0)),
        ellos: Math.max(0, Math.min(goal, Number(parsed?.ellos) || 0)),
        goal,
        nosName: typeof parsed?.nosName === 'string' && parsed.nosName.trim() ? parsed.nosName : 'Nosotros',
        ellosName: typeof parsed?.ellosName === 'string' && parsed.ellosName.trim() ? parsed.ellosName : 'Ellos',
        history: Array.isArray(parsed?.history) ? parsed.history.slice(-30) : [],
      };
    }
  } catch {}
  return {
    nos: 0,
    ellos: 0,
    goal: 15,
    nosName: 'Nosotros',
    ellosName: 'Ellos',
    history: [],
  };
}

/**
 * Anotador de Truco Criollo nativo (100% offline/instantáneo, sin iframe externo).
 * Con fósforos en vivo (Malas y Buenas), 15/30 tantos, Deshacer y Revancha.
 */
export default function ClassicAnotador({ onBack }: ClassicAnotadorProps) {
  const initial = loadSavedAnotador();
  const [nos, setNos] = useState<number>(initial.nos);
  const [ellos, setEllos] = useState<number>(initial.ellos);
  const [goal, setGoal] = useState<15 | 30>(initial.goal);
  const [nosName, setNosName] = useState<string>(initial.nosName);
  const [ellosName, setEllosName] = useState<string>(initial.ellosName);
  const [history, setHistory] = useState<ScoreSnapshot[]>(initial.history);

  const winner: 'nos' | 'ellos' | null =
    nos >= goal ? 'nos' : ellos >= goal ? 'ellos' : null;

  useEffect(() => {
    try {
      const payload: SavedAnotadorState = { nos, ellos, goal, nosName, ellosName, history };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }, [nos, ellos, goal, nosName, ellosName, history]);

  const applyDelta = (team: 'nos' | 'ellos', delta: number) => {
    if (delta > 0 && winner !== null) return;
    const current = team === 'nos' ? nos : ellos;
    const nextVal = Math.max(0, Math.min(goal, current + delta));
    if (nextVal === current) return;

    setHistory(prev => [...prev.slice(-29), { nos, ellos }]);
    if (team === 'nos') {
      setNos(nextVal);
    } else {
      setEllos(nextVal);
    }
    if (nextVal >= goal) {
      soundMatchWin();
    } else {
      soundButton();
    }
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    soundButton();
    setHistory(h => h.slice(0, -1));
    setNos(prev.nos);
    setEllos(prev.ellos);
  };

  const handleReset = () => {
    soundButton();
    setHistory([]);
    setNos(0);
    setEllos(0);
  };

  const handleGoalChange = (nextGoal: 15 | 30) => {
    if (nextGoal === goal) return;
    soundButton();
    setGoal(nextGoal);
    setNos(prev => Math.min(prev, nextGoal));
    setEllos(prev => Math.min(prev, nextGoal));
  };

  const openExternal = () => {
    window.open('https://xaoxay.github.io/truco/', '_blank', 'noopener,noreferrer');
  };

  const is30 = goal === 30;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        minHeight: '100%',
        maxHeight: '100%',
        background: 'radial-gradient(circle at 50% 15%, #1c1c22 0%, #0d0d11 60%, #070709 100%)',
        color: '#f4c430',
        overflow: 'hidden',
        position: 'relative',
        zIndex: 50,
      }}
    >
      {/* Barra Superior Fileteada */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 'max(8px, env(safe-area-inset-top)) 12px 8px',
          background: 'linear-gradient(180deg, #16161b 0%, #0b0b0e 100%)',
          borderBottom: '1.5px solid rgba(244, 196, 48, 0.45)',
          boxShadow: '0 4px 15px rgba(0,0,0,0.75)',
          flexShrink: 0,
          zIndex: 60,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={onBack}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              minHeight: '36px',
              borderRadius: '8px',
              border: '1.5px solid #f4c430',
              background: 'linear-gradient(180deg, #1f1f25 0%, #0f0f13 100%)',
              color: '#fff3c4',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer',
              boxShadow: '0 2px 6px rgba(0,0,0,0.6)',
            }}
            title="Volver al menú de Truco Online"
          >
            <ArrowLeft size={16} />
            <span>Volver</span>
          </button>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '14px', fontWeight: 900, color: '#ffe285', letterSpacing: '0.5px' }}>
              Anotador de Truco
            </span>
            <span style={{ fontSize: '10px', color: '#75aadb', textTransform: 'uppercase' }}>
              Fósforos a {goal} tantos
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div
            role="group"
            aria-label="Objetivo de puntos"
            style={{
              display: 'inline-flex',
              borderRadius: '8px',
              overflow: 'hidden',
              border: '1px solid rgba(244, 196, 48, 0.5)',
              background: '#0e0e12',
            }}
          >
            {([15, 30] as const).map(g => (
              <button
                key={g}
                type="button"
                onClick={() => handleGoalChange(g)}
                style={{
                  padding: '5px 10px',
                  minHeight: '32px',
                  border: 'none',
                  background: goal === g ? 'linear-gradient(180deg, #d99b1c 0%, #9b6a0c 100%)' : 'transparent',
                  color: goal === g ? '#09090b' : '#e2d4b7',
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                A {g}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openExternal}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '5px 9px',
              minHeight: '32px',
              borderRadius: '8px',
              border: '1px solid rgba(244, 196, 48, 0.45)',
              background: 'rgba(18, 18, 22, 0.9)',
              color: '#f4c430',
              fontWeight: 600,
              fontSize: '11.5px',
              cursor: 'pointer',
            }}
            title="Abrir versión web externa en pestaña nueva"
          >
            <span>Web</span>
            <ExternalLink size={12} />
          </button>
        </div>
      </header>

      {/* Cuerpo del Anotador Nativo */}
      <main
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 12px max(14px, env(safe-area-inset-bottom))',
          gap: '12px',
        }}
      >
        {winner && (
          <div
            role="status"
            style={{
              width: '100%',
              maxWidth: '580px',
              padding: '10px 14px',
              borderRadius: '12px',
              border: '1.5px solid #f4c430',
              background: 'linear-gradient(180deg, rgba(244, 196, 48, 0.2) 0%, rgba(16, 16, 20, 0.95) 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              boxShadow: '0 8px 22px rgba(0, 0, 0, 0.7)',
            }}
          >
            <span style={{ fontSize: '14px', fontWeight: 900, color: '#fff3b0' }}>
              🏆 ¡Ganó {winner === 'nos' ? nosName : ellosName}! ({nos} – {ellos})
            </span>
            <button
              type="button"
              onClick={handleReset}
              style={{
                padding: '6px 12px',
                minHeight: '32px',
                borderRadius: '8px',
                border: '1px solid #f4c430',
                background: '#f4c430',
                color: '#0b0b0e',
                fontWeight: 900,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              Revancha
            </button>
          </div>
        )}

        {/* Columnas de Fósforos */}
        <div
          style={{
            width: '100%',
            maxWidth: '580px',
            flex: 1,
            display: 'grid',
            gridTemplateColumns: '1fr 1px 1fr',
            gap: '12px',
            background: 'linear-gradient(180deg, rgba(24, 24, 30, 0.94) 0%, rgba(11, 11, 14, 0.98) 100%)',
            border: '1.5px solid rgba(244, 196, 48, 0.5)',
            borderRadius: '18px',
            padding: '14px 12px',
            boxShadow: 'inset 0 0 0 1px rgba(117, 170, 219, 0.2), 0 14px 34px rgba(0, 0, 0, 0.8)',
          }}
        >
          {/* Columna Nosotros */}
          <section style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
            <input
              type="text"
              aria-label="Nombre equipo Nosotros"
              value={nosName}
              onChange={e => setNosName(e.target.value)}
              maxLength={18}
              style={{
                width: '100%',
                maxWidth: '170px',
                textAlign: 'center',
                background: 'rgba(0, 0, 0, 0.45)',
                border: '1px solid rgba(117, 170, 219, 0.45)',
                borderRadius: '8px',
                padding: '5px 8px',
                color: '#fef08a',
                fontWeight: 800,
                fontSize: '14px',
              }}
            />
            <div style={{ fontFamily: 'Georgia, serif', fontSize: '40px', fontWeight: 900, color: '#ffffff', lineHeight: 1 }}>
              {nos}
            </div>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '4px' }}>
              <button
                type="button"
                aria-label="Restar un tanto a Nosotros"
                disabled={nos <= 0}
                onClick={() => applyDelta('nos', -1)}
                style={{
                  width: '44px',
                  height: '40px',
                  borderRadius: '10px',
                  border: '1px solid rgba(244, 196, 48, 0.45)',
                  background: '#191920',
                  color: nos <= 0 ? '#5b5b66' : '#fca5a5',
                  fontSize: '20px',
                  fontWeight: 900,
                  cursor: nos <= 0 ? 'default' : 'pointer',
                }}
              >
                −
              </button>
              <button
                type="button"
                aria-label="Sumar un tanto a Nosotros"
                disabled={winner !== null}
                onClick={() => applyDelta('nos', 1)}
                style={{
                  width: '68px',
                  height: '40px',
                  borderRadius: '10px',
                  border: '1.5px solid #f4c430',
                  background: winner !== null ? '#1a1a20' : 'linear-gradient(180deg, #2c2c34 0%, #15151a 100%)',
                  color: winner !== null ? '#666' : '#ffe285',
                  fontSize: '20px',
                  fontWeight: 900,
                  cursor: winner !== null ? 'default' : 'pointer',
                }}
              >
                +1
              </button>
            </div>
            <PhaseDisplay
              label={is30 ? 'Malas' : 'Tantos'}
              score={Math.min(nos, 15)}
              max={15}
              active={true}
            />
            {is30 && (
              <PhaseDisplay
                label="Buenas"
                score={Math.max(0, nos - 15)}
                max={15}
                active={nos >= 15}
              />
            )}
          </section>

          <div style={{ background: 'rgba(244, 196, 48, 0.25)', width: '1px' }} />

          {/* Columna Ellos */}
          <section style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
            <input
              type="text"
              aria-label="Nombre equipo Ellos"
              value={ellosName}
              onChange={e => setEllosName(e.target.value)}
              maxLength={18}
              style={{
                width: '100%',
                maxWidth: '170px',
                textAlign: 'center',
                background: 'rgba(0, 0, 0, 0.45)',
                border: '1px solid rgba(117, 170, 219, 0.45)',
                borderRadius: '8px',
                padding: '5px 8px',
                color: '#fef08a',
                fontWeight: 800,
                fontSize: '14px',
              }}
            />
            <div style={{ fontFamily: 'Georgia, serif', fontSize: '40px', fontWeight: 900, color: '#ffffff', lineHeight: 1 }}>
              {ellos}
            </div>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '4px' }}>
              <button
                type="button"
                aria-label="Restar un tanto a Ellos"
                disabled={ellos <= 0}
                onClick={() => applyDelta('ellos', -1)}
                style={{
                  width: '44px',
                  height: '40px',
                  borderRadius: '10px',
                  border: '1px solid rgba(244, 196, 48, 0.45)',
                  background: '#191920',
                  color: ellos <= 0 ? '#5b5b66' : '#fca5a5',
                  fontSize: '20px',
                  fontWeight: 900,
                  cursor: ellos <= 0 ? 'default' : 'pointer',
                }}
              >
                −
              </button>
              <button
                type="button"
                aria-label="Sumar un tanto a Ellos"
                disabled={winner !== null}
                onClick={() => applyDelta('ellos', 1)}
                style={{
                  width: '68px',
                  height: '40px',
                  borderRadius: '10px',
                  border: '1.5px solid #f4c430',
                  background: winner !== null ? '#1a1a20' : 'linear-gradient(180deg, #2c2c34 0%, #15151a 100%)',
                  color: winner !== null ? '#666' : '#ffe285',
                  fontSize: '20px',
                  fontWeight: 900,
                  cursor: winner !== null ? 'default' : 'pointer',
                }}
              >
                +1
              </button>
            </div>
            <PhaseDisplay
              label={is30 ? 'Malas' : 'Tantos'}
              score={Math.min(ellos, 15)}
              max={15}
              active={true}
            />
            {is30 && (
              <PhaseDisplay
                label="Buenas"
                score={Math.max(0, ellos - 15)}
                max={15}
                active={ellos >= 15}
              />
            )}
          </section>
        </div>

        {/* Barra inferior de acciones rápidas */}
        <div
          style={{
            width: '100%',
            maxWidth: '580px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
          }}
        >
          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleUndo}
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 14px',
              borderRadius: '12px',
              border: '1.5px solid rgba(244, 196, 48, 0.45)',
              background: '#141419',
              color: history.length === 0 ? '#64748b' : '#fef08a',
              fontWeight: 800,
              fontSize: '13px',
              cursor: history.length === 0 ? 'default' : 'pointer',
            }}
          >
            <Undo2 size={15} />
            <span>Deshacer</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 14px',
              borderRadius: '12px',
              border: '1.5px solid rgba(239, 68, 68, 0.5)',
              background: '#1c1214',
              color: '#fecaca',
              fontWeight: 800,
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={15} />
            <span>Nueva Partida</span>
          </button>
        </div>
      </main>
    </div>
  );
}
