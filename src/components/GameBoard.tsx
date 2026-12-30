import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { Card as CardType, PlayerId, TrucoLevel, EnvidoType, RoomConfig, RoundState } from '../engine/types';
import { otherPlayer } from '../engine/types';
import { CardFace, CardBack, getPublicUrl } from './Card';
import { PlayerHandsHoldingCards, OpponentHandsHoldingCards } from './HandsHoldingCards';
import { GauchoBust, GauchoSenaFace } from './GauchoCharacter';
import { TableDeck, CutModal } from './TableDeck';
import ScoreSheet, { PhaseDisplay, MiniHeaderFosforos } from './ScoreSheet';
import {
  soundCardPlay,
  soundCall,
  soundTruco,
  soundWinRound,
  soundLoseRound,
  soundMatchWin,
  soundButton,
  soundCardDeal,
  soundShuffle,
  stopAllSounds,
  isAudioMuted,
  toggleAudioMuted,
  speakCanto,
} from '../engine/audio';
import { dealHands, dealMultiHands } from '../engine/deck';
import {
  compareTrickCards,
  calculateEnvido,
  checkRoundWinner,
  evaluateTeamTrick,
  checkTeamRoundWinner,
  canCallEnvido,
  isPieSeat,
  canCallTruco,
  nextTrucoLevel,
  whoGoesFirst,
  nextEnvidoOptions,
  envidoChainQuieroPoints,
  envidoChainNoQuieroPoints,
  formatEnvidoChain,
  trucoWinPoints,
} from '../engine/rules';
import {
  botChooseCard,
  chooseMultiBotCard,
  botShouldCallEnvido,
  botRespondEnvido,
  botShouldCallTruco,
  botRespondTruco,
  botPhrase,
} from '../engine/bot';
import type { TrucoNetwork, NetworkMessage } from '../engine/network';

interface GameBoardProps {
  config: RoomConfig;
  network?: TrucoNetwork | null;
  onExit: () => void;
  isDesktop?: boolean;
  onToggleLayout?: () => void;
  initialRoundData?: any;
}

interface PlayedSlot {
  playerCard: CardType | null;
  oppCard: CardType | null;
  winner: PlayerId | 'tie' | null;
}

type PendingCall = {
  type: 'envido' | 'real_envido' | 'falta_envido' | 'truco' | 'retruco' | 'vale4' | 'flor';
  caller: PlayerId;
};

const emptyTricks = (): PlayedSlot[] => [
  { playerCard: null, oppCard: null, winner: null },
  { playerCard: null, oppCard: null, winner: null },
  { playerCard: null, oppCard: null, winner: null },
];

const isEnvidoType = (t: string) => t === 'envido' || t === 'real_envido' || t === 'falta_envido';
const isTrucoType = (t: string) => t === 'truco' || t === 'retruco' || t === 'vale4';

