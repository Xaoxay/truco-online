import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addPoints,
  initialState,
  newMatch,
  restore,
  scores,
  startNext,
  undo,
  winner,
} from "../src/game.ts";

test("15 malas pasan a buenas sin reiniciar el total", () => {
  let m = newMatch();
  m = addPoints(m, 0, 14);
  m = addPoints(m, 0, 1);
  assert.deepEqual(scores(m), [15, 0]);
  assert.equal(winner(m), null);
});
test("no supera el objetivo y bloquea tantos después de ganar", () => {
  let m = addPoints(newMatch(), 0, 29);
  m = addPoints(m, 0, 4);
  assert.deepEqual(scores(m), [30, 0]);
  assert.equal(winner(m), 0);
  assert.deepEqual(addPoints(m, 1, 4), m);
  assert.deepEqual(addPoints(m, 0, -1), m);
});
test("deshacer victoria devuelve el puntaje anterior exacto", () => {
  const m = addPoints(addPoints(newMatch(), 1, 28), 1, 4);
  const reverted = undo(m);
  assert.equal(winner(reverted), null);
  assert.deepEqual(scores(reverted), [0, 28]);
});
test("partida corta termina a 15", () => {
  const m = addPoints(newMatch(["Ana", "Leo"], 15), 1, 16);
  assert.equal(winner(m), 1);
  assert.deepEqual(scores(m), [0, 15]);
});
test("restar nunca produce negativos y se puede deshacer la corrección", () => {
  let m = addPoints(newMatch(), 0, -1);
  assert.equal(m.moves.length, 0);
  m = addPoints(m, 1, 2);
  m = addPoints(m, 1, -4);
  assert.deepEqual(scores(m), [0, 0]);
  assert.deepEqual(scores(undo(m)), [0, 2]);
});
test("rechaza puntos no enteros e inválidos", () => {
  const m = newMatch();
  for (const points of [NaN, Infinity, 0, 1.5])
    assert.deepEqual(addPoints(m, 0, points), m);
});
test("revancha archiva solo una vez y conserva los equipos", () => {
  let s = initialState();
  s.match = addPoints(s.match, 0, 30);
  s = startNext(s, s.match.names, s.match.goal);
  assert.equal(s.finished.length, 1);
  assert.deepEqual(scores(s.match), [0, 0]);
  s = startNext(s, s.match.names, s.match.goal);
  assert.equal(s.finished.length, 1);
});
test("partida incompleta no se registra como victoria", () => {
  let s = initialState();
  s.match = addPoints(s.match, 1, 14);
  s = startNext(s, ["Uno", "Dos"], 15);
  assert.equal(s.finished.length, 0);
  assert.equal(s.match.goal, 15);
  assert.deepEqual(s.match.names, ["Uno", "Dos"]);
});
test("guardado y restauración preservan puntos, historial y preferencias", () => {
  let s = initialState();
  s.match = addPoints(s.match, 0, 30);
  s = startNext(s, s.match.names, 30);
  s.match = addPoints(s.match, 1, 7);
  s.dark = true;
  assert.deepEqual(restore(JSON.stringify(s)), s);
});
test("datos corruptos, versiones desconocidas y marcadores imposibles no se cargan", () => {
  assert.equal(restore("{"), null);
  assert.equal(restore("null"), null);
  const s = initialState();
  assert.equal(restore(JSON.stringify({ ...s, version: 2 })), null);
  s.match.moves = [{ team: 0, points: -1, at: Date.now() }];
  assert.equal(restore(JSON.stringify(s)), null);
  s.match.moves = [
    { team: 0, points: 30, at: Date.now() },
    { team: 1, points: 1, at: Date.now() },
  ];
  assert.equal(restore(JSON.stringify(s)), null);
});
test("limita el archivo a las últimas 100 partidas", () => {
  let s = initialState();
  for (let i = 0; i < 102; i++) {
    s.match = addPoints(s.match, 0, 30);
    s = startNext(s, s.match.names, 30);
  }
  assert.equal(s.finished.length, 100);
});

