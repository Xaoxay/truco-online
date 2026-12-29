// ─── Truco Criollo – Game Rules ─────────────────────────────────
import type { Card, Trick, TrickWinner, PlayerId, RoundState, TrucoLevel, EnvidoType } from './types';

// ─── Trick evaluation ───────────────────────────────────────────

/** Compare two cards. Returns the winner or 'tie'. */
export function compareTrickCards(
  playerCard: Card,
  opponentCard: Card,
): TrickWinner {
  if (playerCard.power > opponentCard.power) return 'player';
  if (opponentCard.power > playerCard.power) return 'opponent';
  return 'tie';
}

/** Evaluate who won a single trick given the two cards played. */
export function evaluateTrick(trick: Trick): TrickWinner {
  if (trick.cards.length < 2) return null as unknown as TrickWinner;
  const pCard = trick.cards.find(c => c.player === 'player')!.card;
  const oCard = trick.cards.find(c => c.player === 'opponent')!.card;
  return compareTrickCards(pCard, oCard);
}

// ─── Round winner (best of 3 tricks with parda rules) ───────────

/**
 * Argentine Truco parda (tie) rules:
 * - If trick 1 is a tie:
 *   - Whoever wins trick 2 wins the round
 *   - If trick 2 also ties, whoever wins trick 3 wins
 *   - If all 3 tie, the "mano" (dealer's opponent) wins
 * - If trick 1 has a winner:
 *   - That player needs trick 2 OR trick 3 to win
 *   - The other player needs BOTH trick 2 AND trick 3
 *   - If trick 2 ties, trick 1 winner wins
 */
export function checkRoundWinner(
  tricks: Trick[],
  mano: PlayerId,
): PlayerId | null {
  const results = tricks.map(t => t.winner).filter(w => w !== null);
  if (results.length === 0) return null;

  const [r1, r2, r3] = results;
  const pWins = results.filter(r => r === 'player').length;
  const oWins = results.filter(r => r === 'opponent').length;

  // Someone won 2 tricks -> they win
  if (pWins >= 2) return 'player';
  if (oWins >= 2) return 'opponent';

  // Only check after at least 2 tricks are resolved
  if (results.length < 2) return null;

  // Trick 1 was a tie
  if (r1 === 'tie') {
    if (r2 === 'player') return 'player';
    if (r2 === 'opponent') return 'opponent';
    // r2 is also tie
    if (results.length >= 3) {
      if (r3 === 'player') return 'player';
      if (r3 === 'opponent') return 'opponent';
      return mano; // All 3 ties -> mano wins
    }
    return null; // Need trick 3
  }

  // Trick 1 had a winner
  if (results.length >= 2) {
    // Trick 2 is a tie -> trick 1 winner wins
    if (r2 === 'tie') return r1 as PlayerId;
    // If trick 2 winner differs from trick 1 winner, need trick 3
    if (r1 !== r2 && results.length < 3) return null;
    // Trick 3 is a tie -> trick 1 winner wins
    if (results.length >= 3 && r3 === 'tie') return r1 as PlayerId;
  }

  if (results.length >= 3) {
    // After 3 tricks, whoever won more tricks wins; ties go to mano
    if (pWins > oWins) return 'player';
    if (oWins > pWins) return 'opponent';
    return mano;
  }

  return null;
}

// ─── Envido calculation ─────────────────────────────────────────

/**
 * Calculate envido points for a hand of 3 cards.
 *
 * Rules:
 * - Cards 1-7 = their number for envido
 * - Cards 10, 11, 12 = 0 for envido
 * - Two or three cards of same suit: 20 + sum of two highest envido values
 * - No pair of same suit: highest single card envido value
 * - Maximum possible: 33 (7 + 6 of same suit = 20 + 7 + 6)
 */
export function calculateEnvido(hand: Card[]): number {
  const bySuit: Record<string, number[]> = {};
  for (const card of hand) {
    if (!bySuit[card.suit]) bySuit[card.suit] = [];
    bySuit[card.suit].push(card.envidoVal);
  }

  let maxEnvido = 0;

  for (const suit in bySuit) {
    const vals = bySuit[suit].sort((a, b) => b - a);
    if (vals.length >= 2) {
      const envido = 20 + vals[0] + vals[1];
      maxEnvido = Math.max(maxEnvido, envido);
    } else {
      maxEnvido = Math.max(maxEnvido, vals[0]);
    }
  }

  return maxEnvido;
}

/** Check if hand has flor (3 cards of same suit) */
export function hasFlor(hand: Card[]): boolean {
  if (!hand || hand.length < 3) return false;
  return hand[0].suit === hand[1].suit && hand[1].suit === hand[2].suit;
}

// ─── Scoring tables ─────────────────────────────────────────────

/** Points awarded for envido when accepted (quiero) */
export function envidoQuieroPoints(envidoType: string): number {
  switch (envidoType) {
    case 'envido':       return 2;
    case 'real_envido':  return 3;
    case 'falta_envido': return 0; // Special: points needed to win
    default: return 2;
  }
}

