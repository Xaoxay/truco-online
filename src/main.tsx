// ─── Truco Criollo Web & Mobile App Entrypoint ──────────────────
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import HomeScreen from './components/HomeScreen';
import { TrucoNetwork, clearRemotePublicRoom, type NetworkStatus, type NetworkMessage } from './engine/network';
import type { RoomConfig, HostedRoomSummary } from './engine/types';

const GameBoard = lazy(() => import('./components/GameBoard'));
const OnlineLobby = lazy(() => import('./components/OnlineLobby'));
const JoinModal = lazy(() => import('./components/JoinModal'));
const RoomsModal = lazy(() => import('./components/RoomsModal'));
const ClassicAnotador = lazy(() => import('./components/ClassicAnotador'));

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
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(r => r && typeof r.roomCode === 'string' && r.roomCode.trim().length > 0)
      .map(r => ({
        ...r,
        matchType: r.matchType === '2v2' || r.matchType === '3v3' ? r.matchType : '1v1',
        goal: r.goal === 30 ? 30 : 15,
        withFlor: Boolean(r.withFlor),
        seats: Array.isArray(r.seats) ? r.seats : [],
      }));
  } catch {
    return [];
  }
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Error inesperado en la sala' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[Truco ErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            background: '#160904',
            color: '#fef3c7',
            textAlign: 'center',
            gap: '14px',
          }}
        >
          <h2 style={{ margin: 0, color: '#f4c430' }}>⚠️ Se cortó la mesa</h2>
          <p style={{ margin: 0, maxWidth: 420, opacity: 0.85, fontSize: '14px' }}>
            {this.state.message}
          </p>
          <button
            type="button"
            className="btn-primary-action"
            onClick={() => {
              try {
                localStorage.removeItem('truco_active_match_1v1');
              } catch {}
              this.setState({ hasError: false, message: '' });
              if (typeof window !== 'undefined') {
                window.location.href = window.location.pathname;
              }
            }}
          >
            Volver al Menú Principal
          </button>
        </div>
      );
    }
    return this.props.children;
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
  const [roomsModalOpen, setRoomsModalOpen] = useState(false);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);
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

  // Check for saved active match on page reload / refresh (solo partidas offline 1v1, nunca pisa ?room=)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('room')) return;
      const saved = localStorage.getItem('truco_active_match_1v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          parsed &&
          parsed.config &&
          parsed.config.mode !== 'online' &&
          Date.now() - (parsed.timestamp || 0) < 4 * 60 * 60 * 1000
        ) {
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
    if (existing.length > 0 && !networkRef.current?.isAlive()) {
      connectHostedRoom(existing[0], false);
    }
  }, []);

  // Cleanup network socket on unmount (nunca cierra salas guardadas del creador)
  useEffect(() => {
    return () => {
      networkRef.current?.destroy();
      networkRef.current = null;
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

  const createHostMessageHandler = (net: TrucoNetwork, targetRoomCode: string) => {
    return (msg: NetworkMessage) => {
      if (msg.type === 'JOIN' || msg.type === 'JOIN_REQUEST' || msg.type === 'LEAVE_ROOM' || msg.type === 'CHANGE_SEAT') {
        if (msg.type === 'JOIN' || msg.type === 'JOIN_REQUEST') {
          setPeerName(msg.playerName);
        }
        syncActiveHostedRoom(targetRoomCode, { seats: [...net.seats] });
        setConfig(prev => ({
          ...prev,
          opponentName: msg.type === 'JOIN' || msg.type === 'JOIN_REQUEST' ? msg.playerName : prev.opponentName,
          seats: [...net.seats],
          mySeatIndex: Math.max(0, net.mySeatIndex),
        }));
      } else if (msg.type === 'ROOM_STATE') {
        syncActiveHostedRoom(targetRoomCode, {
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
          mySeatIndex: Math.max(0, net.mySeatIndex),
        }));
      }
    };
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
      onMessage: () => {},
    });
    net.setMessageCallback(createHostMessageHandler(net, summary.roomCode));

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
        mySeatIndex: Math.max(0, net.mySeatIndex),
      }));
      setView('lobby');
    }
  };

  // ─── Host Creates Online Room ──────────────────────────────────
  const handleCreateOnlineRoom = (hostPlayerName: string) => {
    try { localStorage.removeItem('truco_active_match_1v1'); } catch {}
    setRoomNotice(null);
    setRoomsModalOpen(false);
    setJoinModalOpen(false);
    const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const code = `TRU${suffix}`;
    const hostPeerId = 'p_' + Math.random().toString(36).slice(2, 9);
    const summary: HostedRoomSummary = {
      roomCode: code,
      hostName: hostPlayerName,
      hostPeerId,
      matchType: '1v1',
      goal: 15,
      withFlor: false,
      seats: [],
      createdAt: Date.now(),
    };
    upsertHostedRoom(summary);
    connectHostedRoom(summary, true);
    syncActiveHostedRoom(code, { seats: [...(networkRef.current?.seats || [])] });
  };

  const handleOpenHostedRoom = (targetCode: string) => {
    setRoomNotice(null);
    setRoomsModalOpen(false);
    setJoinModalOpen(false);
    const found = hostedRooms.find(r => r.roomCode === targetCode);
    if (!found) return;
    if (
      networkRef.current &&
      networkRef.current.isAlive() &&
      networkRef.current.isHost &&
      networkRef.current.roomCode === targetCode
    ) {
      const net = networkRef.current;
      net.setMessageCallback(createHostMessageHandler(net, targetCode));
      net.setMatchInProgress(false);
      net.broadcastRoomState();
      setRoomCode(targetCode);
      setIsHost(true);
      setPendingRoundData(null);
      setConfig(prev => ({
        ...prev,
        mode: 'online',
        matchType: net.matchType,
        goal: net.goal,
        withFlor: net.withFlor,
        playerName: net.hostName,
        seats: [...net.seats],
        mySeatIndex: Math.max(0, net.mySeatIndex),
      }));
      setView('lobby');
      return;
    }
    connectHostedRoom(found, true);
  };

  const handleCloseHostedRoom = (targetCode: string = roomCode) => {
    if (!targetCode) return;
    const targetRoom = hostedRooms.find(r => r.roomCode === targetCode);
    setHostedRooms(prev => {
      const next = prev.filter(r => r.roomCode !== targetCode);
      saveHostedRooms(next);
      return next;
    });
    if (networkRef.current && networkRef.current.roomCode === targetCode) {
      networkRef.current.closeRoom();
      networkRef.current = null;
    } else {
      clearRemotePublicRoom(targetCode, targetRoom?.hostPeerId || '');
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
    try { localStorage.removeItem('truco_active_match_1v1'); } catch {}
    const cleanCode = codeToJoin.toUpperCase().trim();
    setRoomNotice(null);
    setRoomsModalOpen(false);
    setJoinModalOpen(false);

    if (hostedRooms.some(r => r.roomCode === cleanCode)) {
      handleOpenHostedRoom(cleanCode);
      return;
    }

    networkRef.current?.destroy();
    networkRef.current = null;
    setRoomCode(cleanCode);
    setIsHost(false);
    setPeerName(null);
    setPendingRoundData(null);

    const net = new TrucoNetwork({
      onStatusChange: (status, info) => {
        setNetworkStatus(status);
        if (info) setNetworkStatusInfo(info);
      },
      onMessage: (msg: NetworkMessage) => {
        if (msg.type === 'ROOM_STATE') {
          setPeerName(msg.hostName);
          const myIdx = msg.seats.find(s => s.peerId === net.myPeerId)?.seatIndex ?? net.mySeatIndex;
          setConfig(prev => ({
            ...prev,
            mode: 'online',
            matchType: msg.matchType,
            goal: msg.goal,
            withFlor: msg.withFlor,
            opponentName: msg.hostName,
            seats: [...msg.seats],
            mySeatIndex: myIdx >= 0 ? myIdx : 0,
          }));
        } else if (msg.type === 'JOIN_ACK') {
          setPeerName(msg.hostName);
          const nextSeats = msg.seats ? [...msg.seats] : undefined;
          const myIdx = nextSeats?.find(s => s.peerId === net.myPeerId)?.seatIndex ?? net.mySeatIndex;
          setConfig(prev => ({
            ...prev,
            mode: 'online',
            goal: msg.goal,
            withFlor: msg.withFlor,
            opponentName: msg.hostName,
            matchType: msg.matchType || prev.matchType,
            seats: nextSeats ?? prev.seats,
            mySeatIndex: myIdx >= 0 ? myIdx : 0,
          }));
        } else if (msg.type === 'ROOM_CLOSED') {
          setNetworkStatus('error');
          const reason = msg.reason || 'El creador cerró esta sala.';
          setNetworkStatusInfo(reason);
          setRoomNotice(reason);
          net.destroy();
          if (networkRef.current === net) {
            networkRef.current = null;
          }
          setPendingRoundData(null);
          setRoomCode('');
          setPeerName(null);
          setView('home');
        } else if (
          msg.type === 'START_MATCH_MULTI' ||
          msg.type === 'HOST_START_MATCH' ||
          msg.type === 'START_ROUND' ||
          msg.type === 'START_ROUND_MULTI' ||
          msg.type === 'DEAL_HAND_MULTI'
        ) {
          if (msg.type === 'START_MATCH_MULTI') {
            const myIdx = msg.seats.find(s => s.peerId === net.myPeerId)?.seatIndex ?? net.mySeatIndex;
            setConfig(prev => ({
              ...prev,
              mode: 'online',
              matchType: msg.matchType,
              goal: msg.goal,
              withFlor: msg.withFlor,
              seats: [...msg.seats],
              mySeatIndex: myIdx >= 0 ? myIdx : 0,
            }));
          } else if (msg.type === 'START_ROUND') {
            setPendingRoundData(msg);
          } else if (msg.type === 'DEAL_HAND_MULTI') {
            const targetIdx = net.mySeatIndex;
            if (msg.targetPeerId === net.myPeerId || (targetIdx >= 0 && msg.targetSeat === targetIdx)) {
              setPendingRoundData((prev: any) => ({ ...(prev || {}), ...msg }));
            }
          } else if (msg.type === 'START_ROUND_MULTI') {
            setPendingRoundData((prev: any) => ({
              ...(prev || {}),
              type: 'START_ROUND_MULTI',
              manoSeat: msg.manoSeat,
              roundNum: msg.roundNum,
            }));
          }
          setView('game');
        }
      },
    });

    networkRef.current = net;
    net.joinRoom(cleanCode, guestPlayerName);

    setConfig({
      goal: 15,
      withFlor: false,
      mode: 'online',
      matchType: '1v1',
      playerName: guestPlayerName,
      opponentName: 'Anfitrión',
      seats: [],
      mySeatIndex: 0,
    });

    setView('lobby');
  };

  // ─── Host Starts Match ─────────────────────────────────────────
  const handleHostStartMatch = (fillWithBots: boolean = false) => {
    const net = networkRef.current;
    if (!net) {
      setView('game');
      return;
    }

    net.setMatchInProgress(true);
    const botNames = ['Don Florencio', 'El Chajá', 'El Zorro', 'Martín Fierro', 'Don Segundo'];
    const finalSeats = net.seats.map((s, idx) => {
      if (s.peerId && !s.isBot) return s;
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
      return {
        ...s,
        peerId: '',
        name: '',
        isHost: false,
        isConnected: false,
        isBot: false,
      };
    });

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
      mySeatIndex: Math.max(0, net.mySeatIndex),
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
    setRoomNotice(null);
    setConfig(newConfig);
    setView('game');
  };

  const handleCancelOnline = () => {
    if (isHost) {
      // El creador vuelve al menú dejando su sala abierta y conectada
      networkRef.current?.setMatchInProgress(false);
      setView('home');
      return;
    }
    networkRef.current?.leaveRoom();
    networkRef.current = null;
    setPendingRoundData(null);
    setRoomCode('');
    setPeerName(null);
    setNetworkStatus('disconnected');
    setView('home');
  };

  const hostedRoomCodes = useMemo(() => hostedRooms.map(r => r.roomCode), [hostedRooms]);

  return (
    <div className={`app-viewport ${desktopLayout ? 'desktop-view' : ''}`}>
      {view === 'home' && (
        <HomeScreen
          onStartGame={handleStartGame}
          onCreateOnlineRoom={handleCreateOnlineRoom}
          onOpenRoomsModal={() => setRoomsModalOpen(true)}
          onOpenJoinModal={() => setJoinModalOpen(true)}
          onOpenAnotador={() => setView('anotador')}
          hostedRooms={hostedRooms}
          onOpenHostedRoom={handleOpenHostedRoom}
          onCloseHostedRoom={handleCloseHostedRoom}
          roomNotice={roomNotice}
          onDismissRoomNotice={() => setRoomNotice(null)}
          isDesktop={desktopLayout}
          onToggleDesktop={canUseDesktop ? toggleDesktop : undefined}
        />
      )}

      <Suspense fallback={<div style={{ minHeight: '100dvh', background: '#160904' }} aria-hidden="true" />}>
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
            networkRef.current?.setRoomConfig(m, config.goal, config.withFlor);
            const updatedSeats = networkRef.current ? [...networkRef.current.seats] : [];
            const updatedSeatIdx = networkRef.current ? Math.max(0, networkRef.current.mySeatIndex) : 0;
            setConfig(prev => ({
              ...prev,
              matchType: m,
              seats: updatedSeats,
              mySeatIndex: updatedSeatIdx,
            }));
            if (isHost && roomCode && networkRef.current) {
              syncActiveHostedRoom(roomCode, { matchType: m, seats: updatedSeats });
            }
          }}
          onChangeSeat={targetSeat => {
            const net = networkRef.current;
            if (!net) return;
            net.requestChangeSeat(targetSeat);
            if (net.isHost) {
              const updatedSeats = [...net.seats];
              setConfig(prev => ({
                ...prev,
                seats: updatedSeats,
                mySeatIndex: Math.max(0, net.mySeatIndex),
              }));
              if (roomCode) {
                syncActiveHostedRoom(roomCode, { seats: updatedSeats });
              }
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
            if (config.mode === 'online' && isHost && networkRef.current) {
              const net = networkRef.current;
              net.setMessageCallback(createHostMessageHandler(net, roomCode));
              net.setMatchInProgress(false);
              net.broadcastRoomState();
              setConfig(prev => ({
                ...prev,
                seats: [...net.seats],
                mySeatIndex: Math.max(0, net.mySeatIndex),
              }));
              // El anfitrión vuelve a su sala abierta sin cerrarla ni dejar bots
              setView('lobby');
              return;
            }
            if (config.mode === 'online' && !isHost) {
              networkRef.current?.leaveRoom();
              networkRef.current = null;
              setRoomCode('');
              setPeerName(null);
              setNetworkStatus('disconnected');
            }
            if (config.mode !== 'online' && hostedRooms.length > 0 && !networkRef.current?.isAlive()) {
              connectHostedRoom(hostedRooms[0], false);
            }
            setView('home');
          }}
        />
      )}

      {view === 'anotador' && (
        <ClassicAnotador onBack={() => setView('home')} />
      )}

      {/* Discover Public Online Rooms Modal */}
      {roomsModalOpen && (
        <RoomsModal
          open={roomsModalOpen}
          onClose={() => setRoomsModalOpen(false)}
          onJoinRoom={handleJoinOnlineRoom}
          onOpenCodeModal={() => setJoinModalOpen(true)}
          onCreateRoom={handleCreateOnlineRoom}
          hostedRoomCodes={hostedRoomCodes}
          hostedRooms={hostedRooms}
          onCloseHostedRoom={handleCloseHostedRoom}
        />
      )}

      {/* Join Room Modal */}
      {joinModalOpen && (
        <JoinModal
          open={joinModalOpen}
          initialCode={initialRoomCode}
          onClose={() => setJoinModalOpen(false)}
          onJoin={handleJoinOnlineRoom}
        />
      )}
      </Suspense>
    </div>
  );
}

const rootEl = document.getElementById('root') as (HTMLElement & { __trucoRoot?: ReturnType<typeof createRoot> }) | null;
if (rootEl) {
  const root = rootEl.__trucoRoot ?? (rootEl.__trucoRoot = createRoot(rootEl));
  root.render(
    <React.StrictMode>
      <AppErrorBoundary>
        <MainApp />
      </AppErrorBoundary>
    </React.StrictMode>
  );
}