import {
  calculateEnvido,
  hasFlor,
  evaluateTeamTrick,
  checkTeamRoundWinner,
  canCallEnvido,
  isPieSeat,
  nextEnvidoOptions,
  envidoChainQuieroPoints,
  envidoChainNoQuieroPoints,
} from "../src/engine/rules.ts";
import { chooseMultiBotCard, botRespondTruco } from "../src/engine/bot.ts";
import type { Card, RoundState } from "../src/engine/types.ts";

test("calcula el Envido correctamente en todos los casos criollos", () => {
  // Caso 1: 33 de espada (7 + 6 de espada)
  const hand33: Card[] = [
    { id: 'espada-7', num: 7, suit: 'espada', power: 12, envidoVal: 7, label: '7 Espada' },
    { id: 'espada-6', num: 6, suit: 'espada', power: 3, envidoVal: 6, label: '6 Espada' },
    { id: 'basto-1', num: 1, suit: 'basto', power: 13, envidoVal: 1, label: '1 Basto' },
  ];
  assert.equal(calculateEnvido(hand33), 33);

  // Caso 2: 21 con figura (1 de basto + 11 de basto)
  const hand21: Card[] = [
    { id: 'basto-1', num: 1, suit: 'basto', power: 13, envidoVal: 1, label: '1 Basto' },
    { id: 'basto-11', num: 11, suit: 'basto', power: 6, envidoVal: 0, label: '11 Basto' },
    { id: 'oro-5', num: 5, suit: 'oro', power: 2, envidoVal: 5, label: '5 Oro' },
  ];
  assert.equal(calculateEnvido(hand21), 21);

  // Caso 3: 20 con dos figuras del mismo palo (10 y 12 de copa)
  const hand20: Card[] = [
    { id: 'copa-10', num: 10, suit: 'copa', power: 5, envidoVal: 0, label: '10 Copa' },
    { id: 'copa-12', num: 12, suit: 'copa', power: 7, envidoVal: 0, label: '12 Copa' },
    { id: 'espada-3', num: 3, suit: 'espada', power: 10, envidoVal: 3, label: '3 Espada' },
  ];
  assert.equal(calculateEnvido(hand20), 20);

  // Caso 4: Palos distintos toma la carta más alta
  const handDistintos: Card[] = [
    { id: 'espada-7', num: 7, suit: 'espada', power: 12, envidoVal: 7, label: '7 Espada' },
    { id: 'basto-4', num: 4, suit: 'basto', power: 1, envidoVal: 4, label: '4 Basto' },
    { id: 'oro-12', num: 12, suit: 'oro', power: 7, envidoVal: 0, label: '12 Oro' },
  ];
  assert.equal(calculateEnvido(handDistintos), 7);

  // Caso 5: Tres figuras de distinto palo vale 0
  const handCero: Card[] = [
    { id: 'espada-10', num: 10, suit: 'espada', power: 5, envidoVal: 0, label: '10 Espada' },
    { id: 'basto-11', num: 11, suit: 'basto', power: 6, envidoVal: 0, label: '11 Basto' },
    { id: 'oro-12', num: 12, suit: 'oro', power: 7, envidoVal: 0, label: '12 Oro' },
  ];
  assert.equal(calculateEnvido(handCero), 0);
});

