// ─── Home Screen Component with Room Management ────────────────
import React, { useState } from 'react';
import type { RoomConfig, MatchType, HostedRoomSummary } from '../engine/types';
import { soundButton } from '../engine/audio';
import { CardFace } from './Card';
import {
  FileteadoCorner,
  FileteadoDivider,
  FileteadoFlagRibbon,
  FileteadoTitleWing,
} from './FileteadoOrnaments';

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
  const [withFlor] = useState(false);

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
    <div className="home-screen home-screen-fileteado">
      <div className="home-fileteado-stage">
        <FileteadoCorner position="tl" />
        <FileteadoCorner position="tr" />
        <FileteadoCorner position="bl" />
        <FileteadoCorner position="br" />

        <div className="home-hero">
          <div className="home-ribbon-wrap">
            <FileteadoFlagRibbon />
            <div className="home-badge">🇦🇷 TRUCO ARGENTINO</div>
          </div>

          <div className="home-title-ornate-row">
            <FileteadoTitleWing side="left" />
            <h1 className="home-title">TRUCO</h1>
            <FileteadoTitleWing side="right" />
          </div>
          <div className="home-subtitle">Fileteado Porteño • Tradición Nacional</div>

          {/* Abanico de Naipes Españoles sobre medallón fileteado */}
          <div className="home-cards-fan">
            <div className="fileteado-fan-aura" aria-hidden="true" />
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

        <FileteadoDivider />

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

          {/* Crear Partida (Hero) */}
          <button
            className="menu-btn primary menu-btn-hero"
            onClick={() => {
              soundButton();
              onCreateOnlineRoom(playerName.trim() || 'Vos');
            }}
          >
            <div className="menu-icon">🌐</div>
            <div className="menu-text">
              <strong>Crear Partida</strong>
              <span>Sala online 1v1, 2v2 o 3v3</span>
            </div>
            <span className="menu-arrow">➔</span>
          </button>

          {/* 2x2 Grid for Game Modes */}
          <div className="home-menu-grid-2col">
            {/* Unirse a Partida */}
            <button
              className="menu-btn menu-btn-compact"
              onClick={() => {
                soundButton();
                onOpenJoinModal();
              }}
            >
              <div className="menu-icon">🔑</div>
              <div className="menu-text">
                <strong>Unirse a Partida</strong>
                <span>Ingresar código</span>
              </div>
            </button>

            {/* Salas */}
            <button
              className="menu-btn menu-btn-compact"
              onClick={() => {
                soundButton();
                onOpenRoomsModal();
              }}
            >
              <div className="menu-icon">🏟️</div>
              <div className="menu-text">
                <strong>Salas</strong>
                <span>Ver y unirse</span>
              </div>
            </button>

            {/* Anotador de Truco */}
            <button
              className="menu-btn menu-btn-compact"
              onClick={() => {
                soundButton();
                onOpenAnotador();
              }}
            >
              <div className="menu-icon">📋</div>
              <div className="menu-text">
                <strong>Anotador de Truco</strong>
                <span>Con fósforos</span>
              </div>
            </button>

            {/* Jugar con Bots */}
            <button
              className="menu-btn menu-btn-compact"
              onClick={() => {
                soundButton();
                setSetupModal({
                  open: true,
                  mode: 'bot',
                  title: 'Jugar con Bots (1v1, 2v2, 3v3)',
                });
              }}
            >
              <div className="menu-icon">🤠</div>
              <div className="menu-text">
                <strong>Jugar con Bots</strong>
                <span>1v1, 2v2 o 3v3</span>
              </div>
            </button>
          </div>
        </div>

        <div className="home-footer home-footer-fileteado">
          <FileteadoDivider compact />
          <span className="fileteado-hallmark">Buenos Aires • Fileteado Porteño</span>
        </div>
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
    </div>
  );
}
