// ─── Public Online Rooms Directory Modal ─────────────────────────────
import React, { useEffect, useMemo, useState } from 'react';
import { soundButton } from '../engine/audio';
import { buildListingFromHostedRoom, subscribePublicRooms } from '../engine/network';
import type { HostedRoomSummary, PublicRoomListing } from '../engine/types';

interface RoomsModalProps {
  open: boolean;
  onClose: () => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  onOpenCodeModal: () => void;
  onCreateRoom: (playerName: string) => void;
  hostedRoomCodes?: string[];
  hostedRooms?: HostedRoomSummary[];
  onCloseHostedRoom?: (roomCode: string) => void;
}

export default function RoomsModal({
  open,
  onClose,
  onJoinRoom,
  onOpenCodeModal,
  onCreateRoom,
  hostedRoomCodes = [],
  hostedRooms = [],
  onCloseHostedRoom,
}: RoomsModalProps) {
  const [rooms, setRooms] = useState<PublicRoomListing[]>([]);
  const [dirStatus, setDirStatus] = useState<'connecting' | 'ready' | 'error'>('connecting');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [name, setName] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('truco-player-name') || 'Jugador';
    }
    return 'Jugador';
  });

  useEffect(() => {
    if (!open) return;
    const saved = typeof window !== 'undefined' ? localStorage.getItem('truco-player-name') : null;
    if (saved) setName(saved);
    const unsubscribe = subscribePublicRooms(
      (list) => setRooms(list),
      (st) => setDirStatus(st)
    );
    return () => {
      unsubscribe();
    };
  }, [open, refreshNonce]);

  const mergedRooms = useMemo(() => {
    const byCode = new Map<string, PublicRoomListing>();
    for (const r of rooms) {
      byCode.set(r.roomCode.toUpperCase().trim(), r);
    }
    for (const hr of hostedRooms) {
      const code = hr.roomCode.toUpperCase().trim();
      if (!byCode.has(code)) {
        byCode.set(code, buildListingFromHostedRoom(hr));
      }
    }
    return Array.from(byCode.values()).sort((a, b) => {
      if (a.status !== b.status) return a.status === 'waiting' ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }, [rooms, hostedRooms]);

  if (!open) return null;

  const cleanName = name.trim() || 'Jugador';

  const handleJoin = (roomCode: string) => {
    soundButton();
    if (typeof window !== 'undefined') {
      localStorage.setItem('truco-player-name', cleanName);
    }
    onJoinRoom(roomCode, cleanName);
  };

  return (
    <div className="score-modal-overlay" onClick={onClose}>
      <div className="join-modal rooms-browser-modal" onClick={e => e.stopPropagation()}>
        <div className="score-modal-header">
          <h3>🏟️ Salas Creadas</h3>
          <div className="rooms-header-actions">
            <button
              type="button"
              className="btn-rooms-refresh"
              onClick={() => {
                soundButton();
                setRefreshNonce(n => n + 1);
              }}
              title="Actualizar lista de salas"
            >
              ↻ Actualizar
            </button>
            <button type="button" className="btn-close-sheet" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        <div className="join-name-row" style={{ marginBottom: 10 }}>
          <label htmlFor="roomsBrowserName">Tu Apodo:</label>
          <input
            id="roomsBrowserName"
            type="text"
            value={name}
            onChange={e => {
              setName(e.target.value);
              if (typeof window !== 'undefined') {
                localStorage.setItem('truco-player-name', e.target.value);
              }
            }}
            maxLength={16}
            placeholder="Escribí tu apodo"
          />
        </div>

        <div className="rooms-status-line">
          <span className={`rooms-status-dot ${dirStatus}`} />
          <span>
            {dirStatus === 'connecting' && mergedRooms.length === 0
              ? 'Buscando mesas abiertas...'
              : dirStatus === 'error' && mergedRooms.length === 0
              ? 'No se pudo conectar al listado. Reintentá o usá código.'
              : mergedRooms.length > 0
              ? `${mergedRooms.length} ${mergedRooms.length === 1 ? 'sala disponible' : 'salas disponibles'}`
              : 'No hay salas públicas abiertas ahora'}
          </span>
        </div>

        <div className="rooms-list-scroll">
          {mergedRooms.length === 0 ? (
            <div className="rooms-empty-state">
              <div className="rooms-empty-icon">🧉</div>
              <p>Todavía no hay mesas creadas en línea.</p>
              <button
                type="button"
                className="btn-primary-action"
                onClick={() => {
                  soundButton();
                  onClose();
                  onCreateRoom(cleanName);
                }}
              >
                🌐 Crear Sala Nueva
              </button>
            </div>
          ) : (
            mergedRooms.map(room => {
              const isOwn =
                hostedRoomCodes.includes(room.roomCode) ||
                hostedRooms.some(hr => hr.roomCode.toUpperCase().trim() === room.roomCode);
              const isFull = room.playerCount >= room.maxPlayers;
              const isPlaying = room.status === 'playing';
              const isEmpty = !isPlaying && room.playerCount <= 1;
              const disabled = isFull || isPlaying;

              return (
                <div key={room.roomCode} className={`public-room-card ${disabled ? 'is-busy' : ''}`}>
                  <div className="public-room-meta">
                    <div className="public-room-top">
                      <span className="public-room-code">{room.roomCode}</span>
                      <span className="public-room-mode">{room.matchType.toUpperCase()}</span>
                      <span className={`public-room-state ${isPlaying ? 'playing' : 'waiting'}`}>
                        {isPlaying ? 'En juego' : isFull ? 'Completa' : isEmpty ? 'Vacía • Esperando' : 'Esperando'}
                      </span>
                    </div>
                    <div className="public-room-sub">
                      <span>Anfitrión: <b>{room.hostName}</b></span>
                      <span>• {room.playerCount}/{room.maxPlayers} jug.</span>
                      <span>• A {room.goal}</span>
                      {room.withFlor && <span>• Con Flor</span>}
                    </div>
                  </div>
                  <div className="public-room-actions">
                    <button
                      type="button"
                      className="btn-public-room-join"
                      disabled={!isOwn && disabled}
                      onClick={() => handleJoin(room.roomCode)}
                    >
                      {isOwn ? 'Tu sala ➔' : isPlaying ? 'En curso' : isFull ? 'Llena' : 'Unirse ➔'}
                    </button>
                    {isOwn && onCloseHostedRoom && (
                      <button
                        type="button"
                        className="btn-public-room-close"
                        onClick={() => {
                          soundButton();
                          onCloseHostedRoom(room.roomCode);
                        }}
                        title="Cerrar sala"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="rooms-browser-footer">
          <button
            type="button"
            className="btn-secondary-action full-width"
            onClick={() => {
              soundButton();
              onClose();
              onOpenCodeModal();
            }}
          >
            🔑 Ingresar Código Manual
          </button>
        </div>
      </div>
    </div>
  );
}