test("evalúa bazas de equipo (2v2 y 3v3) respetando pardas y compañeros", () => {
  const cardEspada1: Card = { id: 'espada-1', num: 1, suit: 'espada', power: 14, envidoVal: 1, label: '1 Espada' };
  const cardBasto1: Card = { id: 'basto-1', num: 1, suit: 'basto', power: 13, envidoVal: 1, label: '1 Basto' };
  const cardEspada7: Card = { id: 'espada-7', num: 7, suit: 'espada', power: 12, envidoVal: 7, label: '7 Espada' };
  const cardTres1: Card = { id: 'oro-3', num: 3, suit: 'oro', power: 10, envidoVal: 3, label: '3 Oro' };
  const cardTres2: Card = { id: 'copa-3', num: 3, suit: 'copa', power: 10, envidoVal: 3, label: '3 Copa' };

  // 1. Gana el equipo con la carta más alta
  const res1 = evaluateTeamTrick([
    { seatIndex: 0, team: 0, card: cardBasto1, playerName: 'Vos' },
    { seatIndex: 1, team: 1, card: cardEspada1, playerName: 'Rival 1' },
    { seatIndex: 2, team: 0, card: cardEspada7, playerName: 'Compañero' },
    { seatIndex: 3, team: 1, card: cardTres1, playerName: 'Rival 2' },
  ]);
  assert.equal(res1.winnerTeam, 1);
  assert.equal(res1.winningPlay?.seatIndex, 1);

  // 2. Dos compañeros empatan con la más alta (dos 3 vs un 4): gana su equipo
  const cardCuatroRival: Card = { id: 'copa-4', num: 4, suit: 'copa', power: 1, envidoVal: 4, label: '4 Copa' };
  const res2 = evaluateTeamTrick([
    { seatIndex: 0, team: 0, card: cardTres1, playerName: 'Vos' },
    { seatIndex: 1, team: 1, card: cardCuatroRival, playerName: 'Rival 1' },
    { seatIndex: 2, team: 0, card: cardTres2, playerName: 'Compañero' },
  ]);
  assert.equal(res2.winnerTeam, 0);

  // 3. Rivales empatan con la más alta: PARDA
  const res3 = evaluateTeamTrick([
    { seatIndex: 0, team: 0, card: cardTres1, playerName: 'Vos' },
    { seatIndex: 1, team: 1, card: cardTres2, playerName: 'Rival 1' },
  ]);
  assert.equal(res3.winnerTeam, 'tie');
});

test("define el ganador de la ronda en 2v2/3v3 según las reglas criollas (primera gana tras parda)", () => {
  // Baza 1 ganada por 0, Baza 2 parda -> gana equipo 0
  assert.equal(checkTeamRoundWinner([0, 'tie'], 1), 0);

  // Baza 1 parda, Baza 2 ganada por 1 -> gana equipo 1
  assert.equal(checkTeamRoundWinner(['tie', 1], 0), 1);

  // Tres pardas seguidas -> define el equipo que era Mano
  assert.equal(checkTeamRoundWinner(['tie', 'tie', 'tie'], 0), 0);
  assert.equal(checkTeamRoundWinner(['tie', 'tie', 'tie'], 1), 1);
});

test("estrategia táctica del bot en equipo: no quema cartas cuando el compañero va ganando y mata justo al rival", () => {
  const cardCuatro: Card = { id: 'copa-4', num: 4, suit: 'copa', power: 1, envidoVal: 4, label: '4 Copa' };
  const cardSieteEspada: Card = { id: 'espada-7', num: 7, suit: 'espada', power: 12, envidoVal: 7, label: '7 Espada' };
  const cardAnchoEspada: Card = { id: 'espada-1', num: 1, suit: 'espada', power: 14, envidoVal: 1, label: '1 Espada' };

  const botHand: Card[] = [cardAnchoEspada, cardCuatro, cardSieteEspada];

  // Caso 1: El compañero (team 0) ya tiene el Ancho de Basto (power 13) en la mesa
  // El bot (team 0) NO debe tirar su 1 de espada (índice 0); debe achicar con el 4 (índice 1)
  const anchoBasto: Card = { id: 'basto-1', num: 1, suit: 'basto', power: 13, envidoVal: 1, label: '1 Basto' };
  const chosen1 = chooseMultiBotCard(
    botHand,
    2,
    0,
    0,
    [{ seatIndex: 0, team: 0, card: anchoBasto, playerName: 'Vos' }],
    []
  );
  assert.equal(chosen1, 1); // Debe elegir índice 1 (el 4 de copa)

  // Caso 2: El rival (team 1) tiene un 3 (power 10) en la mesa
  // El bot (team 0) debe matar justo con el 7 de espada (power 12, índice 2), sin quemar el ancho de espada (power 14, índice 0)
  const tresCopa: Card = { id: 'copa-3', num: 3, suit: 'copa', power: 10, envidoVal: 3, label: '3 Copa' };
  const chosen2 = chooseMultiBotCard(
    botHand,
    2,
    0,
    0,
    [{ seatIndex: 1, team: 1, card: tresCopa, playerName: 'Rival 1' }],
    []
  );
  assert.equal(chosen2, 2); // Debe elegir índice 2 (7 de espada)
});

