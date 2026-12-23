import { describe, it, expect } from 'vitest';
import { electNextHost, applyHostMigrationToSnapshot, shouldYieldToOtherLobby } from '../../src/multiplayer/hostElection';
import { LobbyBeacon, RoomParticipant, SyncedGameSnapshot } from '../../src/multiplayer/types';
import { CardStyle, GamePhase, RoundStep } from '../../types';

const makeParticipant = (overrides: Partial<RoomParticipant>): RoomParticipant => ({
  clientId: 'c1',
  playerId: 'p1',
  name: 'Alice',
  isHost: false,
  isGuest: false,
  connected: true,
  joinedAt: 100,
  lastSeenAt: 100,
  ...overrides,
});

describe('hostElection', () => {
  it('elects earliest joined connected non-guest participant', () => {
    const participants: RoomParticipant[] = [
      makeParticipant({ clientId: 'host', playerId: 'p_host', name: 'Host', isHost: true, connected: false, joinedAt: 1 }),
      makeParticipant({ clientId: 'guest', playerId: 'p_guest', name: 'Guest', isGuest: true, connected: true, joinedAt: 2 }),
      makeParticipant({ clientId: 'c3', playerId: 'p3', name: 'Cara', connected: true, joinedAt: 300 }),
      makeParticipant({ clientId: 'c2', playerId: 'p2', name: 'Bob', connected: true, joinedAt: 200 }),
    ];

    const winner = electNextHost(participants, new Set(['host']));
    expect(winner?.clientId).toBe('c2');
  });

  it('breaks joinedAt ties deterministically by clientId', () => {
    const participants: RoomParticipant[] = [
      makeParticipant({ clientId: 'c_b', playerId: 'pb', joinedAt: 200 }),
      makeParticipant({ clientId: 'c_a', playerId: 'pa', joinedAt: 200 }),
    ];
    expect(electNextHost(participants)?.clientId).toBe('c_a');
  });

  it('reassigns old host guests to the new host and bumps snapshot version', () => {
    const snapshot: SyncedGameSnapshot = {
      roomCode: 'K7MP',
      hostClientId: 'c_host',
      version: 5,
      locked: false,
      bannedClientIds: [],
      participants: [
        makeParticipant({ clientId: 'c_host', playerId: 'mp_host', name: 'Thijs', isHost: true, connected: true, joinedAt: 1 }),
        makeParticipant({ clientId: 'c_bob', playerId: 'mp_bob', name: 'Bob', connected: true, joinedAt: 2 }),
        makeParticipant({ clientId: 'guest_1', playerId: 'guest_1', name: 'Guest', isGuest: true, connected: true, joinedAt: 3 }),
      ],
      settings: { pyramidRows: 5, sharedBus: false, busLength: 5, busDecks: 1, doublePyramidCards: false, cardStyle: CardStyle.MODERN },
      phase: GamePhase.PYRAMID,
      players: [
        { id: 'mp_host', name: 'Thijs', hand: [], drinksTaken: 0, drinksDistributed: 0, adtjes: 0, isDealer: false, ownerClientId: 'c_host' },
        { id: 'mp_bob', name: 'Bob', hand: [], drinksTaken: 0, drinksDistributed: 0, adtjes: 0, isDealer: false, ownerClientId: 'c_bob' },
        { id: 'guest_1', name: 'Guest', hand: [], drinksTaken: 0, drinksDistributed: 0, adtjes: 0, isDealer: false, ownerClientId: 'c_host', isGuest: true },
      ],
      deck: [],
      immunePlayerId: null,
      activePlayerIndex: 0,
      roundStep: RoundStep.RED_BLACK,
      feedback: null,
      lastDrawnCard: null,
      isDiscoActive: false,
      showConfetti: false,
      pyramid: [],
      revealedPyramidCardIds: [],
      doubledPyramidCardIds: [],
      isPyramidDoubleSetup: false,
      pyramidDoubleSetupRow: 0,
      isPyramidComplete: false,
      pendingMatches: null,
      distributeBanner: null,
      busPassengerIds: [],
      busDriverId: null,
      busCards: [],
      busDeck: [],
      extraDecks: [],
      currentPackCards: [],
      currentBusIndex: 1,
      busWrongCardIndex: null,
      isBusResetting: false,
      isBusWon: false,
      busSipsTaken: 0,
      busAttempts: 1,
      busDecksUsed: 1,
      oldCardsInLayoutCount: 0,
      discardedCardsCount: 0,
      isSharedBusSelecting: false,
      busTransition: null,
      recentSipEvents: [],
      updatedAt: 100,
    };

    const migrated = applyHostMigrationToSnapshot(snapshot, 'c_bob', 999);
    expect(migrated.hostClientId).toBe('c_bob');
    expect(migrated.version).toBe(6);
    expect(migrated.participants.find((p) => p.clientId === 'c_host')?.isHost).toBe(false);
    expect(migrated.participants.find((p) => p.clientId === 'c_host')?.connected).toBe(false);
    expect(migrated.participants.find((p) => p.clientId === 'c_bob')?.isHost).toBe(true);
    expect(migrated.players.find((p) => p.id === 'guest_1')?.ownerClientId).toBe('c_bob');
  });

  it('breaks simultaneous lobby creation ties deterministically', () => {
    const base: LobbyBeacon = {
      roomCode: 'AAAA',
      hostClientId: 'c_b',
      hostName: 'B',
      playerCount: 1,
      maxPlayers: 12,
      locked: false,
      started: false,
      createdAt: 1000,
      updatedAt: 1000,
      source: 'wifi',
    };
    const bigger: LobbyBeacon = { ...base, roomCode: 'BBBB', hostClientId: 'c_z', playerCount: 2, createdAt: 2000 };
    const earlier: LobbyBeacon = { ...base, roomCode: 'CCCC', hostClientId: 'c_z', createdAt: 500 };
    const lowerId: LobbyBeacon = { ...base, roomCode: 'DDDD', hostClientId: 'c_a', createdAt: 1000 };
    const locked: LobbyBeacon = { ...base, roomCode: 'EEEE', hostClientId: 'c_a', playerCount: 5, locked: true };

    expect(shouldYieldToOtherLobby(base, bigger)).toBe(true);
    expect(shouldYieldToOtherLobby(base, earlier)).toBe(true);
    expect(shouldYieldToOtherLobby(base, lowerId)).toBe(true);
    expect(shouldYieldToOtherLobby(lowerId, base)).toBe(false);
    expect(shouldYieldToOtherLobby(base, locked)).toBe(false);
  });
});
