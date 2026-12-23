import { RoomParticipant, SyncedGameSnapshot } from './types';

/**
 * Deterministic host election: picks the earliest-joined connected non-guest participant.
 * Ties break lexicographically by clientId so all peers agree on the same new host.
 */
export const electNextHost = (
  participants: RoomParticipant[],
  excludedClientIds: Set<string> = new Set()
): RoomParticipant | null => {
  const candidates = participants.filter(
    (p) => !p.isGuest && p.connected && !excludedClientIds.has(p.clientId)
  );
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
    return a.clientId.localeCompare(b.clientId);
  });

  return candidates[0];
};

/**
 * Applies host migration to a game snapshot:
 * - Demotes the old host and marks it disconnected
 * - Promotes the new host and marks it connected
 * - Reassigns any local guests owned by the old host to the new host
 * - Bumps snapshot version so all peers accept the migrated state
 */
export const applyHostMigrationToSnapshot = (
  snapshot: SyncedGameSnapshot,
  newHostClientId: string,
  now: number = Date.now()
): SyncedGameSnapshot => {
  const oldHostClientId = snapshot.hostClientId;
  if (oldHostClientId === newHostClientId) return snapshot;

  const updatedParticipants = snapshot.participants.map((p) => {
    if (p.clientId === newHostClientId) {
      return { ...p, isHost: true, connected: true, lastSeenAt: now };
    }
    if (p.clientId === oldHostClientId) {
      return { ...p, isHost: false, connected: false };
    }
    return p;
  });

  const updatedPlayers = snapshot.players.map((player) => {
    if (player.isGuest && player.ownerClientId === oldHostClientId) {
      return { ...player, ownerClientId: newHostClientId };
    }
    return player;
  });

  return {
    ...snapshot,
    hostClientId: newHostClientId,
    version: snapshot.version + 1,
    participants: updatedParticipants,
    players: updatedPlayers,
    updatedAt: now,
  };
};
