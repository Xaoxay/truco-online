// ─── Truco Criollo Online Network Engine (Multi-Peer Ultra-Resilient WebSocket / MQTT) ──
import mqtt, { type MqttClient } from 'mqtt';
import type { Card, MatchType, CallType, RoomSeat, PublicRoomListing, HostedRoomSummary } from './types';

export const DEFAULT_AVATARS = ['🤠', '😎', '🧉', '😼', '🐎', '🎭'];

export type NetworkMessage =
  // 1v1 legacy / compatibility messages
  | { type: 'JOIN'; playerName: string; peerId?: string }
  | { type: 'JOIN_ACK'; hostName: string; goal: 15 | 30; withFlor: boolean; matchType?: MatchType; seatIndex?: number; seats?: RoomSeat[] }
  | { type: 'HOST_START_MATCH'; matchType?: MatchType; seats?: RoomSeat[]; goal?: 15 | 30; withFlor?: boolean }
  | { type: 'GUEST_READY' }
  | { type: 'START_ROUND'; hand: Card[]; oppHandCount: number; mano: 'player' | 'opponent'; roundNum: number; hostName?: string }
  | { type: 'PLAY_CARD'; card: Card; trickIndex: number }
  | { type: 'CALL'; call: 'envido' | 'real_envido' | 'falta_envido' | 'truco' | 'retruco' | 'vale4' | 'flor' }
  | { type: 'RESPONSE'; resp: 'quiero' | 'no_quiero'; toCall: string }
  | { type: 'ENVIDO_POINTS'; points: number }
  | { type: 'GO_MAZO' }
  | { type: 'SENA'; sena: string; gesture?: string }
  | { type: 'CHAT'; text: string; from: string }
  | { type: 'REVANCHE' }

  // Multi-Player (2v2 and 3v3) & Room Lobby messages
  | { type: 'JOIN_REQUEST'; peerId: string; playerName: string; avatar?: string }
  | { type: 'ROOM_STATE'; matchType: MatchType; goal: 15 | 30; withFlor: boolean; hostName: string; seats: RoomSeat[] }
  | { type: 'CHANGE_SEAT'; peerId: string; targetSeatIndex: number }
  | { type: 'START_MATCH_MULTI'; matchType: MatchType; seats: RoomSeat[]; goal: 15 | 30; withFlor: boolean }
  | { type: 'START_ROUND_MULTI'; manoSeat: number; roundNum: number }
  | { type: 'DEAL_HAND_MULTI'; targetSeat: number; targetPeerId?: string; hand: Card[]; manoSeat: number; roundNum: number }
  | { type: 'PLAY_CARD_MULTI'; seatIndex: number; team: 0 | 1; card: Card; trickIndex: number }
  | { type: 'CALL_MULTI'; seatIndex: number; team: 0 | 1; call: CallType }
  | { type: 'RESPONSE_MULTI'; seatIndex: number; team: 0 | 1; resp: 'quiero' | 'no_quiero'; toCall: string }
  | { type: 'ENVIDO_POINTS_MULTI'; seatIndex: number; team: 0 | 1; points: number }
  | { type: 'ENVIDO_SETTLE_MULTI'; team0Pts: number; team1Pts: number; callType: string }
  | { type: 'GO_MAZO_MULTI'; seatIndex: number; team: 0 | 1 }
  | { type: 'SENA_MULTI'; fromSeat: number; team: 0 | 1; sena: string; gesture?: string }
  | { type: 'CHAT_MULTI'; fromSeat: number; fromName: string; text: string }
  | { type: 'LEAVE_ROOM'; peerId: string }
  | { type: 'ROOM_CLOSED'; reason?: string; byPeerId?: string };

export type NetworkStatus = 'disconnected' | 'connecting' | 'waiting_peer' | 'connected' | 'error';

export interface NetworkCallbacks {
  onStatusChange: (status: NetworkStatus, info?: string) => void;
  onMessage: (msg: NetworkMessage) => void;
}

const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081',
];

const ROOM_PREFIX = 'truco-ar/v4/rooms/';
const LOBBY_PREFIX = 'truco-ar/v4/lobby/';
export const ROOM_LISTING_TTL_MS = 30 * 60 * 1000;

export function buildListingFromHostedRoom(room: HostedRoomSummary): PublicRoomListing {
  const maxPlayers = room.matchType === '1v1' ? 2 : room.matchType === '2v2' ? 4 : 6;
  const occupiedCount = Array.isArray(room.seats)
    ? room.seats.filter(s => Boolean(s?.peerId && !s.isBot)).length
    : 0;
  return {
    roomCode: room.roomCode.toUpperCase().trim(),
    hostName: room.hostName?.trim() || 'Anfitrión',
    hostPeerId: room.hostPeerId || '',
    matchType: room.matchType || '1v1',
    goal: room.goal === 30 ? 30 : 15,
    withFlor: Boolean(room.withFlor),
    playerCount: Math.max(1, occupiedCount),
    maxPlayers,
    status: 'waiting',
    updatedAt: Math.max(room.createdAt || Date.now(), Date.now() - 1000),
  };
}

