// ─── Truco Criollo Web & Mobile App Entrypoint ──────────────────
import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import HomeScreen from './components/HomeScreen';
import GameBoard from './components/GameBoard';
import OnlineLobby from './components/OnlineLobby';
import JoinModal from './components/JoinModal';
import ClassicAnotador from './components/ClassicAnotador';
import { TrucoNetwork, type NetworkStatus, type NetworkMessage } from './engine/network';
import type { RoomConfig, HostedRoomSummary } from './engine/types';

import './style.css';
import './gaucho.css';
import './game.css';

type AppView = 'home' | 'lobby' | 'game' | 'anotador';

const HOSTED_ROOMS_KEY = 'truco_hosted_rooms_v1';

function loadHostedRooms(): HostedRoomSummary[] {
  try {
    const raw = localStorage.getItem(HOSTED_ROOMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHostedRooms(rooms: HostedRoomSummary[]) {
  try {
    localStorage.setItem(HOSTED_ROOMS_KEY, JSON.stringify(rooms));
  } catch {}
}

function MainApp() {
  const [view, setView] = useState<AppView>('home');
  const [hostedRooms, setHostedRooms] = useState<HostedRoomSummary[]>(() => loadHostedRooms());
  const [config, setConfig] = useState<RoomConfig>({
    goal: 15,
    withFlor: false,
    mode: 'bot',
    playerName: 'Vos',
    opponentName: 'Don Florencio',
  });

  // Online Multiplayer State
  const [roomCode, setRoomCode] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [networkStatus, setNetworkStatus] = useState<NetworkStatus>('disconnected');
  const [networkStatusInfo, setNetworkStatusInfo] = useState('');
  const [peerName, setPeerName] = useState<string | null>(null);
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [initialRoomCode, setInitialRoomCode] = useState('');
  const [pendingRoundData, setPendingRoundData] = useState<any>(null);
  const checkDesktopViewport = () =>
    typeof window !== 'undefined' && window.innerWidth >= 900 && window.innerHeight >= 600;

  const [canUseDesktop, setCanUseDesktop] = useState(checkDesktopViewport);
  const [manualDesktop, setManualDesktop] = useState<boolean | null>(null);
  const desktopLayout = canUseDesktop ? (manualDesktop ?? true) : false;

  useEffect(() => {
    const onResize = () => setCanUseDesktop(checkDesktopViewport());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const configRef = useRef(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const toggleDesktop = () => {
    setManualDesktop(prev => !(prev ?? canUseDesktop));
  };

  const networkRef = useRef<TrucoNetwork | null>(null);

  // Check for saved active match on page reload / refresh (auto-destrabe y recuperación)
  useEffect(() => {
    try {
      const saved = localStorage.getItem('truco_active_match_1v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.config && Date.now() - (parsed.timestamp || 0) < 4 * 60 * 60 * 1000) {
          setConfig(parsed.config);
          setView('game');
        }
      }
    } catch {
      // Ignorar error de parsing
    }
  }, []);

  // Check URL query parameters for ?room=CODE & auto-reconnect any open hosted room
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setInitialRoomCode(roomParam.toUpperCase().trim());
      setJoinModalOpen(true);
      return;
    }
    const existing = loadHostedRooms();
    if (existing.length > 0 && !networkRef.current) {
      connectHostedRoom(existing[0], false);
    }
  }, []);

  // Cleanup network socket on unmount (nunca cierra salas guardadas del creador)
  useEffect(() => {
    return () => {
      networkRef.current?.destroy();
    };
  }, []);

  const upsertHostedRoom = (summary: HostedRoomSummary) => {
    setHostedRooms(prev => {
      const next = [summary, ...prev.filter(r => r.roomCode !== summary.roomCode)];
      saveHostedRooms(next);
      return next;
    });
  };

  const syncActiveHostedRoom = (code: string, patch: Partial<HostedRoomSummary>) => {
    setHostedRooms(prev => {
      const next = prev.map(r => (r.roomCode === code ? { ...r, ...patch } : r));
      saveHostedRooms(next);
      return next;
    });
  };

  const connectHostedRoom = (summary: HostedRoomSummary, openLobby: boolean) => {
    networkRef.current?.destroy();
    setRoomCode(summary.roomCode);
    setIsHost(true);
    setPeerName(null);
    setPendingRoundData(null);

    const net = new TrucoNetwork({
      onStatusChange: (status, info) => {
        setNetworkStatus(status);
        if (info) setNetworkStatusInfo(info);
      },
      onMessage: (msg: NetworkMessage) => {
        if (msg.type === 'JOIN' || msg.type === 'JOIN_REQUEST' || msg.type === 'LEAVE_ROOM' || msg.type === 'CHANGE_SEAT') {
          if (msg.type === 'JOIN' || msg.type === 'JOIN_REQUEST') {
            setPeerName(msg.playerName);
          }
          syncActiveHostedRoom(summary.roomCode, { seats: [...net.seats] });
          setConfig(prev => ({
            ...prev,
            opponentName: msg.type === 'JOIN' || msg.type === 'JOIN_REQUEST' ? msg.playerName : prev.opponentName,
            seats: [...net.seats],
            mySeatIndex: net.mySeatIndex,
          }));
        } else if (msg.type === 'ROOM_STATE') {
          syncActiveHostedRoom(summary.roomCode, {
            matchType: msg.matchType,
            goal: msg.goal,
            withFlor: msg.withFlor,
            seats: [...msg.seats],
          });
          setConfig(prev => ({
            ...prev,
            matchType: msg.matchType,
            goal: msg.goal,
            withFlor: msg.withFlor,
            seats: [...msg.seats],
            mySeatIndex: net.mySeatIndex,
          }));
        }
      },
    });

    networkRef.current = net;
    net.createRoom(
      summary.roomCode,
      summary.hostName,
      summary.matchType,
      summary.goal,
      summary.withFlor,
      { peerId: summary.hostPeerId, seats: summary.seats }
    );

    if (openLobby) {
      setConfig(prev => ({
        ...prev,
        mode: 'online',
        matchType: summary.matchType,
        goal: summary.goal,
        withFlor: summary.withFlor,
        playerName: summary.hostName,
        opponentName: 'Amigo',
        seats: [...net.seats],
        mySeatIndex: net.mySeatIndex,
      }));
      setView('lobby');
    }
  };

  // ─── Host Creates Online Room ──────────────────────────────────
  const handleCreateOnlineRoom = (hostPlayerName: string) => {
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    const code = `TRU${randomSuffix}`;
    const hostPeerId = 'p_' + Math.random().toString(36).slice(2, 9);
    const mType = config.matchType || '1v1';
    const summary: HostedRoomSummary = {
      roomCode: code,
      hostName: hostPlayerName,
      hostPeerId,
      matchType: mType,
      goal: config.goal,
      withFlor: config.withFlor,
      seats: [],
      createdAt: Date.now(),
    };
    upsertHostedRoom(summary);
    connectHostedRoom(summary, true);
    syncActiveHostedRoom(code, { seats: [...(networkRef.current?.seats || [])] });
  };

  const handleOpenHostedRoom = (targetCode: string) => {
    const found = hostedRooms.find(r => r.roomCode === targetCode);
    if (!found) return;
    if (networkRef.current && networkRef.current.isHost && networkRef.current.roomCode === targetCode) {
      const net = networkRef.current;
      setRoomCode(targetCode);
      setIsHost(true);
      setConfig(prev => ({
        ...prev,
        mode: 'online',
        matchType: net.matchType,
        goal: net.goal,
        withFlor: net.withFlor,
        playerName: net.hostName,
        seats: [...net.seats],
        mySeatIndex: net.mySeatIndex,
      }));
      setView('lobby');
      return;
    }
    connectHostedRoom(found, true);
  };

  const handleCloseHostedRoom = (targetCode: string = roomCode) => {
    if (!targetCode) return;
    setHostedRooms(prev => {
      const next = prev.filter(r => r.roomCode !== targetCode);
      saveHostedRooms(next);
      return next;
    });
    if (networkRef.current && networkRef.current.roomCode === targetCode) {
      networkRef.current.closeRoom();
      networkRef.current = null;
    }
    if (roomCode === targetCode && (view === 'lobby' || view === 'game')) {
      setPendingRoundData(null);
      setRoomCode('');
      setIsHost(false);
      setView('home');
    }
  };

  // ─── Guest Joins Online Room ───────────────────────────────────
  const handleJoinOnlineRoom = (codeToJoin: string, guestPlayerName: string) => {
    setRoomCode(codeToJoin);
    setIsHost(false);
    setJoinModalOpen(false);
    setPendingRoundData(null);

    const net = new TrucoNetwork({
      onStatusChange: (status, info) => {
        setNetworkStatus(status);
        if (info) setNetworkStatusInfo(info);
      },
      onMessage: (msg: NetworkMessage) => {
        if (msg.type === 'ROOM_STATE') {
          setPeerName(msg.hostName);
          setConfig(prev => ({
            ...prev,
            matchType: msg.matchType,
            goal: msg.goal,
            withFlor: msg.withFlor,
            opponentName: msg.hostName,
            seats: msg.seats,
            mySeatIndex: net.mySeatIndex,
          }));
        } else if (msg.type === 'JOIN_ACK') {
          setPeerName(msg.hostName);
          setConfig(prev => ({
            ...prev,
            goal: msg.goal,
            withFlor: msg.withFlor,
            opponentName: msg.hostName,
            matchType: msg.matchType || prev.matchType,
            seats: msg.seats || prev.seats,
            mySeatIndex: net.mySeatIndex,
          }));
        } else if (msg.type === 'ROOM_CLOSED') {
          setNetworkStatus('error');
          setNetworkStatusInfo(msg.reason || 'El creador cerró esta sala.');
          net.destroy();
          networkRef.current = null;
          setPendingRoundData(null);
          setView('home');
        } else if (
          msg.type === 'START_MATCH_MULTI' ||
          msg.type === 'HOST_START_MATCH' ||
          msg.type === 'START_ROUND' ||
          msg.type === 'START_ROUND_MULTI' ||
          msg.type === 'DEAL_HAND_MULTI'
        ) {
          if (msg.type === 'START_MATCH_MULTI') {
            setConfig(prev => ({
              ...prev,
              matchType: msg.matchType,
              goal: msg.goal,
              withFlor: msg.withFlor,
              seats: msg.seats,
              mySeatIndex: net.mySeatIndex,
            }));
          }
          if (msg.type === 'START_ROUND' || msg.type === 'START_ROUND_MULTI' || msg.type === 'DEAL_HAND_MULTI') {
            setPendingRoundData(msg);
          }
          setView('game');
        }
      },
    });

    networkRef.current = net;
    net.joinRoom(codeToJoin, guestPlayerName);

    setConfig(prev => ({
      ...prev,
      mode: 'online',
      playerName: guestPlayerName,
      opponentName: 'Anfitrión',
      mySeatIndex: net.mySeatIndex,
    }));

    setView('lobby');
  };

  // ─── Host Starts Match ─────────────────────────────────────────
  const handleHostStartMatch = (fillWithBots: boolean = false) => {
    const net = networkRef.current;
    if (!net) {
      setView('game');
      return;
    }

    const botNames = ['Don Florencio', 'El Chajá', 'El Zorro', 'Martín Fierro', 'Don Segundo'];
    const finalSeats = net.seats.map((s, idx) => {
      if (s.peerId) return s;
      if (fillWithBots) {
        return {
          seatIndex: idx,
          peerId: `bot_${idx}`,
          name: botNames[idx - 1] || `Bot ${idx}`,
          team: (idx % 2 === 0 ? 0 : 1) as 0 | 1,
          avatar: ['🤠', '😎', '🧉', '😼', '🐎', '🎭'][idx] || '🤖',
          isHost: false,
          isConnected: true,
          isBot: true,
        };
      }
      return s;
    });
    net.seats = finalSeats;

    net.sendMessage({
      type: 'START_MATCH_MULTI',
      matchType: net.matchType,
      seats: finalSeats,
      goal: config.goal,
      withFlor: config.withFlor,
    });
    net.sendMessage({ type: 'HOST_START_MATCH' });

    setConfig(prev => ({
      ...prev,
      mode: 'online',
      matchType: net.matchType,
      mySeatIndex: net.mySeatIndex,
      seats: finalSeats,
    }));
    setView('game');
  };

  // ─── Start Offline / Bot Game ──────────────────────────────────
  const handleStartGame = (newConfig: RoomConfig) => {
    try { localStorage.removeItem('truco_active_match_1v1'); } catch {}
    networkRef.current?.destroy();
    networkRef.current = null;
    setPendingRoundData(null);
    setConfig(newConfig);
    setView('game');
  };

  const handleCancelOnline = () => {
    if (isHost) {
      // El creador vuelve al menú dejando su sala abierta y conectada
      setView('home');
      return;
    }
    networkRef.current?.leaveRoom();
    networkRef.current = null;
    setPendingRoundData(null);
    setView('home');
  };

  return (
    <div className={`app-viewport ${desktopLayout ? 'desktop-view' : ''}`}>
      {view === 'home' && (
        <HomeScreen
          onStartGame={handleStartGame}
          onCreateOnlineRoom={handleCreateOnlineRoom}
          onOpenJoinModal={() => setJoinModalOpen(true)}
          onOpenAnotador={() => setView('anotador')}
          hostedRooms={hostedRooms}
          onOpenHostedRoom={handleOpenHostedRoom}
          onCloseHostedRoom={handleCloseHostedRoom}
          isDesktop={desktopLayout}
          onToggleDesktop={canUseDesktop ? toggleDesktop : undefined}
        />
      )}

      {view === 'lobby' && (
        <OnlineLobby
          roomCode={roomCode}
          isHost={isHost}
          networkStatus={networkStatus}
          statusInfo={networkStatusInfo}
          peerName={peerName}
          playerName={config.playerName}
          opponentName={config.opponentName}
          goal={config.goal}
          withFlor={config.withFlor}
          matchType={config.matchType || '1v1'}
          seats={config.seats || networkRef.current?.seats}
          myPeerId={networkRef.current?.myPeerId}
          onSetGoal={g => {
            setConfig(prev => ({ ...prev, goal: g }));
            networkRef.current?.setRoomConfig(config.matchType || '1v1', g, config.withFlor);
            if (isHost && roomCode) syncActiveHostedRoom(roomCode, { goal: g });
          }}
          onSetFlor={f => {
            setConfig(prev => ({ ...prev, withFlor: f }));
            networkRef.current?.setRoomConfig(config.matchType || '1v1', config.goal, f);
            if (isHost && roomCode) syncActiveHostedRoom(roomCode, { withFlor: f });
          }}
          onSetMatchType={m => {
            setConfig(prev => ({ ...prev, matchType: m }));
            networkRef.current?.setRoomConfig(m, config.goal, config.withFlor);
            if (isHost && roomCode && networkRef.current) {
              syncActiveHostedRoom(roomCode, { matchType: m, seats: [...networkRef.current.seats] });
            }
          }}
          onChangeSeat={targetSeat => {
            networkRef.current?.requestChangeSeat(targetSeat);
            if (isHost && roomCode && networkRef.current) {
              syncActiveHostedRoom(roomCode, { seats: [...networkRef.current.seats] });
            }
          }}
          onStartMatch={handleHostStartMatch}
          onCancel={handleCancelOnline}
          onCloseRoom={isHost ? () => handleCloseHostedRoom(roomCode) : undefined}
        />
      )}

      {view === 'game' && (
        <GameBoard
          config={config}
          network={networkRef.current}
          isDesktop={desktopLayout}
          onToggleLayout={canUseDesktop ? toggleDesktop : undefined}
          initialRoundData={pendingRoundData}
          onExit={() => {
            try { localStorage.removeItem('truco_active_match_1v1'); } catch {}
            setPendingRoundData(null);
            if (config.mode === 'online' && isHost) {
              // El anfitrión vuelve a su sala abierta sin cerrarla
              setView('lobby');
              return;
            }
            if (config.mode === 'online' && !isHost) {
              networkRef.current?.leaveRoom();
              networkRef.current = null;
            }
            if (config.mode !== 'online' && hostedRooms.length > 0 && !networkRef.current) {
              connectHostedRoom(hostedRooms[0], false);
            }
            setView('home');
          }}
        />
      )}

      {view === 'anotador' && (
        <ClassicAnotador onBack={() => setView('home')} />
      )}

      {/* Join Room Modal */}
      <JoinModal
        open={joinModalOpen}
        initialCode={initialRoomCode}
        onClose={() => setJoinModalOpen(false)}
        onJoin={handleJoinOnlineRoom}
      />
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  const root = createRoot(rootEl);
  root.render(
    <React.StrictMode>
      <MainApp />
    </React.StrictMode>
  );
}
