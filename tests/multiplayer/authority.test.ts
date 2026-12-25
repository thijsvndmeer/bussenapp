import { describe, it, expect } from 'vitest';
import {
  canClientControlPlayer,
  canLocalPhoneActInBus,
  canLocalPhoneActInRound,
  canLocalPhoneFlipPyramid,
  filterPendingMatchesForPhone,
  shouldShowTurnHandoffScreen,
} from '../../src/multiplayer/authority';
import { RoomParticipant } from '../../src/multiplayer/types';
import { Player, Rank, Suit } from '../../types';

const participants: RoomParticipant[] = [
  { clientId: 'host', playerId: 'p_host', name: 'Host', isHost: true, isGuest: false, connected: true, joinedAt: 1, lastSeenAt: 1 },
  { clientId: 'alice', playerId: 'p_alice', name: 'Alice', isHost: false, isGuest: false, connected: true, joinedAt: 2, lastSeenAt: 2 },
  { clientId: 'bob', playerId: 'p_bob', name: 'Bob', isHost: false, isGuest: false, connected: true, joinedAt: 3, lastSeenAt: 3 },
  { clientId: 'guest', playerId: 'p_guest', name: 'Guest', isHost: false, isGuest: true, connected: true, joinedAt: 4, lastSeenAt: 4 },
];

const players: Player[] = [
  { id: 'p_host', name: 'Host', hand: [], drinksTaken: 0, drinksDistributed: 0, adtjes: 0, isDealer: false, ownerClientId: 'host' },
  { id: 'p_alice', name: 'Alice', hand: [], drinksTaken: 0, drinksDistributed: 0, adtjes: 0, isDealer: false, ownerClientId: 'alice' },
  { id: 'p_bob', name: 'Bob', hand: [], drinksTaken: 0, drinksDistributed: 0, adtjes: 0, isDealer: false, ownerClientId: 'bob' },
  { id: 'p_guest', name: 'Guest', hand: [], drinksTaken: 0, drinksDistributed: 0, adtjes: 0, isDealer: false, ownerClientId: 'host', isGuest: true },
];

describe('multiplayer authority & private pyramid matches', () => {
  it('allows only owner or host (for guest / takeover) to control a player', () => {
    expect(canClientControlPlayer(participants, 'host', 'alice', 'p_alice')).toBe(true);
    expect(canClientControlPlayer(participants, 'host', 'bob', 'p_alice')).toBe(false);
    expect(canClientControlPlayer(participants, 'host', 'host', 'p_guest')).toBe(true);
    expect(canClientControlPlayer(participants, 'host', 'alice', 'p_guest')).toBe(false);
    expect(canClientControlPlayer(participants, 'host', 'host', 'p_alice', false)).toBe(false);
    expect(canClientControlPlayer(participants, 'host', 'host', 'p_alice', true)).toBe(true);
  });

  it('shows pending Pyramid match ONLY on phones owning matching cards', () => {
    const pending = {
      card: { id: 'c1', suit: Suit.HEARTS, rank: Rank.SEVEN },
      sips: 3,
      matches: [
        { player: players[1], count: 1, initialCount: 1 }, // Alice
        { player: players[3], count: 1, initialCount: 1 }, // Guest (owned by host)
      ],
    };

    const aliceView = filterPendingMatchesForPhone(pending, players, participants, 'host', 'alice');
    expect(aliceView?.matches.map((m) => m.player.id)).toEqual(['p_alice']);

    const bobView = filterPendingMatchesForPhone(pending, players, participants, 'host', 'bob');
    expect(bobView).toBeNull();

    const hostView = filterPendingMatchesForPhone(pending, players, participants, 'host', 'host');
    expect(hostView?.matches.map((m) => m.player.id)).toEqual(['p_guest']);

    const hostTakeoverView = filterPendingMatchesForPhone(pending, players, participants, 'host', 'host', true);
    expect(hostTakeoverView?.matches.map((m) => m.player.id)).toEqual(['p_alice', 'p_guest']);
  });

  it('gates round, pyramid flip, and bus actions correctly', () => {
    expect(canLocalPhoneActInRound(players[1], participants, 'host', 'alice')).toBe(true);
    expect(canLocalPhoneActInRound(players[1], participants, 'host', 'bob')).toBe(false);
    expect(canLocalPhoneFlipPyramid('host', 'host')).toBe(true);
    expect(canLocalPhoneFlipPyramid('host', 'alice')).toBe(false);
    expect(canLocalPhoneActInBus(['p_bob'], participants, 'host', 'bob')).toBe(true);
    expect(canLocalPhoneActInBus(['p_bob'], participants, 'host', 'alice')).toBe(false);
    expect(canLocalPhoneActInBus(['p_bob'], participants, 'host', 'host', true)).toBe(true);
  });

  it('shows turn-handoff screen in single-player and only on Host for local guests in multiplayer', () => {
    const participantOnlyGuest: Player = {
      id: 'p_guest',
      name: 'Guest',
      hand: [],
      drinksTaken: 0,
      drinksDistributed: 0,
      adtjes: 0,
      isDealer: false,
    };

    expect(shouldShowTurnHandoffScreen(false, false, players[1], participants)).toBe(true);
    expect(shouldShowTurnHandoffScreen(true, true, players[3], participants)).toBe(true);
    expect(shouldShowTurnHandoffScreen(true, true, participantOnlyGuest, participants)).toBe(true);
    expect(shouldShowTurnHandoffScreen(true, true, players[0], participants)).toBe(false);
    expect(shouldShowTurnHandoffScreen(true, true, players[1], participants)).toBe(false);
    expect(shouldShowTurnHandoffScreen(true, false, players[3], participants)).toBe(false);
  });
});
