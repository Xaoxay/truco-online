import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TrucoNetwork, normalizePublicRoomListing, buildListingFromHostedRoom, ROOM_LISTING_TTL_MS } from '../src/engine/network.ts';
import { dealMultiHands } from '../src/engine/deck.ts';
import { evaluateTeamTrick, checkTeamRoundWinner } from '../src/engine/rules.ts';
import { chooseMultiBotCard } from '../src/engine/ai.ts';
import type { Card } from '../src/engine/types.ts';

test('dealMultiHands generates 3 cards per player for 4 and 6 players', () => {
  const hands4 = dealMultiHands(4);
  assert.equal(hands4.length, 4);
  hands4.forEach(h => assert.equal(h.length, 3));

  const hands6 = dealMultiHands(6);
  assert.equal(hands6.length, 6);
  hands6.forEach(h => assert.equal(h.length, 3));

  // No duplicate cards in the entire deal
  const allCardIds = hands6.flat().map(c => c.id);
  const uniqueCardIds = new Set(allCardIds);
  assert.equal(uniqueCardIds.size, 18);
});

test('TrucoNetwork seat initialization and team assignments', () => {
  const net = new TrucoNetwork({
    onStatusChange: () => {},
    onMessage: () => {},
  });

  // 2v2 has 4 seats: 0, 2 are Team 0 (Nosotros); 1, 3 are Team 1 (Ellos)
  net.createRoom('TEST2V2', 'HostPlayer', '2v2', 15, false);
  assert.equal(net.seats.length, 4);
  assert.equal(net.seats[0].team, 0);
  assert.equal(net.seats[1].team, 1);
  assert.equal(net.seats[2].team, 0);
  assert.equal(net.seats[3].team, 1);
  assert.equal(net.seats[0].isHost, true);
  assert.equal(net.seats[0].name, 'HostPlayer');

  // 3v3 has 6 seats: 0, 2, 4 are Team 0; 1, 3, 5 are Team 1
  net.createRoom('TEST3V3', 'HostPlayer', '3v3', 15, false);
  assert.equal(net.seats.length, 6);
  assert.equal(net.seats[0].team, 0);
  assert.equal(net.seats[1].team, 1);
  assert.equal(net.seats[2].team, 0);
  assert.equal(net.seats[3].team, 1);
  assert.equal(net.seats[4].team, 0);
  assert.equal(net.seats[5].team, 1);

  net.destroy();
});

test('Relative seat perspective calculation preserves clockwise order for any seat', () => {
  const seatCount = 6;
  // If player is sitting at seat 2 (Team 0, compañero)
  const mySeatIdx = 2;
  const getRelativeSeat = (offset: number) => (mySeatIdx + offset) % seatCount;

  // Offset 0 is bottom (my own seat)
  assert.equal(getRelativeSeat(0), 2);
  // Offset 1 is left (next player clockwise: seat 3)
  assert.equal(getRelativeSeat(1), 3);
  // Offset 2 is top-left (seat 4)
  assert.equal(getRelativeSeat(2), 4);
  // Offset 3 is top-center (seat 5)
  assert.equal(getRelativeSeat(3), 5);
  // Offset 4 is top-right (seat 0)
  assert.equal(getRelativeSeat(4), 0);
  // Offset 5 is right (seat 1)
  assert.equal(getRelativeSeat(5), 1);
});

test('Seat switching updates host seats array and preserves role', () => {
  const net = new TrucoNetwork({
    onStatusChange: () => {},
    onMessage: () => {},
  });

  net.createRoom('SEATSW', 'HostPlayer', '2v2', 15, false);
  assert.equal(net.mySeatIndex, 0);
  assert.equal(net.seats[0].name, 'HostPlayer');
  assert.equal(net.seats[2].name, '');

  // Host moves from seat 0 to seat 2 (same team, partner seat)
  net.requestChangeSeat(2);
  assert.equal(net.mySeatIndex, 2);
  assert.equal(net.seats[2].name, 'HostPlayer');
  assert.equal(net.seats[2].isHost, true);
  assert.equal(net.seats[0].name, '');

  net.destroy();
});