export default function GameBoard({ config, network, onExit, isDesktop = false, onToggleLayout, initialRoundData }: GameBoardProps) {
  const matchType = config.matchType || '1v1';
  const isMulti = matchType === '2v2' || matchType === '3v3';
  const mySeatIdx = Math.max(0, config.mySeatIndex ?? 0);

  const defaultMultiSeats = useMemo(() => (
    (config.seats && config.seats.length >= (matchType === '2v2' ? 4 : 6))
      ? config.seats.slice(0, matchType === '2v2' ? 4 : 6).map((s, idx) => ({
          seatIndex: idx,
          name: s.name || (s.team === 0 ? `Compañero ${idx}` : `Rival ${idx}`),
          team: s.team as 0 | 1,
          avatar: s.avatar || (s.team === 0 ? '🤠' : '😼'),
          isMe: idx === mySeatIdx,
          isBot: s.isBot ?? false,
        }))
      : (matchType === '2v2' ? [
          { seatIndex: 0, name: config.playerName || 'Vos', team: 0 as const, avatar: '🤠', isMe: mySeatIdx === 0, isBot: false },
          { seatIndex: 1, name: config.opponentName || 'Don Florencio', team: 1 as const, avatar: '😎', isMe: mySeatIdx === 1, isBot: true },
          { seatIndex: 2, name: 'El Chajá', team: 0 as const, avatar: '🤠', isMe: mySeatIdx === 2, isBot: true },
          { seatIndex: 3, name: 'El Zorro', team: 1 as const, avatar: '😼', isMe: mySeatIdx === 3, isBot: true },
        ] : [
          { seatIndex: 0, name: config.playerName || 'Vos', team: 0 as const, avatar: '🤠', isMe: mySeatIdx === 0, isBot: false },
          { seatIndex: 1, name: config.opponentName || 'Don Florencio', team: 1 as const, avatar: '😎', isMe: mySeatIdx === 1, isBot: true },
          { seatIndex: 2, name: 'El Chajá', team: 0 as const, avatar: '🤠', isMe: mySeatIdx === 2, isBot: true },
          { seatIndex: 3, name: 'El Zorro', team: 1 as const, avatar: '😼', isMe: mySeatIdx === 3, isBot: true },
          { seatIndex: 4, name: 'Martín Fierro', team: 0 as const, avatar: '🧉', isMe: mySeatIdx === 4, isBot: true },
          { seatIndex: 5, name: 'Don Segundo', team: 1 as const, avatar: '🐎', isMe: mySeatIdx === 5, isBot: true },
        ])
  ), [matchType, config.seats, config.playerName, config.opponentName, mySeatIdx]);

  // ─── Refs "vivos" ───────────────────────────────────────────────
  // Los timers y los mensajes de red corren mucho después del render que los
  // creó. Si leyeran el estado de React verían valores viejos (mano, turno,
  // puntaje, cartas del bot...) y la partida se trababa tras varias manos.
  // Cada setter de abajo actualiza el ref EN EL ACTO y luego el estado.
  const scoreRef = useRef({ p: 0, o: 0 });
  const turnRef = useRef<PlayerId>('player');
  const manoRef = useRef<PlayerId>('player');
  const pendingCallRef = useRef<PendingCall | null>(null);
  const trucoLevelRef = useRef<TrucoLevel>('none');
  const trucoCallerRef = useRef<PlayerId | null>(null);
  const envidoPlayedRef = useRef(false);
  const envidoChainRef = useRef<EnvidoType[]>([]);
  const firstCardPlayedRef = useRef(false);
  const currentTrickRef = useRef(0);
  const tricksRef = useRef<PlayedSlot[]>(emptyTricks());
  const playerHandRef = useRef<CardType[]>([]);
  const oppHandCardsRef = useRef<CardType[]>([]);
  const roundEndedRef = useRef(false);
  const roundResolvingRef = useRef(false);
  const envidoSettledRef = useRef(false);
  const matchOverRef = useRef(false);
  const remoteEnvidoRef = useRef<number | null>(null);
  const pendingEnvidoRef = useRef<string | null>(null);
  const pendingTrucoRef = useRef<{ type: 'truco' | 'retruco' | 'vale4'; caller: PlayerId } | null>(null);
  const roundNumRef = useRef(0);
  const lastRoundNumRef = useRef(0);
  const currentTurnSeatRef = useRef(0);
  const manoSeatRef = useRef(0);
  const multiWinnersRef = useRef<(0 | 1 | 'tie')[]>([]);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const playerSpeechTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const oppSpeechTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const multiSpeechTimersRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const centerBannerTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const gestureTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const oppGestureTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const botChatTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chatScrollTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cutTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const partnerSenaTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const replaceTimer = (
    ref: React.MutableRefObject<ReturnType<typeof setTimeout> | undefined>,
    fn: () => void,
    ms: number
  ) => {
    if (ref.current) clearTimeout(ref.current);
    ref.current = setTimeout(fn, ms);
  };

  const multiHandsRef = useRef<CardType[][]>([]);
  const multiInitialHandsRef = useRef<CardType[][]>([]);
  const queuedMultiPlaysRef = useRef<{
    seatIndex: number;
    team: 0 | 1;
    card: CardType;
    trickIndex: number;
  }[]>([]);
  const currentTrickPlaysRef = useRef<{
    seatIndex: number;
    team: 0 | 1;
    card: CardType;
    playerName: string;
  }[]>([]);

  const [multiHands, setMultiHandsState] = useState<CardType[][]>([]);
  const setMultiHands = (v: CardType[][]) => { multiHandsRef.current = v; setMultiHandsState(v); };
  const [currentTurnSeat, setCurrentTurnSeatState] = useState(0);
  const setCurrentTurnSeat = (v: number) => { currentTurnSeatRef.current = v; setCurrentTurnSeatState(v); };
  const [manoSeat, setManoSeatState] = useState(0);
  const setManoSeat = (v: number) => { manoSeatRef.current = v; setManoSeatState(v); };
  const [currentTrickPlays, setCurrentTrickPlaysState] = useState<{
    seatIndex: number;
    team: 0 | 1;
    card: CardType;
    playerName: string;
  }[]>([]);
  const setCurrentTrickPlays = (v: {
    seatIndex: number;
    team: 0 | 1;
    card: CardType;
    playerName: string;
  }[]) => { currentTrickPlaysRef.current = v; setCurrentTrickPlaysState(v); };
  const [, setMultiTrickWinnersState] = useState<(0 | 1 | 'tie')[]>([]);
  const setMultiTrickWinners = (v: (0 | 1 | 'tie')[]) => { multiWinnersRef.current = v; setMultiTrickWinnersState(v); };
  const [roundPlaysBySeat, setRoundPlaysBySeat] = useState<Record<number, CardType[]>>({});
  const appendRoundPlay = (seatIdx: number, card: CardType) => {
    setRoundPlaysBySeat(prev => {
      const existing = prev[seatIdx] || [];
      if (existing.some(c => c.id === card.id)) return prev;
      return { ...prev, [seatIdx]: [...existing, card] };
    });
  };

  // Score state
  const [scorePlayer, setScorePlayerState] = useState(0);
  const [scoreOpp, setScoreOppState] = useState(0);
  const setScorePlayer = (v: number) => { scoreRef.current.p = v; setScorePlayerState(v); };
  const setScoreOpp = (v: number) => { scoreRef.current.o = v; setScoreOppState(v); };
  const [scoreSheetOpen, setScoreSheetOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSenasOpen, setMobileSenasOpen] = useState(false);
  const [mobileEnvidoOpen, setMobileEnvidoOpen] = useState(false);
  const [audioMuted, setAudioMuted] = useState<boolean>(() => isAudioMuted());
  const handleToggleAudio = () => {
    const nextMuted = toggleAudioMuted();
    setAudioMuted(nextMuted);
    if (!nextMuted) soundButton();
  };
  const [showDesktopFosforos, setShowDesktopFosforos] = useState(true);
  const [showDesktopChat, setShowDesktopChat] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<
    { id: number; sender: string; text: string; isMe: boolean; kind: 'chat' | 'canto' }[]
  >(() => [
    {
      id: 1,
      sender: config.opponentName || 'Rival',
      text: config.mode === 'online' ? '¡Buenas mesas! Arrancamos.' : '¡Buenas mesas! Que gane el mejor.',
      isMe: false,
      kind: 'chat',
    },
  ]);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Round / Hand state
  const [playerHand, setPlayerHandState] = useState<CardType[]>([]);
  const setPlayerHand = (v: CardType[]) => { playerHandRef.current = v; setPlayerHandState(v); };
  const [oppHandCards, setOppHandCardsState] = useState<CardType[]>([]);
  const setOppHandCards = (v: CardType[]) => { oppHandCardsRef.current = v; setOppHandCardsState(v); };
  const [oppCardsCount, setOppCardsCount] = useState(3);
  const [currentTrick, setCurrentTrickState] = useState(0);
  const setCurrentTrick = (v: number) => { currentTrickRef.current = v; setCurrentTrickState(v); };
  const [tricks, setTricksState] = useState<PlayedSlot[]>(emptyTricks);
  const setTricks = (v: PlayedSlot[]) => { tricksRef.current = v; setTricksState(v); };

  // Dealing animation state ('idle' | 'shuffling' | 'dealing')
  const dealPhaseRef = useRef<'idle' | 'shuffling' | 'dealing'>('idle');
  const [dealPhase, setDealPhaseState] = useState<'idle' | 'shuffling' | 'dealing'>('idle');
  const setDealPhase = (v: 'idle' | 'shuffling' | 'dealing') => {
    dealPhaseRef.current = v;
    setDealPhaseState(v);
  };
  const [flyingCards, setFlyingCards] = useState<{ id: number; targetSeat: number }[]>([]);

  // Turn & phase
  const [mano, setManoState] = useState<PlayerId>('player');
  const setMano = (v: PlayerId) => { manoRef.current = v; setManoState(v); };
  const [turn, setTurnState] = useState<PlayerId>('player');
  const setTurn = (v: PlayerId) => { turnRef.current = v; setTurnState(v); };
  const [pendingCall, setPendingCallState] = useState<PendingCall | null>(null);
  const setPendingCall = (v: PendingCall | null) => {
    pendingCallRef.current = v;
    setPendingCallState(v);
    if (v !== null) {
      if (envidoModalTimerRef.current) clearTimeout(envidoModalTimerRef.current);
      setEnvidoModal(null);
    }
  };

  const [trucoLevel, setTrucoLevelState] = useState<TrucoLevel>('none');
  const setTrucoLevel = (v: TrucoLevel) => { trucoLevelRef.current = v; setTrucoLevelState(v); };
  const [trucoCaller, setTrucoCallerState] = useState<PlayerId | null>(null);
  const setTrucoCaller = (v: PlayerId | null) => { trucoCallerRef.current = v; setTrucoCallerState(v); };
  const [envidoPlayed, setEnvidoPlayedState] = useState(false);
  const setEnvidoPlayed = (v: boolean) => { envidoPlayedRef.current = v; setEnvidoPlayedState(v); };
  const [envidoChain, setEnvidoChainState] = useState<EnvidoType[]>([]);
  const setEnvidoChain = (v: EnvidoType[]) => { envidoChainRef.current = v; setEnvidoChainState(v); };
  const [firstCardPlayed, setFirstCardPlayedState] = useState(false);
  const setFirstCardPlayed = (v: boolean) => { firstCardPlayedRef.current = v; setFirstCardPlayedState(v); };

  // Reglas del Envido y Prioridad Criolla:
  // - Solo en la 1ª baza (currentTrick === 0), con 3 cartas en mano, y si no se jugó aún (!envidoPlayed).
  // - La Mano (el primero en jugar la ronda) tiene la prioridad exclusiva de cantar o tirar carta al inicio.
  // - El Pie (el segundo) NO puede cantar antes de que la Mano actúe (ni tirado carta ni cantado).
  // - Si la Mano tira carta sin cantar envido, el rival (pie) SÍ puede cantar Envido en su turno antes de tirar.
  // - Si el rival canta Truco en 1ª baza, rige "El envido está primero": se puede cantar Envido ante el Truco.
  const myTeam: 0 | 1 = isMulti ? (defaultMultiSeats[mySeatIdx]?.team ?? 0) : 0;
  const oppTeam: 0 | 1 = myTeam === 0 ? 1 : 0;
  const rivalSeatIdx = isMulti ? Math.max(0, defaultMultiSeats.findIndex(s => s.team !== myTeam)) : 1;
  const tantoWord = (pts: number) => (pts === 1 ? 'tanto' : 'tantos');
  const isPlayerMano = isMulti ? manoSeat === mySeatIdx : mano === 'player';
  const opponentPlayedTrick0Card = isMulti
    ? currentTrickPlays.length > 0
    : (tricks[0]?.oppCard !== null);

  const isMyTurn = isMulti ? currentTurnSeat === mySeatIdx : turn === 'player';
  const isMySeatPie = !isMulti || isPieSeat(mySeatIdx, manoSeat, defaultMultiSeats.length);

  const canPlayCard =
    isMyTurn &&
    pendingCall === null &&
    dealPhase === 'idle' &&
    !roundResolvingRef.current &&
    !roundEndedRef.current &&
    !matchOverRef.current;

  // Puede cantar Envido por turno propio:
  // - En 1v1: respeta la prioridad de la Mano.
  // - En 2v2 y 3v3: solo los últimos dos jugadores en hablar (los "Pies") pueden cantar Envido inicialmente.
  const canPlayerCallEnvidoOnTurn =
    !envidoPlayed &&
    trucoLevel === 'none' &&
    currentTrick === 0 &&
    playerHand.length === 3 &&
    dealPhase === 'idle' &&
    !roundResolvingRef.current &&
    !roundEndedRef.current &&
    !matchOverRef.current &&
    pendingCall === null &&
    isMyTurn &&
    (isMulti ? isMySeatPie : (isPlayerMano || opponentPlayedTrick0Card));

  // Puede cantar Envido ante un Truco del rival ("El envido está primero"; en 2v2/3v3 solo los Pies):
  const canPlayerCallEnvidoOverTruco =
    !envidoPlayed &&
    currentTrick === 0 &&
    playerHand.length === 3 &&
    dealPhase === 'idle' &&
    !roundResolvingRef.current &&
    !roundEndedRef.current &&
    !matchOverRef.current &&
    pendingCall !== null &&
    pendingCall.caller === 'opponent' &&
    pendingCall.type === 'truco' &&
    isMySeatPie;

  const canPlayerCallEnvido = canPlayerCallEnvidoOnTurn || canPlayerCallEnvidoOverTruco;

  // En 2v2 y 3v3, cualquiera del equipo puede cantar Truco / Retruco / Vale 4 (en 1v1 solo en tu turno):
  const canCallTrucoOnTurn =
    (isMulti ? currentTurnSeat >= 0 : isMyTurn) &&
    pendingCall === null &&
    dealPhase === 'idle' &&
    !roundResolvingRef.current &&
    !roundEndedRef.current &&
    !matchOverRef.current;

  // Modal para mostrar la comparativa completa de Envido con ambos tantos
  const [envidoModal, setEnvidoModal] = useState<{
    pEnvido: number;
    oEnvido: number;
    winnerTeam: 'player' | 'opponent';
    pts: number;
    callType: string;
    reason: string;
    isMano: boolean;
  } | null>(null);
  const envidoModalTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // UI speech & alerts
  const [playerSpeech, setPlayerSpeech] = useState<{ text: string; type?: string } | null>(null);
  const [oppSpeech, setOppSpeech] = useState<{ text: string; type?: string } | null>(null);
  const [multiSpeech, setMultiSpeech] = useState<Record<number, { text: string; type?: string }>>({});
  const [centerBanner, setCenterBanner] = useState<{ text: string; sub?: string; type?: string } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [playerGesture, setPlayerGesture] = useState<string | null>(null);
  const [oppGesture, setOppGesture] = useState<string | null>(null);
  const [matchWinner, setMatchWinner] = useState<PlayerId | null>(null);
  const [isShufflingDeck, setIsShufflingDeck] = useState(false);
  const [cutData, setCutData] = useState<{
    playerCard: CardType;
    oppCard: CardType;
    starterName: string;
  } | null>(null);

  // Sincronización en tiempo real para partidas online y cálculo exacto de tantos
  const initialPlayerHandRef = useRef<CardType[]>([]);
  const initialOppHandRef = useRef<CardType[]>([]);
  const [initialPlayerHand, setInitialPlayerHand] = useState<CardType[]>([]);
  const [initialOppHand, setInitialOppHand] = useState<CardType[]>([]);

  const myEnvidoPoints = useMemo(
    () => calculateEnvido(initialPlayerHand.length === 3 ? initialPlayerHand : playerHand),
    [initialPlayerHand, playerHand]
  );

  const handleShuffleAndCut = () => {
    if (isShufflingDeck) return;
    soundShuffle();
    setIsShufflingDeck(true);
    replaceTimer(cutTimerRef, () => {
      setIsShufflingDeck(false);
      const sample = dealHands();
      const pCard = sample.playerHand[0];
      const oCard = sample.opponentHand[0];
      const pWins = pCard.power >= oCard.power;
      const starter = pWins ? config.playerName : config.opponentName;
      setCutData({
        playerCard: pCard,
        oppCard: oCard,
        starterName: starter,
      });
      // Solo informativo: NO toca el turno (antes podía dejar la mano trabada).
    }, 2200);
  };

  // Keyboard Shortcuts for PC Desktop Play
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const key = e.key.toLowerCase();
      const isMyTurn = isMulti ? currentTurnSeat === mySeatIdx : turn === 'player';

      // [1], [2], [3] play cards
      if (key === '1' && playerHand.length >= 1 && canPlayCard) {
        handlePlayCard(0);
      } else if (key === '2' && playerHand.length >= 2 && canPlayCard) {
        handlePlayCard(1);
      } else if (key === '3' && playerHand.length >= 3 && canPlayCard) {
        handlePlayCard(2);
      }
      // [E] Envido (en turno propio, en respuesta a Truco, o subir Envido -> Envido)
      else if (
        key === 'e' &&
        (canPlayerCallEnvidoOnTurn ||
          canPlayerCallEnvidoOverTruco ||
          (pendingCall &&
            pendingCall.caller === 'opponent' &&
            isEnvidoType(pendingCall.type) &&
            nextEnvidoOptions(envidoChainRef.current).includes('envido')))
      ) {
        handlePlayerCall('envido');
      }
      // [T] Truco / Retruco / Vale 4
      else if (key === 't') {
        if (pendingCall && pendingCall.caller === 'opponent' && pendingCall.type === 'truco') {
          handlePlayerCall('retruco');
        } else if (pendingCall && pendingCall.caller === 'opponent' && pendingCall.type === 'retruco') {
          handlePlayerCall('vale4');
        } else if (canCallTrucoOnTurn) {
          if (trucoLevel === 'none') handlePlayerCall('truco');
          else if (trucoLevel === 'truco' && trucoCaller === 'opponent') handlePlayerCall('retruco');
          else if (trucoLevel === 'retruco' && trucoCaller === 'opponent') handlePlayerCall('vale4');
        }
      }
      // [Q] Quiero
      else if (key === 'q' && pendingCall && pendingCall.caller === 'opponent') {
        handleCallResponse('player', 'quiero', pendingCall.type);
      }
      // [N] No Quiero
      else if (key === 'n' && pendingCall && pendingCall.caller === 'opponent') {
        handleCallResponse('player', 'no_quiero', pendingCall.type);
      }
      // [M] Mazo (solo sin canto pendiente)
      else if (key === 'm' && isMyTurn && !pendingCall && dealPhase === 'idle' && !roundEndedRef.current) {
        handleMazo();
      }
      // [S] ScoreSheet
      else if (key === 's') {
        setScoreSheetOpen(prev => !prev);
      }
      // [Escape] Cerrar menús/paneles flotantes
      else if (key === 'escape') {
        setMobileMenuOpen(false);
        setMobileSenasOpen(false);
        setMobileEnvidoOpen(false);
        setExitConfirmOpen(false);
        setScoreSheetOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playerHand, multiHands, turn, currentTurnSeat, isMulti, pendingCall, currentTrick, envidoPlayed, canPlayerCallEnvidoOnTurn, canPlayerCallEnvidoOverTruco, canPlayCard, canCallTrucoOnTurn, trucoLevel, trucoCaller, dealPhase]);

  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);

  // Cerrar menú hamburguesa y panel de señas al tocar afuera
  useEffect(() => {
    if (!mobileMenuOpen && !mobileSenasOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (mobileMenuOpen && !target.closest('.mobile-topbar-menu-wrap')) {
        setMobileMenuOpen(false);
      }
      if (mobileSenasOpen && !target.closest('.mobile-senas-trigger-wrap')) {
        setMobileSenasOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [mobileMenuOpen, mobileSenasOpen]);

  const handleRequestExit = () => {
    soundButton();
    if (config.mode === 'online' && !matchOverRef.current) {
      setExitConfirmOpen(true);
      return;
    }
    onExit();
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2500);
  };

  const formatCallText = (call: string): string => {
    switch (call) {
      case 'truco': return '¡TRUCO!';
      case 'retruco': return '¡QUIERO RETRUCO!';
      case 'vale4': return '¡VALE CUATRO!';
      case 'envido': return '¡ENVIDO!';
      case 'real_envido': return '¡REAL ENVIDO!';
      case 'falta_envido': return '¡FALTA ENVIDO!';
      case 'quiero': return '¡QUIERO!';
      case 'no_quiero': return '¡NO QUIERO!';
      case 'mazo': return '¡Me voy al mazo!';
      default: return `¡${call.toUpperCase().replace('_', ' ')}!`;
    }
  };

  const appendChat = (sender: string, text: string, isMe: boolean, kind: 'chat' | 'canto' = 'chat') => {
    const clean = text.trim();
    if (!clean) return;
    setChatMessages(prev => {
      const next = [
        ...prev,
        { id: Date.now() + Math.random(), sender, text: clean, isMe, kind },
      ];
      return next.length > 50 ? next.slice(next.length - 50) : next;
    });
    replaceTimer(chatScrollTimerRef, () => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }, 30);
  };

  const triggerPlayerSpeech = (
    text: string,
    type: string = 'canto',
    duration: number = 3200,
    skipChatLog: boolean = false
  ) => {
    setPlayerSpeech({ text, type });
    if (playerSpeechTimerRef.current) clearTimeout(playerSpeechTimerRef.current);
    playerSpeechTimerRef.current = setTimeout(() => setPlayerSpeech(null), duration);
    if (!skipChatLog) {
      appendChat(config.playerName || 'Vos', text, true, 'canto');
    }
  };

  const triggerOppSpeech = (
    text: string,
    type: string = 'canto',
    duration: number = 3200,
    skipChatLog: boolean = false
  ) => {
    setOppSpeech({ text, type });
    if (oppSpeechTimerRef.current) clearTimeout(oppSpeechTimerRef.current);
    oppSpeechTimerRef.current = setTimeout(() => setOppSpeech(null), duration);
    if (!skipChatLog) {
      appendChat(config.opponentName || 'Rival', text, false, 'canto');
    }
  };

  const handleSendChat = (overrideText?: string) => {
    const raw = typeof overrideText === 'string' ? overrideText : chatInput;
    const text = raw.trim();
    if (!text) return;
    soundButton();
    if (typeof overrideText !== 'string') setChatInput('');

    const myLabel = isMulti ? (defaultMultiSeats[mySeatIdx]?.name || config.playerName || 'Vos') : (config.playerName || 'Vos');
    appendChat(myLabel, text, true, 'chat');
    triggerPlayerSpeech(text, 'info', 2600, true);
    if (isMulti) triggerSeatSpeech(mySeatIdx, text, 'canto', 2600);

    if (config.mode === 'online' && network) {
      if (isMulti) {
        network.sendMessage({
          type: 'CHAT_MULTI',
          fromSeat: mySeatIdx,
          fromName: myLabel,
          text,
        });
      } else {
        network.sendMessage({
          type: 'CHAT',
          from: myLabel,
          text,
        });
      }
      return;
    }

    if (config.mode === 'bot' || isMulti) {
      const replies = [
        '¡Ojo que vengo con altura!',
        '¡A ver si te animás a cantar!',
        '¡Linda mano se armó en la pulpería!',
        '¡Tranqui, que recién empieza!',
        '¡Guardá el ancho para la tercera!',
        '¡Ja! Ya veremos en la mesa.',
      ];
      const lower = text.toLowerCase();
      let reply = replies[Math.floor(Math.random() * replies.length)];
      if (lower.includes('suerte') || lower.includes('buena')) reply = '¡Gracias, igual para vos!';
      else if (lower.includes('ment') || lower.includes('verso')) reply = '¿Yo mentir? ¡Jamás en esta mesa!';
      else if (lower.includes('hola') || lower.includes('buenas')) reply = '¡Buenas! Servite un mate que repartimos.';
      else if (lower.includes('vamos') || lower.includes('dale')) reply = '¡Dale que esto está picante!';

      replaceTimer(botChatTimerRef, () => {
        if (matchOverRef.current) return;
        const botName = isMulti ? (defaultMultiSeats[1]?.name || 'Rival') : (config.opponentName || 'Don Florencio');
        appendChat(botName, reply, false, 'chat');
        triggerOppSpeech(reply, 'info', 2600, true);
        if (isMulti) triggerSeatSpeech(1, reply, 'canto', 2600);
      }, 780);
    }
  };

  const triggerSeatSpeech = (seatIdx: number, text: string, type: string = 'canto', duration: number = 3200) => {
    setMultiSpeech(prev => ({ ...prev, [seatIdx]: { text, type } }));
    if (multiSpeechTimersRef.current[seatIdx]) clearTimeout(multiSpeechTimersRef.current[seatIdx]);
    multiSpeechTimersRef.current[seatIdx] = setTimeout(() => {
      setMultiSpeech(prev => {
        const copy = { ...prev };
        delete copy[seatIdx];
        return copy;
      });
    }, duration);
  };

  const triggerCenterBanner = (text: string, sub?: string, type: string = 'win', duration: number = 3600) => {
    setCenterBanner({ text, sub, type });
    replaceTimer(centerBannerTimerRef, () => setCenterBanner(null), duration);
  };

  // ─── Utilidades de partida ─────────────────────────────────────
  // IMPORTANTE: todo lo que corre dentro de timers o mensajes de red lee los
  // refs (siempre actualizados) y NUNCA el estado de un render viejo. Ese era el
  // origen del bug: tras varias manos los closures tenían turno, mano, puntaje y
  // mano del bot de rondas anteriores y la partida quedaba trabada.
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  /** Suma tantos con los valores reales sin superar el límite de 15 o 30. Devuelve true si terminó la partida. */
  const addScore = (who: PlayerId, pts: number): boolean => {
    if (matchOverRef.current) return true;
    if (pts <= 0) return false;
    if (who === 'player') setScorePlayer(Math.min(config.goal, scoreRef.current.p + pts));
    else setScoreOpp(Math.min(config.goal, scoreRef.current.o + pts));
    const { p, o } = scoreRef.current;
    if (p >= config.goal) {
      matchOverRef.current = true;
      try { localStorage.removeItem('truco_active_match_1v1'); } catch {}
      soundMatchWin();
      setMatchWinner('player');
      return true;
    }
    if (o >= config.goal) {
      matchOverRef.current = true;
      try { localStorage.removeItem('truco_active_match_1v1'); } catch {}
      soundLoseRound();
      setMatchWinner('opponent');
      return true;
    }
    return false;
  };

  const resetMatch = () => {
    matchOverRef.current = false;
    try { localStorage.removeItem('truco_active_match_1v1'); } catch {}
    setScorePlayer(0);
    setScoreOpp(0);
    setMatchWinner(null);
  };

  /** Guarda la partida 1v1 activa en localStorage para permitir recargar la página en celular y destrabar */
  const persistActiveMatch = () => {
    if (isMulti || config.mode !== 'bot' || matchOverRef.current) return;
    try {
      if (playerHandRef.current.length === 0 && roundEndedRef.current) return;
      const payload = {
        config,
        scorePlayer: scoreRef.current.p,
        scoreOpp: scoreRef.current.o,
        playerHand: playerHandRef.current,
        oppHandCards: oppHandCardsRef.current,
        initialPlayerHand: initialPlayerHandRef.current,
        initialOppHand: initialOppHandRef.current,
        tricks: tricksRef.current,
        currentTrick: currentTrickRef.current,
        mano: manoRef.current,
        turn: turnRef.current,
        envidoPlayed: envidoPlayedRef.current,
        trucoLevel: trucoLevelRef.current,
        trucoCaller: trucoCallerRef.current,
        timestamp: Date.now(),
      };
      localStorage.setItem('truco_active_match_1v1', JSON.stringify(payload));
    } catch {}
  };

  // Guardado automático continuo del estado de la partida 1v1
  useEffect(() => {
    if (!isMulti && config.mode === 'bot' && !matchOverRef.current) {
      persistActiveMatch();
    }
  }, [
    scorePlayer,
    scoreOpp,
    playerHand,
    oppHandCards,
    tricks,
    currentTrick,
    mano,
    turn,
    trucoLevel,
    trucoCaller,
    envidoPlayed,
    dealPhase
  ]);

  // Watchdog 1: Auto-destrabe si el bot se estanca en su turno en celular por más de 2.5s
  useEffect(() => {
    if (isMulti || config.mode !== 'bot' || matchOverRef.current) return;
    if (turn !== 'opponent' || pendingCall !== null || dealPhase !== 'idle' || roundEndedRef.current) return;

    const watchdog = setTimeout(() => {
      if (
        turnRef.current === 'opponent' &&
        pendingCallRef.current === null &&
        dealPhaseRef.current === 'idle' &&
        !roundEndedRef.current &&
        !matchOverRef.current
      ) {
        console.warn('[Truco Watchdog] Bot estancado en su turno por más de 2.5s. Auto-destrabando...');
        if (!oppHandCardsRef.current || oppHandCardsRef.current.length === 0) {
          const playedOppCards = tricksRef.current.map(t => t.oppCard).filter(Boolean) as CardType[];
          const recovered = initialOppHandRef.current.filter(c => !playedOppCards.some(pc => pc.id === c.id));
          if (recovered.length > 0) {
            setOppHandCards(recovered);
            setOppCardsCount(recovered.length);
          }
        }
        runBotTurn();
      }
    }, 2500);

    return () => clearTimeout(watchdog);
  }, [turn, pendingCall, dealPhase, currentTrick, tricks]);

  // Watchdog 2: Auto-destrabe si la animación de reparto se congela en segundo plano por más de 5s
  useEffect(() => {
    if (dealPhase === 'idle') return;
    const safetyTimer = setTimeout(() => {
      if (dealPhaseRef.current !== 'idle') {
        console.warn('[Truco Watchdog] Animación de reparto estancada. Forzando idle...');
        setDealPhase('idle');
        setFlyingCards([]);
        if (playerHandRef.current.length === 0 && initialPlayerHandRef.current.length > 0) {
          setPlayerHand(initialPlayerHandRef.current);
        }
        if (oppHandCardsRef.current.length === 0 && initialOppHandRef.current.length > 0) {
          setOppHandCards(initialOppHandRef.current);
          setOppCardsCount(initialOppHandRef.current.length);
        }
        if (isMulti) {
          if (multiInitialHandsRef.current.length === defaultMultiSeats.length && multiHandsRef.current.every(h => h.length === 0)) {
            setMultiHands(multiInitialHandsRef.current.map(h => [...h]));
          }
          setCurrentTurnSeat(manoSeatRef.current);
          const mSeat = defaultMultiSeats[manoSeatRef.current];
          if (mSeat?.isBot && (!network || network.isHost)) {
            later(() => runMultiBotTurn(manoSeatRef.current, multiHandsRef.current, currentTrickRef.current, currentTrickPlaysRef.current), 600);
          }
          return;
        }
        setTurn(manoRef.current);
        if (config.mode === 'bot' && manoRef.current === 'opponent') {
          later(() => runBotTurn(), 600);
        }
      }
    }, 5000);
    return () => clearTimeout(safetyTimer);
  }, [dealPhase]);

  // Watchdog 3: Auto-destrabe si un bot queda frenado en 2v2 o 3v3 > 3.2s
  useEffect(() => {
    if (!isMulti || matchOverRef.current || roundEndedRef.current || dealPhase !== 'idle' || pendingCall !== null) return;
    if (currentTurnSeat < 0 || !defaultMultiSeats[currentTurnSeat]?.isBot) return;
    if (config.mode === 'online' && network && !network.isHost) return;

    const multiWatchdog = setTimeout(() => {
      if (
        currentTurnSeatRef.current === currentTurnSeat &&
        pendingCallRef.current === null &&
        dealPhaseRef.current === 'idle' &&
        !roundEndedRef.current &&
        !matchOverRef.current
      ) {
        runMultiBotTurn(
          currentTurnSeat,
          multiHandsRef.current,
          currentTrickRef.current,
          currentTrickPlaysRef.current
        );
      }
    }, 3200);
    return () => clearTimeout(multiWatchdog);
  }, [isMulti, currentTurnSeat, pendingCall, dealPhase, currentTrickPlays]);

  // Watchdog 4: Auto-reparación si un turno queda desincronizado en 1v1 (online/bot) o en -1 en multi
  useEffect(() => {
    if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current || dealPhase !== 'idle' || pendingCall !== null) return;

    if (!isMulti) {
      const slot = tricks[currentTrick];
      if (!slot) return;
      if (slot.oppCard !== null && slot.playerCard === null && turn !== 'player') {
        setTurn('player');
        return;
      }
      if (slot.playerCard !== null && slot.oppCard !== null && slot.winner === null) {
        const t = setTimeout(() => {
          if (!roundEndedRef.current && !matchOverRef.current && tricksRef.current[currentTrickRef.current]?.winner === null) {
            resolveTrick(tricksRef.current, currentTrickRef.current);
          }
        }, 650);
        return () => clearTimeout(t);
      }
      return;
    }

    if (currentTurnSeat === -1) {
      const t = setTimeout(() => {
        if (
          currentTurnSeatRef.current !== -1 ||
          dealPhaseRef.current !== 'idle' ||
          pendingCallRef.current !== null ||
          roundEndedRef.current ||
          roundResolvingRef.current ||
          matchOverRef.current
        ) return;
        const seatCount = defaultMultiSeats.length;
        const plays = currentTrickPlaysRef.current;
        if (plays.length >= seatCount) {
          resolveMultiTrick(plays, currentTrickRef.current, multiHandsRef.current);
          return;
        }
        const nextSeat =
          plays.length > 0
            ? (plays[plays.length - 1].seatIndex + 1) % seatCount
            : manoSeatRef.current;
        setCurrentTurnSeat(nextSeat);
        if (defaultMultiSeats[nextSeat]?.isBot && (!network || network.isHost)) {
          later(() => runMultiBotTurn(nextSeat, multiHandsRef.current, currentTrickRef.current, plays), 400);
        }
      }, 1800);
      return () => clearTimeout(t);
    }
  }, [isMulti, turn, currentTurnSeat, tricks, currentTrick, pendingCall, dealPhase, currentTrickPlays]);

  /** Destrabe de emergencia manual en pantalla */
  const handleEmergencyDestrabe = () => {
    soundButton();
    clearRoundTimers();
    setDealPhase('idle');
    setFlyingCards([]);
    setPendingCall(null);
    setEnvidoModal(null);
    setPlayerSpeech(null);
    setOppSpeech(null);
    setCenterBanner(null);
    roundEndedRef.current = false;
    roundResolvingRef.current = false;
    queuedMultiPlaysRef.current = [];

    if (isMulti) {
      const seatCount = defaultMultiSeats.length;
      const plays = currentTrickPlaysRef.current;
      if (plays.length >= seatCount) {
        showToast('⚡ Destrabado: resolviendo baza...');
        resolveMultiTrick(plays, currentTrickRef.current, multiHandsRef.current);
        return;
      }
      const nextSeat =
        plays.length === 0
          ? manoSeatRef.current
          : (plays[plays.length - 1].seatIndex + 1) % seatCount;
      setCurrentTurnSeat(nextSeat);
      const nextSeatInfo = defaultMultiSeats[nextSeat];
      if (nextSeatInfo?.isBot && (!network || network.isHost)) {
        showToast(`⚡ Destrabado: jugando turno de ${nextSeatInfo.name}...`);
        later(() => runMultiBotTurn(nextSeat, multiHandsRef.current, currentTrickRef.current, plays), 200);
      } else {
        showToast(`⚡ Destrabado: turno de ${nextSeatInfo?.name || 'Vos'}`);
      }
      return;
    }

    // Asegurar cartas si quedaron vacías
    if (playerHandRef.current.length === 0 && initialPlayerHandRef.current.length > 0) {
      setPlayerHand(initialPlayerHandRef.current);
    }
    if (oppHandCardsRef.current.length === 0 && initialOppHandRef.current.length > 0) {
      const playedOppCards = tricksRef.current.map(t => t.oppCard).filter(Boolean) as CardType[];
      const remainingOpp = initialOppHandRef.current.filter(c => !playedOppCards.some(pc => pc.id === c.id));
      setOppHandCards(remainingOpp.length > 0 ? remainingOpp : initialOppHandRef.current);
      setOppCardsCount(remainingOpp.length > 0 ? remainingOpp.length : 3);
    }

    const trickIdx = currentTrickRef.current;
    if (trickIdx > 2 || playerHandRef.current.length === 0) {
      showToast('⚡ Destrabado: repartiendo nueva mano...');
      startNewRound(otherPlayer(manoRef.current));
      return;
    }

    const curTrick = tricksRef.current[trickIdx];
    if (curTrick && curTrick.playerCard && curTrick.oppCard) {
      showToast('⚡ Destrabado: resolviendo baza...');
      resolveTrick(tricksRef.current, trickIdx);
    } else if (curTrick && curTrick.playerCard && !curTrick.oppCard) {
      showToast('⚡ Destrabado: esperando jugada del rival...');
      setTurn('opponent');
      later(() => runBotTurn(), 200);
    } else {
      showToast('⚡ Destrabado: es tu turno para tirar');
      setTurn('player');
    }
    persistActiveMatch();
  };

  const scheduleNextRound = (delay: number) => {
    if (isMulti) {
      if (config.mode === 'online' && network && !network.isHost) return;
      const next = (manoSeatRef.current + 1) % defaultMultiSeats.length;
      later(() => startNewRoundMulti(next), delay);
    } else {
      later(() => startNewRound(otherPlayer(manoRef.current)), delay);
    }
  };

  const clearRoundTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    if (playerSpeechTimerRef.current) clearTimeout(playerSpeechTimerRef.current);
    if (oppSpeechTimerRef.current) clearTimeout(oppSpeechTimerRef.current);
    Object.values(multiSpeechTimersRef.current).forEach(clearTimeout);
    multiSpeechTimersRef.current = {};
    if (centerBannerTimerRef.current) clearTimeout(centerBannerTimerRef.current);
  };

  const resetRoundState = () => {
    clearRoundTimers();
    setTricks(emptyTricks());
    setCurrentTrick(0);
    setRoundPlaysBySeat({});
    setPendingCall(null);
    setTrucoLevel('none');
    setTrucoCaller(null);
    setEnvidoPlayed(false);
    setEnvidoChain([]);
    setFirstCardPlayed(false);
    remoteEnvidoRef.current = null;
    pendingEnvidoRef.current = null;
    pendingTrucoRef.current = null;
    roundEndedRef.current = false;
    roundResolvingRef.current = false;
    envidoSettledRef.current = false;
    queuedMultiPlaysRef.current = [];
    if (envidoModalTimerRef.current) clearTimeout(envidoModalTimerRef.current);
    setEnvidoModal(null);
    setPlayerSpeech(null);
    setOppSpeech(null);
    setMultiSpeech({});
    setCenterBanner(null);
    setMobileEnvidoOpen(false);
    setMobileSenasOpen(false);
    setMobileMenuOpen(false);
  };

  // ─── Multi-Player (2v2 and 3v3) Game Engine ───────────────────
  const guestReceivedHandRef = useRef<CardType[]>([]);
  const guestReceivedRoundRef = useRef<number>(0);

  const startNewRoundMultiGuest = (nextManoSeat: number, myHand: CardType[]) => {
    if (matchOverRef.current) return;
    const seatCount = defaultMultiSeats.length;
    resetRoundState();
    initialPlayerHandRef.current = myHand;
    setInitialPlayerHand(myHand);

    setPlayerHand([]);
    setOppHandCards([]);
    setOppCardsCount(0);
    setMultiHands(Array.from({ length: seatCount }, () => []));
    setFlyingCards([]);
    setCurrentTrickPlays([]);
    setMultiTrickWinners([]);
    setManoSeat(nextManoSeat);
    setCurrentTurnSeat(-1);

    setDealPhase('shuffling');
    soundShuffle();

    later(() => {
      if (matchOverRef.current) return;
      setDealPhase('dealing');
      const stepInterval = seatCount === 6 ? 75 : 95;
      const totalDeals = seatCount * 3;

      for (let step = 0; step < totalDeals; step++) {
        const cardRound = Math.floor(step / seatCount);
        const seatOffset = step % seatCount;
        const targetSeat = (nextManoSeat + seatOffset) % seatCount;
        const stepDelay = step * stepInterval;

        later(() => {
          if (matchOverRef.current) return;
          const flightId = Date.now() + Math.random();
          setFlyingCards(prev => [...prev, { id: flightId, targetSeat }]);
          soundCardDeal();

          later(() => {
            if (matchOverRef.current) return;
            setFlyingCards(prev => prev.filter(fc => fc.id !== flightId));
            const dummyCard = { id: `card-back-${step}`, num: 1, suit: 'espada' as const, power: 0, envidoVal: 0, label: '' };
            const currentMulti = multiHandsRef.current.map(h => [...h]);
            if (currentMulti[targetSeat] && currentMulti[targetSeat].length <= cardRound) {
              currentMulti[targetSeat].push(dummyCard);
              setMultiHands(currentMulti);
            }
            if (targetSeat === mySeatIdx) {
              const effectiveHand = initialPlayerHandRef.current.length > 0 ? initialPlayerHandRef.current : myHand;
              const currentP = [...playerHandRef.current];
              if (currentP.length <= cardRound && effectiveHand[cardRound]) {
                currentP.push(effectiveHand[cardRound]);
                setPlayerHand(currentP);
              }
            }
          }, 260);
        }, stepDelay);
      }

      later(() => {
        if (matchOverRef.current) return;
        const effectiveHand = initialPlayerHandRef.current.length > 0 ? initialPlayerHandRef.current : myHand;
        const alreadyPlayedMyCard = currentTrickPlaysRef.current.some(p => p.seatIndex === mySeatIdx);
        if (!alreadyPlayedMyCard && effectiveHand.length > 0) {
          setPlayerHand(effectiveHand);
        }
        setFlyingCards([]);
        setDealPhase('idle');

        // Si el Host o bots ya jugaron durante nuestra animación de reparto, NO pisar el turno al Mano
        const livePlays = currentTrickPlaysRef.current;
        if (currentTrickRef.current === 0 && livePlays.length === 0) {
          setCurrentTurnSeat(nextManoSeat);
        } else if (currentTurnSeatRef.current === -1 && livePlays.length > 0 && livePlays.length < seatCount) {
          setCurrentTurnSeat((livePlays[livePlays.length - 1].seatIndex + 1) % seatCount);
        }

        const manoName = defaultMultiSeats[nextManoSeat]?.name || 'Vos';
        soundWinRound();
        showToast(`¡Mano repartida! Es Mano y empieza ${manoName}`);
      }, totalDeals * stepInterval + 340);
    }, 2200);
  };

  const startNewRoundMulti = (nextManoSeat: number) => {
    if (matchOverRef.current) return;
    if (config.mode === 'online' && network && !network.isHost) return;
    const seatCount = defaultMultiSeats.length;
    const hands = dealMultiHands(seatCount);
    resetRoundState();
    multiInitialHandsRef.current = hands.map(h => [...h]);
    initialPlayerHandRef.current = hands[mySeatIdx] || hands[0];
    initialOppHandRef.current = hands[1] ? [...hands[1]] : [];
    setInitialPlayerHand(hands[mySeatIdx] || hands[0]);
    setInitialOppHand(hands[1] ? [...hands[1]] : []);

    if (config.mode === 'online' && network && network.isHost) {
      roundNumRef.current += 1;
      for (let s = 0; s < seatCount; s++) {
        if (s === mySeatIdx) continue;
        const seatPeerId = config.seats?.[s]?.peerId || network.seats?.[s]?.peerId;
        network.sendMessage({
          type: 'DEAL_HAND_MULTI',
          targetSeat: s,
          targetPeerId: seatPeerId,
          hand: hands[s],
          manoSeat: nextManoSeat,
          roundNum: roundNumRef.current,
        });
      }
      network.sendMessage({
        type: 'START_ROUND_MULTI',
        manoSeat: nextManoSeat,
        roundNum: roundNumRef.current,
      });
    }

    // Durante el barajado y reparto las manos arrancan vacías
    setPlayerHand([]);
    setOppHandCards([]);
    setOppCardsCount(0);
    setMultiHands(Array.from({ length: seatCount }, () => []));
    setFlyingCards([]);
    setCurrentTrickPlays([]);
    setMultiTrickWinners([]);
    setManoSeat(nextManoSeat);
    setCurrentTurnSeat(-1); // Nadie juega mientras se reparte

    // Fase 1: El mazo se traslada al centro de la mesa y baraja durante 2.2s
    setDealPhase('shuffling');
    soundShuffle();

    // Fase 2: Reparto secuencial carta por carta a cada jugador según el orden de mano
    later(() => {
      if (matchOverRef.current) return;
      setDealPhase('dealing');
      const stepInterval = seatCount === 6 ? 75 : 95;
      const totalDeals = seatCount * 3;

      for (let step = 0; step < totalDeals; step++) {
        const cardRound = Math.floor(step / seatCount);
        const seatOffset = step % seatCount;
        const targetSeat = (nextManoSeat + seatOffset) % seatCount;
        const cardToDeal = hands[targetSeat]?.[cardRound];
        const stepDelay = step * stepInterval;

        later(() => {
          if (matchOverRef.current) return;
          const flightId = Date.now() + Math.random();
          setFlyingCards(prev => [...prev, { id: flightId, targetSeat }]);
          soundCardDeal();

          later(() => {
            if (matchOverRef.current) return;
            setFlyingCards(prev => prev.filter(fc => fc.id !== flightId));
            if (cardToDeal) {
              const currentMulti = multiHandsRef.current.map(h => [...h]);
              if (currentMulti[targetSeat] && currentMulti[targetSeat].length <= cardRound) {
                currentMulti[targetSeat].push(cardToDeal);
                setMultiHands(currentMulti);
              }
              if (targetSeat === mySeatIdx) {
                const currentP = [...playerHandRef.current];
                if (currentP.length <= cardRound && hands[mySeatIdx]?.[cardRound]) {
                  currentP.push(hands[mySeatIdx][cardRound]);
                  setPlayerHand(currentP);
                }
              }
            }
          }, 260);
        }, stepDelay);
      }

      // Fase 3: Tras finalizar el reparto secuencial, el mazo se acomoda en su lugar tradicional
      // (a la derecha del que mezcló / a la izquierda del que empieza) y arranca la mano
      later(() => {
        if (matchOverRef.current) return;
        const livePlays = currentTrickPlaysRef.current;
        const hasEarlyPlays = currentTrickRef.current > 0 || livePlays.length > 0;

        if (!hasEarlyPlays) {
          setPlayerHand(hands[mySeatIdx] || hands[0]);
          setOppHandCards(hands[1] ? [...hands[1]] : []);
          setOppCardsCount(3);
          setMultiHands(hands);
          setCurrentTurnSeat(nextManoSeat);
        } else {
          // Si un invitado humano que era Mano ya jugó durante el reparto, filtrar sus cartas ya jugadas y no pisar el turno
          const playedCardIds = new Set(livePlays.map(p => p.card.id));
          const syncedHands = hands.map(h => h.filter(c => !playedCardIds.has(c.id)));
          setMultiHands(syncedHands);
          if (!livePlays.some(p => p.seatIndex === mySeatIdx)) {
            setPlayerHand(syncedHands[mySeatIdx] || hands[0]);
          }
          if (currentTurnSeatRef.current === -1 && livePlays.length < seatCount) {
            setCurrentTurnSeat((livePlays[livePlays.length - 1].seatIndex + 1) % seatCount);
          }
        }
        setFlyingCards([]);
        setDealPhase('idle');

        const manoName = defaultMultiSeats[nextManoSeat]?.name || 'Vos';
        soundWinRound();
        showToast(`¡Mano repartida! Es Mano y empieza ${manoName}`);

        const activeTurn = currentTurnSeatRef.current;
        if (!hasEarlyPlays && defaultMultiSeats[nextManoSeat]?.isBot && (!network || network.isHost)) {
          later(() => runMultiBotTurn(nextManoSeat, hands, 0, []), 900);
        } else if (hasEarlyPlays && activeTurn >= 0 && defaultMultiSeats[activeTurn]?.isBot && (!network || network.isHost)) {
          later(() => runMultiBotTurn(activeTurn, multiHandsRef.current, currentTrickRef.current, currentTrickPlaysRef.current), 600);
        }
      }, totalDeals * stepInterval + 340);
    }, 2200);
  };

  const runMultiBotTurn = (
    seatIdx: number,
    curHands: CardType[][],
    trickIdx: number,
    existingPlays: { seatIndex: number; team: 0 | 1; card: CardType; playerName: string }[]
  ) => {
    if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) return;
    if (currentTrickRef.current !== trickIdx) return; // turno viejo
    if (currentTurnSeatRef.current !== seatIdx) return; // ya no le toca a este asiento
    if (pendingCallRef.current) return; // resumeBotIfNeeded lo reanuda al responder

    const livePlays = currentTrickPlaysRef.current.length > 0 ? currentTrickPlaysRef.current : existingPlays;
    if (livePlays.some(p => p.seatIndex === seatIdx)) return; // ya jugó en esta mano

    const currentHands = multiHandsRef.current.length === defaultMultiSeats.length ? multiHandsRef.current : curHands;
    const botHand = currentHands[seatIdx] || [];
    if (!botHand || botHand.length === 0) {
      const seatCount = defaultMultiSeats.length;
      const nextSeat = (seatIdx + 1) % seatCount;
      setCurrentTurnSeat(nextSeat);
      if (defaultMultiSeats[nextSeat]?.isBot && (!network || network.isHost)) {
        later(() => runMultiBotTurn(nextSeat, currentHands, trickIdx, livePlays), 900);
      }
      return;
    }

    const seatInfo = defaultMultiSeats[seatIdx];
    const isRivalBot = seatInfo.team !== myTeam;
    if (isRivalBot && (!network || network.isHost)) {
      const { p: scoreP, o: scoreO } = scoreRef.current;
      const botRoundView: RoundState = {
        playerHand: playerHandRef.current,
        opponentHand: botHand,
        tricks: [],
        currentTrick: trickIdx,
        mano: (defaultMultiSeats[manoSeatRef.current]?.team ?? 0) === myTeam ? 'player' : 'opponent',
        trucoLevel: trucoLevelRef.current,
        trucoCaller: trucoCallerRef.current,
        envidoPlayed: envidoPlayedRef.current,
        firstCardPlayed: firstCardPlayedRef.current,
      };
      const canBotCallEnvidoHere =
        !envidoPlayedRef.current &&
        trucoLevelRef.current === 'none' &&
        trickIdx === 0 &&
        botHand.length === 3 &&
        isPieSeat(seatIdx, manoSeatRef.current, defaultMultiSeats.length);

      if (canBotCallEnvidoHere && botShouldCallEnvido(botHand, botRoundView, scoreO, scoreP)) {
        soundCall();
        speakCanto('envido', { isBot: true, seatIndex: seatIdx });
        setEnvidoChain(['envido']);
        setPendingCall({ type: 'envido', caller: 'opponent' });
        const envTxt = botPhrase('envido');
        triggerSeatSpeech(seatIdx, envTxt, 'envido');
        appendChat(seatInfo.name, envTxt, false, 'canto');
        triggerCenterBanner('¡ENVIDO!', undefined, 'call-strip', 1350);
        if (config.mode === 'online' && network?.isHost) {
          network.sendMessage({ type: 'CALL_MULTI', seatIndex: seatIdx, team: seatInfo.team, call: 'envido' });
        }
        return;
      }

      if (canCallTruco(botRoundView, 'opponent') && botShouldCallTruco(botHand, botRoundView, scoreO, scoreP)) {
        const nextLevel = nextTrucoLevel(trucoLevelRef.current);
        if (nextLevel && nextLevel !== 'none') {
          soundTruco();
          speakCanto(nextLevel, { isBot: true, seatIndex: seatIdx });
          setPendingCall({ type: nextLevel, caller: 'opponent' });
          const nextPhrase = botPhrase(nextLevel as any);
          triggerSeatSpeech(seatIdx, nextPhrase, 'canto');
          appendChat(seatInfo.name, nextPhrase, false, 'canto');
          triggerCenterBanner(nextPhrase.toUpperCase(), undefined, 'call-strip', 1350);
          if (config.mode === 'online' && network?.isHost) {
            network.sendMessage({ type: 'CALL_MULTI', seatIndex: seatIdx, team: seatInfo.team, call: nextLevel });
          }
          return;
        }
      }
    }

    const cardIndex = chooseMultiBotCard(
      botHand,
      seatIdx,
      seatInfo.team,
      trickIdx,
      livePlays,
      multiWinnersRef.current
    );
    const card = botHand[cardIndex] || botHand[0];
    const newHand = botHand.filter((_, i) => i !== cardIndex);

    const updatedHands = [...currentHands];
    updatedHands[seatIdx] = newHand;
    setMultiHands(updatedHands);

    soundCardPlay();
    const play = {
      seatIndex: seatIdx,
      team: seatInfo.team,
      card,
      playerName: seatInfo.name,
    };
    const updatedPlays = [...livePlays, play];
    setCurrentTrickPlays(updatedPlays);
    appendRoundPlay(seatIdx, card);
    setFirstCardPlayed(true);

    if (config.mode === 'online' && network && network.isHost) {
      network.sendMessage({
        type: 'PLAY_CARD_MULTI',
        seatIndex: seatIdx,
        team: seatInfo.team,
        card,
        trickIndex: trickIdx,
      });
    }

    const seatCount = defaultMultiSeats.length;
    if (updatedPlays.length === seatCount) {
      setCurrentTurnSeat(-1); // Nadie juega mientras se contempla la mesa
      later(() => resolveMultiTrick(updatedPlays, trickIdx, updatedHands), 1200);
    } else {
      const nextSeat = (seatIdx + 1) % seatCount;
      setCurrentTurnSeat(nextSeat);
      if (defaultMultiSeats[nextSeat]?.isBot && (!network || network.isHost)) {
        later(() => runMultiBotTurn(nextSeat, updatedHands, trickIdx, updatedPlays), 900);
      }
    }
  };

  const resolveMultiTrick = (
    plays: { seatIndex: number; team: 0 | 1; card: CardType; playerName: string }[],
    trickIdx: number,
    curHands: CardType[][]
  ) => {
    if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) return;
    if (multiWinnersRef.current.length > trickIdx) return; // ya resuelta

    const result = evaluateTeamTrick(plays);
    const updatedWinners = [...multiWinnersRef.current, result.winnerTeam];
    setMultiTrickWinners(updatedWinners);

    if (result.winnerTeam === myTeam) {
      soundWinRound();
      showToast(`¡Ganamos la ${trickIdx + 1}ª mano con ${result.winningPlay?.card.label}!`);
    } else if (result.winnerTeam !== 'tie') {
      showToast(`Ellos ganaron la ${trickIdx + 1}ª mano con ${result.winningPlay?.card.label}`);
    } else {
      showToast(`¡Parda en la ${trickIdx + 1}ª mano!`);
    }

    const manoTeam = defaultMultiSeats[manoSeatRef.current]?.team ?? 0;
    const roundWinner = checkTeamRoundWinner(updatedWinners, manoTeam);

    if (roundWinner !== null) {
      roundResolvingRef.current = true;
      setCurrentTurnSeat(-1);
      later(() => finishMultiRound(roundWinner), 1200);
    } else {
      const nextTrickIdx = trickIdx + 1;
      setCurrentTrick(nextTrickIdx);
      setCurrentTrickPlays([]);

      // Regla de truco criollo: sale el que mató la baza anterior; si fue parda, sale la Mano
      const nextLeader = result.winningPlay && result.winnerTeam !== 'tie'
        ? result.winningPlay.seatIndex
        : manoSeatRef.current;
      setCurrentTurnSeat(nextLeader);

      // Drenar jugadas de la nueva baza que llegaron antes de terminar la pausa visual de la baza anterior
      const queuedForNext = queuedMultiPlaysRef.current.filter(q => q.trickIndex === nextTrickIdx);
      if (queuedForNext.length > 0) {
        queuedMultiPlaysRef.current = queuedMultiPlaysRef.current.filter(q => q.trickIndex !== nextTrickIdx);
        for (const qPlay of queuedForNext) {
          applyRemoteMultiPlay(qPlay);
        }
        return;
      }

      if (defaultMultiSeats[nextLeader]?.isBot && (!network || network.isHost)) {
        later(() => runMultiBotTurn(nextLeader, curHands, nextTrickIdx, []), 900);
      }
    }
  };

  const applyRemoteMultiPlay = (msg: { seatIndex: number; team: 0 | 1; card: CardType; trickIndex: number }) => {
    if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) return;
    if (msg.seatIndex === mySeatIdx) return;

    const seatCount = defaultMultiSeats.length;
    if (msg.trickIndex < currentTrickRef.current) return;

    // Si llegó una jugada de la baza siguiente mientras todavía estamos en la pausa de 1200ms de la baza actual,
    // resolver la baza actual inmediatamente para no descartar la carta ni trabar el turno.
    if (msg.trickIndex > currentTrickRef.current) {
      if (currentTrickPlaysRef.current.length >= seatCount) {
        resolveMultiTrick(currentTrickPlaysRef.current, currentTrickRef.current, multiHandsRef.current);
      }
      if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) return;
      if (msg.trickIndex > currentTrickRef.current) {
        const alreadyQueued = queuedMultiPlaysRef.current.some(
          q => q.seatIndex === msg.seatIndex && q.trickIndex === msg.trickIndex
        );
        if (!alreadyQueued) {
          queuedMultiPlaysRef.current.push(msg);
        }
        return;
      }
    }

    if (currentTrickPlaysRef.current.some(p => p.seatIndex === msg.seatIndex)) return;

    soundCardPlay();
    const play = {
      seatIndex: msg.seatIndex,
      team: msg.team,
      card: msg.card,
      playerName: defaultMultiSeats[msg.seatIndex]?.name || 'Jugador',
    };
    const updatedPlays = [...currentTrickPlaysRef.current, play];
    setCurrentTrickPlays(updatedPlays);
    appendRoundPlay(msg.seatIndex, msg.card);

    const updatedHands = multiHandsRef.current.map((h, i) => {
      if (i !== msg.seatIndex) return [...h];
      if (h.length === 0) return h;
      const filtered = h.filter(c => c.id !== msg.card.id);
      return filtered.length < h.length ? filtered : h.slice(1);
    });
    setMultiHands(updatedHands);

    if (updatedPlays.length === seatCount) {
      setCurrentTurnSeat(-1);
      later(() => resolveMultiTrick(updatedPlays, msg.trickIndex, updatedHands), 1200);
    } else {
      const nextSeat = (msg.seatIndex + 1) % seatCount;
      setCurrentTurnSeat(nextSeat);
      if (defaultMultiSeats[nextSeat]?.isBot && (!network || network.isHost)) {
        later(() => runMultiBotTurn(nextSeat, updatedHands, msg.trickIndex, updatedPlays), 900);
      }
    }
  };

  const finishMultiRound = (winnerTeam: 0 | 1) => {
    if (roundEndedRef.current || matchOverRef.current) return;
    roundEndedRef.current = true;
    roundResolvingRef.current = true;
    const pts = trucoWinPoints(trucoLevelRef.current);
    const winner: PlayerId = winnerTeam === myTeam ? 'player' : 'opponent';

    if (winner === 'player') {
      soundWinRound();
      triggerPlayerSpeech(`🏆 ¡Mano nuestra! (+${pts} pts)`, 'win', 3200);
      triggerCenterBanner(`🏆 ¡Nosotros ganamos la mano! (+${pts} pts)`, '', 'win', 3500);
      showToast(`¡Nosotros nos llevamos la mano! (+${pts} ${tantoWord(pts)})`);
    } else {
      soundLoseRound();
      triggerOppSpeech(`🏆 ¡Mano nuestra! (+${pts} pts)`, 'win', 3200);
      triggerCenterBanner(`🏆 ¡Ellos ganaron la mano! (+${pts} pts)`, '', 'win', 3500);
      showToast(`Ellos se llevan la mano (+${pts} ${tantoWord(pts)})`);
    }

    if (addScore(winner, pts)) return;
    scheduleNextRound(1800);
  };

  // ─── Start a new round (1v1: bot / local / online-anfitrión) ────
  const startNewRound = (nextMano: PlayerId) => {
    if (matchOverRef.current) return;
    // Online: SOLO el anfitrión reparte. El invitado espera el START_ROUND.
    if (config.mode === 'online' && network && !network.isHost) return;

    const { playerHand: pHand, opponentHand: oHand } = dealHands();
    resetRoundState();
    setMano(nextMano);

    initialPlayerHandRef.current = pHand;
    initialOppHandRef.current = oHand;
    setInitialPlayerHand(pHand);
    setInitialOppHand(oHand);

    setPlayerHand([]);
    setOppHandCards([]);
    setOppCardsCount(0);
    setFlyingCards([]);
    setTurn('none' as any);

    if (config.mode === 'online' && network && network.isHost) {
      roundNumRef.current += 1;
      network.sendMessage({
        type: 'START_ROUND',
        hand: oHand,
        oppHandCount: 3,
        mano: nextMano === 'player' ? 'opponent' : 'player', // perspectiva del invitado
        roundNum: roundNumRef.current,
        hostName: config.playerName,
      });
    }

    // Fase 1: Barajado de 2.2s en el centro
    setDealPhase('shuffling');
    soundShuffle();

    // Fase 2: Reparto secuencial carta por carta alternado entre Mano y Pie
    later(() => {
      if (matchOverRef.current) return;
      setDealPhase('dealing');
      const stepInterval = 130;
      const totalDeals = 6;

      for (let step = 0; step < totalDeals; step++) {
        const isPlayerTurn = nextMano === 'player' ? step % 2 === 0 : step % 2 === 1;
        const targetSeat = isPlayerTurn ? 0 : 1;
        const cardRound = Math.floor(step / 2);
        const stepDelay = step * stepInterval;

        later(() => {
          if (matchOverRef.current) return;
          const flightId = Date.now() + Math.random();
          setFlyingCards(prev => [...prev, { id: flightId, targetSeat }]);
          soundCardDeal();

          later(() => {
            if (matchOverRef.current) return;
            setFlyingCards(prev => prev.filter(fc => fc.id !== flightId));
            if (targetSeat === 0) {
              const currentP = [...playerHandRef.current];
              if (currentP.length <= cardRound && pHand[cardRound]) {
                currentP.push(pHand[cardRound]);
                setPlayerHand(currentP);
              }
            } else {
              setOppCardsCount(prev => prev + 1);
            }
          }, 250);
        }, stepDelay);
      }

      // Fase 3: Tras finalizar el reparto, acomodar el mazo y habilitar la mano
      later(() => {
        if (matchOverRef.current) return;
        setPlayerHand(pHand);
        setOppHandCards(oHand);
        setOppCardsCount(3);
        setFlyingCards([]);
        setDealPhase('idle');
        // Si en online 1v1 el invitado ya jugó durante el reparto, no pisar el turno
        if (tricksRef.current[0].oppCard === null && !firstCardPlayedRef.current) {
          setTurn(nextMano);
        }

        soundWinRound();
        showToast('¡Nueva mano repartida!');

        // Si el bot es mano, juega primero
        if (config.mode === 'bot' && nextMano === 'opponent') {
          later(() => runBotTurn(), 900);
        }
      }, totalDeals * stepInterval + 340);
    }, 2200);
  };

  /** Invitado: aplica una mano repartida por el anfitrión. */
  const applyGuestRound = (msg: { hand: CardType[]; oppHandCount?: number; mano?: PlayerId; roundNum?: number }) => {
    resetRoundState();
    setDealPhase('idle');
    setFlyingCards([]);
    setPlayerHand(msg.hand);
    setInitialPlayerHand(msg.hand);
    initialPlayerHandRef.current = msg.hand;
    setOppCardsCount(msg.oppHandCount || 3);
    const m: PlayerId = msg.mano || 'player';
    setMano(m);
    setTurn(m);
    lastRoundNumRef.current = msg.roundNum ?? lastRoundNumRef.current + 1;
  };

  // Initialize first round on mount
  useEffect(() => {
    if (isMulti) {
      if (config.mode === 'online' && network && !network.isHost) {
        if (
          initialRoundData &&
          initialRoundData.hand &&
          initialRoundData.hand.length > 0 &&
          (initialRoundData.roundNum ?? 1) > lastRoundNumRef.current
        ) {
          lastRoundNumRef.current = initialRoundData.roundNum ?? 1;
          guestReceivedHandRef.current = initialRoundData.hand;
          startNewRoundMultiGuest(initialRoundData.manoSeat ?? 0, initialRoundData.hand);
        }
        // Avisar al anfitrión que este invitado ya montó el tablero en multi
        network.sendMessage({ type: 'GUEST_READY' });
        return;
      }
      startNewRoundMulti(0);
      return;
    }
    if (config.mode === 'online' && network && !network.isHost) {
      if (
        initialRoundData &&
        initialRoundData.hand &&
        initialRoundData.hand.length > 0 &&
        (initialRoundData.roundNum ?? 1) > lastRoundNumRef.current
      ) {
        applyGuestRound(initialRoundData);
      }
      // Avisar al anfitrión que el invitado ya montó el tablero
      network.sendMessage({ type: 'GUEST_READY' });
      return;
    }

    // Si estamos en 1v1 y el usuario recargó la página en el celular, restaurar y destrabar la partida
    if (!isMulti && config.mode === 'bot') {
      try {
        const savedRaw = localStorage.getItem('truco_active_match_1v1');
        if (savedRaw) {
          const saved = JSON.parse(savedRaw);
          if (
            saved &&
            saved.playerHand &&
            saved.playerHand.length > 0 &&
            Date.now() - (saved.timestamp || 0) < 4 * 60 * 60 * 1000
          ) {
            setScorePlayer(saved.scorePlayer || 0);
            setScoreOpp(saved.scoreOpp || 0);
            setPlayerHand(saved.playerHand);
            initialPlayerHandRef.current = saved.initialPlayerHand || saved.playerHand;
            initialOppHandRef.current = saved.initialOppHand || saved.oppHandCards || [];
            setInitialPlayerHand(initialPlayerHandRef.current);
            setInitialOppHand(initialOppHandRef.current);

            // Recuperación segura de cartas del bot para evitar mano vacía
            const playedOppCards = ((saved.tricks || []) as PlayedSlot[]).map(t => t.oppCard).filter(Boolean) as CardType[];
            const safeOppHand = (saved.oppHandCards && saved.oppHandCards.length > 0)
              ? saved.oppHandCards
              : initialOppHandRef.current.filter((c: CardType) => !playedOppCards.some(pc => pc.id === c.id));
            setOppHandCards(safeOppHand);
            setOppCardsCount(safeOppHand.length);

            setTricks(saved.tricks || emptyTricks());
            setCurrentTrick(saved.currentTrick || 0);
            setMano(saved.mano || 'player');
            setTrucoLevel(saved.trucoLevel || 'none');
            setTrucoCaller(saved.trucoCaller || null);
            setEnvidoPlayed(saved.envidoPlayed || false);
            setDealPhase('idle');
            setPendingCall(null);
            roundEndedRef.current = false;

            const trickIdx = saved.currentTrick || 0;
            const curTrick = (saved.tricks && saved.tricks[trickIdx]) || { playerCard: null, oppCard: null };
            if (curTrick.playerCard && curTrick.oppCard) {
              setTurn('none' as any);
              later(() => resolveTrick(saved.tricks || emptyTricks(), trickIdx), 400);
            } else if (!curTrick.playerCard) {
              const restoredTurn: PlayerId = saved.turn || 'player';
              setTurn(restoredTurn);
              if (restoredTurn === 'opponent' && !curTrick.oppCard) {
                later(() => runBotTurn(), 500);
              }
            } else if (!curTrick.oppCard) {
              setTurn('opponent');
              later(() => runBotTurn(), 500);
            } else {
              setTurn('player');
            }

            soundWinRound();
            showToast('⚡ Partida reanudada y destrabada con éxito');
            return;
          }
        }
      } catch (e) {
        console.warn('Error al restaurar partida', e);
      }
    }

    startNewRound('player');
  }, []);

  // Cancelar todos los timers pendientes al salir del tablero
  useEffect(() => {
    return () => {
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
      [
        toastTimerRef,
        envidoModalTimerRef,
        playerSpeechTimerRef,
        oppSpeechTimerRef,
        centerBannerTimerRef,
        gestureTimerRef,
        oppGestureTimerRef,
        botChatTimerRef,
        chatScrollTimerRef,
        cutTimerRef,
        partnerSenaTimerRef,
      ].forEach(ref => {
        if (ref.current) clearTimeout(ref.current);
      });
      Object.values(multiSpeechTimersRef.current).forEach(clearTimeout);
      stopAllSounds();
    };
  }, []);

  // ─── Network Message Listener ──────────────────────────────────
  const handleNetMsg = (msg: NetworkMessage) => {
    switch (msg.type) {
      case 'START_ROUND': {
        if (network?.isHost) break;
        // Descarta duplicados (MQTT puede entregar un mensaje dos veces)
        if ((msg.roundNum ?? 0) <= lastRoundNumRef.current) break;
        if (matchOverRef.current) {
          resetMatch();
        }
        applyGuestRound(msg);
        soundWinRound();
        showToast('¡Nueva mano! Repartió ' + (msg.hostName || config.opponentName));
        break;
      }
      case 'ENVIDO_POINTS': {
        remoteEnvidoRef.current = msg.points;
        if (pendingEnvidoRef.current) {
          const callType = pendingEnvidoRef.current;
          pendingEnvidoRef.current = null;
          settleEnvido(callType, myEnvidoNow(), msg.points);
        }
        break;
      }
      case 'HOST_START_MATCH': {
        if (!network?.isHost) network?.sendMessage({ type: 'GUEST_READY' });
        break;
      }
      case 'PLAY_CARD': {
        if (matchOverRef.current) break;
        if (applyOpponentCard(msg.card, msg.trickIndex)) {
          soundCardPlay();
          setOppCardsCount(prev => Math.max(0, prev - 1));
        }
        break;
      }
      case 'CALL': {
        if (matchOverRef.current || roundEndedRef.current) break;
        const pend = pendingCallRef.current;
        if (pend && pend.caller === 'opponent' && pend.type === msg.call) break; // duplicado
        if (isEnvidoType(msg.call)) {
          if (envidoPlayedRef.current) break;
          const allowed = nextEnvidoOptions(envidoChainRef.current);
          if (!allowed.includes(msg.call as EnvidoType)) break;
          if (pend && isTrucoType(pend.type)) {
            pendingTrucoRef.current = { type: pend.type as 'truco' | 'retruco' | 'vale4', caller: pend.caller };
          }
          setEnvidoChain([...envidoChainRef.current, msg.call as EnvidoType]);
        }
        // Subir un canto de truco = aceptar implícitamente el anterior
        if (pend && pend.caller === 'player' && isTrucoType(pend.type) && isTrucoType(msg.call)) {
          setTrucoLevel(pend.type as TrucoLevel);
          setTrucoCaller('player');
        }
        soundTruco();
        speakCanto(msg.call, { isBot: true, seatIndex: 1 });
        setPendingCall({ type: msg.call, caller: 'opponent' });
        triggerOppSpeech(formatCallText(msg.call), isEnvidoType(msg.call) ? 'envido' : 'canto');
        break;
      }
      case 'RESPONSE': {
        const pend = pendingCallRef.current;
        // Solo vale si yo tengo un canto esperando esa respuesta (evita duplicados)
        if (!pend || pend.caller !== 'player' || pend.type !== msg.toCall) break;
        triggerOppSpeech(msg.resp === 'quiero' ? '¡QUIERO!' : '¡NO QUIERO!', isEnvidoType(msg.toCall) ? 'envido' : 'canto');
        handleCallResponse('opponent', msg.resp, msg.toCall, undefined, true);
        break;
      }
      case 'GO_MAZO': {
        if (roundEndedRef.current || matchOverRef.current) break;
        speakCanto('mazo', { isBot: true, seatIndex: 1 });
        triggerOppSpeech('¡Me voy al mazo!', 'canto');
        showToast(`${config.opponentName} se fue al mazo`);
        awardTrucoTo('player');
        break;
      }
      case 'SENA': {
        const gesture = msg.gesture || msg.sena?.match(/[\p{Emoji}\u200d]+/gu)?.[0] || '😉';
        setOppGesture(gesture);
        replaceTimer(oppGestureTimerRef, () => setOppGesture(null), 2500);
        break;
      }
      case 'CHAT': {
        triggerOppSpeech(msg.text, 'info', 2800, true);
        appendChat(msg.from || config.opponentName || 'Rival', msg.text, false, 'chat');
        break;
      }
      case 'DEAL_HAND_MULTI': {
        if (network?.isHost) break;
        const myId = network?.myPeerId;
        const isForMe = (msg.targetPeerId && myId)
          ? msg.targetPeerId === myId
          : msg.targetSeat === mySeatIdx;
        if (isForMe) {
          guestReceivedHandRef.current = msg.hand;
          guestReceivedRoundRef.current = msg.roundNum ?? 0;
          if (lastRoundNumRef.current === (msg.roundNum ?? 0) && initialPlayerHandRef.current.length === 0) {
            initialPlayerHandRef.current = msg.hand;
            setInitialPlayerHand(msg.hand);
            setPlayerHand(msg.hand);
          }
        }
        break;
      }
      case 'START_ROUND_MULTI': {
        if (network?.isHost) break;
        if ((msg.roundNum ?? 0) <= lastRoundNumRef.current) break;
        if (matchOverRef.current) {
          resetMatch();
        }
        lastRoundNumRef.current = msg.roundNum;
        const guestHand = guestReceivedRoundRef.current === msg.roundNum
          ? guestReceivedHandRef.current
          : [];
        startNewRoundMultiGuest(msg.manoSeat, guestHand);
        break;
      }
      case 'ENVIDO_SETTLE_MULTI': {
        if (network?.isHost) break;
        setEnvidoPlayed(true);
        setPendingCall(null);
        const myPts = myTeam === 0 ? msg.team0Pts : msg.team1Pts;
        const theirPts = myTeam === 0 ? msg.team1Pts : msg.team0Pts;
        settleEnvido(msg.callType, myPts, theirPts);
        if (pendingTrucoRef.current) {
          const savedTruco = pendingTrucoRef.current;
          pendingTrucoRef.current = null;
          later(() => {
            if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) return;
            setPendingCall({ type: savedTruco.type, caller: savedTruco.caller });
          }, 2500);
        }
        break;
      }
      case 'PLAY_CARD_MULTI': {
        applyRemoteMultiPlay(msg);
        break;
      }
      case 'CALL_MULTI': {
        if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) break;
        if (msg.seatIndex === mySeatIdx) break;
        const myTeamLocal = defaultMultiSeats[mySeatIdx]?.team ?? 0;
        const callSide: PlayerId = msg.team === myTeamLocal ? 'player' : 'opponent';
        const pend = pendingCallRef.current;
        if (pend && pend.caller === callSide && pend.type === msg.call) break;
        if (isEnvidoType(msg.call as any)) {
          if (envidoPlayedRef.current) break;
          const allowed = nextEnvidoOptions(envidoChainRef.current);
          if (!allowed.includes(msg.call as EnvidoType)) break;
          if (pend && isTrucoType(pend.type)) {
            pendingTrucoRef.current = {
              type: pend.type as 'truco' | 'retruco' | 'vale4',
              caller: pend.caller,
            };
          }
          setEnvidoChain([...envidoChainRef.current, msg.call as EnvidoType]);
        }
        if (pend && pend.caller !== callSide && isTrucoType(pend.type) && isTrucoType(msg.call as any)) {
          setTrucoLevel(pend.type as TrucoLevel);
          setTrucoCaller(pend.caller);
        }
        soundTruco();
        speakCanto(msg.call, { isBot: true, seatIndex: msg.seatIndex });
        const callText = formatCallText(msg.call as any);
        const bubbleType = isEnvidoType(msg.call as any) ? 'envido' : 'canto';
        triggerSeatSpeech(msg.seatIndex, callText, bubbleType);

        setPendingCall({
          type: msg.call as any,
          caller: callSide,
        });

        if (network?.isHost) {
          const targetSeats = defaultMultiSeats.filter(s => s.team !== msg.team);
          if (targetSeats.every(s => s.isBot)) {
            later(() => botRespondToCall(msg.call), 1000);
          }
        }
        break;
      }
      case 'RESPONSE_MULTI': {
        if (msg.seatIndex === mySeatIdx) break;
        const pend = pendingCallRef.current;
        if (!pend || pend.type !== msg.toCall) break;
        const respText = msg.resp === 'quiero' ? '¡QUIERO!' : '¡NO QUIERO!';
        triggerSeatSpeech(msg.seatIndex, respText, isEnvidoType(msg.toCall as any) ? 'envido' : 'canto');
        handleCallResponse(
          msg.team === myTeam ? 'player' : 'opponent',
          msg.resp,
          msg.toCall,
          respText,
          true
        );
        break;
      }
      case 'GO_MAZO_MULTI': {
        if (msg.seatIndex === mySeatIdx) break;
        speakCanto('mazo', { isBot: true, seatIndex: msg.seatIndex });
        triggerSeatSpeech(msg.seatIndex, '¡Al mazo!', 'canto');
        showToast(`${defaultMultiSeats[msg.seatIndex]?.name} se fue al mazo`);
        const winnerTeam = msg.team === 0 ? 1 : 0;
        finishMultiRound(winnerTeam as 0 | 1);
        break;
      }
      case 'SENA_MULTI': {
        if (msg.team === (defaultMultiSeats[mySeatIdx]?.team ?? 0) && msg.fromSeat !== mySeatIdx) {
          triggerSeatSpeech(msg.fromSeat, msg.sena || '😉', 'canto');
        }
        break;
      }
      case 'CHAT_MULTI': {
        triggerSeatSpeech(msg.fromSeat, msg.text, 'canto');
        appendChat(msg.fromName || `Jugador ${msg.fromSeat + 1}`, msg.text, false, 'chat');
        break;
      }
      case 'GUEST_READY': {
        if (network?.isHost) {
          if (isMulti) {
            if (multiInitialHandsRef.current.length === defaultMultiSeats.length) {
              for (let s = 0; s < defaultMultiSeats.length; s++) {
                if (s === mySeatIdx) continue;
                const seatPeerId = config.seats?.[s]?.peerId || network.seats?.[s]?.peerId;
                network.sendMessage({
                  type: 'DEAL_HAND_MULTI',
                  targetSeat: s,
                  targetPeerId: seatPeerId,
                  hand: multiInitialHandsRef.current[s],
                  manoSeat: manoSeatRef.current,
                  roundNum: roundNumRef.current,
                });
              }
              network.sendMessage({
                type: 'START_ROUND_MULTI',
                manoSeat: manoSeatRef.current,
                roundNum: roundNumRef.current,
              });
            } else {
              startNewRoundMulti(0);
            }
            break;
          }
          if (initialOppHandRef.current.length === 3) {
            // Reenvía la mano actual; el invitado ignora si ya la tiene (mismo roundNum)
            network.sendMessage({
              type: 'START_ROUND',
              hand: initialOppHandRef.current,
              oppHandCount: 3,
              mano: manoRef.current === 'player' ? 'opponent' : 'player',
              roundNum: roundNumRef.current,
              hostName: config.playerName,
            });
          } else {
            startNewRound('player');
          }
        }
        break;
      }
      case 'JOIN': {
        if (network?.isHost) {
          network.sendMessage({
            type: 'JOIN_ACK',
            hostName: config.playerName || 'Anfitrión',
            goal: config.goal,
            withFlor: config.withFlor,
          });
        }
        break;
      }
      case 'LEAVE_ROOM': {
        if (isMulti) {
          const seatSource = config.seats || network?.seats || [];
          const leftIdx = seatSource.findIndex(s => s?.peerId === msg.peerId);
          if (leftIdx !== -1 && defaultMultiSeats[leftIdx]) {
            const leftSeat = defaultMultiSeats[leftIdx];
            showToast(`${leftSeat.name} salió de la mesa (lo reemplaza un Bot)`);
            leftSeat.isBot = true;
            if (network?.isHost && currentTurnSeatRef.current === leftIdx && !matchOverRef.current && !roundEndedRef.current) {
              later(() => runMultiBotTurn(leftIdx, multiHandsRef.current, currentTrickRef.current, currentTrickPlaysRef.current), 700);
            }
          }
        } else {
          showToast(`${config.opponentName || 'El rival'} abandonó la partida.`);
        }
        break;
      }
      case 'REVANCHE': {
        if (network?.isHost && !matchOverRef.current) break;
        resetMatch();
        if (network?.isHost) {
          if (isMulti) startNewRoundMulti(0);
          else startNewRound('player');
        }
        break;
      }
      case 'ROOM_CLOSED': {
        if (!network?.isHost) {
          showToast(msg.reason || 'El anfitrión cerró la sala.');
          later(() => onExit(), 450);
        }
        break;
      }
      default:
        break;
    }
  };

  const handleNetMsgRef = useRef(handleNetMsg);
  handleNetMsgRef.current = handleNetMsg;

  useEffect(() => {
    if (config.mode !== 'online' || !network) return;
    network.setMessageCallback((msg) => handleNetMsgRef.current(msg));
  }, [config.mode, network]);

  // ─── Playing a card ─────────────────────────────────────────────
  const handlePlayCard = (index: number) => {
    if (matchOverRef.current || roundEndedRef.current) return;
    setMobileEnvidoOpen(false);
    setMobileSenasOpen(false);

    if (isMulti) {
      if (currentTurnSeatRef.current !== mySeatIdx || pendingCallRef.current !== null || currentTrickRef.current >= 3) return;
      if (currentTrickPlaysRef.current.some(p => p.seatIndex === mySeatIdx)) return;
      const card = playerHandRef.current[index];
      if (!card) return;
      soundCardPlay();
      const newHand = playerHandRef.current.filter((_, i) => i !== index);
      setPlayerHand(newHand);
      const updatedHands = [...multiHandsRef.current];
      updatedHands[mySeatIdx] = newHand;
      setMultiHands(updatedHands);
      setFirstCardPlayed(true);

      const trickIdx = currentTrickRef.current;
      const mySeat = defaultMultiSeats[mySeatIdx];
      const play = {
        seatIndex: mySeatIdx,
        team: mySeat.team,
        card,
        playerName: mySeat.name,
      };
      const updatedPlays = [...currentTrickPlaysRef.current, play];
      setCurrentTrickPlays(updatedPlays);
      appendRoundPlay(mySeatIdx, card);

      if (config.mode === 'online' && network) {
        network.sendMessage({
          type: 'PLAY_CARD_MULTI',
          seatIndex: mySeatIdx,
          team: mySeat.team,
          card,
          trickIndex: trickIdx,
        });
      }

      const seatCount = defaultMultiSeats.length;
      if (updatedPlays.length === seatCount) {
        setCurrentTurnSeat(-1); // Nadie juega mientras se contempla la mesa
        later(() => resolveMultiTrick(updatedPlays, trickIdx, updatedHands), 1200);
      } else {
        const nextSeat = (mySeatIdx + 1) % seatCount;
        setCurrentTurnSeat(nextSeat);
        if (defaultMultiSeats[nextSeat]?.isBot && (!network || network.isHost)) {
          later(() => runMultiBotTurn(nextSeat, updatedHands, trickIdx, updatedPlays), 900);
        }
      }
      return;
    }

    if (turnRef.current !== 'player' || pendingCallRef.current !== null || currentTrickRef.current >= 3) return;

    const trickIdx = currentTrickRef.current;
    const card = playerHandRef.current[index];
    if (!card) return;
    // Evita tirar dos cartas en la misma mano (doble toque)
    if (tricksRef.current[trickIdx].playerCard !== null) return;

    soundCardPlay();
    const newHand = playerHandRef.current.filter((_, i) => i !== index);
    setPlayerHand(newHand);
    setFirstCardPlayed(true);

    // Record on table
    const updated = [...tricksRef.current];
    updated[trickIdx] = { ...updated[trickIdx], playerCard: card };
    setTricks(updated);

    if (config.mode === 'online' && network) {
      network.sendMessage({ type: 'PLAY_CARD', card, trickIndex: trickIdx });
    }

    if (updated[trickIdx].oppCard !== null) {
      resolveTrick(updated, trickIdx);
    } else {
      setTurn('opponent');
      if (config.mode === 'bot') {
        later(() => runBotTurn(), 800);
      }
    }
  };

  /** Carta del rival (bot o red). Devuelve false si se ignoró. */
  const applyOpponentCard = (card: CardType, trickIdx: number): boolean => {
    if (trickIdx < 0 || trickIdx > 2 || matchOverRef.current || roundEndedRef.current) return false;
    // Si llegó una carta de la baza siguiente antes de que dispare el timer de 400ms de la baza actual,
    // resolver la baza actual al instante para no quedar con currentTrick desfasado.
    if (trickIdx > currentTrickRef.current) {
      const prevSlot = tricksRef.current[currentTrickRef.current];
      if (prevSlot && prevSlot.playerCard !== null && prevSlot.oppCard !== null && prevSlot.winner === null) {
        resolveTrick(tricksRef.current, currentTrickRef.current);
      }
      if (matchOverRef.current || roundEndedRef.current) return false;
    }
    const base = tricksRef.current;
    if (base[trickIdx].oppCard !== null) return false; // duplicado

    const updated = [...base];
    updated[trickIdx] = { ...updated[trickIdx], oppCard: card };
    setTricks(updated);
    setFirstCardPlayed(true);

    if (updated[trickIdx].playerCard !== null) {
      later(() => resolveTrick(tricksRef.current, trickIdx), 400);
    } else {
      setTurn('player');
    }
    return true;
  };

  // ─── Resolve Trick ──────────────────────────────────────────────
  const resolveTrick = (currentTricks: PlayedSlot[], trickIdx: number) => {
    if (matchOverRef.current || roundEndedRef.current) return;
    const slot = currentTricks[trickIdx];
    if (!slot || !slot.playerCard || !slot.oppCard || slot.winner !== null) return;

    const winner = compareTrickCards(slot.playerCard, slot.oppCard);
    const updated = [...currentTricks];
    updated[trickIdx] = { ...slot, winner };
    setTricks(updated);

    if (winner === 'player') {
      showToast(`¡Ganaste la ${trickIdx + 1}ª mano!`);
    } else if (winner === 'opponent') {
      showToast(`${config.opponentName} ganó la ${trickIdx + 1}ª mano`);
    } else {
      showToast(`¡Parda en la ${trickIdx + 1}ª mano!`);
    }

    // Check if round winner is decided
    const convertedTricks = updated.map(t => ({
      cards: [],
      winner: t.winner,
    }));
    const roundWinner = checkRoundWinner(convertedTricks, manoRef.current);

    if (roundWinner !== null) {
      roundResolvingRef.current = true;
      setTurn('none' as any);
      later(() => finishRound(roundWinner), 1000);
    } else {
      // Next trick
      const nextTrickIdx = trickIdx + 1;
      setCurrentTrick(nextTrickIdx);

      // Winner of previous trick leads next (en parda abre el mano)
      const nextLeader: PlayerId = winner === 'tie' ? manoRef.current : winner;
      const nextSlot = tricksRef.current[nextTrickIdx];

      // Si en online 1v1 el rival ya tiró su carta de la baza siguiente durante la pausa de 400ms,
      // NO pisar el turno de vuelta al rival (causaba que al jugador no le dejara tirar cartas).
      if (nextSlot && nextSlot.oppCard !== null && nextSlot.playerCard === null) {
        setTurn('player');
      } else if (nextSlot && nextSlot.playerCard !== null && nextSlot.oppCard === null) {
        setTurn('opponent');
        if (config.mode === 'bot') {
          later(() => runBotTurn(), 900);
        }
      } else if (nextSlot && nextSlot.playerCard !== null && nextSlot.oppCard !== null) {
        later(() => resolveTrick(tricksRef.current, nextTrickIdx), 400);
      } else {
        setTurn(nextLeader);
        if (nextLeader === 'opponent' && config.mode === 'bot') {
          later(() => runBotTurn(), 900);
        }
      }
    }
  };

  // ─── Finish Round ───────────────────────────────────────────────
  const finishRound = (roundWinner: PlayerId) => {
    if (roundEndedRef.current || matchOverRef.current) return;
    roundEndedRef.current = true;
    roundResolvingRef.current = true;
    const pts = trucoWinPoints(trucoLevelRef.current);
    const winLabel = roundWinner === 'player' ? (config.playerName || 'Vos') : (config.opponentName || 'Rival');

    if (roundWinner === 'player') {
      soundWinRound();
      triggerPlayerSpeech(`🏆 ¡Ganamos la mano! (+${pts} pts)`, 'win', 3200);
      triggerCenterBanner(`🏆 ¡Ganó ${winLabel} la mano! (+${pts} pts)`, '', 'win', 3500);
      showToast(`¡Ganaste la mano! (+${pts} ${tantoWord(pts)})`);
    } else {
      soundLoseRound();
      triggerOppSpeech(`🏆 ¡Mano para mí! (+${pts} pts)`, 'win', 3200);
      triggerCenterBanner(`🏆 ¡Ganó ${winLabel} la mano! (+${pts} pts)`, '', 'win', 3500);
      showToast(`${config.opponentName} se lleva la mano (+${pts} ${tantoWord(pts)})`);
    }

    if (addScore(roundWinner, pts)) return;
    scheduleNextRound(1800);
  };

  // ─── Award Truco points on Mazo or Rejection ─────────────────────
  // Al rechazar (o irse al mazo) se pagan los puntos del truco YA aceptado:
  // nada → 1, truco → 2, retruco → 3, vale cuatro → 4 (antes pagaba de menos).
  const awardTrucoTo = (winner: PlayerId, reason?: 'mazo' | 'no_quiero') => {
    if (roundEndedRef.current || matchOverRef.current || roundResolvingRef.current) return;
    roundEndedRef.current = true;
    roundResolvingRef.current = true;
    const pts = trucoWinPoints(trucoLevelRef.current);

    const winnerLabel = isMulti
      ? (winner === 'player' ? 'Nosotros' : 'Ellos')
      : (winner === 'player' ? (config.playerName || 'Vos') : (config.opponentName || 'Rival'));

    const stripTitle = reason === 'mazo'
      ? 'AL MAZO'
      : reason === 'no_quiero'
      ? 'NO QUIERO'
      : `🏆 ¡Ganó ${winnerLabel} la mano! (+${pts} pts)`;
    const stripSub = reason ? `Ganó ${winnerLabel} (+${pts} pts)` : '';
    const stripType = reason ? 'call-strip' : 'win';

    if (winner === 'player') {
      soundWinRound();
      triggerPlayerSpeech(`🏆 ¡Nos llevamos los puntos! (+${pts} pts)`, 'win', 3200);
      triggerCenterBanner(stripTitle, stripSub, stripType, reason ? 2200 : 3500);
      showToast(`¡${winnerLabel} ganaron los puntos de la mano! (+${pts} ${tantoWord(pts)})`);
    } else {
      soundLoseRound();
      triggerOppSpeech(`🏆 ¡Me llevo los puntos! (+${pts} pts)`, 'win', 3200);
      triggerCenterBanner(stripTitle, stripSub, stripType, reason ? 2200 : 3500);
      showToast(`${winnerLabel} sumó ${pts} ${tantoWord(pts)}`);
    }

    if (addScore(winner, pts)) return;
    scheduleNextRound(1500);
  };

  // ─── Bot Turn Logic ─────────────────────────────────────────────
  const runBotTurn = () => {
    if (config.mode !== 'bot' || matchOverRef.current || roundEndedRef.current) return;
    // Idempotente: si ya no es su turno, tiene un canto pendiente o ya jugó, no hace nada
    if (turnRef.current !== 'opponent' || pendingCallRef.current !== null) return;
    const trickIdx = currentTrickRef.current;
    if (trickIdx > 2) return;
    if (tricksRef.current[trickIdx].oppCard !== null) return;

    let botHand = oppHandCardsRef.current;
    if (!botHand || botHand.length === 0) {
      // Auto-recuperación si la mano del bot quedó vacía inesperadamente
      const playedOppCards = tricksRef.current.map(t => t.oppCard).filter(Boolean) as CardType[];
      const recovered = initialOppHandRef.current.filter(c => !playedOppCards.some(pc => pc.id === c.id));
      if (recovered.length > 0) {
        botHand = recovered;
        setOppHandCards(recovered);
        setOppCardsCount(recovered.length);
      } else {
        return;
      }
    }
    const curPlayerHand = playerHandRef.current;

    const roundView = (): RoundState => ({
      playerHand: curPlayerHand,
      opponentHand: botHand,
      tricks: [],
      currentTrick: trickIdx,
      mano: manoRef.current,
      trucoLevel: trucoLevelRef.current,
      trucoCaller: trucoCallerRef.current,
      envidoPlayed: envidoPlayedRef.current,
      firstCardPlayed: firstCardPlayedRef.current,
    });

    const { p: scoreP, o: scoreO } = scoreRef.current;

    try {
      // 1. Should bot call Envido?
      // En el Truco Argentino, si la Mano tiró carta sin cantar Envido, el rival (pie/bot) puede cantar Envido antes de tirar su carta
      if (!envidoPlayedRef.current && trucoLevelRef.current === 'none' && trickIdx === 0 && botHand.length === 3 &&
          botShouldCallEnvido(botHand, roundView(), scoreO, scoreP)) {
        soundCall();
        speakCanto('envido', { isBot: true, seatIndex: 1 });
        setEnvidoChain(['envido']);
        setPendingCall({ type: 'envido', caller: 'opponent' });
        triggerOppSpeech(botPhrase('envido'), 'envido');
        triggerCenterBanner('¡ENVIDO!', undefined, 'call-strip', 1350);
        return;
      }

      // 2. Should bot call Truco?
      if (canCallTruco(roundView(), 'opponent') && botShouldCallTruco(botHand, roundView(), scoreO, scoreP)) {
        const nextLevel = nextTrucoLevel(trucoLevelRef.current);
        if (nextLevel && nextLevel !== 'none') {
          soundTruco();
          speakCanto(nextLevel, { isBot: true, seatIndex: 1 });
          setPendingCall({ type: nextLevel, caller: 'opponent' });
          const nextPhrase = botPhrase(nextLevel as any);
          triggerOppSpeech(nextPhrase, 'canto');
          triggerCenterBanner(nextPhrase.toUpperCase(), undefined, 'call-strip', 1350);
          return;
        }
      }

      // 3. Play card
      const botTricks = tricksRef.current.map(t => ({
        cards: [
          ...(t.playerCard ? [{ player: 'player' as PlayerId, card: t.playerCard }] : []),
          ...(t.oppCard ? [{ player: 'opponent' as PlayerId, card: t.oppCard }] : []),
        ],
        winner: t.winner,
      }));
      let cardIdx = botChooseCard(botHand, { ...roundView(), tricks: botTricks });
      if (cardIdx === undefined || cardIdx < 0 || cardIdx >= botHand.length) {
        cardIdx = 0;
      }

      const botCard = botHand[cardIdx] || botHand[0];
      if (!botCard) return;
      const newOppHand = botHand.filter((_, i) => i !== cardIdx);
      setOppHandCards(newOppHand);
      setOppCardsCount(newOppHand.length);
      soundCardPlay();
      applyOpponentCard(botCard, trickIdx);
    } catch (err) {
      console.error('[Truco Error in runBotTurn]', err);
      if (botHand.length > 0) {
        const fallbackCard = botHand[0];
        const newOppHand = botHand.slice(1);
        setOppHandCards(newOppHand);
        setOppCardsCount(newOppHand.length);
        applyOpponentCard(fallbackCard, trickIdx);
      }
    }
  };

  /** Si el bot tiene que seguir jugando después de resolver un canto, lo reanuda. */
  const resumeBotIfNeeded = () => {
    if (isMulti) {
      const curSeat = currentTurnSeatRef.current;
      if (
        curSeat >= 0 &&
        defaultMultiSeats[curSeat]?.isBot &&
        (!network || network.isHost) &&
        !roundEndedRef.current &&
        !matchOverRef.current
      ) {
        later(() => runMultiBotTurn(curSeat, multiHandsRef.current, currentTrickRef.current, currentTrickPlaysRef.current), 900);
      }
      return;
    }
    if (config.mode === 'bot' && turnRef.current === 'opponent' && !roundEndedRef.current && !matchOverRef.current) {
      later(() => runBotTurn(), 900);
    }
  };

  // ─── Call Handlers (Envido, Truco, Mazo) ─────────────────────────
  const handlePlayerCall = (
    callType: 'envido' | 'real_envido' | 'falta_envido' | 'truco' | 'retruco' | 'vale4',
    who: PlayerId = 'player'
  ) => {
    if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) return;
    setMobileEnvidoOpen(false);
    setMobileMenuOpen(false);
    const other = otherPlayer(who);
    const pend = pendingCallRef.current;
    if (pend && pend.caller === who) return; // ya hay un canto mío esperando respuesta
    if (isEnvidoType(callType)) {
      if (envidoPlayedRef.current) return;
      if (
        who === 'player' &&
        isMulti &&
        envidoChainRef.current.length === 0 &&
        !isPieSeat(mySeatIdx, manoSeatRef.current, defaultMultiSeats.length)
      ) {
        return;
      }
      const allowed = nextEnvidoOptions(envidoChainRef.current);
      if (!allowed.includes(callType as EnvidoType)) return;
      setEnvidoChain([...envidoChainRef.current, callType as EnvidoType]);
    }

    // Si se canta Envido mientras hay un Truco pendiente del rival ("El envido está primero"), guardamos el Truco
    if (pend && isTrucoType(pend.type) && isEnvidoType(callType)) {
      pendingTrucoRef.current = { type: pend.type as 'truco' | 'retruco' | 'vale4', caller: pend.caller };
    }

    // Subir un truco pendiente del rival = aceptar implícitamente el anterior
    if (pend && pend.caller === other && isTrucoType(pend.type) && isTrucoType(callType)) {
      setTrucoLevel(pend.type as TrucoLevel);
      setTrucoCaller(other);
    }

    soundTruco();
    speakCanto(callType, { isBot: who === 'opponent', seatIndex: who === 'opponent' ? rivalSeatIdx : mySeatIdx });
    setPendingCall({ type: callType, caller: who });

    const callText = formatCallText(callType);
    const bubbleType = isEnvidoType(callType) ? 'envido' : 'canto';
    triggerCenterBanner(callText.replace(/[¡!]/g, '').toUpperCase(), undefined, 'call-strip', 1350);

    if (who === 'player') {
      triggerPlayerSpeech(callText, bubbleType);
      if (isMulti) triggerSeatSpeech(mySeatIdx, callText, bubbleType);
      if (config.mode === 'online' && network) {
        if (isMulti) {
          network.sendMessage({
            type: 'CALL_MULTI',
            seatIndex: mySeatIdx,
            team: myTeam,
            call: callType,
          });
          if (network.isHost) {
            const oppSeats = defaultMultiSeats.filter(s => s.team === oppTeam);
            if (oppSeats.every(s => s.isBot)) {
              later(() => botRespondToCall(callType), 1000);
            }
          }
        } else {
          network.sendMessage({ type: 'CALL', call: callType });
        }
      } else if (config.mode === 'bot' || isMulti) {
        later(() => botRespondToCall(callType), 1000);
      }
    }
  };

  const botRespondToCall = (callType: string) => {
    if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) return;
    const pend = pendingCallRef.current;
    if (!pend || pend.caller !== 'player' || pend.type !== callType) return; // ya no corresponde

    const { p: scoreP, o: scoreO } = scoreRef.current;

    const getMultiTeamBestEnvidoHand = (team: 0 | 1): CardType[] => {
      const hands = multiInitialHandsRef.current.filter((_, idx) => defaultMultiSeats[idx]?.team === team && _.length > 0);
      if (hands.length === 0) return [];
      return hands.reduce((best, h) => (calculateEnvido(h) > calculateEnvido(best) ? h : best), hands[0]);
    };
    const getMultiTeamBestHand = (team: 0 | 1): CardType[] => {
      const hands = multiHandsRef.current.filter((_, idx) => defaultMultiSeats[idx]?.team === team && _.length > 0);
      if (hands.length === 0) return [];
      const maxPower = (h: CardType[]) => Math.max(...h.map(c => c.power));
      return hands.reduce((best, h) => (maxPower(h) > maxPower(best) ? h : best), hands[0]);
    };

    if (isEnvidoType(callType)) {
      const botEnvidoHand = isMulti
        ? getMultiTeamBestEnvidoHand(oppTeam)
        : (initialOppHandRef.current.length === 3 ? initialOppHandRef.current : oppHandCardsRef.current);
      const chain = envidoChainRef.current.length > 0 ? envidoChainRef.current : [callType as EnvidoType];
      const resp = botRespondEnvido(botEnvidoHand, chain, scoreO, scoreP, config.goal);
      if (resp === 'envido' || resp === 'real_envido' || resp === 'falta_envido') {
        if (nextEnvidoOptions(chain).includes(resp)) {
          const updatedChain = [...chain, resp];
          setEnvidoChain(updatedChain);
          speakCanto(resp, { isBot: true, seatIndex: rivalSeatIdx });
          const raiseTxt = formatCallText(resp);
          triggerOppSpeech(raiseTxt, 'envido');
          if (isMulti) triggerSeatSpeech(rivalSeatIdx, raiseTxt, 'envido');
          triggerCenterBanner(raiseTxt.replace(/[¡!]/g, '').toUpperCase(), undefined, 'call-strip', 1350);
          setPendingCall({ type: resp, caller: 'opponent' });
          if (isMulti && config.mode === 'online' && network?.isHost) {
            network.sendMessage({ type: 'CALL_MULTI', seatIndex: rivalSeatIdx, team: oppTeam, call: resp });
          }
          return;
        }
      }
      const finalResp: 'quiero' | 'no_quiero' = resp === 'no_quiero' ? 'no_quiero' : 'quiero';
      const respTxt = botPhrase(finalResp);
      handleCallResponse('opponent', finalResp, callType, respTxt);
    } else {
      const botTrucoHand = isMulti ? getMultiTeamBestHand(oppTeam) : oppHandCardsRef.current;
      const resp = botRespondTruco(botTrucoHand, callType as TrucoLevel, {
        playerHand: playerHandRef.current,
        opponentHand: botTrucoHand,
        tricks: [],
        currentTrick: currentTrickRef.current,
        mano: (isMulti ? (defaultMultiSeats[manoSeatRef.current]?.team ?? 0) === myTeam : manoRef.current === 'player') ? 'player' : 'opponent',
        trucoLevel: trucoLevelRef.current,
        trucoCaller: trucoCallerRef.current,
        envidoPlayed: envidoPlayedRef.current,
        firstCardPlayed: firstCardPlayedRef.current,
      }, scoreO, scoreP);

      const respTxt = botPhrase(resp);
      if (resp === 'retruco' || resp === 'vale4') {
        // Subir = aceptar el canto del jugador
        speakCanto(resp, { isBot: true, seatIndex: rivalSeatIdx });
        triggerOppSpeech(respTxt, 'canto');
        if (isMulti) triggerSeatSpeech(rivalSeatIdx, respTxt, 'canto');
        setTrucoLevel(callType as TrucoLevel);
        setTrucoCaller('player');
        triggerCenterBanner(respTxt.replace(/[¡!]/g, '').toUpperCase(), undefined, 'call-strip', 1350);
        setPendingCall({ type: resp, caller: 'opponent' });
        if (isMulti && config.mode === 'online' && network?.isHost) {
          network.sendMessage({ type: 'CALL_MULTI', seatIndex: rivalSeatIdx, team: oppTeam, call: resp });
        }
      } else {
        handleCallResponse('opponent', resp, callType, respTxt);
      }
    }
  };

  // ─── Envido ─────────────────────────────────────────────────────
  const myEnvidoNow = () =>
    calculateEnvido(
      initialPlayerHandRef.current.length === 3 ? initialPlayerHandRef.current : playerHandRef.current
    );

  /** Reparte los tantos del envido cuando ya se conocen los puntos de ambos. */
  const settleEnvido = (callType: string, pEnvido: number, oEnvido: number) => {
    if (envidoSettledRef.current) return false;
    envidoSettledRef.current = true;
    remoteEnvidoRef.current = null;
    pendingEnvidoRef.current = null;

    // Determinar Mano: en multi depende del equipo del asiento Mano; en 1v1 de manoRef
    const isPlayerTeamMano = isMulti
      ? (defaultMultiSeats[manoSeatRef.current]?.team ?? 0) === myTeam
      : manoRef.current === 'player';

    // Regla Oficial: gana el que tenga más tantos; en caso de empate gana la Mano
    const playerWins = pEnvido > oEnvido || (pEnvido === oEnvido && isPlayerTeamMano);

    const activeChain: EnvidoType[] = envidoChainRef.current.length > 0
      ? envidoChainRef.current
      : [callType as EnvidoType];
    const { p, o } = scoreRef.current;
    const winnerScore = playerWins ? p : o;
    const loserScore = playerWins ? o : p;
    const pts = envidoChainQuieroPoints(activeChain, winnerScore, loserScore, config.goal);
    const chainLabel = formatEnvidoChain(activeChain);

    // Los tantos se suman inmediatamente
    const ended = addScore(playerWins ? 'player' : 'opponent', pts);

    const pLabel = isMulti ? 'Nosotros' : (config.playerName || 'Vos');
    const oLabel = isMulti ? 'Ellos' : (config.opponentName || 'Rival');

    const reason = pEnvido === oEnvido
      ? `Empate en ${pEnvido} tantos. Gana ${playerWins ? pLabel : oLabel} por ser Mano.`
      : `${Math.max(pEnvido, oEnvido)} tantos supera a ${Math.min(pEnvido, oEnvido)} tantos.`;

    // Modal visual interactivo que muestra los tantos de ambos lados
    if (envidoModalTimerRef.current) clearTimeout(envidoModalTimerRef.current);
    setEnvidoModal({
      pEnvido,
      oEnvido,
      winnerTeam: playerWins ? 'player' : 'opponent',
      pts,
      callType: chainLabel,
      reason,
      isMano: isPlayerTeamMano,
    });
    envidoModalTimerRef.current = setTimeout(() => {
      setEnvidoModal(null);
    }, 4500);

    // Diálogo secuencial criollo en globos de texto:
    // 1. La Mano canta sus tantos primero
    // 2. El Pie responde ("¡X son mejores!" o "¡Son buenas!")
    // 3. Festejo del ganador con globo dorado y banner central de mesa
    if (isPlayerTeamMano) {
      speakCanto(`¡Tengo ${pEnvido}!`, { isBot: false, seatIndex: mySeatIdx, rawText: true });
      triggerPlayerSpeech(`¡Tengo ${pEnvido}!`, 'envido', 2200);
      if (isMulti) triggerSeatSpeech(manoSeatRef.current, `¡Tengo ${pEnvido}!`, 'envido', 2200);

      later(() => {
        if (oEnvido > pEnvido) {
          speakCanto(`¡${oEnvido} son mejores!`, { isBot: true, seatIndex: rivalSeatIdx, rawText: true });
          triggerOppSpeech(`¡${oEnvido} son mejores!`, 'envido', 2200);
          if (isMulti) triggerSeatSpeech(rivalSeatIdx, `¡${oEnvido} son mejores!`, 'envido', 2200);
        } else {
          speakCanto('son_buenas', { isBot: true, seatIndex: rivalSeatIdx });
          triggerOppSpeech('¡Son buenas!', 'canto', 2200);
          if (isMulti) triggerSeatSpeech(rivalSeatIdx, '¡Son buenas!', 'canto', 2200);
        }
      }, 1200);
    } else {
      speakCanto(`¡Tengo ${oEnvido}!`, { isBot: true, seatIndex: rivalSeatIdx, rawText: true });
      triggerOppSpeech(`¡Tengo ${oEnvido}!`, 'envido', 2200);
      if (isMulti) triggerSeatSpeech(manoSeatRef.current, `¡Tengo ${oEnvido}!`, 'envido', 2200);

      later(() => {
        if (pEnvido > oEnvido) {
          speakCanto(`¡${pEnvido} son mejores!`, { isBot: false, seatIndex: mySeatIdx, rawText: true });
          triggerPlayerSpeech(`¡${pEnvido} son mejores!`, 'envido', 2200);
          if (isMulti) triggerSeatSpeech(mySeatIdx, `¡${pEnvido} son mejores!`, 'envido', 2200);
        } else {
          speakCanto('son_buenas', { isBot: false, seatIndex: mySeatIdx });
          triggerPlayerSpeech('¡Son buenas!', 'canto', 2200);
          if (isMulti) triggerSeatSpeech(mySeatIdx, '¡Son buenas!', 'canto', 2200);
        }
      }, 1200);
    }

    later(() => {
      if (playerWins) {
        soundWinRound();
        triggerPlayerSpeech(`🏆 ¡Ganamos con ${pEnvido}!`, 'win', 3500);
        triggerCenterBanner(
          `🏆 ¡Ganó ${pLabel} el Envido! (+${pts} pts)`,
          `${pEnvido} tantos ${pEnvido === oEnvido ? '(por Mano)' : `vs ${oEnvido}`}`,
          'win',
          3500
        );
        showToast(`¡Envido: ${pLabel} ${pEnvido} vs ${oLabel} ${oEnvido}! Ganó ${pLabel} (+${pts} ${tantoWord(pts)})`);
      } else {
        soundLoseRound();
        triggerOppSpeech(`🏆 ¡Ganamos con ${oEnvido}!`, 'win', 3500);
        triggerCenterBanner(
          `🏆 ¡Ganó ${oLabel} el Envido! (+${pts} pts)`,
          `${oEnvido} tantos ${pEnvido === oEnvido ? '(por Mano)' : `vs ${pEnvido}`}`,
          'win',
          3500
        );
        showToast(`Envido: ${pLabel} ${pEnvido} vs ${oLabel} ${oEnvido} — Ganó ${oLabel} (+${pts} ${tantoWord(pts)})`);
      }
    }, 2400);

    return ended;
  };

  const resolveEnvidoQuiero = (callType: string) => {
    if (isMulti) {
      if (config.mode === 'online' && network && !network.isHost) {
        // El anfitrión conoce las manos reales de todos los asientos y transmite el resultado exacto
        return;
      }
      const t0Hands = multiInitialHandsRef.current.filter((_, idx) => defaultMultiSeats[idx]?.team === 0 && _.length > 0);
      const t1Hands = multiInitialHandsRef.current.filter((_, idx) => defaultMultiSeats[idx]?.team === 1 && _.length > 0);
      const team0Pts = t0Hands.length > 0 ? Math.max(...t0Hands.map(calculateEnvido)) : myEnvidoNow();
      const team1Pts = t1Hands.length > 0
        ? Math.max(...t1Hands.map(calculateEnvido))
        : (initialOppHandRef.current.length > 0 ? calculateEnvido(initialOppHandRef.current) : 20);

      if (config.mode === 'online' && network && network.isHost) {
        network.sendMessage({
          type: 'ENVIDO_SETTLE_MULTI',
          team0Pts,
          team1Pts,
          callType,
        });
      }

      const myTeamPts = myTeam === 0 ? team0Pts : team1Pts;
      const oppTeamPts = myTeam === 0 ? team1Pts : team0Pts;
      settleEnvido(callType, myTeamPts, oppTeamPts);
      return;
    }
    const myPts = myEnvidoNow();
    if (config.mode === 'online' && network) {
      // Cada lado manda sus puntos y espera los del otro
      network.sendMessage({ type: 'ENVIDO_POINTS', points: myPts });
      if (remoteEnvidoRef.current === null) {
        pendingEnvidoRef.current = callType;
        return;
      }
      settleEnvido(callType, myPts, remoteEnvidoRef.current);
      return;
    }
    const oppHand = initialOppHandRef.current.length === 3
      ? initialOppHandRef.current
      : (oppHandCardsRef.current.length > 0 ? oppHandCardsRef.current : []);
    const oppPts = calculateEnvido(oppHand);
    settleEnvido(callType, myPts, oppPts);
  };

  // ─── Resolve Call Response (Quiero / No Quiero) ───────────────────
  const handleCallResponse = (
    responder: PlayerId,
    resp: 'quiero' | 'no_quiero',
    callType: string,
    customSpeech?: string,
    fromRemote: boolean = false
  ) => {
    if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) return;
    if (!pendingCallRef.current || pendingCallRef.current.type !== callType) return;
    const caller: PlayerId = otherPlayer(responder);
    const respText = customSpeech || (resp === 'quiero' ? '¡QUIERO!' : '¡NO QUIERO!');
    const respType = isEnvidoType(callType) ? 'envido' : 'canto';

    if (responder === 'player') {
      speakCanto(resp, { isBot: false, seatIndex: mySeatIdx });
      triggerPlayerSpeech(respText, respType);
      if (isMulti) triggerSeatSpeech(mySeatIdx, respText, respType);
    } else {
      speakCanto(resp, { isBot: true, seatIndex: rivalSeatIdx });
      triggerOppSpeech(respText, respType);
      if (isMulti) triggerSeatSpeech(rivalSeatIdx, respText, respType);
    }

    if (config.mode === 'online' && network && !fromRemote) {
      if (responder === 'player') {
        if (isMulti) {
          network.sendMessage({
            type: 'RESPONSE_MULTI',
            seatIndex: mySeatIdx,
            team: myTeam,
            resp,
            toCall: callType,
          });
        } else {
          network.sendMessage({ type: 'RESPONSE', resp, toCall: callType });
        }
      } else if (network.isHost && isMulti) {
        network.sendMessage({
          type: 'RESPONSE_MULTI',
          seatIndex: rivalSeatIdx,
          team: oppTeam,
          resp,
          toCall: callType,
        });
      }
    }

    setPendingCall(null);

    const pLabel = isMulti ? 'Nosotros' : (config.playerName || 'Vos');
    const oLabel = isMulti ? 'Ellos' : (config.opponentName || 'Rival');

    // 1. Envido Resolution
    if (isEnvidoType(callType)) {
      setEnvidoPlayed(true);
      if (resp === 'no_quiero') {
        if (envidoSettledRef.current) return;
        envidoSettledRef.current = true;
        const activeChain: EnvidoType[] = envidoChainRef.current.length > 0
          ? envidoChainRef.current
          : [callType as EnvidoType];
        const pts = envidoChainNoQuieroPoints(activeChain);
        const winLabel = caller === 'player' ? pLabel : oLabel;
        if (caller === 'player') {
          soundWinRound();
          triggerPlayerSpeech(`🏆 ¡No quiso! (+${pts} ${pts === 1 ? 'punto' : 'puntos'})`, 'win', 3200);
          triggerCenterBanner(`🏆 ¡Ganó ${winLabel} el Envido! (+${pts} pts)`, 'El rival no quiso', 'win', 3200);
          showToast(`¡${winLabel} ganaron el Envido! (+${pts} ${tantoWord(pts)})`);
        } else {
          soundLoseRound();
          triggerOppSpeech(`🏆 ¡No quiso! (+${pts} ${pts === 1 ? 'punto' : 'puntos'})`, 'win', 3200);
          triggerCenterBanner(`🏆 ¡Ganó ${winLabel} el Envido! (+${pts} pts)`, 'No querido', 'win', 3200);
          showToast(`${winLabel} sumó ${pts} ${tantoWord(pts)} de Envido`);
        }
        if (addScore(caller, pts)) return;
      } else {
        resolveEnvidoQuiero(callType);
        if (matchOverRef.current) return;
      }

      // Si había un Truco suspendido por el Envido ("El envido está primero"):
      if (pendingTrucoRef.current) {
        const savedTruco = pendingTrucoRef.current;
        pendingTrucoRef.current = null;
        later(() => {
          if (matchOverRef.current || roundEndedRef.current) return;
          setPendingCall({ type: savedTruco.type, caller: savedTruco.caller });
          showToast(`¡Envido terminado! Se debe responder el ${savedTruco.type.toUpperCase()}`);
          const shouldBotAnswerSavedTruco =
            savedTruco.caller === 'player' &&
            (config.mode === 'bot' ||
              (config.mode === 'online' &&
                network?.isHost &&
                isMulti &&
                defaultMultiSeats.filter(s => s.team !== myTeam).every(s => s.isBot)));
          if (shouldBotAnswerSavedTruco) {
            later(() => botRespondToCall(savedTruco.type), 1000);
          }
        }, 2500);
        return;
      }
    }

    // 2. Truco Resolution
    if (isTrucoType(callType)) {
      if (resp === 'no_quiero') {
        awardTrucoTo(caller, 'no_quiero');
        return;
      }
      setTrucoLevel(callType as TrucoLevel);
      setTrucoCaller(caller);
      triggerCenterBanner('QUIERO', undefined, 'call-strip', 1350);
      showToast(`¡${callType.toUpperCase()} aceptado!`);
    } else if (isEnvidoType(callType) && resp === 'quiero') {
      triggerCenterBanner('QUIERO', undefined, 'call-strip', 1350);
    }

    // 3. Seguir jugando: el bot retoma su turno
    resumeBotIfNeeded();
  };

  const handleMazo = (who: PlayerId = 'player') => {
    if (matchOverRef.current || roundEndedRef.current || roundResolvingRef.current) return;
    if (who === 'player' && pendingCallRef.current !== null) return;
    setMobileEnvidoOpen(false);
    setMobileMenuOpen(false);
    setMobileSenasOpen(false);
    soundButton();
    speakCanto('mazo', { isBot: who === 'opponent', seatIndex: who === 'opponent' ? rivalSeatIdx : mySeatIdx });
    if (who === 'player') {
      triggerPlayerSpeech('¡Me voy al mazo!', 'canto');
      if (isMulti) triggerSeatSpeech(mySeatIdx, '¡Me voy al mazo!', 'canto');
      showToast('Te fuiste al mazo');
      if (config.mode === 'online' && network) {
        if (isMulti) {
          network.sendMessage({
            type: 'GO_MAZO_MULTI',
            seatIndex: mySeatIdx,
            team: myTeam,
          });
        } else {
          network.sendMessage({ type: 'GO_MAZO' });
        }
      }
    } else {
      triggerOppSpeech('¡Me voy al mazo!', 'canto');
      if (isMulti) triggerSeatSpeech(rivalSeatIdx, '¡Me voy al mazo!', 'canto');
      showToast(`${config.opponentName} se fue al mazo`);
    }
    const mazoWinner: PlayerId = who === 'player' ? 'opponent' : 'player';
    awardTrucoTo(mazoWinner, 'mazo');
  };

  const handleSendSena = (gesture: string) => {
    setMobileSenasOpen(false);
    soundButton();
    setPlayerGesture(gesture);
    replaceTimer(gestureTimerRef, () => setPlayerGesture(null), 2500);

    if (config.mode === 'online' && network) {
      if (isMulti) {
        network.sendMessage({
          type: 'SENA_MULTI',
          fromSeat: mySeatIdx,
          team: myTeam,
          sena: gesture,
          gesture,
        });
      } else {
        network.sendMessage({ type: 'SENA', sena: gesture, gesture });
      }
      return;
    }

    if (isMulti) {
      const partnerSeat = defaultMultiSeats.findIndex((s, idx) => s.team === myTeam && idx !== mySeatIdx);
      if (partnerSeat >= 0) {
        replaceTimer(partnerSenaTimerRef, () => {
          triggerSeatSpeech(partnerSeat, `${gesture} 👍`, 'canto', 2000);
        }, 700);
      }
      return;
    }
  };

  const handleCycleHandOrder = () => {
    if (playerHand.length < 2) return;
    soundButton();
    setPlayerHand([...playerHand.slice(1), playerHand[0]]);
  };

  const renderSeatStation = (
    seatIdx: number,
    orientation: 'top' | 'left' | 'right' | 'top-left' | 'top-right' = 'top'
  ) => {
    const seat = defaultMultiSeats[seatIdx];
    if (!seat) return null;
    const isTurn = currentTurnSeat === seatIdx;
    const isMano = manoSeat === seatIdx;
    const cardsCount = multiHands[seatIdx]?.length ?? 3;
    const isMySide = seat.team === myTeam;
    const sideClass = isMySide ? 'side-my-team' : 'side-opp-team';

    return (
      <div
        key={seatIdx}
        className={`seat-station seat-${orientation} team-${seat.team} ${sideClass} ${isTurn ? 'current-turn' : ''}`}
        aria-label={`${seat.name} ${isTurn ? '(Turno actual)' : ''} ${isMano ? '(Mano)' : ''}`}
      >
        {multiSpeech[seatIdx] && (
          <div className={`speech-bubble seat-bubble active ${multiSpeech[seatIdx].type || ''}`}>
            {multiSpeech[seatIdx].text}
          </div>
        )}

        <GauchoBust
          name={getShortSeatName(seat.name, seat.isMe)}
          avatar={seat.avatar}
          seatIndex={seatIdx}
          teamSide={isMySide ? 'my' : 'opp'}
          cardsCount={cardsCount}
          isTurn={isTurn}
          isMano={isMano}
          positionRole={orientation}
          compact={matchType === '3v3' || !isDesktop}
          mobileChip
          chipAlign={
            orientation === 'right' || orientation === 'top-right'
              ? 'right'
              : orientation === 'top'
              ? 'center'
              : 'left'
          }
        />
      </div>
    );
  };

  const getShortSeatName = (name: string, isMe = false) => {
    if (isMe) return 'Vos';
    const clean = name.trim();
    if (clean.startsWith('El ')) return clean.replace('El ', '');
    if (clean.startsWith('Don ')) return clean.replace('Don ', '');
    if (clean.includes('Martín')) return 'M. Fierro';
    return clean.split(' ')[0];
  };

  const renderCardStack = (cards: CardType[], keyPrefix: string) => {
    if (cards.length === 0) return null;
    return (
      <div className={`table-card-stack stack-count-${Math.min(cards.length, 3)}`}>
        {cards.map((c, cIdx) => (
          <div
            key={`${keyPrefix}-${c.id}-${cIdx}`}
            className="table-stack-card-wrap"
            style={{ zIndex: cIdx + 1 }}
          >
            <CardFace card={c} small={!isDesktop} disabled className="table-played-card fixed-card-active" />
          </div>
        ))}
      </div>
    );
  };

  const renderCrossCardSlot = (seatIdx: number, arm: 'top' | 'left' | 'bottom' | 'right') => {
    const seat = defaultMultiSeats[seatIdx];
    if (!seat) return null;
    const roundCards = roundPlaysBySeat[seatIdx] || [];
    const currentPlay = currentTrickPlays.find(p => p.seatIndex === seatIdx);
    const cards =
      roundCards.length > 0
        ? roundCards
        : currentPlay
        ? [currentPlay.card]
        : [];
    const isTurn = currentTurnSeat === seatIdx;
    const isMySide = seat.team === myTeam;
    const sideClass = isMySide ? 'side-my-team' : 'side-opp-team';

    return (
      <div
        key={`${arm}-${seatIdx}`}
        className={`pov-cross-slot cross-arm-${arm} ${sideClass} ${isTurn ? 'is-turn' : ''} ${cards.length > 0 ? 'has-card' : 'is-empty'}`}
      >
        <div className="pov-cross-card-frame">
          {cards.length > 0 ? (
            renderCardStack(cards, `cross-${arm}-${seatIdx}`)
          ) : (
            <div className="cross-ghost-card mobile-invisible-ghost" aria-hidden="true" />
          )}
        </div>
      </div>
    );
  };

  const renderPlayedCardOnWood = (play: {
    seatIndex: number;
    team: 0 | 1;
    card: CardType;
    playerName: string;
  }, idx: number) => {
    const seat = defaultMultiSeats[play.seatIndex];
    const isMySide = play.team === myTeam;
    const sideClass = isMySide ? 'side-my-team' : 'side-opp-team';
    const tilt = idx % 2 === 0 ? -3 : 3;

    return (
      <div
        key={`${play.seatIndex}-${play.card.id}`}
        className={`pov-played-card-item ${sideClass}`}
        style={{ transform: `rotate(${tilt}deg)` }}
      >
        <div className="pov-played-card-frame">
          <CardFace card={play.card} small={!isDesktop} disabled className="table-played-card fixed-card-active" />
        </div>
        <span className={`slot-owner-tag ${sideClass}`}>
          {getShortSeatName(seat?.name || play.playerName, seat?.isMe)}
        </span>
      </div>
    );
  };

  return (
    <div className={`game-layout-wrapper ${isDesktop ? 'desktop-board-layout' : ''}`}>
      {/* Desktop Left Anotador de Puntos (Fósforos en Vivo) */}
      {isDesktop && (
        <aside className={`desktop-scoreboard-sidebar desktop-left-anotador ${showDesktopFosforos ? 'expanded' : 'collapsed'}`}>
          <button
            type="button"
            className="desktop-side-panel-header"
            onClick={() => setShowDesktopFosforos(prev => !prev)}
            title="Minimizar o mostrar el Anotador de Puntos"
          >
            <span>🔥 Anotador</span>
            <span className="fosforos-mini-score">{scorePlayer}–{scoreOpp}</span>
            <span className="fosforos-toggle-caret">{showDesktopFosforos ? '▾' : '▸'}</span>
          </button>

          {showDesktopFosforos && (
            <div className="desktop-left-anotador-body">
              <div className="desktop-scoreboard-header">
                <h3>Fósforos en Vivo</h3>
                <span className="desktop-goal-text">Partida {matchType} a {config.goal} tantos</span>
              </div>

              <div className="desktop-stick-cols">
                <div className="desktop-stick-col">
                  <div className="desktop-stick-name">{isMulti ? 'Nosotros' : config.playerName}</div>
                  <div className="desktop-stick-pts">{scorePlayer}</div>
                  <PhaseDisplay
                    label={config.goal === 30 ? 'Malas' : 'Tantos'}
                    score={Math.min(scorePlayer, 15)}
                    max={15}
                    active={true}
                  />
                  {config.goal === 30 && (
                    <PhaseDisplay
                      label="Buenas"
                      score={Math.max(0, scorePlayer - 15)}
                      max={15}
                      active={scorePlayer >= 15}
                    />
                  )}
                </div>

                <div className="desktop-stick-divider" />

                <div className="desktop-stick-col">
                  <div className="desktop-stick-name">{isMulti ? 'Ellos' : config.opponentName}</div>
                  <div className="desktop-stick-pts">{scoreOpp}</div>
                  <PhaseDisplay
                    label={config.goal === 30 ? 'Malas' : 'Tantos'}
                    score={Math.min(scoreOpp, 15)}
                    max={15}
                    active={true}
                  />
                  {config.goal === 30 && (
                    <PhaseDisplay
                      label="Buenas"
                      score={Math.max(0, scoreOpp - 15)}
                      max={15}
                      active={scoreOpp >= 15}
                    />
                  )}
                </div>
              </div>

              <div className="desktop-shortcuts-guide">
                <h5>⌨️ Atajos PC</h5>
                <div className="shortcut-row"><span>Cartas:</span> <b>[1] [2] [3]</b></div>
                <div className="shortcut-row"><span>Truco / Envido:</span> <b>[T] / [E]</b></div>
                <div className="shortcut-row"><span>Quiero / No:</span> <b>[Q] / [N]</b></div>
                <div className="shortcut-row"><span>Al Mazo:</span> <b>[M]</b></div>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Desktop Right Chat de la Mesa */}
      {isDesktop && (
        <aside className={`desktop-chat-panel ${showDesktopChat ? 'expanded' : 'collapsed'}`}>
          <button
            type="button"
            className="desktop-side-panel-header"
            onClick={() => setShowDesktopChat(prev => !prev)}
            title="Minimizar o mostrar el Chat de la Mesa"
          >
            <span>💬 Chat de Mesa</span>
            <span className="chat-online-dot" aria-hidden="true" />
            <span className="fosforos-toggle-caret">{showDesktopChat ? '▾' : '◂'}</span>
          </button>

          {showDesktopChat && (
            <div className="desktop-chat-body">
              <div className="desktop-chat-messages" ref={chatScrollRef}>
                {chatMessages.map(m => (
                  <div
                    key={m.id}
                    className={`chat-msg-item ${m.isMe ? 'is-me' : 'is-other'} ${m.kind === 'canto' ? 'is-canto' : ''}`}
                  >
                    <span className="chat-msg-sender">{m.sender}:</span>{' '}
                    <span className="chat-msg-text">{m.text}</span>
                  </div>
                ))}
              </div>

              <div className="desktop-chat-quick">
                {['¡Buena!', '¿Mentís?', '¡Vamos!', '¡Qué ligue!'].map(phrase => (
                  <button
                    key={phrase}
                    type="button"
                    className="btn-chat-quick"
                    onClick={() => handleSendChat(phrase)}
                  >
                    {phrase}
                  </button>
                ))}
              </div>

              <form
                className="desktop-chat-form"
                onSubmit={e => {
                  e.preventDefault();
                  handleSendChat();
                }}
              >
                <input
                  type="text"
                  className="desktop-chat-input"
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  placeholder="Escribí en la mesa..."
                  maxLength={90}
                />
                <button type="submit" className="btn-chat-send" aria-label="Enviar mensaje">
                  ➤
                </button>
              </form>
            </div>
          )}
        </aside>
      )}

      {/* Main Table */}
      <div
        className={`game-table-container wooden-table ${isMulti ? 'mode-multi' : 'mode-1v1'}`}
        style={{ backgroundImage: `url(${getPublicUrl('bg-pulperia.webp')})` }}
      >
        {/* Unified Minimal Topbar (PC & Móvil) */}
        <div className="mobile-truco-topbar">
          <div className="mobile-topbar-left">
            <button
              type="button"
              className="btn-mobile-top-circle"
              onClick={handleRequestExit}
              aria-label="Salir al menú"
              title="Salir al menú"
            >
              ←
            </button>
            {isDesktop && onToggleLayout && (
              <button
                type="button"
                className="btn-desktop-view-chip"
                onClick={onToggleLayout}
                title="Cambiar a vista celular"
              >
                📱 Móvil
              </button>
            )}
          </div>

          <button
            type="button"
            className="mobile-topbar-scores"
            onClick={() => setScoreSheetOpen(true)}
            title={`Abrir anotador (${scorePlayer} a ${scoreOpp})`}
          >
            <span className="mobile-score-team">
              <span className="mobile-score-lbl">Nos:</span>
              <MiniHeaderFosforos score={scorePlayer} goal={config.goal} />
            </span>
            <span className="mobile-score-team">
              <span className="mobile-score-lbl">Ellos:</span>
              <MiniHeaderFosforos score={scoreOpp} goal={config.goal} />
            </span>
          </button>

          <div className="mobile-topbar-right">
            <button
              type="button"
              className="mobile-goal-badge"
              onClick={() => setScoreSheetOpen(true)}
              title={`A ${config.goal} tantos${trucoLevel !== 'none' ? ` • ${trucoLevel.toUpperCase()}` : ''}`}
            >
              <span>{config.goal}</span>
            </button>
            <button
              type="button"
              className={`btn-mobile-top-circle ${mobileMenuOpen ? 'is-active' : ''}`}
              onClick={() => setMobileMenuOpen(prev => !prev)}
              aria-label="Opciones de partida"
              title="Opciones"
            >
              ≡
            </button>
          </div>

          {mobileMenuOpen && (
            <div className="mobile-top-menu-dropdown" role="menu">
              <button
                type="button"
                role="menuitem"
                className="mobile-menu-item"
                onClick={() => {
                  handleEmergencyDestrabe();
                  setMobileMenuOpen(false);
                }}
              >
                ⚡ Destrabar mesa
              </button>
              <button
                type="button"
                role="menuitem"
                className="mobile-menu-item"
                onClick={() => {
                  setScoreSheetOpen(true);
                  setMobileMenuOpen(false);
                }}
              >
                📋 Anotador ({scorePlayer}–{scoreOpp})
              </button>
              {onToggleLayout && (
                <button
                  type="button"
                  role="menuitem"
                  className="mobile-menu-item"
                  onClick={() => {
                    onToggleLayout();
                    setMobileMenuOpen(false);
                  }}
                >
                  {isDesktop ? '📱 Vista Móvil' : '🖥️ Vista PC'}
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="mobile-menu-item is-danger"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleRequestExit();
                }}
              >
                ↩ Salir al menú
              </button>
            </div>
          )}
        </div>

        {/* Center Call Strip */}
        {centerBanner && (
          <div className={`center-call-banner active ${centerBanner.type || ''}`}>
            <span className="banner-title">{centerBanner.text}</span>
            {centerBanner.sub && <span className="banner-sub">{centerBanner.sub}</span>}
          </div>
        )}

        {/* Unified Perspective Wooden Table Stage (2v2 / 3v3 vs 1v1 en PC y Móvil) */}
        {isMulti ? (
          <div className={`multi-table-stage pov-stage pov-${matchType}`}>
            {/* Asiento superior central: Compañero en 2v2 (+2) y frente en 3v3 (+3) */}
            <div className="pov-top-seats">
              {matchType === '2v2'
                ? renderSeatStation((mySeatIdx + 2) % 4, 'top')
                : renderSeatStation((mySeatIdx + 3) % 6, 'top')}
            </div>

            {/* Zona central: Gauchos laterales + Mesa de roble en ángulo 3D con pilas de cartas por mano */}
            <div className="pov-table-middle-band">
              <div className="pov-side-seat pov-side-left">
                {matchType === '3v3' && renderSeatStation((mySeatIdx + 4) % 6, 'top-left')}
                {renderSeatStation(
                  (mySeatIdx + (matchType === '2v2' ? 3 : 5)) % (matchType === '2v2' ? 4 : 6),
                  'left'
                )}
              </div>

              <div className={`table-felt-multi pov-wooden-table match-${matchType}`}>
                <div
                  className="pov-wood-surface"
                  style={{ backgroundImage: `url(${getPublicUrl('table-oak.jpg')})` }}
                  aria-hidden="true"
                />

                {/* Mazo dinámico: centro al repartir, luego discreto al lado del Mano */}
                {(() => {
                  const totalSeats = matchType === '2v2' ? 4 : 6;
                  const relManoSeat = (manoSeat - mySeatIdx + totalSeats) % totalSeats;
                  return (
                    <div
                      className={`table-felt-deck-carrier deck-dock-mano-${relManoSeat} ${dealPhase === 'shuffling' || dealPhase === 'dealing' || isShufflingDeck ? 'deck-center-stage' : ''}`}
                    >
                      <TableDeck
                        onShuffleAndCut={handleShuffleAndCut}
                        isShuffling={dealPhase === 'shuffling' || isShufflingDeck}
                      />
                    </div>
                  );
                })()}

                {/* Animación de Naipes Volando al repartir */}
                {dealPhase === 'dealing' && (
                  <div className="dealing-flying-cards-overlay" aria-hidden="true">
                    {flyingCards.map(fc => {
                      const totalSeats = matchType === '2v2' ? 4 : 6;
                      const relTarget = (fc.targetSeat - mySeatIdx + totalSeats) % totalSeats;
                      return (
                        <div
                          key={fc.id}
                          className={`flying-deal-card deal-to-seat-${relTarget} match-${matchType}`}
                        >
                          <CardBack small />
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Plano 3D inclinado idéntico al de la mesa con TODAS las cartas jugadas ronda tras ronda */}
                <div className="table-center-felt-cards pov-center-cards table-cards-3d-plane">
                  {matchType === '2v2' ? (
                    <div className="pov-cross-board" aria-label="Cartas de la mano en cruz">
                      {renderCrossCardSlot((mySeatIdx + 2) % 4, 'top')}
                      {renderCrossCardSlot((mySeatIdx + 3) % 4, 'left')}
                      <div className="pov-cross-center-spacer" aria-hidden="true" />
                      {renderCrossCardSlot((mySeatIdx + 1) % 4, 'right')}
                      {renderCrossCardSlot(mySeatIdx, 'bottom')}
                    </div>
                  ) : (
                    <div className="mobile-3v3-cards-grid" aria-label="Cartas en mesa 3 vs 3">
                      {[
                        (mySeatIdx + 4) % 6,
                        (mySeatIdx + 3) % 6,
                        (mySeatIdx + 2) % 6,
                        (mySeatIdx + 5) % 6,
                        mySeatIdx,
                        (mySeatIdx + 1) % 6,
                      ].map((sIdx, cellIdx) => {
                        const roundCards = roundPlaysBySeat[sIdx] || [];
                        const currentPlay = currentTrickPlays.find(p => p.seatIndex === sIdx);
                        const cards =
                          roundCards.length > 0
                            ? roundCards
                            : currentPlay
                            ? [currentPlay.card]
                            : [];
                        const seat = defaultMultiSeats[sIdx];
                        const isMySide = seat ? seat.team === myTeam : sIdx % 2 === 0;
                        return (
                          <div
                            key={`m33-cell-${sIdx}`}
                            className={`mobile-3v3-card-cell cell-pos-${cellIdx} ${cards.length > 0 ? 'has-card' : 'is-empty'} ${isMySide ? 'side-my-team' : 'side-opp-team'}`}
                          >
                            {cards.length > 0 && (
                              <div className="pov-played-card-frame">
                                {renderCardStack(cards, `m33-${sIdx}`)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {dealPhase !== 'idle' && (
                    <div className="trick-felt-header">
                      <span className="trick-felt-badge">
                        {dealPhase === 'shuffling' ? '🃏 Mezclando el mazo...' : '🎴 Repartiendo naipes...'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="pov-side-seat pov-side-right">
                {matchType === '3v3' && renderSeatStation((mySeatIdx + 2) % 6, 'top-right')}
                {renderSeatStation((mySeatIdx + 1) % (matchType === '2v2' ? 4 : 6), 'right')}
              </div>
            </div>
          </div>
        ) : (
          <div className="mobile-1v1-stage">
            <div className="mobile-1v1-opp-row">
              <GauchoBust
                name={getShortSeatName(config.opponentName, false)}
                avatar={config.mode === 'bot' ? '🤠' : '😎'}
                seatIndex={1}
                teamSide="opp"
                cardsCount={oppCardsCount}
                isTurn={turn === 'opponent'}
                isMano={mano === 'opponent'}
                positionRole="top"
                mobileChip
                chipAlign="center"
              />
              {oppGesture && (
                <div className="floating-gesture-bubble opp-gesture-pop">
                  {oppGesture}
                </div>
              )}
              {oppSpeech && (
                <div className={`speech-bubble opp-bubble active ${oppSpeech.type || ''}`}>
                  {oppSpeech.text}
                </div>
              )}
            </div>

            <div className={`felt-center mobile-1v1-pov ${dealPhase !== 'idle' || isShufflingDeck ? 'is-shuffling-stage' : ''}`}>
              <div
                className="pov-wood-surface"
                style={{ backgroundImage: `url(${getPublicUrl('table-oak.jpg')})` }}
                aria-hidden="true"
              />

              {(dealPhase === 'shuffling' || dealPhase === 'dealing' || isShufflingDeck) && (
                <div className="shuffle-stage-pill" aria-live="polite">
                  {dealPhase === 'dealing' ? '🎴 Repartiendo naipes...' : '🃏 Mezclando el mazo...'}
                </div>
              )}

              <div
                className={`table-felt-deck-carrier deck-dock-mano-1v1-${mano} ${dealPhase === 'shuffling' || dealPhase === 'dealing' || isShufflingDeck ? 'deck-center-stage' : ''}`}
              >
                <TableDeck
                  onShuffleAndCut={handleShuffleAndCut}
                  isShuffling={dealPhase === 'shuffling' || isShufflingDeck}
                />
              </div>

              {dealPhase === 'dealing' && (
                <div className="dealing-flying-cards-overlay" aria-hidden="true">
                  {flyingCards.map(fc => (
                    <div
                      key={fc.id}
                      className={`flying-deal-card deal-to-1v1-${fc.targetSeat === 0 ? 'player' : 'opp'}`}
                    >
                      <CardBack small />
                    </div>
                  ))}
                </div>
              )}

              <div className="table-center-layout table-cards-3d-plane">
                {(() => {
                  const oppPlayed = tricks.map(t => t.oppCard).filter(Boolean) as CardType[];
                  const myPlayed = tricks.map(t => t.playerCard).filter(Boolean) as CardType[];
                  return (
                    <div className="onevone-stacked-board">
                      <div className="onevone-stack-row is-opp">
                        {renderCardStack(oppPlayed, '1v1-opp')}
                      </div>
                      <div className="onevone-stack-row is-me">
                        {renderCardStack(myPlayed, '1v1-me')}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* Player Area unificada (PC & Móvil): retratos circulares, naipes limpios, 😉 señas y dock de 4 acciones */}
        <div className="player-area mobile-player-area">
            {/* Cartas del jugador con retrato circular a la izquierda y botón de señas 😉 a la derecha */}
            <div className="mobile-bottom-self-row">
              {playerGesture && (
                <div className="floating-gesture-bubble player-gesture-pop">
                  {playerGesture}
                </div>
              )}
              {playerSpeech && (
                <div className={`speech-bubble player-bubble active ${playerSpeech.type || ''}`}>
                  {playerSpeech.text}
                </div>
              )}

              <div className="mobile-bottom-self-slot">
                <GauchoBust
                  name={getShortSeatName(isMulti ? (defaultMultiSeats[mySeatIdx]?.name || config.playerName || 'Vos') : (config.playerName || 'Vos'), true)}
                  avatar={isMulti ? (defaultMultiSeats[mySeatIdx]?.avatar || '🤠') : '🤠'}
                  seatIndex={mySeatIdx}
                  teamSide="my"
                  cardsCount={0}
                  isTurn={isMyTurn}
                  isMano={isPlayerMano}
                  positionRole="top"
                  mobileChip
                  chipAlign="center"
                />
                {playerHand.length >= 2 && (
                  <button
                    type="button"
                    className="btn-cycle-hand-order"
                    onClick={handleCycleHandOrder}
                    title="Ordenar tus cartas"
                    aria-label="Ordenar tus cartas"
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M17 2l4 4-4 4" />
                      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                      <path d="M7 22l-4-4 4-4" />
                      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                    </svg>
                  </button>
                )}
              </div>

              <PlayerHandsHoldingCards
                cards={playerHand}
                onPlayCard={handlePlayCard}
                canPlay={canPlayCard}
                isDesktop={false}
              />

              <button
                type="button"
                className={`btn-floating-voice-toggle ${audioMuted ? 'is-muted' : ''}`}
                onClick={handleToggleAudio}
                aria-label={audioMuted ? 'Activar voces y sonidos' : 'Silenciar voces y sonidos'}
                title={audioMuted ? 'Activar voces y sonidos' : 'Silenciar voces y sonidos'}
                aria-pressed={audioMuted}
              >
                {audioMuted ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                )}
              </button>

              <div className="mobile-senas-trigger-wrap">
                {mobileSenasOpen && (
                  <div className="blytz-gestos-panel" role="toolbar" aria-label="Gestos y señas del Truco">
                    {/* Fila superior: Reacciones rápidas */}
                    <div className="gestos-reactions-bar">
                      {['😀', '😡', '😢', '😉', '🤔', '😱', '❤️', '⏱️', '👏'].map(em => (
                        <button
                          key={em}
                          type="button"
                          className="btn-sena-gesture"
                          onClick={() => handleSendSena(em)}
                          title={`Enviar ${em}`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>

                    {/* Caja inferior: Señas ilustradas de Truco + símbolos */}
                    <div className="gestos-senas-box">
                      <div className="gestos-senas-faces-row">
                        <button type="button" className="btn-sena-face-card" onClick={() => handleSendSena('😉')} title="Guiño (Ancho de Espada)">
                          <GauchoSenaFace kind="guino" />
                          <span>Guiño</span>
                        </button>
                        <button type="button" className="btn-sena-face-card" onClick={() => handleSendSena('🤨')} title="Ceja (Ancho de Basto)">
                          <GauchoSenaFace kind="ceja" />
                          <span>Ceja</span>
                        </button>
                        <button type="button" className="btn-sena-face-card" onClick={() => handleSendSena('😗')} title="Beso (7 de Espada)">
                          <GauchoSenaFace kind="beso" />
                          <span>Beso</span>
                        </button>
                        <button type="button" className="btn-sena-face-card" onClick={() => handleSendSena('😮')} title="Boca (7 de Oro)">
                          <GauchoSenaFace kind="boca" />
                          <span>Boca</span>
                        </button>
                      </div>

                      <div className="gestos-senas-signs-row">
                        <button type="button" className="btn-sena-sign-card" onClick={() => handleSendSena('😬')} title="Morder labio (Tres)">
                          <span className="sena-sign-num">3</span>
                          <span>Tres</span>
                        </button>
                        <button type="button" className="btn-sena-sign-card" onClick={() => handleSendSena('😲')} title="Hombros (Dos)">
                          <span className="sena-sign-num">2</span>
                          <span>Dos</span>
                        </button>
                        <button type="button" className="btn-sena-sign-card" onClick={() => handleSendSena('😴')} title="Ojos cerrados (Ciegas / Malas)">
                          <span className="sena-sign-num">✕</span>
                          <span>Ciego</span>
                        </button>
                        <button type="button" className="btn-sena-sign-card" onClick={() => handleSendSena('👍')} title="Tengo juego / Buena">
                          <span className="sena-sign-num">⚔️</span>
                          <span>Voy</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  className={`mobile-senas-toggle ${mobileSenasOpen ? 'is-open' : ''}`}
                  onClick={() => setMobileSenasOpen(prev => !prev)}
                  aria-label="Gestos y señas"
                  title="Enviar gesto o seña"
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                    <circle cx="9.5" cy="11.5" r="0.8" fill="currentColor" />
                    <circle cx="12.5" cy="11.5" r="0.8" fill="currentColor" />
                    <circle cx="15.5" cy="11.5" r="0.8" fill="currentColor" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Zona flotante sobre el dock: [ ¡Quiero! | No Quiero ], subas y selector de Envido */}
            {(pendingCall?.caller === 'opponent' || (mobileEnvidoOpen && canPlayerCallEnvido)) && (
              <div className="mobile-bottom-floating-zone">
                {pendingCall && pendingCall.caller === 'opponent' && (
                  <>
                    {(isEnvidoType(pendingCall.type) || pendingCall.type === 'truco' || pendingCall.type === 'retruco') && (
                      <div className="mobile-floating-raise-row">
                        {isEnvidoType(pendingCall.type) && nextEnvidoOptions(envidoChain).map(opt => (
                          <button
                            key={opt}
                            type="button"
                            className="btn-mobile-raise-chip"
                            onClick={() => handlePlayerCall(opt)}
                          >
                            {opt === 'envido' ? 'Envido (+2)' : opt === 'real_envido' ? 'Real (+3)' : 'Falta'}
                          </button>
                        ))}
                        {pendingCall.type === 'truco' && (
                          <button type="button" className="btn-mobile-raise-chip is-truco" onClick={() => handlePlayerCall('retruco')}>
                            ¡Retruco!
                          </button>
                        )}
                        {pendingCall.type === 'truco' && canPlayerCallEnvidoOverTruco && (
                          <button type="button" className="btn-mobile-raise-chip is-envido" onClick={() => handlePlayerCall('envido')}>
                            Envido ({myEnvidoPoints})
                          </button>
                        )}
                        {pendingCall.type === 'retruco' && (
                          <button type="button" className="btn-mobile-raise-chip is-truco" onClick={() => handlePlayerCall('vale4')}>
                            ¡Vale 4!
                          </button>
                        )}
                      </div>
                    )}
                    <div className="mobile-floating-call-pill" role="group" aria-label="Responder canto">
                      <button
                        type="button"
                        className="mobile-split-btn is-quiero"
                        onClick={() => handleCallResponse('player', 'quiero', pendingCall.type)}
                      >
                        ¡Quiero!{pendingCall.type.includes('envido') ? ` (${myEnvidoPoints})` : ''}
                      </button>
                      <button
                        type="button"
                        className="mobile-split-btn is-no-quiero"
                        onClick={() => handleCallResponse('player', 'no_quiero', pendingCall.type)}
                      >
                        No Quiero
                      </button>
                    </div>
                  </>
                )}

                {(!pendingCall || canPlayerCallEnvidoOverTruco) && mobileEnvidoOpen && canPlayerCallEnvido && (
                  <div className="mobile-floating-call-pill is-envido-picker" role="group" aria-label="Elegir canto de Envido">
                    <button type="button" className="mobile-split-btn is-quiero" onClick={() => handlePlayerCall('envido')}>
                      Envido ({myEnvidoPoints})
                    </button>
                    <button type="button" className="mobile-split-btn is-mid" onClick={() => handlePlayerCall('real_envido')}>
                      Real
                    </button>
                    <button type="button" className="mobile-split-btn is-no-quiero" onClick={() => handlePlayerCall('falta_envido')}>
                      Falta
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Dock inferior de madera de 4 columnas: Truco | Envido | Falta | Mazo */}
            {(() => {
              const trucoCallNext: 'truco' | 'retruco' | 'vale4' | null = !canCallTrucoOnTurn
                ? null
                : trucoLevel === 'none'
                ? 'truco'
                : trucoLevel === 'truco' && trucoCaller === 'opponent'
                ? 'retruco'
                : trucoLevel === 'retruco' && trucoCaller === 'opponent'
                ? 'vale4'
                : null;
              const canMazoNow = isMyTurn && !pendingCall && dealPhase === 'idle' && !roundEndedRef.current && !matchOverRef.current;

              return (
                <div className="mobile-bottom-wood-dock" role="toolbar" aria-label="Acciones de juego">
                  <button
                    type="button"
                    className={`dock-action-btn ${trucoCallNext ? 'is-enabled' : 'is-disabled'}`}
                    disabled={!trucoCallNext}
                    onClick={() => trucoCallNext && handlePlayerCall(trucoCallNext)}
                  >
                    {trucoCallNext === 'retruco' ? 'Retruco' : trucoCallNext === 'vale4' ? 'Vale 4' : 'Truco'}
                  </button>

                  <button
                    type="button"
                    className={`dock-action-btn ${canPlayerCallEnvido ? 'is-enabled' : 'is-disabled'} ${mobileEnvidoOpen ? 'is-selected' : ''}`}
                    disabled={!canPlayerCallEnvido}
                    onClick={() => setMobileEnvidoOpen(prev => !prev)}
                  >
                    Envido
                  </button>

                  <button
                    type="button"
                    className={`dock-action-btn ${canPlayerCallEnvido ? 'is-enabled' : 'is-disabled'}`}
                    disabled={!canPlayerCallEnvido}
                    onClick={() => handlePlayerCall('falta_envido')}
                  >
                    Falta
                  </button>

                  <button
                    type="button"
                    className={`dock-action-btn ${canMazoNow ? 'is-enabled' : 'is-disabled'}`}
                    disabled={!canMazoNow}
                    onClick={() => handleMazo()}
                  >
                    Mazo
                  </button>
                </div>
              );
            })()}
          </div>

        {/* Toast Notification centered over the table */}
        {toastMsg && <div className="game-toast-popup show">{toastMsg}</div>}
      </div>

      {/* Matchstick Score Sheet Modal */}
      <ScoreSheet
        open={scoreSheetOpen}
        onClose={() => setScoreSheetOpen(false)}
        scorePlayer={scorePlayer}
        scoreOpponent={scoreOpp}
        goal={config.goal}
        playerName={isMulti ? 'Nosotros' : config.playerName}
        opponentName={isMulti ? 'Ellos' : config.opponentName}
      />

      {/* Sorteo de Mano Modal (Ver quién arranca) */}
      {cutData && (
        <CutModal
          playerCard={cutData.playerCard}
          oppCard={cutData.oppCard}
          starterName={cutData.starterName}
          onClose={() => setCutData(null)}
        />
      )}

      {/* Match Over Victory Modal */}
      {matchWinner && (
        <div className="match-over-overlay">
          <div className="match-over-card">
            <div className="trophy-icon">🏆</div>
            <h2>
              {isMulti
                ? (matchWinner === 'player' ? '¡Ganamos Nosotros!' : '¡Ganaron Ellos!')
                : matchWinner === 'player'
                ? `¡Felicitaciones ${config.playerName}!`
                : `¡Ganó ${config.opponentName}!`}
            </h2>
            <p className="final-score-text">
              Marcador Final: {scorePlayer} a {scoreOpp}
            </p>
            <div className="match-over-buttons">
              <button
                className="btn-primary-action full-width"
                onClick={() => {
                  if (config.mode === 'online' && network) {
                    network.sendMessage({ type: 'REVANCHE' });
                  }
                  resetMatch();
                  if (isMulti) {
                    startNewRoundMulti(0);
                  } else {
                    startNewRound('player'); // en online solo reparte el anfitrión
                  }
                }}
              >
                🔥 Jugar Revancha
              </button>
              <button className="btn-secondary-action full-width" onClick={onExit}>
                Volver al Menú
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación para evitar salidas accidentales en partida online */}
      {exitConfirmOpen && (
        <div className="pass-play-curtain" onClick={() => setExitConfirmOpen(false)}>
          <div className="curtain-card exit-confirm-card" onClick={e => e.stopPropagation()}>
            <div className="curtain-icon">🚪</div>
            <h3>
              {network?.isHost ? '¿Volver a la sala?' : '¿Salir de la partida?'}
            </h3>
            <p className="curtain-warning">
              {network?.isHost
                ? 'Volvés al lobby sin cerrar la sala.'
                : 'Si salís ahora, dejás tu asiento en la mesa online.'}
            </p>
            <div className="exit-confirm-actions">
              <button
                type="button"
                className="btn-primary-action full-width"
                onClick={() => {
                  soundButton();
                  setExitConfirmOpen(false);
                }}
              >
                Seguir jugando
              </button>
              <button
                type="button"
                className="btn-secondary-action full-width"
                onClick={() => {
                  soundButton();
                  setExitConfirmOpen(false);
                  onExit();
                }}
              >
                {network?.isHost ? 'Volver al lobby' : 'Salir de la sala'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal interactivo de Resolución de Envido (muestra ambos tantos transparentemente) */}
      {envidoModal && (
        <div className="envido-modal-overlay" onClick={() => setEnvidoModal(null)}>
          <div className="envido-modal-card" onClick={e => e.stopPropagation()}>
            <div className="envido-modal-header">
              <span className="envido-modal-badge">{envidoModal.callType.toUpperCase().replace(/_/g, ' ')}</span>
              <h3 className="envido-modal-title">Resultado del Envido</h3>
            </div>
            
            <div className="envido-modal-comparison">
              <div className={`envido-score-box ${envidoModal.winnerTeam === 'player' ? 'is-winner' : 'is-loser'}`}>
                <span className="envido-box-label">{isMulti ? 'Nosotros' : (config.playerName || 'Vos')}</span>
                <span className="envido-box-points">{envidoModal.pEnvido}</span>
                <span className="envido-box-sub">tantos</span>
                {envidoModal.winnerTeam === 'player' && (
                  <div className="envido-winner-crown">👑 Ganador</div>
                )}
              </div>

              <div className="envido-vs-divider">
                <span>VS</span>
              </div>

              <div className={`envido-score-box ${envidoModal.winnerTeam === 'opponent' ? 'is-winner' : 'is-loser'}`}>
                <span className="envido-box-label">{isMulti ? 'Ellos' : (config.opponentName || 'Rival')}</span>
                <span className="envido-box-points">{envidoModal.oEnvido}</span>
                <span className="envido-box-sub">tantos</span>
                {envidoModal.winnerTeam === 'opponent' && (
                  <div className="envido-winner-crown">👑 Ganador</div>
                )}
              </div>
            </div>

            <div className="envido-modal-footer">
              <p className="envido-modal-reason">{envidoModal.reason}</p>
              <span className="envido-modal-pts-pill">
                +{envidoModal.pts} {envidoModal.pts === 1 ? 'tanto' : 'tantos'} para {envidoModal.winnerTeam === 'player' ? (isMulti ? 'Nosotros' : (config.playerName || 'Vos')) : (isMulti ? 'Ellos' : (config.opponentName || 'Rival'))}
              </span>
              <button className="envido-modal-close-btn" onClick={() => setEnvidoModal(null)}>
                Continuar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