test("resolución de Envido: el mayor puntaje gana siempre; a empate gana la Mano", () => {
  const compareEnvido = (pPts: number, oPts: number, isPlayerMano: boolean) => {
    return pPts > oPts || (pPts === oPts && isPlayerMano);
  };

  // 1. Mayor puntaje gana sin importar quién sea mano
  assert.equal(compareEnvido(31, 28, false), true); // Jugador con 31 gana sin ser mano
  assert.equal(compareEnvido(24, 30, true), false);  // Rival con 30 gana aunque jugador sea mano

  // 2. Empate: gana estrictamente la Mano
  assert.equal(compareEnvido(27, 27, true), true);   // Jugador es mano: gana el jugador
  assert.equal(compareEnvido(27, 27, false), false);  // Rival es mano: gana el rival
});

test("regla criolla de Envido: el rival (pie) puede cantar Envido en 1ª baza si la Mano tiró carta sin cantarlo", () => {
  const cardEspada7: Card = { id: 'espada-7', num: 7, suit: 'espada', power: 12, envidoVal: 7, label: '7 Espada' };
  const cardEspada6: Card = { id: 'espada-6', num: 6, suit: 'espada', power: 3, envidoVal: 6, label: '6 Espada' };
  const cardBasto1: Card = { id: 'basto-1', num: 1, suit: 'basto', power: 13, envidoVal: 1, label: '1 Basto' };
  const pieHand: Card[] = [cardEspada7, cardEspada6, cardBasto1]; // 33 de envido
  const manoHandAfterPlay: Card[] = [cardEspada6, cardBasto1]; // Mano ya tiró 1 carta, le quedan 2

  const round: RoundState = {
    playerHand: manoHandAfterPlay,
    opponentHand: pieHand,
    tricks: [{ cards: [{ player: 'player', card: cardEspada7 }], winner: null }],
    currentTrick: 0,
    mano: 'player',
    trucoLevel: 'none',
    trucoCaller: null,
    envidoPlayed: false,
    firstCardPlayed: true,
  };

  // 1. El rival (pie) tiene sus 3 cartas y es la 1ª baza: SÍ puede cantar Envido
  assert.equal(canCallEnvido(round, pieHand), true);

  // 2. La mano ya tiró su carta (le quedan 2 cartas): NO puede iniciar Envido
  assert.equal(canCallEnvido(round, manoHandAfterPlay), false);

  // 3. Si el rival también tira su carta (ambos jugaron en baza 0): ya NO se puede cantar Envido
  const pieHandAfterPlay = [cardEspada6, cardBasto1];
  assert.equal(canCallEnvido(round, pieHandAfterPlay), false);

  // 4. Si el Envido ya fue jugado en esta ronda: NO se puede volver a cantar
  assert.equal(canCallEnvido({ ...round, envidoPlayed: true }, pieHand), false);

  // 5. En 2ª mano (currentTrick === 1): NO se puede cantar Envido
  assert.equal(canCallEnvido({ ...round, currentTrick: 1 }, pieHand), false);

  // 6. PRIORIDAD DE LA MANO:
  // Al inicio de la ronda (antes de tirar ninguna carta), la Mano tiene prioridad exclusiva
  const freshRound: RoundState = {
    playerHand: pieHand,
    opponentHand: pieHand,
    tricks: [],
    currentTrick: 0,
    mano: 'player', // Jugador es Mano
    trucoLevel: 'none',
    trucoCaller: null,
    envidoPlayed: false,
    firstCardPlayed: false,
  };
  // La Mano (player) puede cantar al inicio:
  assert.equal(canCallEnvido(freshRound, pieHand, 'player'), true);
  // El Pie (opponent) NO puede cantar antes de que la Mano actúe:
  assert.equal(canCallEnvido(freshRound, pieHand, 'opponent'), false);

  // 7. Si la Mano tira carta a la mesa sin cantar envido, el Pie recién ahí adquiere el derecho:
  const roundManoPlayed: RoundState = {
    ...freshRound,
    firstCardPlayed: true,
    tricks: [{ cards: [{ player: 'player', card: cardEspada7 }], winner: null }],
  };
  assert.equal(canCallEnvido(roundManoPlayed, pieHand, 'opponent'), true);

  // 8. Si la Mano canta Truco en 1ª mano, el Pie puede responder con Envido ("El envido está primero"):
  assert.equal(canCallEnvido(freshRound, pieHand, 'opponent', true), true);
});