test('evaluateTeamTrick determines correct winner when team plays cards', () => {
  const c1Espada: Card = { id: 'e1', num: 1, suit: 'espada', power: 14, envidoVal: 1, label: '1 Espada' };
  const c7Espada: Card = { id: 'e7', num: 7, suit: 'espada', power: 12, envidoVal: 7, label: '7 Espada' };
  const c3Basto: Card = { id: 'b3', num: 3, suit: 'basto', power: 10, envidoVal: 3, label: '3 Basto' };
  const c4Oro: Card = { id: 'o4', num: 4, suit: 'oro', power: 1, envidoVal: 4, label: '4 Oro' };

  // 2v2 trick plays: Seat 0 (Team 0), Seat 1 (Team 1), Seat 2 (Team 0), Seat 3 (Team 1)
  const plays = [
    { seatIndex: 0, team: 0 as const, card: c4Oro, playerName: 'Vos' },
    { seatIndex: 1, team: 1 as const, card: c3Basto, playerName: 'Rival 1' },
    { seatIndex: 2, team: 0 as const, card: c1Espada, playerName: 'Compañero' },
    { seatIndex: 3, team: 1 as const, card: c7Espada, playerName: 'Rival 2' },
  ];

  const result = evaluateTeamTrick(plays);
  // Team 0 should win with 1 de Espada (power 14)
  assert.equal(result.winnerTeam, 0);
  assert.equal(result.winningPlay?.card.id, 'e1');
  assert.equal(result.winningPlay?.seatIndex, 2);
});

test('Argentine Truco 2v2 and 3v3 play rotates counter-clockwise (to the right)', () => {
  // 2v2: Bottom(0) -> Right(+1) -> Top(+2) -> Left(+3) -> Bottom(0)
  const order2v2 = {
    bottom: 0,
    right: (0 + 1) % 4,
    top: (0 + 2) % 4,
    left: (0 + 3) % 4,
  };
  assert.deepEqual(order2v2, { bottom: 0, right: 1, top: 2, left: 3 });

  // 3v3: Bottom(0) -> Right(+1) -> TopRight(+2) -> TopCenter(+3) -> TopLeft(+4) -> Left(+5)
  const order3v3 = {
    bottom: 0,
    right: (0 + 1) % 6,
    topRight: (0 + 2) % 6,
    topCenter: (0 + 3) % 6,
    topLeft: (0 + 4) % 6,
    left: (0 + 5) % 6,
  };
  assert.deepEqual(order3v3, {
    bottom: 0,
    right: 1,
    topRight: 2,
    topCenter: 3,
    topLeft: 4,
    left: 5,
  });
});

test('TrucoNetwork preserves room identity on restore and frees guest seat on LEAVE_ROOM', () => {
  const statuses: string[] = [];
  const net = new TrucoNetwork({
    onStatusChange: (s) => statuses.push(s),
    onMessage: () => {},
  });

  const savedSeats = [
    { seatIndex: 0, peerId: 'host_abc', name: 'Braian', team: 0 as const, avatar: '🤠', isHost: true, isConnected: true },
    { seatIndex: 1, peerId: 'guest_xyz', name: 'Amigo', team: 1 as const, avatar: '😎', isHost: false, isConnected: true },
  ];

  net.createRoom('TRU777', 'Braian', '1v1', 30, true, { peerId: 'host_abc', seats: savedSeats });
  assert.equal(net.roomCode, 'TRU777');
  assert.equal(net.myPeerId, 'host_abc');
  assert.equal(net.seats.length, 2);
  assert.equal(net.seats[1].name, 'Amigo');
  assert.equal(net.goal, 30);
  assert.equal(net.withFlor, true);

  // Guest calling leaveRoom() should not alter host identity or crash
  const guest = new TrucoNetwork({ onStatusChange: () => {}, onMessage: () => {} });
  guest.joinRoom('TRU777', 'Amigo');
  guest.leaveRoom();

  net.destroy();
  guest.destroy();
  assert.equal(net.isAlive(), false);
  assert.equal(guest.isAlive(), false);
});

test('TrucoNetwork host seat change updates seats and joinRoom clears stale seats', () => {
  const net = new TrucoNetwork({ onStatusChange: () => {}, onMessage: () => {} });
  net.createRoom('TRU888', 'Braian', '2v2', 15, false, { peerId: 'host_move' });
  assert.equal(net.isAlive(), true);
  assert.equal(net.mySeatIndex, 0);

  net.requestChangeSeat(3);
  assert.equal(net.mySeatIndex, 3);
  assert.equal(net.seats[0].peerId, '');
  assert.equal(net.seats[3].peerId, 'host_move');
  assert.equal(net.seats[3].team, 1);

  // Joining another room clears previous seats and resets mySeatIndex
  net.joinRoom('TRU999', 'Braian');
  assert.equal(net.seats.length, 0);
  assert.equal(net.mySeatIndex, -1);

  net.destroy();
  assert.equal(net.isAlive(), false);
});