/** Points awarded for envido when rejected (no quiero) */
export function envidoNoQuieroPoints(envidoType: string): number {
  switch (envidoType) {
    case 'envido':       return 1;
    case 'real_envido':  return 1;
    case 'falta_envido': return 1;
    default: return 1;
  }
}

/** Allowed next Envido raises given the current chain (e.g. Envido -> Envido (2+2) -> Real -> Falta). */
export function nextEnvidoOptions(chain: EnvidoType[]): EnvidoType[] {
  if (chain.length === 0) return ['envido', 'real_envido', 'falta_envido'];
  const last = chain[chain.length - 1];
  if (last === 'falta_envido') return [];
  if (last === 'real_envido') return ['falta_envido'];
  const envidoCount = chain.filter(c => c === 'envido').length;
  return envidoCount < 2
    ? ['envido', 'real_envido', 'falta_envido']
    : ['real_envido', 'falta_envido'];
}

/** Total points awarded when an Envido chain is accepted (Quiero). */
export function envidoChainQuieroPoints(
  chain: EnvidoType[],
  winnerScore: number = 0,
  loserScore: number = 0,
  goal: number = 15,
): number {
  if (chain.length === 0) return 0;
  if (chain.includes('falta_envido')) {
    return faltaEnvidoPoints(winnerScore, loserScore, goal);
  }
  return chain.reduce((sum, item) => sum + (item === 'real_envido' ? 3 : 2), 0);
}

/** Points awarded to the raiser when the last raise in an Envido chain is rejected (No Quiero). */
export function envidoChainNoQuieroPoints(chain: EnvidoType[]): number {
  if (chain.length <= 1) return 1;
  return chain
    .slice(0, -1)
    .reduce((sum, item) => sum + (item === 'real_envido' ? 3 : 2), 0);
}

/** Human-readable label for an Envido call chain. */
export function formatEnvidoChain(chain: EnvidoType[]): string {
  if (chain.length === 0) return 'Envido';
  return chain
    .map(c => (c === 'envido' ? 'Envido' : c === 'real_envido' ? 'Real Envido' : 'Falta Envido'))
    .join(' + ');
}

/** Points the round is worth based on truco level (when someone wins tricks) */
export function trucoWinPoints(level: TrucoLevel): number {
  switch (level) {
    case 'none':    return 1;
    case 'truco':   return 2;
    case 'retruco': return 3;
    case 'vale4':   return 4;
  }
}

/** Points for truco when rejected (no quiero) */
export function trucoNoQuieroPoints(level: TrucoLevel): number {
  switch (level) {
    case 'none':    return 1;
    case 'truco':   return 1;
    case 'retruco': return 2;
    case 'vale4':   return 3;
  }
}

/** Falta envido: points needed by the LOSER to reach goal */
export function faltaEnvidoPoints(
  winnerScore: number,
  loserScore: number,
  goal: number,
): number {
  void winnerScore;
  // In "malas" (first 15), falta envido is worth 15
  // In "buenas" (above 15), falta envido is what the loser needs to win
  if (goal === 15) {
    return Math.max(1, goal - loserScore);
  }
  // A 30: if the loser is in malas (< 15), falta = 15
  // If the loser is in buenas (>= 15), falta = goal - loserScore
  if (loserScore < 15) return 15;
  return Math.max(1, goal - loserScore);
}

/** Can envido still be called in this round?
 * En el Truco Argentino:
 * - El Envido se canta en la primera mano (baza 0), con 3 cartas en mano, y si no se cantó antes.
 * - La Mano (el que empieza) siempre tiene prioridad para hablar o cantar primero.
 * - Si la Mano juega carta sin cantar envido, el rival (pie) SÍ puede cantar Envido antes de tirar su carta.
 * - Si el rival canta Truco en primera mano, rige "El envido está primero".
 */
export function canCallEnvido(
  round: RoundState,
  callerHand?: Card[],
  caller?: PlayerId,
  isRespondingToTruco: boolean = false
): boolean {
  if (round.envidoPlayed || round.currentTrick !== 0) return false;
  if (callerHand && callerHand.length !== 3) return false;

  // Si se responde a un Truco ("El envido está primero")
  if (isRespondingToTruco) return true;

  // No se puede cantar Envido después de que ya se aceptó Truco
  if (round.trucoLevel !== 'none') return false;

  // Si se especifica el jugador que canta:
  if (caller) {
    const isMano = caller === round.mano;
    if (isMano) {
      // La mano tiene prioridad de cantar al abrir la 1ª mano
      return true;
    } else {
      // El que no es mano (pie) SOLO puede cantar si la Mano ya jugó carta a la mesa
      const manoPlayedCard = round.tricks && round.tricks[0] && round.tricks[0].cards &&
        round.tricks[0].cards.some(c => c.player === round.mano);
      return Boolean(manoPlayedCard || round.firstCardPlayed);
    }
  }

  if (callerHand) {
    return callerHand.length === 3;
  }
  if (round.playerHand && round.opponentHand) {
    return round.playerHand.length === 3 || round.opponentHand.length === 3;
  }
  const trick0 = round.tricks && round.tricks[0];
  if (trick0 && trick0.cards && trick0.cards.length >= 2) {
    return false;
  }
  return true;
}

