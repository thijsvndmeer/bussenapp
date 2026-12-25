import { Card, Player } from '../../types';
import { RoomParticipant, SyncedPendingMatches } from './types';

/**
 * Returns true if `actorClientId` is allowed to act on behalf of `targetPlayerId`.
 * - Normal play: only the owning client can act for their player.
 * - Local guests (`isGuest: true`): only the current Host can act for them.
 * - Host takeover: Host can act for any player when `hostTakeover` is explicitly enabled.
 */
export const canClientControlPlayer = (
  participants: RoomParticipant[],
  hostClientId: string,
  actorClientId: string,
  targetPlayerId: string,
  hostTakeover: boolean = false
): boolean => {
  if (hostTakeover && actorClientId === hostClientId) return true;

  const participant = participants.find((p) => p.playerId === targetPlayerId);
  if (!participant) return actorClientId === hostClientId;

  if (participant.isGuest) {
    return actorClientId === hostClientId;
  }

  return participant.clientId === actorClientId;
};

/**
 * Returns true if `player` in `players` is controllable by `actorClientId`.
 * Supports direct `ownerClientId` metadata as well as `participants` lookup.
 */
export const canClientControlPlayerEntity = (
  player: Player | undefined,
  participants: RoomParticipant[],
  hostClientId: string,
  actorClientId: string,
  hostTakeover: boolean = false
): boolean => {
  if (!player) return false;
  if (hostTakeover && actorClientId === hostClientId) return true;
  if (player.isGuest) return actorClientId === hostClientId;
  if (player.ownerClientId) return player.ownerClientId === actorClientId;
  return canClientControlPlayer(participants, hostClientId, actorClientId, player.id, hostTakeover);
};

export interface LocalPendingMatchesView {
  card: Card;
  sips: number;
  matches: {
    player: Player;
    count: number;
    initialCount: number;
  }[];
  bannerPosition?: 'top' | 'bottom';
}

/**
 * Filters pending Pyramid matches so each phone ONLY sees the match(es)
 * belonging to player(s) controllable by this phone (own player, plus Host's
 * local guests or Host Takeover when enabled).
 * Returns null if no match belongs to this phone.
 */
export const filterPendingMatchesForPhone = (
  pendingMatches: LocalPendingMatchesView | SyncedPendingMatches | null,
  players: Player[],
  participants: RoomParticipant[],
  hostClientId: string,
  localClientId: string,
  hostTakeover: boolean = false
): LocalPendingMatchesView | null => {
  if (!pendingMatches || pendingMatches.matches.length === 0) return null;

  const filtered: LocalPendingMatchesView['matches'] = [];

  for (const entry of pendingMatches.matches) {
    const player =
      'player' in entry
        ? entry.player
        : players.find((p) => p.id === entry.playerId);
    if (!player) continue;
    if (canClientControlPlayerEntity(player, participants, hostClientId, localClientId, hostTakeover)) {
      filtered.push({
        player,
        count: entry.count,
        initialCount: entry.initialCount,
      });
    }
  }

  if (filtered.length === 0) return null;

  return {
    card: pendingMatches.card,
    sips: pendingMatches.sips,
    matches: filtered,
    bannerPosition: pendingMatches.bannerPosition,
  };
};

export const canLocalPhoneActInRound = (
  activePlayer: Player | undefined,
  participants: RoomParticipant[],
  hostClientId: string,
  localClientId: string,
  hostTakeover: boolean = false
): boolean => canClientControlPlayerEntity(activePlayer, participants, hostClientId, localClientId, hostTakeover);

export const canLocalPhoneFlipPyramid = (
  hostClientId: string,
  localClientId: string
): boolean => hostClientId === localClientId;

export const canLocalPhoneSelectSharedBus = (
  primaryPassengerId: string | undefined,
  participants: RoomParticipant[],
  hostClientId: string,
  localClientId: string,
  hostTakeover: boolean = false
): boolean => {
  if (!primaryPassengerId) return false;
  return canClientControlPlayer(participants, hostClientId, localClientId, primaryPassengerId, hostTakeover);
};

export const TAKEOVER_OFFER_DELAY_MS = 10_000;

/**
 * Returns true if the Host should automatically take over right now because
 * every remote (non-host, non-guest) player responsible for the current action
 * is disconnected. Returns false if the Host or any local guest can already act,
 * or if any responsible remote player is still connected.
 */
export const shouldAutoTakeoverActors = (
  actorPlayerIds: string[],
  participants: RoomParticipant[],
  hostClientId: string,
  localClientId: string
): boolean => {
  if (!hostClientId || localClientId !== hostClientId || actorPlayerIds.length === 0) {
    return false;
  }

  const remoteOwners: RoomParticipant[] = [];
  for (const playerId of actorPlayerIds) {
    const participant = participants.find((p) => p.playerId === playerId);
    if (!participant || participant.isGuest || participant.isHost || participant.clientId === hostClientId) {
      return false;
    }
    remoteOwners.push(participant);
  }

  return remoteOwners.length > 0 && remoteOwners.every((p) => !p.connected);
};

export const canLocalPhoneActInBus = (
  busPassengerIds: string[],
  participants: RoomParticipant[],
  hostClientId: string,
  localClientId: string,
  hostTakeover: boolean = false
): boolean => {
  if (busPassengerIds.length === 0) return false;
  if (hostTakeover && localClientId === hostClientId) return true;
  return busPassengerIds.some((id) =>
    canClientControlPlayer(participants, hostClientId, localClientId, id, hostTakeover)
  );
};

export const shouldShowTurnHandoffScreen = (
  isMultiplayer: boolean,
  isHost: boolean,
  player: Player | undefined,
  participants: RoomParticipant[] = []
): boolean => {
  if (!isMultiplayer) return true;
  if (!isHost || !player) return false;
  if (player.isGuest) return true;
  return Boolean(participants.find((p) => p.playerId === player.id)?.isGuest);
};