export class TrucoNetwork {
  private client: MqttClient | null = null;
  public roomCode: string = '';
  public isHost: boolean = false;
  public callbacks: NetworkCallbacks;
  public myPeerId: string = 'p_' + Math.random().toString(36).slice(2, 9);
  public mySeatIndex: number = 0;
  public myPlayerName: string = '';
  public hostName: string = '';
  public matchType: MatchType = '1v1';
  public goal: 15 | 30 = 15;
  public withFlor: boolean = false;
  public seats: RoomSeat[] = [];

  private pendingQueue: NetworkMessage[] = [];
  private handshakeTimer: any = null;
  private keepaliveTimer: any = null;
  private lobbyHeartbeatTimer: any = null;
  private visibilityHandler: (() => void) | null = null;
  public hasHandshakeCompleted: boolean = false;
  private currentBrokerIdx: number = 0;
  private broadcastTopic: string = '';
  private peerDirectTopic: string = '';
  private mySendTopic: string = '';
  private myListenTopic: string = '';
  private metaTopic: string = '';
  private lobbyTopic: string = '';
  private isSubscribed: boolean = false;

  private readonly sessionId: string = Math.random().toString(36).slice(2, 10);
  private sendSeq: number = 0;
  private seenSeqs: Set<string> = new Set();
  private everConnected: boolean = false;
  private joinAttempts: number = 0;
  private joinedAt: number = 0;
  private activeHostPeerId: string = '';
  private inMatch: boolean = false;
  private destroyed: boolean = false;
  private closeTimer: any = null;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
    this.setupVisibilityListener();
  }

  public isAlive(): boolean {
    return !this.destroyed && this.client !== null;
  }

  public setMessageCallback(fn: (msg: NetworkMessage) => void) {
    this.callbacks.onMessage = fn;
  }

  // Detectar cuando el usuario vuelve de WhatsApp o desbloquea el celular
  private setupVisibilityListener() {
    if (typeof document !== 'undefined') {
      this.visibilityHandler = () => {
        if (document.visibilityState === 'visible') {
          console.log('[TrucoNetwork] Retorno a primer plano en el celular');
          if (this.client && !this.client.connected) {
            console.log('[TrucoNetwork] Reconectando cliente de red...');
            try {
              this.client.reconnect();
            } catch (e) {
              console.warn('[TrucoNetwork] Error reconectando:', e);
            }
          } else if (this.isHost && !this.destroyed && this.client?.connected) {
            this.publishLobbyListing();
          }
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  private startKeepalive() {
    this.stopKeepalive();
    this.keepaliveTimer = setInterval(() => {
      if (this.client && this.client.connected) {
        // Enviar ping si es necesario
      } else if (this.client && !this.client.connected && !this.client.disconnecting && !this.client.reconnecting) {
        try {
          this.client.reconnect();
        } catch {}
      }
    }, 5000);
  }

  private startLobbyHeartbeat() {
    this.stopLobbyHeartbeat();
    if (!this.isHost) return;
    this.lobbyHeartbeatTimer = setInterval(() => {
      if (this.isHost && !this.destroyed && this.client?.connected) {
        this.publishLobbyListing();
      }
    }, 25000);
  }

  private stopLobbyHeartbeat() {
    if (this.lobbyHeartbeatTimer) {
      clearInterval(this.lobbyHeartbeatTimer);
      this.lobbyHeartbeatTimer = null;
    }
  }

  public buildPublicListing(): PublicRoomListing {
    const maxPlayers = this.matchType === '1v1' ? 2 : this.matchType === '2v2' ? 4 : 6;
    const playerCount = Math.max(1, this.seats.filter(s => Boolean(s?.peerId && !s.isBot)).length);
    return {
      roomCode: this.roomCode,
      hostName: this.hostName || 'Anfitrión',
      hostPeerId: this.myPeerId,
      matchType: this.matchType,
      goal: this.goal,
      withFlor: this.withFlor,
      playerCount,
      maxPlayers,
      status: this.inMatch ? 'playing' : 'waiting',
      updatedAt: Date.now(),
    };
  }

  public isFreshCloseEvent(env: { closedAt?: number; byPeerId?: string; hostPeerId?: string }): boolean {
    const eventTime = typeof env.closedAt === 'number' ? env.closedAt : 0;
    if (this.joinedAt > 0 && eventTime > 0 && eventTime < this.joinedAt - 2000) {
      return false;
    }
    const senderPeer = env.byPeerId || env.hostPeerId;
    if (this.activeHostPeerId && senderPeer && senderPeer !== this.activeHostPeerId) {
      return false;
    }
    return true;
  }

  public setMatchInProgress(active: boolean) {
    if (!this.isHost) return;
    this.inMatch = active;
    this.publishLobbyListing();
  }

  private publishLobbyListing() {
    if (!this.isHost || !this.client || !this.client.connected || !this.lobbyTopic || !this.roomCode) return;
    try {
      this.client.publish(
        this.lobbyTopic,
        JSON.stringify(this.buildPublicListing()),
        { qos: 1, retain: true }
      );
    } catch {}
  }

  private clearLobbyListing() {
    if (!this.client || !this.client.connected || !this.lobbyTopic) return;
    try {
      this.client.publish(this.lobbyTopic, '', { qos: 1, retain: true });
    } catch {}
  }

  private stopKeepalive() {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  public initSeats(matchType: MatchType, hostName: string) {
    const total = matchType === '1v1' ? 2 : matchType === '2v2' ? 4 : 6;
    const oldSeats = [...this.seats];
    const currentHostSeat = oldSeats.find(s => s.peerId === this.myPeerId || s.isHost);
    const hostSeatIdx =
      currentHostSeat && currentHostSeat.seatIndex >= 0 && currentHostSeat.seatIndex < total
        ? currentHostSeat.seatIndex
        : 0;
    this.mySeatIndex = hostSeatIdx;

    this.seats = Array.from({ length: total }, (_, i) => {
      if (i === hostSeatIdx) {
        return {
          seatIndex: i,
          peerId: this.myPeerId,
          name: hostName,
          team: (i % 2 === 0 ? 0 : 1) as 0 | 1,
          avatar: DEFAULT_AVATARS[i] || DEFAULT_AVATARS[0],
          isHost: true,
          isConnected: true,
        };
      }
      const existing = oldSeats.find(
        s => s.seatIndex === i && s.peerId && s.peerId !== this.myPeerId && !s.isHost
      );
      if (existing) {
        return { ...existing, team: (i % 2 === 0 ? 0 : 1) as 0 | 1 };
      }
      return {
        seatIndex: i,
        peerId: '',
        name: '',
        team: (i % 2 === 0 ? 0 : 1) as 0 | 1,
        avatar: DEFAULT_AVATARS[i],
        isHost: false,
        isConnected: false,
      };
    });
  }

  // ─── Create Room as Host ──────────────────────────────────────────
  public createRoom(
    roomCode: string,
    hostPlayerName: string = 'Vos',
    matchType: MatchType = '1v1',
    goal: 15 | 30 = 15,
    withFlor: boolean = false,
    options?: { peerId?: string; seats?: RoomSeat[] }
  ) {
    this.destroy();
    this.destroyed = false;
    if (options?.peerId) {
      this.myPeerId = options.peerId;
    }
    this.isHost = true;
    this.hasHandshakeCompleted = true;
    this.currentBrokerIdx = 0;
    this.everConnected = false;
    this.inMatch = false;
    this.activeHostPeerId = this.myPeerId;
    this.roomCode = roomCode.toUpperCase().trim();
    this.myPlayerName = hostPlayerName;
    this.hostName = hostPlayerName;
    this.matchType = matchType;
    this.goal = goal;
    this.withFlor = withFlor;
    this.mySeatIndex = 0;

    if (options?.seats && options.seats.length > 0) {
      this.seats = options.seats.map(s => ({ ...s }));
      const hostSeat = this.seats.find(s => s.peerId === this.myPeerId || s.isHost);
      if (hostSeat) {
        hostSeat.peerId = this.myPeerId;
        hostSeat.name = hostPlayerName;
        hostSeat.isHost = true;
        hostSeat.isConnected = true;
        this.mySeatIndex = hostSeat.seatIndex;
      }
    } else {
      this.initSeats(matchType, hostPlayerName);
    }

    this.broadcastTopic = `${ROOM_PREFIX}${this.roomCode}/all`;
    this.peerDirectTopic = `${ROOM_PREFIX}${this.roomCode}/peer/${this.myPeerId}`;
    this.mySendTopic = `${ROOM_PREFIX}${this.roomCode}/host`;
    this.myListenTopic = `${ROOM_PREFIX}${this.roomCode}/guest`;
    this.metaTopic = `${ROOM_PREFIX}${this.roomCode}/meta`;
    this.lobbyTopic = `${LOBBY_PREFIX}${this.roomCode}`;

    this.callbacks.onStatusChange('connecting', 'Conectando con la red del juego...');
    this.connectMqtt();
  }

  // ─── Join Room as Guest ───────────────────────────────────────────
  public joinRoom(roomCode: string, myName: string) {
    this.destroy();
    this.destroyed = false;
    this.isHost = false;
    this.seats = [];
    this.mySeatIndex = -1;
    this.hasHandshakeCompleted = false;
    this.currentBrokerIdx = 0;
    this.everConnected = false;
    this.joinAttempts = 0;
    this.joinedAt = Date.now();
    this.activeHostPeerId = '';
    this.inMatch = false;
    this.roomCode = roomCode.toUpperCase().trim();
    this.myPlayerName = myName;

    this.broadcastTopic = `${ROOM_PREFIX}${this.roomCode}/all`;
    this.peerDirectTopic = `${ROOM_PREFIX}${this.roomCode}/peer/${this.myPeerId}`;
    this.mySendTopic = `${ROOM_PREFIX}${this.roomCode}/guest`;
    this.myListenTopic = `${ROOM_PREFIX}${this.roomCode}/host`;
    this.metaTopic = `${ROOM_PREFIX}${this.roomCode}/meta`;
    this.lobbyTopic = `${LOBBY_PREFIX}${this.roomCode}`;

    this.callbacks.onStatusChange('connecting', `Buscando la sala ${this.roomCode}...`);
    this.connectMqtt(myName);
  }

  public setRoomConfig(matchType: MatchType, goal: 15 | 30, withFlor: boolean) {
    if (!this.isHost) return;
    const matchTypeChanged = this.matchType !== matchType;
    this.matchType = matchType;
    this.goal = goal;
    this.withFlor = withFlor;
    if (matchTypeChanged || this.seats.length === 0) {
      this.initSeats(matchType, this.hostName);
    }
    this.broadcastRoomState();
  }

  public broadcastRoomState() {
    if (!this.isHost) return;
    const stateMsg: NetworkMessage = {
      type: 'ROOM_STATE',
      matchType: this.matchType,
      goal: this.goal,
      withFlor: this.withFlor,
      hostName: this.hostName,
      seats: this.seats,
    };
    this.sendMessage(stateMsg);
    if (this.client && this.client.connected && this.metaTopic) {
      try {
        this.client.publish(
          this.metaTopic,
          JSON.stringify({
            open: true,
            roomCode: this.roomCode,
            hostName: this.hostName,
            hostPeerId: this.myPeerId,
            matchType: this.matchType,
            goal: this.goal,
            withFlor: this.withFlor,
            updatedAt: Date.now(),
          }),
          { qos: 1, retain: true }
        );
      } catch {}
    }
    this.publishLobbyListing();
  }

  public requestChangeSeat(targetSeatIndex: number) {
    if (this.isHost) {
      const curIdx = this.seats.findIndex(s => s.peerId === this.myPeerId);
      if (curIdx !== -1 && targetSeatIndex >= 0 && targetSeatIndex < this.seats.length) {
        if (!this.seats[targetSeatIndex].peerId) {
          const moving = this.seats[curIdx];
          this.seats[targetSeatIndex] = {
            ...moving,
            seatIndex: targetSeatIndex,
            team: (targetSeatIndex % 2 === 0 ? 0 : 1) as 0 | 1,
          };
          this.seats[curIdx] = {
            seatIndex: curIdx,
            peerId: '',
            name: '',
            team: (curIdx % 2 === 0 ? 0 : 1) as 0 | 1,
            avatar: DEFAULT_AVATARS[curIdx],
            isHost: false,
            isConnected: false,
          };
          this.mySeatIndex = targetSeatIndex;
          this.broadcastRoomState();
        }
      }
    } else {
      this.sendMessage({
        type: 'CHANGE_SEAT',
        peerId: this.myPeerId,
        targetSeatIndex,
      });
    }
  }

  private connectMqtt(guestName?: string) {
    if (this.destroyed) return;
    if (!this.visibilityHandler) this.setupVisibilityListener();
    const brokerUrl = BROKERS[this.currentBrokerIdx];
    const rolePrefix = this.isHost ? 'host' : 'guest';
    const clientNonce = Math.random().toString(36).slice(2, 6);
    const clientId = `truco-${rolePrefix}-${this.roomCode}-${this.myPeerId}-${clientNonce}`;

    console.log(`[TrucoNetwork] Conectando a ${brokerUrl} con clientId ${clientId}`);

    try {
      // No adjuntamos Last Will que borre lobbyTopic al desconectarse/cerrar socket:
      // las salas creadas y vacías deben seguir visibles en "Salas" hasta que
      // el anfitrión las cierre explícitamente con closeRoom() o venza el TTL.
      this.client = mqtt.connect(brokerUrl, {
        clientId,
        keepalive: 15,
        clean: true,
        reconnectPeriod: 2000,
        connectTimeout: 8000,
      });

      this.startKeepalive();

      this.client.on('connect', () => {
        this.everConnected = true;
        console.log(`[TrucoNetwork] Conectado exitosamente al broker MQTT (${brokerUrl})`);

        const topicsToSub = [
          this.broadcastTopic,
          this.peerDirectTopic,
          this.myListenTopic,
          !this.isHost ? this.metaTopic : '',
        ].filter(Boolean);

        this.client?.subscribe(topicsToSub, { qos: 1 }, (err) => {
          if (err) {
            console.error('[TrucoNetwork] Error al suscribirse:', err);
            this.callbacks.onStatusChange('error', 'Error al conectarse a la sala');
            return;
          }

          this.isSubscribed = true;
          console.log(`[TrucoNetwork] Suscripto a:`, topicsToSub);

          if (this.isHost) {
            this.callbacks.onStatusChange(
              'waiting_peer',
              `Sala ${this.roomCode} lista (${this.matchType}). Esperando que entren tus amigos.`
            );
            this.broadcastRoomState();
            this.startLobbyHeartbeat();
          } else {
            this.callbacks.onStatusChange(
              'connecting',
              `Conectado a la sala ${this.roomCode}. Saludando al anfitrión...`
            );
            if (guestName) {
              this.startGuestHandshake(guestName);
            }
          }

          this.flushQueue();
        });
      });

      this.client.on('message', (topic, payload) => {
        try {
          const raw = payload.toString();
          if (!raw) return;
          const env = JSON.parse(raw) as any;

          if (topic === this.metaTopic && !this.isHost) {
            if (env && env.open === true && env.hostPeerId) {
              this.activeHostPeerId = env.hostPeerId;
            }
            if (env && env.open === false && this.isFreshCloseEvent(env)) {
              this.stopHandshake();
              this.callbacks.onStatusChange('error', 'El creador cerró esta sala.');
              this.callbacks.onMessage({ type: 'ROOM_CLOSED', reason: 'El creador cerró esta sala.', byPeerId: env.byPeerId });
            }
            return;
          }

          // Ignorar mensajes enviados por mí mismo
          if (env._fromPeerId === this.myPeerId) return;

          const dedupeKey = `${env._sid || '0'}:${env._s || '0'}`;
          if (this.seenSeqs.has(dedupeKey)) return;
          this.seenSeqs.add(dedupeKey);
          if (this.seenSeqs.size > 800) {
            const oldest = this.seenSeqs.values().next().value;
            if (oldest !== undefined) this.seenSeqs.delete(oldest);
          }

          const { _s, _sid, _fromPeerId, ...msg } = env;
          void _s; void _sid; void _fromPeerId;
          console.log('[TrucoNetwork] Mensaje recibido:', msg.type);

          // Si soy el Host y alguien pide unirse:
          if (this.isHost && (msg.type === 'JOIN_REQUEST' || msg.type === 'JOIN')) {
            const pId = msg.peerId || (msg.type === 'JOIN' ? `guest_${Date.now()}` : '');
            const pName = msg.playerName;
            let seatIdx = this.seats.findIndex(s => s.peerId === pId);
            // Bloquear nuevos ingresos si la partida ya está en curso
            if (this.inMatch && seatIdx === -1) {
              if (this.client && this.client.connected && pId) {
                try {
                  const directTopic = `${ROOM_PREFIX}${this.roomCode}/peer/${pId}`;
                  this.client.publish(
                    directTopic,
                    JSON.stringify({
                      type: 'ROOM_CLOSED',
                      reason: 'La partida en esta sala ya comenzó.',
                      byPeerId: this.myPeerId,
                      _s: ++this.sendSeq,
                      _sid: this.sessionId,
                      _fromPeerId: this.myPeerId,
                    }),
                    { qos: 1 }
                  );
                } catch {}
              }
              return;
            }
            if (seatIdx === -1) {
              seatIdx = this.seats.findIndex(s => !s.peerId);
            }
            if (seatIdx !== -1) {
              this.seats[seatIdx] = {
                seatIndex: seatIdx,
                peerId: pId,
                name: pName,
                team: (seatIdx % 2 === 0 ? 0 : 1) as 0 | 1,
                avatar: DEFAULT_AVATARS[seatIdx] || '😎',
                isHost: false,
                isConnected: true,
              };
              this.broadcastRoomState();
              this.callbacks.onStatusChange('connected', `¡${pName} se unió a la mesa!`);
            }
            // Enviar JOIN_ACK para compatibilidad 1v1
            this.sendMessage({
              type: 'JOIN_ACK',
              hostName: this.hostName,
              goal: this.goal,
              withFlor: this.withFlor,
              matchType: this.matchType,
              seats: this.seats,
            });
          }

          // Si soy el Host y alguien solicita cambiar de asiento:
          if (this.isHost && msg.type === 'CHANGE_SEAT') {
            const { peerId, targetSeatIndex } = msg;
            const curIdx = this.seats.findIndex(s => s.peerId === peerId);
            if (curIdx !== -1 && targetSeatIndex >= 0 && targetSeatIndex < this.seats.length) {
              const target = this.seats[targetSeatIndex];
              if (!target.peerId) {
                const moving = this.seats[curIdx];
                this.seats[targetSeatIndex] = {
                  ...moving,
                  seatIndex: targetSeatIndex,
                  team: (targetSeatIndex % 2 === 0 ? 0 : 1) as 0 | 1,
                };
                this.seats[curIdx] = {
                  seatIndex: curIdx,
                  peerId: '',
                  name: '',
                  team: (curIdx % 2 === 0 ? 0 : 1) as 0 | 1,
                  avatar: DEFAULT_AVATARS[curIdx],
                  isHost: false,
                  isConnected: false,
                };
                this.broadcastRoomState();
              }
            }
          }

          // Si soy el Host y un invitado abandona su asiento (sin cerrar la sala):
          if (this.isHost && msg.type === 'LEAVE_ROOM') {
            const curIdx = this.seats.findIndex(s => s.peerId === msg.peerId && !s.isHost);
            if (curIdx !== -1) {
              const leftName = this.seats[curIdx].name;
              this.seats[curIdx] = {
                seatIndex: curIdx,
                peerId: '',
                name: '',
                team: (curIdx % 2 === 0 ? 0 : 1) as 0 | 1,
                avatar: DEFAULT_AVATARS[curIdx] || '😎',
                isHost: false,
                isConnected: false,
              };
              this.broadcastRoomState();
              this.callbacks.onStatusChange('waiting_peer', `${leftName || 'Un jugador'} salió. La sala ${this.roomCode} sigue abierta.`);
            }
          }

          if (msg.type === 'ROOM_CLOSED' && !this.isHost) {
            if (!this.isFreshCloseEvent({ byPeerId: msg.byPeerId })) {
              return;
            }
            this.stopHandshake();
            this.callbacks.onStatusChange('error', msg.reason || 'El creador cerró la sala.');
          }

          // Si recibo ROOM_STATE (información actualizada de la sala):
          if (msg.type === 'ROOM_STATE') {
            this.hasHandshakeCompleted = true;
            this.stopHandshake();
            this.matchType = msg.matchType;
            this.goal = msg.goal;
            this.withFlor = msg.withFlor;
            this.hostName = msg.hostName;
            this.seats = msg.seats;
            const hostSeat = this.seats.find(s => s.isHost);
            if (hostSeat?.peerId) {
              this.activeHostPeerId = hostSeat.peerId;
            }
            const mySeat = this.seats.find(s => s.peerId === this.myPeerId);
            if (mySeat) {
              this.mySeatIndex = mySeat.seatIndex;
            }
            this.callbacks.onStatusChange('connected', `¡Conectado a la sala de ${msg.hostName}!`);
          }

          if (msg.type === 'START_MATCH_MULTI') {
            if (Array.isArray(msg.seats)) {
              this.seats = msg.seats;
              const mySeat = this.seats.find(s => s.peerId === this.myPeerId);
              if (mySeat) {
                this.mySeatIndex = mySeat.seatIndex;
              }
            }
            if (msg.matchType) this.matchType = msg.matchType;
            this.goal = msg.goal;
            this.withFlor = msg.withFlor;
          }

          if (msg.type === 'JOIN_ACK') {
            this.hasHandshakeCompleted = true;
            this.stopHandshake();
            if (msg.seats) {
              this.seats = msg.seats;
              const hostSeat = this.seats.find(s => s.isHost);
              if (hostSeat?.peerId) this.activeHostPeerId = hostSeat.peerId;
            }
            if (msg.matchType) this.matchType = msg.matchType;
            const mySeat = this.seats.find(s => s.peerId === this.myPeerId);
            if (mySeat) {
              this.mySeatIndex = mySeat.seatIndex;
            }
            this.callbacks.onStatusChange('connected', `¡Conectado con ${msg.hostName}!`);
          }

          if (msg.type === 'ROOM_CLOSED' && !this.isHost && !this.isFreshCloseEvent({ byPeerId: msg.byPeerId })) {
            return;
          }

          this.callbacks.onMessage(msg as NetworkMessage);
        } catch (e) {
          console.error('[TrucoNetwork] Error parseando mensaje de red:', e);
        }
      });

      this.client.on('reconnect', () => {
        this.callbacks.onStatusChange('connecting', 'Reconectando con la sala...');
      });

      this.client.on('close', () => {
        console.warn('[TrucoNetwork] Socket cerrado');
      });

      this.client.on('offline', () => {
        console.warn('[TrucoNetwork] Fuera de línea');
      });

      let switchedBroker = false;
      this.client.on('error', (err) => {
        console.error('[TrucoNetwork] Error de conexión:', err);
        if (this.destroyed || switchedBroker) return;
        if (this.everConnected) {
          this.callbacks.onStatusChange('connecting', 'Reconectando con la sala...');
          return;
        }
        if (this.currentBrokerIdx < BROKERS.length - 1) {
          switchedBroker = true;
          this.currentBrokerIdx++;
          console.log(`[TrucoNetwork] Probando broker alternativo: ${BROKERS[this.currentBrokerIdx]}`);
          const old = this.client;
          this.client = null;
          if (old) {
            try {
              old.removeAllListeners?.();
              old.on?.('error', () => {});
              old.end(true, () => {
                if (!this.destroyed) this.connectMqtt(guestName);
              });
            } catch {
              if (!this.destroyed) this.connectMqtt(guestName);
            }
          }
        } else {
          this.callbacks.onStatusChange('error', 'Error en el servidor de juego. Reintentá en unos segundos.');
        }
      });
    } catch (e: any) {
      console.error('[TrucoNetwork] Error fatal al iniciar cliente:', e);
      this.callbacks.onStatusChange('error', `Error al iniciar red: ${e.message || 'desconocido'}`);
    }
  }

  private flushQueue() {
    if (!this.client || !this.client.connected || !this.isSubscribed) return;
    while (this.pendingQueue.length > 0) {
      const msg = this.pendingQueue.shift();
      if (msg) {
        try {
          this.publishMessage(msg);
        } catch (e) {
          console.error('[TrucoNetwork] Error al vaciar cola:', e);
        }
      }
    }
  }

  private publishMessage(msg: NetworkMessage) {
    const envelope = {
      ...msg,
      _s: ++this.sendSeq,
      _sid: this.sessionId,
      _fromPeerId: this.myPeerId,
    };
    const payload = JSON.stringify(envelope);

    if (this.broadcastTopic) {
      this.client?.publish(this.broadcastTopic, payload, { qos: 1 });
    }
    if (this.mySendTopic && this.mySendTopic !== this.broadcastTopic) {
      this.client?.publish(this.mySendTopic, payload, { qos: 1 });
    }
  }

  private startGuestHandshake(guestName: string) {
    this.stopHandshake();
    const sendJoin = () => {
      if (this.hasHandshakeCompleted || this.destroyed) {
        this.stopHandshake();
        return;
      }
      if (this.client && this.client.connected) {
        try {
          this.publishMessage({
            type: 'JOIN_REQUEST',
            peerId: this.myPeerId,
            playerName: guestName,
          });
          this.publishMessage({
            type: 'JOIN',
            playerName: guestName,
            peerId: this.myPeerId,
          });
        } catch (e) {
          console.warn('[TrucoNetwork] Intento de JOIN fallido:', e);
        }
      }
      this.joinAttempts++;
      if (this.joinAttempts % 6 === 0 && this.joinAttempts < 18 && !this.hasHandshakeCompleted) {
        this.stopHandshake();
        this.isSubscribed = false;
        this.currentBrokerIdx = (this.currentBrokerIdx + 1) % BROKERS.length;
        const old = this.client;
        this.client = null;
        if (old) {
          try {
            old.removeAllListeners?.();
            old.on?.('error', () => {});
            old.end(true, () => {
              if (!this.destroyed) this.connectMqtt(guestName);
            });
          } catch {
            if (!this.destroyed) this.connectMqtt(guestName);
          }
        }
        return;
      }
      if (this.joinAttempts === 12 && !this.hasHandshakeCompleted) {
        this.callbacks.onStatusChange(
          'waiting_peer',
          `Buscando al anfitrión en la sala ${this.roomCode}...`
        );
      }
      if (this.joinAttempts >= 35) {
        this.stopHandshake();
        if (!this.hasHandshakeCompleted) {
          this.callbacks.onStatusChange(
            'error',
            `No se encontró al anfitrión en la sala ${this.roomCode}. Verificá que tenga la mesa abierta.`
          );
        }
      }
    };

    sendJoin();
    this.handshakeTimer = setInterval(sendJoin, 1300);
  }

  private stopHandshake() {
    if (this.handshakeTimer) {
      clearInterval(this.handshakeTimer);
      this.handshakeTimer = null;
    }
  }

  public sendMessage(msg: NetworkMessage) {
    if (this.client && this.client.connected && this.isSubscribed) {
      try {
        this.flushQueue();
        this.publishMessage(msg);
      } catch (e) {
        console.warn('[TrucoNetwork] Envío falló, encolando mensaje:', e);
        this.pendingQueue.push(msg);
      }
    } else {
      this.pendingQueue.push(msg);
    }
  }

  /** Solo el creador puede cerrar definitivamente una sala. */
  public closeRoom() {
    if (!this.isHost) {
      this.leaveRoom();
      return;
    }
    this.stopLobbyHeartbeat();
    if (this.client && this.client.connected) {
      try {
        this.publishMessage({
          type: 'ROOM_CLOSED',
          reason: 'El anfitrión cerró la sala.',
          byPeerId: this.myPeerId,
        });
        if (this.metaTopic) {
          this.client.publish(
            this.metaTopic,
            JSON.stringify({
              open: false,
              roomCode: this.roomCode,
              byPeerId: this.myPeerId,
              closedAt: Date.now(),
            }),
            { qos: 1, retain: true }
          );
        }
        this.clearLobbyListing();
      } catch {}
    }
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.closeTimer = setTimeout(() => this.destroy(), 140);
  }

  /** Un invitado abandona la mesa sin cerrar la sala del anfitrión. */
  public leaveRoom() {
    if (!this.isHost && this.client && this.client.connected) {
      try {
        this.publishMessage({ type: 'LEAVE_ROOM', peerId: this.myPeerId });
      } catch {}
    }
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.closeTimer = setTimeout(() => this.destroy(), 80);
  }

  public destroy() {
    this.destroyed = true;
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.stopHandshake();
    this.stopKeepalive();
    this.stopLobbyHeartbeat();
    this.pendingQueue = [];
    this.hasHandshakeCompleted = false;
    this.isSubscribed = false;

    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }

    if (this.client) {
      try {
        this.client.removeAllListeners?.();
        this.client.on?.('error', () => {});
        this.client.end(true);
      } catch {}
      this.client = null;
    }
    this.callbacks.onStatusChange('disconnected');
  }
}

export function normalizePublicRoomListing(raw: any): PublicRoomListing | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.roomCode !== 'string' || !raw.roomCode.trim()) return null;
  const updatedAt = typeof raw.updatedAt === 'number' ? raw.updatedAt : 0;
  if (Date.now() - updatedAt > ROOM_LISTING_TTL_MS) return null;
  const matchType: MatchType =
    raw.matchType === '2v2' || raw.matchType === '3v3' ? raw.matchType : '1v1';
  const maxPlayers =
    typeof raw.maxPlayers === 'number'
      ? raw.maxPlayers
      : matchType === '1v1'
      ? 2
      : matchType === '2v2'
      ? 4
      : 6;
  return {
    roomCode: raw.roomCode.toUpperCase().trim(),
    hostName: typeof raw.hostName === 'string' && raw.hostName.trim() ? raw.hostName.trim() : 'Anfitrión',
    hostPeerId: typeof raw.hostPeerId === 'string' ? raw.hostPeerId : '',
    matchType,
    goal: raw.goal === 30 ? 30 : 15,
    withFlor: Boolean(raw.withFlor),
    playerCount: Math.max(1, Number(raw.playerCount) || 1),
    maxPlayers,
    status: raw.status === 'playing' ? 'playing' : 'waiting',
    updatedAt,
  };
}

export function subscribePublicRooms(
  onUpdate: (rooms: PublicRoomListing[]) => void,
  onStatus?: (status: 'connecting' | 'ready' | 'error') => void
): () => void {
  const roomsMap = new Map<string, PublicRoomListing>();
  let closed = false;
  let brokerIdx = 0;
  let client: MqttClient | null = null;
  let sweepTimer: any = null;

  const emitSorted = () => {
    const now = Date.now();
    for (const [code, item] of roomsMap.entries()) {
      if (now - item.updatedAt > ROOM_LISTING_TTL_MS) {
        roomsMap.delete(code);
      }
    }
    const sorted = Array.from(roomsMap.values()).sort((a, b) => {
      if (a.status !== b.status) return a.status === 'waiting' ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
    onUpdate(sorted);
  };

  const connect = () => {
    if (closed) return;
    onStatus?.('connecting');
    const url = BROKERS[brokerIdx];
    const clientId = `truco-dir-${Math.random().toString(36).slice(2, 9)}`;
    try {
      client = mqtt.connect(url, {
        clientId,
        keepalive: 20,
        clean: true,
        reconnectPeriod: 3000,
        connectTimeout: 8000,
      });

      client.on('connect', () => {
        if (closed) return;
        client?.subscribe(`${LOBBY_PREFIX}+`, { qos: 0 }, (err) => {
          if (err) {
            onStatus?.('error');
            return;
          }
          onStatus?.('ready');
          emitSorted();
        });
      });

      client.on('message', (topic, payload) => {
        if (closed) return;
        const rawCode = topic.startsWith(LOBBY_PREFIX) ? topic.slice(LOBBY_PREFIX.length).toUpperCase().trim() : '';
        const txt = payload.toString().trim();
        if (!txt) {
          if (rawCode) roomsMap.delete(rawCode);
          emitSorted();
          return;
        }
        try {
          const parsed = JSON.parse(txt);
          const norm = normalizePublicRoomListing(parsed);
          if (norm) {
            roomsMap.set(norm.roomCode, norm);
          } else if (rawCode) {
            roomsMap.delete(rawCode);
          }
          emitSorted();
        } catch {}
      });

      client.on('error', () => {
        if (closed) return;
        if (brokerIdx < BROKERS.length - 1) {
          brokerIdx++;
          const old = client;
          client = null;
          old?.end(true, () => connect());
        } else {
          onStatus?.('error');
        }
      });
    } catch {
      onStatus?.('error');
    }
  };

  connect();
  sweepTimer = setInterval(emitSorted, 10000);

  return () => {
    closed = true;
    if (sweepTimer) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }
    if (client) {
      try {
        client.removeAllListeners?.();
        client.on?.('error', () => {});
        client.end(true);
      } catch {}
      client = null;
    }
  };
}

/** Limpia en MQTT una sala cerrada cuando no es la conexión activa en networkRef */
export function clearRemotePublicRoom(roomCode: string, byPeerId = '') {
  const cleanCode = roomCode.toUpperCase().trim();
  if (!cleanCode) return;
  try {
    const client = mqtt.connect(BROKERS[0], {
      clientId: `truco-cleanup-${cleanCode}-${Math.random().toString(36).slice(2, 7)}`,
      keepalive: 10,
      clean: true,
      reconnectPeriod: 0,
      connectTimeout: 5000,
    });
    const finish = () => {
      try {
        client.removeAllListeners?.();
        client.on?.('error', () => {});
        client.end(true);
      } catch {}
    };
    const guardTimer = setTimeout(finish, 5000);
    client.on('connect', () => {
      try {
        client.publish(`${LOBBY_PREFIX}${cleanCode}`, '', { qos: 1, retain: true });
        client.publish(
          `${ROOM_PREFIX}${cleanCode}/meta`,
          JSON.stringify({
            open: false,
            roomCode: cleanCode,
            byPeerId,
            closedAt: Date.now(),
          }),
          { qos: 1, retain: true }
        );
      } catch {}
      setTimeout(() => {
        clearTimeout(guardTimer);
        finish();
      }, 220);
    });
    client.on('error', () => {
      clearTimeout(guardTimer);
      finish();
    });
  } catch {}
}