/**
 * En 2v2 (4 jugadores) y 3v3 (6 jugadores), solo los últimos dos asientos en hablar
 * en la primera ronda (los "Pies" de cada equipo) pueden cantar Envido inicialmente.
 */
export function isPieSeat(seatIndex: number, manoSeat: number, totalSeats: number): boolean {
  if (totalSeats <= 2) return true;
  const rel = ((seatIndex - manoSeat) % totalSeats + totalSeats) % totalSeats;
  return rel === totalSeats - 2 || rel === totalSeats - 1;
}

/** Can truco be called / escalated? */
export function canCallTruco(round: RoundState, caller: PlayerId): boolean {
  // Can't call if already at vale4
  if (round.trucoLevel === 'vale4') return false;
  // Can't re-escalate your own truco
  if (round.trucoCaller === caller && round.trucoLevel !== 'none') return false;
  return true;
}

// ─── Team / Multi-player (2v2 and 3v3) Trick Evaluation ─────────

export interface TeamCardPlay {
  seatIndex: number;
  team: 0 | 1;
  card: Card;
  playerName: string;
}

/**
 * Compare played cards in 2v2 or 3v3 trick.
 * The team that played the single highest card wins.
 * If two teammates share highest card, their team wins.
 * If opposing teams tie for highest card, it's 'tie' (Parda).
 */
export function evaluateTeamTrick(
  plays: TeamCardPlay[]
): { winnerTeam: 0 | 1 | 'tie'; winningPlay: TeamCardPlay | null } {
  if (plays.length === 0) return { winnerTeam: 'tie', winningPlay: null };

  let maxPower = -1;
  plays.forEach(p => {
    if (p.card.power > maxPower) maxPower = p.card.power;
  });

  const highestPlays = plays.filter(p => p.card.power === maxPower);
  if (highestPlays.length === 1) {
    return { winnerTeam: highestPlays[0].team, winningPlay: highestPlays[0] };
  }

  const teamsWithMax = new Set(highestPlays.map(p => p.team));
  if (teamsWithMax.size === 1) {
    // Teammates tied each other: their team wins the trick!
    return { winnerTeam: highestPlays[0].team, winningPlay: highestPlays[0] };
  }

  // Rivals tied with same highest card: PARDA
  return { winnerTeam: 'tie', winningPlay: highestPlays[0] };
}

/**
 * Check round winner in 2v2 / 3v3 team matches (best of 3 with parda rules)
 */
export function checkTeamRoundWinner(
  trickWinners: (0 | 1 | 'tie')[],
  manoTeam: 0 | 1
): 0 | 1 | null {
  const results = trickWinners.filter(w => w !== null && w !== undefined);
  if (results.length === 0) return null;

  const [r1, r2, r3] = results;
  const t0Wins = results.filter(r => r === 0).length;
  const t1Wins = results.filter(r => r === 1).length;

  if (t0Wins >= 2) return 0;
  if (t1Wins >= 2) return 1;

  if (results.length < 2) return null;

  if (r1 === 'tie') {
    if (r2 === 0) return 0;
    if (r2 === 1) return 1;
    if (results.length >= 3) {
      if (r3 === 0) return 0;
      if (r3 === 1) return 1;
      return manoTeam;
    }
    return null;
  }

  if (results.length >= 2) {
    if (r2 === 'tie') return r1 as (0 | 1);
    if (r1 !== r2 && results.length < 3) return null;
    if (results.length >= 3 && r3 === 'tie') return r1 as (0 | 1);
  }

  if (results.length >= 3) {
    if (t0Wins > t1Wins) return 0;
    if (t1Wins > t0Wins) return 1;
    return manoTeam;
  }

  return null;
}

/** Get next truco escalation level */
export function nextTrucoLevel(current: TrucoLevel): TrucoLevel | null {
  switch (current) {
    case 'none':    return 'truco';
    case 'truco':   return 'retruco';
    case 'retruco': return 'vale4';
    case 'vale4':   return null;
  }
}

/** Who goes first in a trick? */
export function whoGoesFirst(
  trickIndex: number,
  mano: PlayerId,
  tricks: Trick[],
): PlayerId {
  if (trickIndex === 0) return mano;
  const prevTrick = tricks[trickIndex - 1];
  if (!prevTrick || !prevTrick.winner || prevTrick.winner === 'tie') return mano;
  return prevTrick.winner as PlayerId;
}