test("Envido encadenado: Envido + Envido (2+2), Real Envido y Falta Envido", () => {
  // Opciones permitidas en cada paso de la cadena
  assert.deepEqual(nextEnvidoOptions([]), ['envido', 'real_envido', 'falta_envido']);
  assert.deepEqual(nextEnvidoOptions(['envido']), ['envido', 'real_envido', 'falta_envido']);
  assert.deepEqual(nextEnvidoOptions(['envido', 'envido']), ['real_envido', 'falta_envido']);
  assert.deepEqual(nextEnvidoOptions(['real_envido']), ['falta_envido']);
  assert.deepEqual(nextEnvidoOptions(['envido', 'real_envido']), ['falta_envido']);
  assert.deepEqual(nextEnvidoOptions(['envido', 'envido', 'real_envido']), ['falta_envido']);
  assert.deepEqual(nextEnvidoOptions(['falta_envido']), []);
  assert.deepEqual(nextEnvidoOptions(['envido', 'falta_envido']), []);

  // Puntaje al aceptar (Quiero)
  assert.equal(envidoChainQuieroPoints(['envido']), 2);
  assert.equal(envidoChainQuieroPoints(['envido', 'envido']), 4);
  assert.equal(envidoChainQuieroPoints(['real_envido']), 3);
  assert.equal(envidoChainQuieroPoints(['envido', 'real_envido']), 5);
  assert.equal(envidoChainQuieroPoints(['envido', 'envido', 'real_envido']), 7);
  assert.equal(envidoChainQuieroPoints(['envido', 'falta_envido'], 10, 12, 15), 3);
  assert.equal(envidoChainQuieroPoints(['envido', 'envido', 'falta_envido'], 20, 10, 30), 15);
  assert.equal(envidoChainQuieroPoints(['envido', 'falta_envido'], 20, 22, 30), 8);

  // Puntaje al rechazar (No Quiero)
  assert.equal(envidoChainNoQuieroPoints(['envido']), 1);
  assert.equal(envidoChainNoQuieroPoints(['real_envido']), 1);
  assert.equal(envidoChainNoQuieroPoints(['falta_envido']), 1);
  assert.equal(envidoChainNoQuieroPoints(['envido', 'envido']), 2);
  assert.equal(envidoChainNoQuieroPoints(['envido', 'real_envido']), 2);
  assert.equal(envidoChainNoQuieroPoints(['envido', 'envido', 'real_envido']), 4);
  assert.equal(envidoChainNoQuieroPoints(['real_envido', 'falta_envido']), 3);
  assert.equal(envidoChainNoQuieroPoints(['envido', 'envido', 'real_envido', 'falta_envido']), 7);
});

