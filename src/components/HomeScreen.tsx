// ─── Home Screen Component with Room Management ────────────────
import React, { useState, useEffect } from 'react';
import type { RoomConfig, MatchType, HostedRoomSummary } from '../engine/types';
import { soundButton } from '../engine/audio';
import { CardFace } from './Card';

interface HomeScreenProps {
  onStartGame: (config: RoomConfig) => void;
  onCreateOnlineRoom: (playerName: string) => void;
  onOpenRoomsModal: () => void;
  onOpenJoinModal: () => void;
  onOpenAnotador: () => void;
  hostedRooms?: HostedRoomSummary[];
  onOpenHostedRoom?: (roomCode: string) => void;
  onCloseHostedRoom?: (roomCode: string) => void;
  roomNotice?: string | null;
  onDismissRoomNotice?: () => void;
  isDesktop?: boolean;
  onToggleDesktop?: () => void;
}

export default function HomeScreen({
  onStartGame,
  onCreateOnlineRoom,
  onOpenRoomsModal,
  onOpenJoinModal,
  onOpenAnotador,
  hostedRooms = [],
  onOpenHostedRoom,
  onCloseHostedRoom,
  roomNotice,
  onDismissRoomNotice,
  isDesktop = false,
  onToggleDesktop,
}: HomeScreenProps) {
  const [playerName, setPlayerName] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('truco-player-name') || 'Vos';
    }
    return 'Vos';
  });
  const [setupModal, setSetupModal] = useState<{
    open: boolean;
    mode: 'bot';
    title: string;
  } | null>(null);

  const [selectedFormat, setSelectedFormat] = useState<MatchType>('1v1');
  const [selectedGoal, setSelectedGoal] = useState<15 | 30>(15);
  const [withFlor, setWithFlor] = useState(false);

  // PWA Web App Install state
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isPWA = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone;
      setIsStandalone(Boolean(isPWA));
    }

    const handler = (e: any) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallClick = () => {
    soundButton();
    if (installPrompt) {
      installPrompt.prompt();
      installPrompt.userChoice.then(() => setInstallPrompt(null));
    } else {
      setShowIosGuide(true);
    }
  };

  const handleLaunchGame = () => {
    soundButton();
    if (!setupModal) return;

    onStartGame({
      goal: selectedGoal,
      withFlor,
      mode: 'bot',
      matchType: selectedFormat,
      playerName: playerName.trim() || 'Vos',
      opponentName: 'Don Florencio',
    });
    setSetupModal(null);
  };

  return (
    <div className="home-screen">
      {isDesktop && (
        <div className="home-top-bar">
          <span className="platform-tag">🖥️ Modo PC Web</span>
          {onToggleDesktop && (
            <button className="btn-layout-toggle" onClick={onToggleDesktop}>
              📱 Ver como Celular
            </button>
          )}
        </div>
      )}

      <div className="home-hero">
        <div className="home-badge">🇦🇷 TRUCO ARGENTINO</div>
        <h1 className="home-title">TRUCO</h1>

        {/* Abanico de Naipes Españoles Tradicionales de Portada (Foto Oficial) */}
        <div className="home-cards-fan">
          <div className="fan-card fan-left">
            <CardFace
              card={{ id: '1-espada', num: 1, suit: 'espada', power: 14, envidoVal: 1, label: 'Ancho de Espada (El Macho)' }}
              onClick={soundButton}
            />
          </div>
          <div className="fan-card fan-center">
            <CardFace
              card={{ id: '1-basto', num: 1, suit: 'basto', power: 13, envidoVal: 1, label: 'Ancho de Basto' }}
              onClick={soundButton}
            />
          </div>
          <div className="fan-card fan-right">
            <CardFace
              card={{ id: '7-espada', num: 7, suit: 'espada', power: 12, envidoVal: 7, label: '7 de Espada' }}
              onClick={soundButton}
            />
          </div>
        </div>
      </div>

      {/* Player Nickname Input */}
      <div className="home-name-input-box">
        <label htmlFor="homeNameInput">Tu Nombre / Apodo:</label>
        <input
          id="homeNameInput"
          type="text"
          value={playerName}
          onChange={e => {
            setPlayerName(e.target.value);
            if (typeof window !== 'undefined') {
              localStorage.setItem('truco-player-name', e.target.value);
            }
          }}
          maxLength={18}
          placeholder="Escribí tu apodo"
        />
      </div>

      {/* Main Menu Grid */}
      <div className="home-menu">
        {roomNotice && (
          <div className="home-room-notice" role="status">
            <span>ℹ️ {roomNotice}</span>
            {onDismissRoomNotice && (
              <button type="button" className="btn-dismiss-notice" onClick={onDismissRoomNotice}>
                ✕
              </button>
            )}
          </div>
        )}

        {/* Persistent Hosted Rooms created by this player */}
        {hostedRooms.length > 0 && (
          <div className="hosted-rooms-box">
            <div className="hosted-rooms-title">
              <span>🟢 Tus Salas Abiertas</span>
              <small>No se cierran hasta que vos las cierres</small>
            </div>
            <div className="hosted-rooms-list">
              {hostedRooms.map(room => {
                const totalSeats = room.matchType === '1v1' ? 2 : room.matchType === '2v2' ? 4 : 6;
                const activeCount = Math.max(1, (room.seats || []).filter(s => Boolean(s?.peerId)).length);
                return (
                  <div key={room.roomCode} className="hosted-room-row">
                    <div className="hosted-room-info">
                      <strong>Sala {room.roomCode}</strong>
                      <span>{room.matchType.toUpperCase()} • {activeCount}/{totalSeats} jug. • A {room.goal}</span>
                    </div>
                    <div className="hosted-room-actions">
                      <button
                        type="button"
                        className="btn-hosted-enter"
                        onClick={() => { soundButton(); onOpenHostedRoom?.(room.roomCode); }}
                      >
                        Entrar
                      </button>
                      <button
                        type="button"
                        className="btn-hosted-close"
                        onClick={() => { soundButton(); onCloseHostedRoom?.(room.roomCode); }}
                        title="Cerrar sala definitivamente"
                      >
                        🔒 Cerrar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Online Room Creation (Hero) */}
        <button
          className="menu-btn primary menu-btn-hero"
          onClick={() => {
            soundButton();
            onCreateOnlineRoom(playerName.trim() || 'Vos');
          }}
        >
          <div className="menu-icon">🌐</div>
          <div className="menu-text">
            <strong>Crear Sala Online (1v1, 2v2, 3v3)</strong>
            <span>Generá un código o link para jugar con amigos</span>
          </div>
          <span className="menu-arrow">➔</span>
        </button>

        {/* 2x2 Grid for Game Modes */}
        <div className="home-menu-grid-2col">
          {/* Discover Public Rooms */}
          <button
            className="menu-btn menu-btn-compact"
            onClick={() => {
              soundButton();
              onOpenRoomsModal();
            }}
          >
            <div className="menu-icon">🏟️</div>
            <div className="menu-text">
              <strong>Salas Creadas</strong>
              <span>Ver y unirse</span>
            </div>
          </button>

          {/* Join Online Room with Code */}
          <button
            className="menu-btn menu-btn-compact"
            onClick={() => {
              soundButton();
              onOpenJoinModal();
            }}
          >
            <div className="menu-icon">🔑</div>
            <div className="menu-text">
              <strong>Unirse con Código</strong>
              <span>Ingresar PIN</span>
            </div>
          </button>

          {/* Solo vs Bot */}
          <button
            className="menu-btn menu-btn-compact"
            onClick={() => {
              soundButton();
              setSetupModal({
                open: true,
                mode: 'bot',
                title: 'Jugar vs Bots (1v1, 2v2, 3v3)',
              });
            }}
          >
            <div className="menu-icon">🤠</div>
            <div className="menu-text">
              <strong>Partida vs Bots</strong>
              <span>1v1, 2v2 o 3v3</span>
            </div>
          </button>

          {/* Classic Matchstick Scorer */}
          <button
            className="menu-btn menu-btn-compact"
            onClick={() => {
              soundButton();
              onOpenAnotador();
            }}
          >
            <div className="menu-icon">📋</div>
            <div className="menu-text">
              <strong>Solo Anotador</strong>
              <span>Con fósforos</span>
            </div>
          </button>
        </div>

        {/* PWA / Web App Install */}
        {!isStandalone && (
          <button className="menu-btn pwa-install-btn menu-btn-compact-full" onClick={handleInstallClick}>
            <div className="menu-icon">📲</div>
            <div className="menu-text">
              <strong>Instalar como App en tu Celular</strong>
              <span>Jugá en pantalla completa como app nativa</span>
            </div>
            <span className="menu-arrow">➔</span>
          </button>
        )}
      </div>

      <div className="home-footer">
        <span>⚡ Versión Web & Móvil PWA</span>
        <span>iPhone • Android • PC</span>
      </div>

      {/* Setup Modal for Bots */}
      {setupModal && setupModal.open && (
        <div className="join-modal-overlay" onClick={() => setSetupModal(null)}>
          <div className="join-modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{setupModal.title}</h3>
              <button className="btn-close-modal" onClick={() => setSetupModal(null)}>✕</button>
            </div>

            <div className="setup-section" style={{ marginTop: 12 }}>
              <div className="section-label" style={{ marginBottom: 6 }}>Modalidad de Partida</div>
              <div className="matchtype-buttons-row">
                <button
                  className={`btn-matchtype ${selectedFormat === '1v1' ? 'active' : ''}`}
                  onClick={() => { soundButton(); setSelectedFormat('1v1'); }}
                >
                  ⚔️ 1 vs 1<br /><small style={{ fontSize: 9 }}>Mano a mano</small>
                </button>
                <button
                  className={`btn-matchtype ${selectedFormat === '2v2' ? 'active' : ''}`}
                  onClick={() => { soundButton(); setSelectedFormat('2v2'); }}
                >
                  👥 2 vs 2<br /><small style={{ fontSize: 9 }}>En parejas</small>
                </button>
                <button
                  className={`btn-matchtype ${selectedFormat === '3v3' ? 'active' : ''}`}
                  onClick={() => { soundButton(); setSelectedFormat('3v3'); }}
                >
                  🎪 3 vs 3<br /><small style={{ fontSize: 9 }}>Sexteto</small>
                </button>
              </div>
            </div>

            <div className="setup-section" style={{ marginTop: 14 }}>
              <div className="section-label" style={{ marginBottom: 6 }}>Objetivo de Tantos</div>
              <div className="option-grid">
                <div
                  className={`option-card ${selectedGoal === 15 ? 'selected' : ''}`}
                  onClick={() => { soundButton(); setSelectedGoal(15); }}
                >
                  <div className="opt-emoji">⚡</div>
                  <div className="opt-name">A 15 Tantos</div>
                  <div className="opt-sub">Partida rápida</div>
                </div>
                <div
                  className={`option-card ${selectedGoal === 30 ? 'selected' : ''}`}
                  onClick={() => { soundButton(); setSelectedGoal(30); }}
                >
                  <div className="opt-emoji">🏆</div>
                  <div className="opt-name">A 30 Tantos</div>
                  <div className="opt-sub">Malas y Buenas</div>
                </div>
              </div>
            </div>

            <button
              className="btn-primary-action full-width"
              style={{ marginTop: 18 }}
              onClick={handleLaunchGame}
            >
              ¡A las Barajas! 🃏
            </button>
          </div>
        </div>
      )}

      {/* iOS Safari Install Guide Modal */}
      {showIosGuide && (
        <div className="score-modal-overlay" onClick={() => setShowIosGuide(false)}>
          <div className="join-modal" onClick={e => e.stopPropagation()}>
            <div className="score-modal-header">
              <h3>📲 Instalar como App Web</h3>
              <button className="btn-close-sheet" onClick={() => setShowIosGuide(false)}>✕</button>
            </div>
            <p className="join-desc" style={{ marginBottom: 12 }}>
              Podés tener Truco instalado en la pantalla de inicio de tu celular como una app nativa:
            </p>
            <div style={{ background: 'rgba(0,0,0,0.5)', padding: '12px 14px', borderRadius: 12, border: '1px solid var(--wood-border)', marginBottom: 14 }}>
              <div style={{ marginBottom: 10, fontSize: 13 }}>
                <b style={{ color: 'var(--gold)' }}>En iPhone (Safari):</b>
                <div style={{ marginTop: 4, color: '#e5dacb', lineHeight: 1.5 }}>
                  1. Tocá el botón Compartir <b>⎋</b> abajo al medio.<br />
                  2. Seleccioná <b>"Agregar al inicio ➕"</b>.<br />
                  3. Tocá <b>"Agregar"</b> arriba a la derecha.
                </div>
              </div>
              <div style={{ fontSize: 13 }}>
                <b style={{ color: 'var(--gold)' }}>En Android (Chrome):</b>
                <div style={{ marginTop: 4, color: '#e5dacb', lineHeight: 1.5 }}>
                  1. Tocá los tres puntos <b>⋮</b> arriba a la derecha.<br />
                  2. Seleccioná <b>"Instalar aplicación"</b> o "Agregar a pantalla principal".
                </div>
              </div>
            </div>
            <button className="btn-primary-action full-width" onClick={() => setShowIosGuide(false)}>
              ¡Entendido! 👍
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