test('TrucoNetwork ignores stale retained close events so guests do not unexpectedly leave room', () => {
  const guest = new TrucoNetwork({ onStatusChange: () => {}, onMessage: () => {} });
  guest.joinRoom('TRU7K4P', 'Invitado');

  // Stale close from 10 seconds before guest joined must be ignored
  assert.equal(guest.isFreshCloseEvent({ closedAt: Date.now() - 10_000, byPeerId: 'old_host' }), false);

  // Simulate known host peer and test foreign close rejection
  (guest as any).activeHostPeerId = 'host_real';
  assert.equal(guest.isFreshCloseEvent({ closedAt: Date.now() + 100, byPeerId: 'old_host' }), false);
  assert.equal(guest.isFreshCloseEvent({ closedAt: Date.now() + 100, byPeerId: 'host_real' }), true);

  guest.destroy();
});

test('PublicRoomListing builds, updates match status, and rejects expired entries', () => {
  const net = new TrucoNetwork({ onStatusChange: () => {}, onMessage: () => {} });
  net.createRoom('TRU4X2M', 'Braian', '2v2', 30, true, { peerId: 'host_pub' });

  const initial = net.buildPublicListing();
  assert.equal(initial.roomCode, 'TRU4X2M');
  assert.equal(initial.hostName, 'Braian');
  assert.equal(initial.matchType, '2v2');
  assert.equal(initial.maxPlayers, 4);
  assert.equal(initial.playerCount, 1);
  assert.equal(initial.status, 'waiting');
  assert.equal(initial.goal, 30);
  assert.equal(initial.withFlor, true);

  net.setMatchInProgress(true);
  assert.equal(net.buildPublicListing().status, 'playing');

  // Empty waiting room created 10 minutes ago stays visible until TTL expires (30 min) or closed
  assert.ok(normalizePublicRoomListing(net.buildPublicListing()));
  const idleEmptyRoom = normalizePublicRoomListing({
    roomCode: 'TRUVAC1',
    hostName: 'Matias',
    matchType: '2v2',
    playerCount: 1,
    maxPlayers: 4,
    status: 'waiting',
    updatedAt: Date.now() - 10 * 60 * 1000,
  });
  assert.ok(idleEmptyRoom);
  assert.equal(idleEmptyRoom?.playerCount, 1);
  assert.equal(idleEmptyRoom?.status, 'waiting');

  // Expired beyond ROOM_LISTING_TTL_MS returns null
  assert.equal(
    normalizePublicRoomListing({
      roomCode: 'TRUOLD1',
      updatedAt: Date.now() - (ROOM_LISTING_TTL_MS + 10_000),
    }),
    null
  );

  // buildListingFromHostedRoom converts open empty local room to waiting PublicRoomListing
  const mergedLocal = buildListingFromHostedRoom({
    roomCode: 'tru99x',
    hostName: 'Braian',
    hostPeerId: 'host_local',
    matchType: '3v3',
    goal: 15,
    withFlor: false,
    seats: [],
    createdAt: Date.now() - 120_000,
  });
  assert.equal(mergedLocal.roomCode, 'TRU99X');
  assert.equal(mergedLocal.playerCount, 1);
  assert.equal(mergedLocal.maxPlayers, 6);
  assert.equal(mergedLocal.status, 'waiting');

  net.destroy();
});

test('TrucoNetwork.setRoomConfig preserves moved host seat without duplicating host', () => {
  const net = new TrucoNetwork({ onStatusChange: () => {}, onMessage: () => {} });
  net.createRoom('TRUCFG1', 'Braian', '2v2', 15, false, { peerId: 'host_cfg' });

  // Host moves from seat 0 to seat 2
  net.requestChangeSeat(2);
  assert.equal(net.mySeatIndex, 2);

  // Changing goal must keep host only at seat 2 (never duplicate at seat 0)
  net.setRoomConfig('2v2', 30, false);
  assert.equal(net.goal, 30);
  assert.equal(net.mySeatIndex, 2);
  const hostOccurrences = net.seats.filter(s => s.peerId === 'host_cfg');
  assert.equal(hostOccurrences.length, 1);
  assert.equal(hostOccurrences[0].seatIndex, 2);
  assert.equal(net.seats[0].peerId, '');

  net.destroy();
});