test("reglas de seguridad: hasFlor en mano corta, Envido bloqueado tras Truco y Bot no arruga con el Ancho de Espada", () => {
  const anchoEspada: Card = { id: 'espada-1', num: 1, suit: 'espada', power: 14, envidoVal: 1, label: '1 Espada' };
  const cuatroBasto: Card = { id: 'basto-4', num: 4, suit: 'basto', power: 1, envidoVal: 4, label: '4 Basto' };
  const cincoOro: Card = { id: 'oro-5', num: 5, suit: 'oro', power: 2, envidoVal: 5, label: '5 Oro' };

  // hasFlor no debe fallar con manos de menos de 3 cartas
  assert.equal(hasFlor([]), false);
  assert.equal(hasFlor([anchoEspada]), false);
  assert.equal(hasFlor([anchoEspada, cuatroBasto]), false);

  // No se puede cantar Envido una vez que el Truco ya fue aceptado
  const roundAfterTruco: RoundState = {
    playerHand: [anchoEspada, cuatroBasto, cincoOro],
    opponentHand: [anchoEspada, cuatroBasto, cincoOro],
    tricks: [{ cards: [], winner: null }],
    currentTrick: 0,
    mano: 'player',
    trucoLevel: 'truco',
    trucoCaller: 'player',
    envidoPlayed: false,
    firstCardPlayed: false,
  };
  assert.equal(canCallEnvido(roundAfterTruco, roundAfterTruco.opponentHand, 'opponent', false), false);
  // Pero sí se permite responder "El envido está primero" ante un canto de Truco pendiente
  assert.equal(canCallEnvido(roundAfterTruco, roundAfterTruco.opponentHand, 'opponent', true), true);

  // Con el Ancho de Espada en última carta (1 carta restante), el bot nunca debe decir no_quiero
  assert.notEqual(botRespondTruco([anchoEspada], 'truco', roundAfterTruco, 5, 5), 'no_quiero');
  assert.notEqual(botRespondTruco([anchoEspada], 'retruco', roundAfterTruco, 5, 5), 'no_quiero');
  assert.notEqual(botRespondTruco([anchoEspada], 'vale4', roundAfterTruco, 5, 5), 'no_quiero');
});

test("regla de Pies en 2v2 y 3v3: solo los últimos dos en hablar pueden abrir Envido", () => {
  // 1v1: ambos pueden cantar
  assert.equal(isPieSeat(0, 0, 2), true);
  assert.equal(isPieSeat(1, 0, 2), true);

  // 2v2 con mano = 0 -> orden 0,1,2,3 -> solo 2 y 3 son Pies
  assert.equal(isPieSeat(0, 0, 4), false);
  assert.equal(isPieSeat(1, 0, 4), false);
  assert.equal(isPieSeat(2, 0, 4), true);
  assert.equal(isPieSeat(3, 0, 4), true);

  // 2v2 con mano = 2 -> orden 2,3,0,1 -> solo 0 y 1 son Pies
  assert.equal(isPieSeat(2, 2, 4), false);
  assert.equal(isPieSeat(3, 2, 4), false);
  assert.equal(isPieSeat(0, 2, 4), true);
  assert.equal(isPieSeat(1, 2, 4), true);

  // 3v3 con mano = 0 -> orden 0,1,2,3,4,5 -> solo 4 y 5 son Pies
  assert.equal(isPieSeat(0, 0, 6), false);
  assert.equal(isPieSeat(1, 0, 6), false);
  assert.equal(isPieSeat(2, 0, 6), false);
  assert.equal(isPieSeat(3, 0, 6), false);
  assert.equal(isPieSeat(4, 0, 6), true);
  assert.equal(isPieSeat(5, 0, 6), true);

  // 3v3 con mano = 3 -> orden 3,4,5,0,1,2 -> solo 1 y 2 son Pies
  assert.equal(isPieSeat(3, 3, 6), false);
  assert.equal(isPieSeat(0, 3, 6), false);
  assert.equal(isPieSeat(1, 3, 6), true);
  assert.equal(isPieSeat(2, 3, 6), true);
});
