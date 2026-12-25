import { StoreApi } from 'zustand';
import { Capacitor } from '@capacitor/core';
import { CardStyle, GamePhase, Player, RoundStep } from '../../types';
import { triggerHaptic, triggerSipAlertHaptic } from '../../services/haptics';
import { applyHostMigrationToSnapshot, electNextHost, shouldYieldToOtherLobby } from './hostElection';
import { NearbyDiscoveryManager, NearbyDiscoveryOptions } from './nearby';
import { clearNetworkKeyCache } from './stunIp';
import { RoomHandle, TransportFactory, createMqttTransport } from './transport';
import {
  CommandEnvelope,
  ControlMessage,
  HOST_HEARTBEAT_INTERVAL_MS,
  HOST_TIMEOUT_MS,
  HeartbeatMessage,
  HostMigrationClaim,
  LobbyBeacon,
  MAX_MULTIPLAYER_PLAYERS,
  MultiplayerCommand,
  PEER_OFFLINE_TIMEOUT_MS,
  PlayerProfile,
  RoomParticipant,
  SipAnnouncementEvent,
  SyncedGameSettings,
  SyncedGameSnapshot,
  SyncedPlayerPhrases,
  buildInviteUrl,
  generateClientId,
  generateRoomCode,
  generateRoomSecret,
  normalizeRoomCode,
  sanitizeAvatarImage,
} from './types';
import {
  MultiplayerStoreState,
  clearSessionTicket,
  loadSessionTicket,
  saveSessionTicket,
  useMultiplayerStore,
} from './useMultiplayerStore';

const SIP_EVENT_FRESH_MS = 10_000;
const SIP_EVENT_RETENTION_MS = 30_000;

const sanitizeLanguage = (lang?: unknown): 'nl' | 'en' | undefined => {
  if (lang === 'en' || lang === 'nl') return lang;
  return undefined;
};

const sanitizePlayerPhrases = (phrases?: SyncedPlayerPhrases | null): SyncedPlayerPhrases | undefined => {
  if (!phrases || typeof phrases !== 'object') return undefined;
  const cleanList = (arr?: unknown): string[] => {
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((item): item is string => typeof item === 'string')
      .map((s) => s.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 40);
  };
  const success = cleanList(phrases.success);
  const failure = cleanList(phrases.failure);
  if (success.length === 0 && failure.length === 0) return undefined;
  return {
    ...(success.length > 0 ? { success } : {}),
    ...(failure.length > 0 ? { failure } : {}),
  };
};

const AVATAR_COLORS = [
  '#f43f5e',
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#14b8a6',
];

export type HostCommandExecutor = (
  command: MultiplayerCommand,
  senderClientId: string
) => void | Promise<void>;

export interface SessionManagerOptions {
  transport?: TransportFactory;
  store?: StoreApi<MultiplayerStoreState>;
  nearbyOptions?: NearbyDiscoveryOptions;
  heartbeatIntervalMs?: number;
  hostTimeoutMs?: number;
  peerOfflineTimeoutMs?: number;
  autoJoinSettleMs?: number;
  disablePersistence?: boolean;
  onSipAlertSound?: (event: SipAnnouncementEvent) => void;
  onSnapshotApplied?: (snapshot: SyncedGameSnapshot, source: 'remote' | 'roster' | 'migration') => void;
}

export class MultiplayerSessionManager {
  private transport: TransportFactory;
  private store: StoreApi<MultiplayerStoreState>;
  private nearby: NearbyDiscoveryManager;
  private heartbeatIntervalMs: number;
  private hostTimeoutMs: number;
  private peerOfflineTimeoutMs: number;
  private autoJoinSettleMs: number;
  private disablePersistence: boolean;
  private onSipAlertSound?: (event: SipAnnouncementEvent) => void;
  private onSnapshotApplied?: (snapshot: SyncedGameSnapshot, source: 'remote' | 'roster' | 'migration') => void;
  private hostCommandExecutor: HostCommandExecutor | null = null;

  private room: RoomHandle | null = null;
  private unsubscribers: (() => void)[] = [];
  private peerToClientId = new Map<string, string>();
  private clientIdToPeer = new Map<string, string>();
  private participantLastSeen = new Map<string, number>();
  private seenSipEventIds = new Set<string>();
  private seenCommandIds = new Set<string>();

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private clientHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private autoJoinTimer: ReturnType<typeof setTimeout> | null = null;
  private joinRetryTimer: ReturnType<typeof setInterval> | null = null;
  private joinTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private resumeWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private sipToastTimer: ReturnType<typeof setTimeout> | null = null;

  private lastHostHeartbeatAt = 0;
  private lastHostProbeAt = 0;
  private roomCreatedAt = 0;
  private autoJoinEnabled = false;
  private isMergingRoom = false;
  private isLeaving = false;
  private activeLeavePromise: Promise<void> | null = null;
  private migrationInProgress = false;
  private joinAttemptSecret: string | undefined;
  private ignoredMergeRooms = new Map<string, number>();
  private lastPreJoinResendAt = 0;

  constructor(options: SessionManagerOptions = {}) {
    this.transport = options.transport ?? createMqttTransport();
    this.store = options.store ?? useMultiplayerStore;
    this.nearby = new NearbyDiscoveryManager(this.transport, options.nearbyOptions);
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? HOST_HEARTBEAT_INTERVAL_MS;
    this.hostTimeoutMs = options.hostTimeoutMs ?? HOST_TIMEOUT_MS;
    this.peerOfflineTimeoutMs = options.peerOfflineTimeoutMs ?? PEER_OFFLINE_TIMEOUT_MS;
    this.autoJoinSettleMs = options.autoJoinSettleMs ?? 1200;
    this.disablePersistence = Boolean(options.disablePersistence);
    this.onSipAlertSound = options.onSipAlertSound;
    this.onSnapshotApplied = options.onSnapshotApplied;

    this.nearby.setStatusListener((nearbyStatus) => {
      this.store.getState().setSessionState({ nearbyStatus });
    });

    this.store.getState().setSessionState({
      brokerCount: this.transport.getConnectedCount?.() ?? 1,
    });

    this.transport.onConnectionChange?.((count) => {
      const state = this.store.getState();
      this.store.getState().setSessionState({ brokerCount: count });
      if (count > 0) {
        if (state.role === 'host' && state.snapshot) {
          if (state.status !== 'connected') {
            this.store.getState().setSessionState({ status: 'connected', error: null });
          }
          this.nearby.broadcastNow();
          if (this.room) {
            void this.room.send('state', state.snapshot);
          }
        } else if (state.role === 'client' && this.room && state.snapshot) {
          this.lastHostHeartbeatAt = Date.now();
          void this.room.send('hb', {
            senderClientId: this.getClientId(),
            hostClientId: state.hostClientId || state.snapshot.hostClientId,
            version: state.snapshot.version,
            sentAt: Date.now(),
          } satisfies HeartbeatMessage);
          void this.room.send('ctrl', {
            type: 'REQUEST_SNAPSHOT',
            sentAt: Date.now(),
          } satisfies ControlMessage);
        }
      } else if (state.role !== 'idle' && state.status === 'connected') {
        if (state.role === 'client') {
          this.lastHostHeartbeatAt = Date.now();
        }
        this.store.getState().setSessionState({ status: 'reconnecting' });
      }
    });
  }

  public setHostCommandExecutor(executor: HostCommandExecutor | null) {
    this.hostCommandExecutor = executor;
  }

  public setSnapshotAppliedListener(
    listener: ((snapshot: SyncedGameSnapshot, source: 'remote' | 'roster' | 'migration') => void) | null
  ) {
    this.onSnapshotApplied = listener ?? undefined;
  }

  public setSipAlertSoundListener(listener: ((event: SipAnnouncementEvent) => void) | null) {
    this.onSipAlertSound = listener ?? undefined;
  }

  private getClientId(): string {
    const profile = this.store.getState().profile;
    if (profile.clientId) return profile.clientId;
    const id = generateClientId();
    this.store.getState().setProfile({ clientId: id });
    return id;
  }

  private showSystemNotice(message: string, durationMs: number = 3500) {
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.store.getState().setSessionState({ systemNotice: message });
    this.noticeTimer = setTimeout(() => {
      this.store.getState().setSessionState({ systemNotice: null });
    }, durationMs);
  }

  private isRoomKicked(roomCode?: string | null): boolean {
    if (!roomCode) return false;
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return false;
    return (this.store.getState().kickedRoomCodes || []).includes(normalized);
  }

  private recordKickedRoom(roomCode?: string | null) {
    if (!roomCode) return;
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return;
    const current = this.store.getState().kickedRoomCodes || [];
    if (!current.includes(normalized)) {
      this.store.getState().setSessionState({ kickedRoomCodes: [...current, normalized] });
    }
    this.ignoredMergeRooms.set(normalized, Date.now() + 24 * 60 * 60 * 1000);
  }

  private handleKicked(roomCode?: string | null) {
    if (this.isLeaving) return;
    const targetCode = roomCode || this.store.getState().roomCode;
    this.recordKickedRoom(targetCode);
    void this.leaveRoom({ reason: 'kicked' }).then(() => {
      this.showSystemNotice('Je bent uit de tafel verwijderd.', 4500);
    });
  }

  private roomTopic(code: string): string {
    return `bussen-v1-room-${normalizeRoomCode(code)}`;
  }

  private buildInitialSnapshot(
    roomCode: string,
    hostParticipant: RoomParticipant,
    initialSettings?: Partial<SyncedGameSettings>
  ): SyncedGameSnapshot {
    const hostPlayer: Player = {
      id: hostParticipant.playerId,
      name: hostParticipant.name,
      hand: [],
      drinksTaken: 0,
      drinksDistributed: 0,
      adtjes: 0,
      isDealer: false,
      avatarColor: hostParticipant.avatarColor,
      image: hostParticipant.image,
      ownerClientId: hostParticipant.clientId,
      isGuest: false,
      hasPremium: Boolean(hostParticipant.hasPremium),
    };

    return {
      roomCode,
      hostClientId: hostParticipant.clientId,
      version: 1,
      locked: false,
      bannedClientIds: [],
      participants: [hostParticipant],
      settings: {
        pyramidRows: initialSettings?.pyramidRows ?? 5,
        sharedBus: initialSettings?.sharedBus ?? false,
        busLength: initialSettings?.busLength ?? 5,
        busDecks: initialSettings?.busDecks ?? 1,
        doublePyramidCards: initialSettings?.doublePyramidCards ?? false,
        cardStyle: initialSettings?.cardStyle ?? CardStyle.MODERN,
      },
      phase: GamePhase.SETUP,
      players: [hostPlayer],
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
      updatedAt: Date.now(),
    };
  }

  private getCurrentBeacon(): LobbyBeacon | null {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.roomCode || !state.snapshot) return null;
    if (state.snapshot.phase !== GamePhase.SETUP) return null;
    const hostParticipant = state.snapshot.participants.find((p) => p.clientId === state.hostClientId);
    return {
      roomCode: state.roomCode,
      roomSecret: state.locked ? undefined : state.roomSecret ?? undefined,
      hostClientId: state.hostClientId || state.profile.clientId,
      hostName: hostParticipant?.name || state.profile.name || 'Host',
      playerCount: state.snapshot.players.length,
      maxPlayers: MAX_MULTIPLAYER_PLAYERS,
      locked: state.locked,
      started: state.snapshot.phase !== GamePhase.SETUP,
      createdAt: this.roomCreatedAt || state.snapshot.updatedAt || Date.now(),
      updatedAt: Date.now(),
      source: 'wifi',
    };
  }

  private clearJoinTimers() {
    if (this.joinRetryTimer) {
      clearInterval(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
    if (this.joinTimeoutTimer) {
      clearTimeout(this.joinTimeoutTimer);
      this.joinTimeoutTimer = null;
    }
    if (this.resumeWatchdogTimer) {
      clearTimeout(this.resumeWatchdogTimer);
      this.resumeWatchdogTimer = null;
    }
  }

  private clearTimers() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.clientHeartbeatTimer) {
      clearInterval(this.clientHeartbeatTimer);
      this.clientHeartbeatTimer = null;
    }
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.autoJoinTimer) {
      clearTimeout(this.autoJoinTimer);
      this.autoJoinTimer = null;
    }
    this.clearJoinTimers();
  }

  private clearRoomListeners() {
    this.unsubscribers.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
    this.unsubscribers = [];
    this.peerToClientId.clear();
    this.clientIdToPeer.clear();
  }

  private bindRoomChannels(room: RoomHandle) {
    this.clearRoomListeners();

    this.unsubscribers.push(
      room.onMessage('cmd', (payload, peerId) => {
        const envelope = payload as CommandEnvelope | null;
        if (!envelope || !envelope.command || !envelope.senderClientId) return;
        this.peerToClientId.set(peerId, envelope.senderClientId);
        this.clientIdToPeer.set(envelope.senderClientId, peerId);
        this.handleIncomingCommand(envelope, peerId);
      })
    );

    this.unsubscribers.push(
      room.onMessage('state', (payload, peerId) => {
        const incoming = payload as SyncedGameSnapshot | null;
        if (!incoming || !incoming.roomCode || typeof incoming.version !== 'number') return;
        this.peerToClientId.set(peerId, incoming.hostClientId);
        this.clientIdToPeer.set(incoming.hostClientId, peerId);
        this.handleIncomingSnapshot(incoming);
      })
    );

    this.unsubscribers.push(
      room.onMessage('hb', (payload, peerId) => {
        const hb = payload as HeartbeatMessage | null;
        if (!hb || !hb.senderClientId) return;
        this.peerToClientId.set(peerId, hb.senderClientId);
        this.clientIdToPeer.set(hb.senderClientId, peerId);
        this.handleHeartbeat(hb);
      })
    );

    this.unsubscribers.push(
      room.onMessage('migrate', (payload) => {
        const claim = payload as HostMigrationClaim | null;
        if (!claim || !claim.newHostClientId) return;
        this.handleMigrationClaim(claim);
      })
    );

    this.unsubscribers.push(
      room.onMessage('ctrl', (payload, peerId) => {
        const ctrl = payload as ControlMessage | null;
        if (!ctrl || !ctrl.type) return;
        this.handleControlMessage(ctrl, peerId);
      })
    );

    this.unsubscribers.push(
      room.onPeerJoin((peerId) => {
        const state = this.store.getState();
        if (state.role === 'host' && state.snapshot) {
          void room.send('state', state.snapshot, peerId);
        } else if (state.role === 'client' && state.roomCode) {
          void this.sendJoinRequest(peerId);
        }
      })
    );

    this.unsubscribers.push(
      room.onPeerLeave((peerId) => {
        const leftClientId = this.peerToClientId.get(peerId);
        this.peerToClientId.delete(peerId);
        if (!leftClientId) return;
        // Ignore stale disconnect events from an older peerId after the client reconnected
        if (this.clientIdToPeer.get(leftClientId) !== peerId) return;
        this.clientIdToPeer.delete(leftClientId);
        this.handlePeerDisconnected(leftClientId);
      })
    );
  }

  private sendJoinRequest(targetPeerId?: string) {
    if (!this.room) return;
    const state = this.store.getState();
    const cleanProfile: PlayerProfile = {
      clientId: this.getClientId(),
      name: (state.profile.name || '').trim() || 'Player',
      avatarColor: state.profile.avatarColor,
      image: sanitizeAvatarImage(state.profile.image),
      hasPremium: Boolean(state.profile.hasPremium),
      language: sanitizeLanguage(state.profile.language),
      customPhrases: sanitizePlayerPhrases(state.profile.customPhrases),
    };
    const envelope: CommandEnvelope = {
      id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      senderClientId: cleanProfile.clientId,
      sentAt: Date.now(),
      command: {
        type: 'JOIN_REQUEST',
        profile: cleanProfile,
        roomSecret: this.joinAttemptSecret ?? state.roomSecret ?? undefined,
      },
    };
    void this.room.send('cmd', envelope, targetPeerId);
  }

  private startHostLoops() {
    this.clearTimers();
    this.heartbeatTimer = setInterval(() => {
      const state = this.store.getState();
      if (state.role !== 'host' || !this.room || !state.snapshot) return;
      const hb: HeartbeatMessage = {
        senderClientId: this.getClientId(),
        hostClientId: state.snapshot.hostClientId,
        version: state.snapshot.version,
        sentAt: Date.now(),
      };
      void this.room.send('hb', hb);
      this.checkStaleParticipants();
    }, this.heartbeatIntervalMs);
  }

  private shouldCompetingHostWin(
    incomingVersion: number,
    incomingHostId: string,
    myVersion: number,
    myClientId: string
  ): boolean {
    return (
      incomingVersion > myVersion ||
      (incomingVersion === myVersion && incomingHostId.localeCompare(myClientId) < 0)
    );
  }

  private startClientWatchdog() {
    this.clearTimers();
    this.lastHostHeartbeatAt = Date.now();
    this.lastHostProbeAt = 0;
    this.watchdogTimer = setInterval(() => {
      const state = this.store.getState();
      if (state.role !== 'client' || !state.snapshot) return;
      if (state.brokerCount <= 0) {
        this.lastHostHeartbeatAt = Date.now();
        return;
      }
      const now = Date.now();
      const elapsed = now - this.lastHostHeartbeatAt;
      const probeIntervalMs = Math.min(4000, Math.max(500, this.hostTimeoutMs * 0.4));
      if (elapsed > this.hostTimeoutMs * 0.5 && elapsed <= this.hostTimeoutMs) {
        if (now - this.lastHostProbeAt >= probeIntervalMs && this.room) {
          this.lastHostProbeAt = now;
          void this.room.send('ctrl', {
            type: 'REQUEST_SNAPSHOT',
            sentAt: now,
          } satisfies ControlMessage);
          void this.room.send('hb', {
            senderClientId: this.getClientId(),
            hostClientId: state.hostClientId || state.snapshot.hostClientId,
            version: state.snapshot.version,
            sentAt: now,
          } satisfies HeartbeatMessage);
        }
      } else if (elapsed > this.hostTimeoutMs) {
        void this.attemptHostMigration('timeout');
      }
    }, Math.min(1000, Math.floor(this.hostTimeoutMs / 3)));
    this.clientHeartbeatTimer = setInterval(() => {
      const state = this.store.getState();
      if (state.role !== 'client' || !this.room || !state.snapshot) return;
      void this.room.send('hb', {
        senderClientId: this.getClientId(),
        hostClientId: state.hostClientId || state.snapshot.hostClientId,
        version: state.snapshot.version,
        sentAt: Date.now(),
      } satisfies HeartbeatMessage);
    }, 5000);
  }

  private checkStaleParticipants() {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot) return;
    const now = Date.now();
    const myClientId = this.getClientId();
    let changed = false;

    const updated = state.snapshot.participants.map((p) => {
      if (p.isGuest || p.clientId === myClientId) return p;
      const lastSeen = Math.max(this.participantLastSeen.get(p.clientId) ?? 0, p.lastSeenAt);
      if (p.connected && now - lastSeen > this.peerOfflineTimeoutMs) {
        changed = true;
        return { ...p, connected: false, lastSeenAt: lastSeen };
      }
      return p;
    });

    if (changed) {
      this.broadcastSnapshot({
        ...state.snapshot,
        participants: updated,
        updatedAt: now,
      });
    }
  }

  private handleHeartbeat(hb: HeartbeatMessage) {
    if (this.isLeaving) return;
    const state = this.store.getState();
    const now = Date.now();

    if (state.role === 'host' && state.snapshot) {
      const myClientId = this.getClientId();
      this.participantLastSeen.set(hb.senderClientId, now);
      // Only mutate Zustand / broadcast when a previously offline player recovers
      const idx = state.snapshot.participants.findIndex((p) => p.clientId === hb.senderClientId);
      if (idx !== -1 && !state.snapshot.participants[idx].connected) {
        const participants = [...state.snapshot.participants];
        participants[idx] = { ...participants[idx], connected: true, lastSeenAt: now };
        this.broadcastSnapshot({ ...state.snapshot, participants, updatedAt: now });
      }
      // Split-brain check: only compete against heartbeats sent directly by another host
      if (hb.hostClientId && hb.hostClientId !== myClientId && hb.senderClientId === hb.hostClientId) {
        if (this.shouldCompetingHostWin(hb.version, hb.hostClientId, state.snapshot.version, myClientId)) {
          this.stepDownToClient(hb.hostClientId);
          if (this.room) {
            void this.room.send('ctrl', {
              type: 'REQUEST_SNAPSHOT',
              sentAt: now,
            } satisfies ControlMessage);
          }
        } else if (hb.version === state.snapshot.version) {
          this.broadcastSnapshot(state.snapshot);
        } else if (this.room) {
          void this.room.send('state', state.snapshot);
        }
      }
      return;
    }

    if (state.role === 'client') {
      if (
        hb.senderClientId === hb.hostClientId &&
        (!state.hostClientId || hb.hostClientId === state.hostClientId || hb.version >= (state.snapshot?.version ?? 0))
      ) {
        this.lastHostHeartbeatAt = now;
        if (state.status !== 'connected') {
          this.store.getState().setSessionState({ status: 'connected' });
        }
      }
    }
  }

  private handlePeerDisconnected(leftClientId: string) {
    if (this.isLeaving) return;
    const state = this.store.getState();
    if (!state.snapshot) return;

    if (state.role === 'host') {
      const idx = state.snapshot.participants.findIndex((p) => p.clientId === leftClientId);
      if (idx !== -1 && state.snapshot.participants[idx].connected) {
        const participants = [...state.snapshot.participants];
        participants[idx] = { ...participants[idx], connected: false };
        this.broadcastSnapshot({
          ...state.snapshot,
          participants,
          updatedAt: Date.now(),
        });
      }
      return;
    }

    if (state.role === 'client' && leftClientId === state.hostClientId) {
      this.store.getState().setSessionState({ status: 'reconnecting' });
      void this.attemptHostMigration('disconnect');
    }
  }

  private stepDownToClient(newHostClientId: string) {
    this.store.getState().setSessionState({
      role: 'client',
      hostClientId: newHostClientId,
      hostTakeoverActive: false,
    });
    void this.nearby.stop();
    this.startClientWatchdog();
  }

  public async attemptHostMigration(_reason: 'timeout' | 'disconnect' = 'timeout'): Promise<boolean> {
    if (this.migrationInProgress || this.isLeaving) return false;
    const state = this.store.getState();
    if (!state.snapshot || !state.roomCode) return false;
    if (state.role === 'host') return false;

    const myClientId = this.getClientId();
    const oldHostId = state.snapshot.hostClientId;
    const excluded = new Set<string>([oldHostId]);

    const candidate = electNextHost(state.snapshot.participants, excluded);
    if (!candidate) return false;

    if (candidate.clientId === myClientId) {
      this.migrationInProgress = true;
      try {
        const now = Date.now();
        const migrated = applyHostMigrationToSnapshot(state.snapshot, myClientId, now);
        // Seed participantLastSeen so nobody gets prematurely marked offline right after migration
        for (const p of migrated.participants) {
          if (!p.isGuest && p.connected) {
            this.participantLastSeen.set(p.clientId, now);
          }
        }
        this.store.getState().setSessionState({
          role: 'host',
          status: 'connected',
          hostClientId: myClientId,
          hostTakeoverActive: false,
          participants: migrated.participants,
          snapshot: migrated,
        });

        if (!this.disablePersistence) {
          saveSessionTicket({
            roomCode: migrated.roomCode,
            roomSecret: state.roomSecret ?? undefined,
            role: 'host',
            clientId: myClientId,
            savedAt: Date.now(),
          });
        }

        const claim: HostMigrationClaim = {
          newHostClientId: myClientId,
          oldHostClientId: oldHostId,
          version: migrated.version,
          claimedAt: Date.now(),
        };
        if (this.room) {
          await this.room.send('migrate', claim);
          await this.room.send('state', migrated);
        }

        this.startHostLoops();
        this.onSnapshotApplied?.(migrated, 'migration');
        this.showSystemNotice(`${candidate.name} is nu Host`);
        triggerHaptic('warning');

        if (migrated.phase === GamePhase.SETUP) {
          this.startHostMesh();
        }
        return true;
      } finally {
        this.migrationInProgress = false;
      }
    }

    // Another peer is elected — wait briefly for their claim; if they're also offline, skip them later
    this.store.getState().setSessionState({ status: 'reconnecting' });
    this.lastHostHeartbeatAt = Date.now() - Math.floor(this.hostTimeoutMs * 0.5);
    return false;
  }

  private handleMigrationClaim(claim: HostMigrationClaim) {
    if (this.isLeaving) return;
    const state = this.store.getState();
    if (!state.snapshot) return;
    const myClientId = this.getClientId();

    if (claim.newHostClientId === myClientId) {
      if (state.role !== 'host') {
        void this.attemptHostMigration('disconnect');
      }
      return;
    }
    if (state.role === 'host' && state.snapshot) {
      if (!this.shouldCompetingHostWin(claim.version, claim.newHostClientId, state.snapshot.version, myClientId)) {
        if (claim.version === state.snapshot.version) {
          this.broadcastSnapshot(state.snapshot);
        } else if (this.room) {
          void this.room.send('state', state.snapshot);
        }
        return;
      }
    }

    const newHost = state.snapshot.participants.find((p) => p.clientId === claim.newHostClientId);
    this.stepDownToClient(claim.newHostClientId);
    if (this.room) {
      void this.room.send('ctrl', {
        type: 'REQUEST_SNAPSHOT',
        sentAt: Date.now(),
      } satisfies ControlMessage);
    }
    this.lastHostHeartbeatAt = Date.now();
    this.store.getState().setSessionState({ status: 'connected' });
    if (newHost) {
      this.showSystemNotice(`${newHost.name} is nu Host`);
    }
  }

  private handleControlMessage(ctrl: ControlMessage, peerId: string) {
    const state = this.store.getState();
    const myClientId = this.getClientId();

    if (ctrl.type === 'REQUEST_SNAPSHOT' && state.role === 'host' && state.snapshot && this.room) {
      void this.room.send('state', state.snapshot, peerId);
      return;
    }

    if (ctrl.targetClientId && ctrl.targetClientId !== myClientId) return;

    if (ctrl.type === 'KICKED') {
      this.handleKicked(state.roomCode);
      return;
    }
    if (ctrl.type === 'ROOM_LOCKED') {
      this.store.getState().setSessionState({ status: 'error', error: 'Deze lobby is vergrendeld.' });
      return;
    }
    if (ctrl.type === 'ROOM_FULL') {
      this.store.getState().setSessionState({ status: 'error', error: 'Deze lobby is vol.' });
      return;
    }
    if (ctrl.type === 'BAD_SECRET') {
      this.store.getState().setSessionState({ status: 'error', error: 'Ongeldige uitnodiging.' });
    }
  }

  private handleIncomingCommand(envelope: CommandEnvelope, peerId: string) {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot) return;
    if (this.seenCommandIds.has(envelope.id)) return;
    this.seenCommandIds.add(envelope.id);
    if (this.seenCommandIds.size > 500) {
      const oldest = this.seenCommandIds.values().next().value;
      if (oldest) this.seenCommandIds.delete(oldest);
    }

    const { command, senderClientId } = envelope;

    if (command.type === 'JOIN_REQUEST') {
      this.handleJoinRequest(command.profile, command.roomSecret, peerId);
      return;
    }

    if (command.type === 'UPDATE_PROFILE') {
      const idx = state.snapshot.participants.findIndex((p) => p.clientId === senderClientId);
      if (idx === -1) return;
      const target = state.snapshot.participants[idx];
      const nextName = (command.profile.name || target.name).trim().slice(0, 12);
      const nextImg = sanitizeAvatarImage(command.profile.image);
      const nextPremium =
        typeof command.profile.hasPremium === 'boolean'
          ? command.profile.hasPremium
          : Boolean(target.hasPremium);
      const nextLanguage =
        'language' in command.profile
          ? sanitizeLanguage(command.profile.language)
          : target.language;
      const nextCustomPhrases =
        'customPhrases' in command.profile
          ? sanitizePlayerPhrases(command.profile.customPhrases)
          : target.customPhrases;
      const now = Date.now();
      this.participantLastSeen.set(senderClientId, now);
      const nextParticipants = [...state.snapshot.participants];
      nextParticipants[idx] = {
        ...target,
        name: nextName,
        avatarColor: command.profile.avatarColor ?? target.avatarColor,
        image: nextImg,
        hasPremium: nextPremium,
        language: nextLanguage,
        customPhrases: nextCustomPhrases,
        connected: true,
        lastSeenAt: now,
      };
      const nextPlayers = state.snapshot.players.map((pl) =>
        pl.id === target.playerId
          ? {
              ...pl,
              name: nextName,
              avatarColor: command.profile.avatarColor ?? pl.avatarColor,
              image: nextImg,
              hasPremium: nextPremium,
            }
          : pl
      );
      const versioned = this.broadcastSnapshot({
        ...state.snapshot,
        participants: nextParticipants,
        players: nextPlayers,
        updatedAt: now,
      });
      if (versioned) this.onSnapshotApplied?.(versioned, 'roster');
      return;
    }

    if (command.type === 'LEAVE') {
      const idx = state.snapshot.participants.findIndex((p) => p.clientId === senderClientId);
      if (idx === -1) return;
      const leaving = state.snapshot.participants[idx];
      if (state.snapshot.phase === GamePhase.SETUP) {
        const versioned = this.broadcastSnapshot({
          ...state.snapshot,
          participants: state.snapshot.participants.filter((p) => p.clientId !== senderClientId),
          players: state.snapshot.players.filter((pl) => pl.id !== leaving.playerId),
          updatedAt: Date.now(),
        });
        if (versioned) this.onSnapshotApplied?.(versioned, 'roster');
      } else {
        const participants = [...state.snapshot.participants];
        participants[idx] = { ...leaving, connected: false };
        const versioned = this.broadcastSnapshot({
          ...state.snapshot,
          participants,
          updatedAt: Date.now(),
        });
        if (versioned) this.onSnapshotApplied?.(versioned, 'roster');
      }
      return;
    }

    if (command.type === 'SET_READY') {
      const idx = state.snapshot.participants.findIndex((p) => p.clientId === senderClientId);
      if (idx === -1) return;
      const now = Date.now();
      this.participantLastSeen.set(senderClientId, now);
      const participants = [...state.snapshot.participants];
      participants[idx] = {
        ...participants[idx],
        ready: Boolean(command.ready),
        connected: true,
        lastSeenAt: now,
      };
      this.broadcastSnapshot({
        ...state.snapshot,
        participants,
        updatedAt: now,
      });
      return;
    }

    // Track lastSeen without thrashing Zustand unless player flipped offline -> online
    const now = Date.now();
    this.participantLastSeen.set(senderClientId, now);
    const pIdx = state.snapshot.participants.findIndex((p) => p.clientId === senderClientId);
    if (pIdx !== -1 && !state.snapshot.participants[pIdx].connected) {
      const participants = [...state.snapshot.participants];
      participants[pIdx] = { ...participants[pIdx], connected: true, lastSeenAt: now };
      this.broadcastSnapshot({ ...state.snapshot, participants, updatedAt: now });
    }

    void this.hostCommandExecutor?.(command, senderClientId);
  }

  private handleJoinRequest(profile: PlayerProfile, roomSecret: string | undefined, peerId: string) {
    const state = this.store.getState();
    const snapshot = state.snapshot;
    if (!snapshot || !this.room) return;

    if (snapshot.bannedClientIds.includes(profile.clientId)) {
      void this.room.send(
        'ctrl',
        { type: 'KICKED', targetClientId: profile.clientId, sentAt: Date.now() } satisfies ControlMessage,
        peerId
      );
      return;
    }

    const existingIdx = snapshot.participants.findIndex((p) => p.clientId === profile.clientId);
    const now = Date.now();
    const cleanName = (profile.name || '').trim().slice(0, 12) || `Player ${snapshot.players.length + 1}`;
    const cleanImage = sanitizeAvatarImage(profile.image);

    if (existingIdx !== -1) {
      // Returning player reconnects seamlessly into their existing slot (even if locked or mid-game!)
      this.participantLastSeen.set(profile.clientId, now);
      const existing = snapshot.participants[existingIdx];
      const nextParticipants = [...snapshot.participants];
      const nextPremium =
        typeof profile.hasPremium === 'boolean' ? profile.hasPremium : Boolean(existing.hasPremium);
      const nextLanguage =
        sanitizeLanguage(profile.language) ?? existing.language;
      const nextCustomPhrases =
        'customPhrases' in profile
          ? sanitizePlayerPhrases(profile.customPhrases)
          : existing.customPhrases;
      nextParticipants[existingIdx] = {
        ...existing,
        name: cleanName || existing.name,
        avatarColor: profile.avatarColor ?? existing.avatarColor,
        image: cleanImage ?? existing.image,
        hasPremium: nextPremium,
        language: nextLanguage,
        customPhrases: nextCustomPhrases,
        connected: true,
        lastSeenAt: now,
      };
      const nextPlayers = snapshot.players.map((pl) =>
        pl.id === existing.playerId
          ? {
              ...pl,
              name: cleanName || pl.name,
              avatarColor: profile.avatarColor ?? pl.avatarColor,
              image: cleanImage ?? pl.image,
              hasPremium: nextPremium,
            }
          : pl
      );
      const rosterChanged =
        !existing.connected ||
        (cleanName || existing.name) !== existing.name ||
        (profile.avatarColor ?? existing.avatarColor) !== existing.avatarColor ||
        (cleanImage ?? existing.image) !== existing.image ||
        nextPremium !== Boolean(existing.hasPremium) ||
        nextLanguage !== existing.language ||
        JSON.stringify(nextCustomPhrases ?? null) !== JSON.stringify(existing.customPhrases ?? null);
      const versioned = this.broadcastSnapshot({
        ...snapshot,
        participants: nextParticipants,
        players: nextPlayers,
        updatedAt: now,
      });
      if (versioned && rosterChanged) this.onSnapshotApplied?.(versioned, 'roster');
      return;
    }

    // New participant check: lock & capacity
    if (snapshot.locked) {
      if (state.roomSecret && roomSecret !== state.roomSecret) {
        void this.room.send(
          'ctrl',
          { type: 'ROOM_LOCKED', targetClientId: profile.clientId, sentAt: now } satisfies ControlMessage,
          peerId
        );
        return;
      }
    }

    if (snapshot.players.length >= MAX_MULTIPLAYER_PLAYERS) {
      void this.room.send(
        'ctrl',
        { type: 'ROOM_FULL', targetClientId: profile.clientId, sentAt: now } satisfies ControlMessage,
        peerId
      );
      return;
    }

    const playerId = `mp_${profile.clientId}`;
    const avatarColor =
      profile.avatarColor || AVATAR_COLORS[snapshot.players.length % AVATAR_COLORS.length];

    this.participantLastSeen.set(profile.clientId, now);
    const newParticipant: RoomParticipant = {
      clientId: profile.clientId,
      playerId,
      name: cleanName,
      avatarColor,
      image: cleanImage,
      isHost: false,
      isGuest: false,
      connected: true,
      hasPremium: Boolean(profile.hasPremium),
      language: sanitizeLanguage(profile.language),
      customPhrases: sanitizePlayerPhrases(profile.customPhrases),
      joinedAt: now,
      lastSeenAt: now,
    };

    const newPlayer: Player = {
      id: playerId,
      name: cleanName,
      hand: [],
      drinksTaken: 0,
      drinksDistributed: 0,
      adtjes: 0,
      isDealer: false,
      avatarColor,
      image: cleanImage,
      ownerClientId: profile.clientId,
      isGuest: false,
      hasPremium: Boolean(profile.hasPremium),
    };

    const versioned = this.broadcastSnapshot({
      ...snapshot,
      participants: [...snapshot.participants, newParticipant],
      players: [...snapshot.players, newPlayer],
      updatedAt: now,
    });
    if (versioned) this.onSnapshotApplied?.(versioned, 'roster');
    this.nearby.broadcastNow();
    triggerHaptic('light');
  }

  private handleIncomingSnapshot(incoming: SyncedGameSnapshot) {
    if (this.isLeaving) return;
    const state = this.store.getState();
    const myClientId = this.getClientId();

    if (incoming.bannedClientIds.includes(myClientId)) {
      this.handleKicked(incoming.roomCode || state.roomCode);
      return;
    }

    if (state.roomCode && incoming.roomCode !== state.roomCode) return;

    const sameRoomSnap =
      state.snapshot && state.snapshot.roomCode === incoming.roomCode ? state.snapshot : null;
    const currentVersion = sameRoomSnap?.version ?? 0;
    let effectiveRole = state.role;
    let steppedDown = false;

    if (state.role === 'host' && incoming.hostClientId !== myClientId) {
      if (this.shouldCompetingHostWin(incoming.version, incoming.hostClientId, currentVersion, myClientId)) {
        this.stepDownToClient(incoming.hostClientId);
        effectiveRole = 'client';
        steppedDown = true;
      } else {
        if (sameRoomSnap) {
          if (incoming.version === currentVersion) {
            this.broadcastSnapshot(sameRoomSnap);
          } else if (this.room) {
            void this.room.send('state', sameRoomSnap);
          }
        }
        return;
      }
    } else if (incoming.version < currentVersion) {
      return;
    }

    const promotedByIncoming = effectiveRole === 'client' && incoming.hostClientId === myClientId;
    const me = incoming.participants.find((p) => p.clientId === myClientId);
    const isRegisteredOrHost = Boolean(me) || effectiveRole === 'host' || promotedByIncoming;
    this.lastHostHeartbeatAt = Date.now();
    if (isRegisteredOrHost) {
      this.clearJoinTimers();
    } else if (effectiveRole === 'client' && Date.now() - this.lastPreJoinResendAt >= 400) {
      this.lastPreJoinResendAt = Date.now();
      this.sendJoinRequest();
    }

    if (!this.disablePersistence) {
      if (isRegisteredOrHost && incoming.phase !== GamePhase.SETUP) {
        saveSessionTicket({
          roomCode: incoming.roomCode,
          roomSecret: state.roomSecret ?? undefined,
          role: promotedByIncoming ? 'host' : effectiveRole === 'host' ? 'host' : 'client',
          clientId: myClientId,
          savedAt: Date.now(),
        });
      } else if (incoming.phase === GamePhase.SETUP) {
        clearSessionTicket();
      }
    }

    // Rehydrate avatar images from participants (wire snapshots strip duplicates from players)
    // and enforce strictly one host flag matching hostClientId
    const normalizedParticipants = incoming.participants.map((p) => ({
      ...p,
      isHost: !p.isGuest && p.clientId === incoming.hostClientId,
    }));
    const participantImageByPlayerId = new Map<string, string | undefined>();
    const participantPremiumByPlayerId = new Map<string, boolean>();
    for (const p of normalizedParticipants) {
      participantImageByPlayerId.set(p.playerId, p.image);
      participantPremiumByPlayerId.set(p.playerId, Boolean(p.hasPremium));
    }
    const hydratedPlayers = incoming.players.map((pl) => ({
      ...pl,
      image: pl.image === undefined && participantImageByPlayerId.has(pl.id)
        ? participantImageByPlayerId.get(pl.id)
        : pl.image,
      hasPremium: participantPremiumByPlayerId.has(pl.id)
        ? participantPremiumByPlayerId.get(pl.id)
        : Boolean(pl.hasPremium),
    }));
    const hydratedIncoming: SyncedGameSnapshot = {
      ...incoming,
      participants: normalizedParticipants,
      players: hydratedPlayers,
    };

    const nextRole = promotedByIncoming ? 'host' : effectiveRole;
    this.store.getState().setSessionState({
      role: nextRole,
      status: isRegisteredOrHost ? 'connected' : 'connecting',
      roomCode: hydratedIncoming.roomCode,
      hostClientId: hydratedIncoming.hostClientId,
      locked: hydratedIncoming.locked,
      participants: hydratedIncoming.participants,
      localPlayerId: me?.playerId ?? state.localPlayerId,
      snapshot: hydratedIncoming,
      error: null,
    });

    if (promotedByIncoming) {
      this.startHostLoops();
      if (hydratedIncoming.phase === GamePhase.SETUP) {
        this.startHostMesh();
      }
      if (this.room) {
        void this.room.send('hb', {
          senderClientId: myClientId,
          hostClientId: hydratedIncoming.hostClientId,
          version: hydratedIncoming.version,
          sentAt: Date.now(),
        } satisfies HeartbeatMessage);
      }
      this.showSystemNotice('Jij bent nu Host');
    } else if (nextRole === 'client') {
      this.nearby.stop().catch(() => undefined);
    }

    const isInitialRoomSync = !sameRoomSnap;
    if (nextRole === 'client' && this.room && (steppedDown || (me && !me.connected))) {
      this.sendJoinRequest();
      void this.room.send('hb', {
        senderClientId: myClientId,
        hostClientId: hydratedIncoming.hostClientId,
        version: hydratedIncoming.version,
        sentAt: Date.now(),
      } satisfies HeartbeatMessage);
    } else if (isInitialRoomSync && nextRole === 'client' && me && this.room) {
      void this.room.send('hb', {
        senderClientId: myClientId,
        hostClientId: hydratedIncoming.hostClientId,
        version: hydratedIncoming.version,
        sentAt: Date.now(),
      } satisfies HeartbeatMessage);
    }
    if (hydratedIncoming.recentSipEvents.length > 0) {
      if (isInitialRoomSync) {
        for (const ev of hydratedIncoming.recentSipEvents) {
          this.seenSipEventIds.add(ev.id);
        }
      } else {
        this.processSipEvents(hydratedIncoming.recentSipEvents, me?.playerId ?? state.localPlayerId);
      }
    }

    this.onSnapshotApplied?.(hydratedIncoming, promotedByIncoming ? 'migration' : 'remote');
  }

  public processSipEvents(events: SipAnnouncementEvent[], overrideLocalPlayerId?: string | null) {
    const localPlayerId = overrideLocalPlayerId ?? this.store.getState().localPlayerId;
    const now = Date.now();

    for (const event of events) {
      if (this.seenSipEventIds.has(event.id)) continue;
      this.seenSipEventIds.add(event.id);
      if (this.seenSipEventIds.size > 400) {
        const oldest = this.seenSipEventIds.values().next().value;
        if (oldest) this.seenSipEventIds.delete(oldest);
      }
      if (now - event.createdAt > SIP_EVENT_FRESH_MS) continue;

      // Announce to everyone
      if (this.sipToastTimer) clearTimeout(this.sipToastTimer);
      this.store.getState().setSessionState({ sipToast: event });
      this.sipToastTimer = setTimeout(() => {
        this.store.getState().setSessionState({ sipToast: null });
      }, 4000);

      // Check if THIS phone is a target receiving sips (prominent vibration + overlay!)
      const isDirectTarget = Boolean(localPlayerId && event.targetPlayerId === localPlayerId);
      const isDiscoTarget = Boolean(
        event.reason === 'disco' && localPlayerId && event.sourcePlayerId !== localPlayerId
      );

      if (isDirectTarget || isDiscoTarget) {
        // Stay open until the player explicitly taps to dismiss
        this.store.getState().setSessionState({ activeSipAlert: event });
        // Continuous disco rhythm haptics run for all devices via isDiscoActive instead of a one-shot alert
        if (event.reason !== 'disco') {
          void triggerSipAlertHaptic(event.sips);
        }
        this.onSipAlertSound?.(event);
      }
    }
  }

  public dismissSipAlert() {
    this.store.getState().setSessionState({ activeSipAlert: null });
  }

  private startHostMesh(promoteExisting = false) {
    const onBeacons = (beacons: LobbyBeacon[]) => {
      this.store.getState().setSessionState({ nearbyLobbies: beacons });
      this.maybeMergeIntoBetterLobby(beacons);
    };
    void (promoteExisting
      ? this.nearby.promoteToMesh(() => this.getCurrentBeacon(), onBeacons)
      : this.nearby.startMesh(() => this.getCurrentBeacon(), onBeacons));
  }

  private pruneIgnoredMergeRooms(now: number) {
    for (const [code, expiresAt] of this.ignoredMergeRooms.entries()) {
      if (expiresAt <= now) this.ignoredMergeRooms.delete(code);
    }
  }

  private maybeMergeIntoBetterLobby(beacons: LobbyBeacon[]) {
    if (this.isMergingRoom || this.isLeaving) return;
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot || state.locked) return;
    if (state.snapshot.phase !== GamePhase.SETUP) return;
    // Only dissolve & merge automatically when alone in this room so no joined friends are orphaned
    if (state.snapshot.players.length > 1) return;

    const myBeacon = this.getCurrentBeacon();
    if (!myBeacon) return;

    const now = Date.now();
    this.pruneIgnoredMergeRooms(now);

    const candidates = beacons
      .filter(
        (b) =>
          !this.isRoomKicked(b.roomCode) &&
          (this.ignoredMergeRooms.get(b.roomCode) ?? 0) <= now &&
          shouldYieldToOtherLobby(myBeacon, b)
      )
      .sort((a, b) => {
        if (b.playerCount !== a.playerCount) return b.playerCount - a.playerCount;
        if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
        return a.hostClientId.localeCompare(b.hostClientId);
      });

    if (candidates.length === 0) return;

    const winner = candidates[0];
    this.isMergingRoom = true;
    void this.joinRoom(winner.roomCode, winner.roomSecret, undefined, {
      timeoutMs: 4500,
      fallbackToHostOnTimeout: true,
      initialSettings: state.snapshot.settings,
    }).finally(() => {
      this.isMergingRoom = false;
    });
  }

  /**
   * Effortless dynamic multiplayer entry:
   * Scans the shared nearby Wi-Fi/geo bucket briefly. If an open room already exists,
   * joins it automatically. Otherwise automatically creates a room AND runs mesh
   * discovery so simultaneous creators merge into ONE shared table automatically.
   */
  public async enterNearbyMultiplayer(
    initialSettings?: Partial<SyncedGameSettings>,
    profileOverride?: Partial<PlayerProfile>,
    options: { scanWindowMs?: number } = {}
  ) {
    if (this.store.getState().role !== 'idle') return;

    if (profileOverride) {
      this.store.getState().setProfile(profileOverride);
    }

    const nowBeforeScan = Date.now();
    this.pruneIgnoredMergeRooms(nowBeforeScan);
    const cachedOpen = this.store
      .getState()
      .nearbyLobbies.find(
        (b) =>
          !b.locked &&
          !b.started &&
          b.playerCount < b.maxPlayers &&
          !this.isRoomKicked(b.roomCode) &&
          nowBeforeScan - b.updatedAt < 8000 &&
          (this.ignoredMergeRooms.get(b.roomCode) ?? 0) <= nowBeforeScan
      );
    if (cachedOpen) {
      await this.joinRoom(cachedOpen.roomCode, cachedOpen.roomSecret, undefined, {
        timeoutMs: 4500,
        fallbackToHostOnTimeout: true,
        initialSettings,
      });
      return;
    }

    const scanWindowMs = options.scanWindowMs ?? 1000;
    this.isLeaving = false;
    this.store.getState().setSessionState({
      status: 'scanning',
      error: null,
    });

    let foundBeacon: LobbyBeacon | null = null;
    let resolveEarly: ((beacon: LobbyBeacon | null) => void) | null = null;

    await this.nearby.startScanning((beacons) => {
      this.store.getState().setSessionState({ nearbyLobbies: beacons });
      const now = Date.now();
      this.pruneIgnoredMergeRooms(now);
      const open = beacons.filter(
        (b) =>
          !b.locked &&
          !b.started &&
          b.playerCount < b.maxPlayers &&
          !this.isRoomKicked(b.roomCode) &&
          (this.ignoredMergeRooms.get(b.roomCode) ?? 0) <= now
      );
      if (open.length > 0 && !foundBeacon) {
        foundBeacon = open[0];
        resolveEarly?.(open[0]);
      }
    });

    if (!foundBeacon && !this.isLeaving && this.store.getState().role === 'idle') {
      foundBeacon = await new Promise<LobbyBeacon | null>((resolve) => {
        const timer = setTimeout(() => {
          resolveEarly = null;
          resolve(null);
        }, scanWindowMs);
        resolveEarly = (beacon) => {
          clearTimeout(timer);
          resolveEarly = null;
          resolve(beacon);
        };
      });
    }

    if (this.isLeaving || this.store.getState().role !== 'idle') return;

    if (foundBeacon) {
      await this.joinRoom(foundBeacon.roomCode, foundBeacon.roomSecret, undefined, {
        timeoutMs: 4500,
        fallbackToHostOnTimeout: true,
        initialSettings,
      });
    } else {
      await this.hostRoom(initialSettings, undefined, { keepNearbyScan: true });
    }
  }

  public async hostRoom(
    initialSettings?: Partial<SyncedGameSettings>,
    profileOverride?: Partial<PlayerProfile>,
    options?: { keepNearbyScan?: boolean }
  ) {
    if (!options?.keepNearbyScan || this.room !== null || this.store.getState().role !== 'idle') {
      await this.leaveRoom({ preserveProfile: true });
    }
    this.isLeaving = false;

    if (profileOverride) {
      this.store.getState().setProfile(profileOverride);
    }

    const profile = this.store.getState().profile;
    const clientId = this.getClientId();
    const roomCode = generateRoomCode();
    const roomSecret = generateRoomSecret();
    const now = Date.now();
    this.roomCreatedAt = now;
    const hostPlayerId = `mp_${clientId}`;

    const hostParticipant: RoomParticipant = {
      clientId,
      playerId: hostPlayerId,
      name: (profile.name || '').trim().slice(0, 12) || 'Host',
      avatarColor: profile.avatarColor || AVATAR_COLORS[0],
      image: sanitizeAvatarImage(profile.image),
      isHost: true,
      isGuest: false,
      connected: true,
      hasPremium: Boolean(profile.hasPremium),
      language: sanitizeLanguage(profile.language),
      customPhrases: sanitizePlayerPhrases(profile.customPhrases),
      joinedAt: now,
      lastSeenAt: now,
    };

    const snapshot = this.buildInitialSnapshot(roomCode, hostParticipant, initialSettings);

    this.store.getState().setSessionState({
      role: 'host',
      status: 'connecting',
      roomCode,
      roomSecret,
      hostClientId: clientId,
      locked: false,
      localPlayerId: hostPlayerId,
      participants: [hostParticipant],
      snapshot,
      error: null,
      hostTakeoverActive: false,
    });

    const room = await this.transport.joinRoom(this.roomTopic(roomCode));
    if (this.isLeaving) {
      await room.leave();
      return roomCode;
    }

    this.room = room;
    this.bindRoomChannels(room);
    const brokersUp = this.transport.getConnectedCount ? this.transport.getConnectedCount() : 1;
    this.store.getState().setSessionState({
      status: brokersUp > 0 ? 'connected' : 'connecting',
      brokerCount: brokersUp,
      error: brokersUp > 0 ? null : 'Geen verbinding met multiplayer-server.',
    });

    // Do NOT persist SETUP lobby tickets — only active games are persisted on phase change
    if (!this.disablePersistence) {
      clearSessionTicket();
    }

    this.startHostLoops();
    this.onSnapshotApplied?.(snapshot, 'roster');
    this.startHostMesh(Boolean(options?.keepNearbyScan));
    return roomCode;
  }

  public async joinRoom(
    rawRoomCode: string,
    roomSecret?: string,
    profileOverride?: Partial<PlayerProfile>,
    options?: {
      timeoutMs?: number;
      fallbackToHostOnTimeout?: boolean;
      initialSettings?: Partial<SyncedGameSettings>;
    }
  ) {
    const roomCode = normalizeRoomCode(rawRoomCode);
    if (roomCode.length < 4) {
      this.store.getState().setSessionState({ status: 'error', error: 'Ongeldige kamercode.' });
      return;
    }

    await this.leaveRoom({ preserveProfile: true });
    this.isLeaving = false;
    this.joinAttemptSecret = roomSecret;
    this.lastPreJoinResendAt = 0;

    if (profileOverride) {
      this.store.getState().setProfile(profileOverride);
    }

    const clientId = this.getClientId();
    this.store.getState().setSessionState({
      role: 'client',
      status: 'connecting',
      roomCode,
      roomSecret: roomSecret ?? null,
      hostClientId: null,
      locked: false,
      localPlayerId: null,
      participants: [],
      snapshot: null,
      error: null,
      hostTakeoverActive: false,
    });

    const room = await this.transport.joinRoom(this.roomTopic(roomCode));
    if (this.isLeaving) {
      await room.leave();
      return;
    }

    this.room = room;
    this.bindRoomChannels(room);

    const isRegistered = () => {
      const s = this.store.getState();
      return Boolean(
        s.snapshot &&
          s.snapshot.roomCode === roomCode &&
          s.snapshot.participants.some((p) => p.clientId === clientId)
      );
    };

    this.startClientWatchdog();
    // Send join request immediately and retry until an authoritative snapshot includes this client
    this.sendJoinRequest();
    if (this.isLeaving || this.store.getState().role !== 'client') return;
    this.joinRetryTimer = setInterval(() => {
      if (this.store.getState().role !== 'client' || isRegistered()) {
        this.clearJoinTimers();
        return;
      }
      this.sendJoinRequest();
    }, 1000);
    this.joinTimeoutTimer = setTimeout(() => {
      if (this.store.getState().role === 'client' && !isRegistered()) {
        this.clearJoinTimers();
        if (options?.fallbackToHostOnTimeout) {
          this.ignoredMergeRooms.set(roomCode, Date.now() + 15000);
          void this.hostRoom(options.initialSettings);
        } else {
          const brokersUp = this.transport.getConnectedCount ? this.transport.getConnectedCount() : 1;
          this.store.getState().setSessionState({
            status: 'error',
            error:
              brokersUp === 0
                ? 'Geen verbinding met multiplayer-server.'
                : 'Kamer niet gevonden of niet bereikbaar.',
          });
        }
      }
    }, options?.timeoutMs ?? 12000);
  }

  public async startNearbyScan(options: { autoJoin?: boolean } = {}) {
    this.autoJoinEnabled = Boolean(options.autoJoin);
    if (this.autoJoinTimer) {
      clearTimeout(this.autoJoinTimer);
      this.autoJoinTimer = null;
    }

    await this.nearby.startScanning((beacons) => {
      this.store.getState().setSessionState({ nearbyLobbies: beacons });

      if (!this.autoJoinEnabled || this.store.getState().role !== 'idle') return;

      const openBeacons = beacons.filter((b) => !b.locked && !b.started && b.playerCount < b.maxPlayers);
      if (openBeacons.length === 1 && !this.autoJoinTimer) {
        this.autoJoinTimer = setTimeout(() => {
          this.autoJoinTimer = null;
          if (!this.autoJoinEnabled || this.store.getState().role !== 'idle') return;
          const currentOpen = this.store
            .getState()
            .nearbyLobbies.filter((b) => !b.locked && !b.started && b.playerCount < b.maxPlayers);
          if (currentOpen.length === 1) {
            this.autoJoinEnabled = false;
            void this.joinRoom(currentOpen[0].roomCode, currentOpen[0].roomSecret);
          }
        }, this.autoJoinSettleMs);
      } else if (openBeacons.length !== 1 && this.autoJoinTimer) {
        clearTimeout(this.autoJoinTimer);
        this.autoJoinTimer = null;
      }
    });
  }

  public cancelAutoJoin() {
    this.autoJoinEnabled = false;
    if (this.autoJoinTimer) {
      clearTimeout(this.autoJoinTimer);
      this.autoJoinTimer = null;
    }
  }

  public async enableGeoNearby(): Promise<boolean> {
    return this.nearby.enableGeoDiscovery();
  }

  public async stopNearbyScan() {
    this.cancelAutoJoin();
    await this.nearby.stop();
  }

  /**
   * Passive background sniffing on the setup screen while not in a room. Detects other idle
   * phones (presence) and open nearby lobbies so the UI can suggest connecting.
   */
  public async startBackgroundSniff(fallbackName?: string) {
    if (this.store.getState().role !== 'idle') return;
    if (this.nearby.getMode() === 'presence') return;
    await this.nearby.startPresence(
      () => {
        const st = this.store.getState();
        if (st.role !== 'idle') return null;
        return {
          clientId: this.getClientId(),
          name: ((st.profile.name || fallbackName || '').trim() || 'Speler').slice(0, 12),
        };
      },
      (nearbyDevices) => this.store.getState().setSessionState({ nearbyDevices }),
      (beacons) => this.store.getState().setSessionState({ nearbyLobbies: beacons })
    );
  }

  public async stopBackgroundSniff() {
    if (this.nearby.getMode() !== 'presence') return;
    await this.nearby.stop();
    if (this.store.getState().role === 'idle') {
      this.store.getState().setSessionState({ nearbyDevices: [] });
    }
  }

  public broadcastSnapshot(
    nextSnapshot: SyncedGameSnapshot,
    options?: { sipEvents?: SipAnnouncementEvent[] }
  ): SyncedGameSnapshot | null {
    const state = this.store.getState();
    if (state.role !== 'host') return null;

    const now = Date.now();
    const freshExisting = (nextSnapshot.recentSipEvents || []).filter(
      (ev) => now - ev.createdAt <= SIP_EVENT_RETENTION_MS
    );
    const mergedSipEvents = options?.sipEvents
      ? [...freshExisting, ...options.sipEvents].slice(-12)
      : freshExisting;

    const myClientId = this.getClientId();
    const normalizedParticipants = nextSnapshot.participants.map((p) => ({
      ...p,
      isHost: !p.isGuest && p.clientId === myClientId,
    }));
    const versioned: SyncedGameSnapshot = {
      ...nextSnapshot,
      hostClientId: myClientId,
      participants: normalizedParticipants,
      version: (state.snapshot?.version ?? 0) + 1,
      recentSipEvents: mergedSipEvents,
      updatedAt: Date.now(),
    };

    this.store.getState().setSessionState({
      snapshot: versioned,
      participants: versioned.participants,
      locked: versioned.locked,
      hostClientId: versioned.hostClientId,
    });

    if (options?.sipEvents && options.sipEvents.length > 0) {
      this.processSipEvents(options.sipEvents);
    }

    if (this.room) {
      // Strip duplicate base64 avatar images from players on the wire (kept once on participants)
      const wireSnap: SyncedGameSnapshot = {
        ...versioned,
        players: versioned.players.map((pl) =>
          pl.image !== undefined ? { ...pl, image: undefined } : pl
        ),
      };
      void this.room.send('state', wireSnap);
    }

    if (!this.disablePersistence) {
      if (versioned.phase !== GamePhase.SETUP) {
        saveSessionTicket({
          roomCode: versioned.roomCode,
          roomSecret: state.roomSecret ?? undefined,
          role: 'host',
          clientId: this.getClientId(),
          savedAt: Date.now(),
        });
      } else {
        clearSessionTicket();
      }
    }

    if (versioned.phase === GamePhase.SETUP) {
      this.nearby.broadcastNow();
    }

    return versioned;
  }

  public emitSipEvent(event: SipAnnouncementEvent) {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot) return;
    this.broadcastSnapshot(state.snapshot, { sipEvents: [event] });
  }

  public resetAllReady() {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot) return;
    if (!state.snapshot.participants.some((p) => p.ready)) return;
    const participants = state.snapshot.participants.map((p) =>
      p.ready ? { ...p, ready: false } : p
    );
    this.broadcastSnapshot({
      ...state.snapshot,
      participants,
      updatedAt: Date.now(),
    });
  }

  public sendCommand(command: MultiplayerCommand) {
    const state = this.store.getState();
    const myClientId = this.getClientId();

    if (state.role === 'host') {
      void this.hostCommandExecutor?.(command, myClientId);
      return;
    }

    if (!this.room || state.role !== 'client') return;
    const envelope: CommandEnvelope = {
      id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      senderClientId: myClientId,
      command,
      sentAt: Date.now(),
    };
    void this.room.send('cmd', envelope);
  }

  public updateLocalProfile(update: Partial<PlayerProfile>) {
    this.store.getState().setProfile(update);
    const state = this.store.getState();
    const profile = state.profile;
    if (state.role === 'host' && state.snapshot) {
      const myClientId = this.getClientId();
      const nextName = (profile.name || '').trim().slice(0, 12) || 'Host';
      const nextImg = sanitizeAvatarImage(profile.image);
      const nextPremium = Boolean(profile.hasPremium);
      const nextLanguage = sanitizeLanguage(profile.language);
      const nextCustomPhrases = sanitizePlayerPhrases(profile.customPhrases);
      const participants = state.snapshot.participants.map((p) =>
        p.clientId === myClientId
          ? {
              ...p,
              name: nextName,
              avatarColor: profile.avatarColor ?? p.avatarColor,
              image: nextImg,
              hasPremium: nextPremium,
              language: nextLanguage,
              customPhrases: nextCustomPhrases,
            }
          : p
      );
      const players = state.snapshot.players.map((pl) =>
        pl.ownerClientId === myClientId && !pl.isGuest
          ? {
              ...pl,
              name: nextName,
              avatarColor: profile.avatarColor ?? pl.avatarColor,
              image: nextImg,
              hasPremium: nextPremium,
            }
          : pl
      );
      const versioned = this.broadcastSnapshot({ ...state.snapshot, participants, players, updatedAt: Date.now() });
      if (versioned) this.onSnapshotApplied?.(versioned, 'roster');
    } else if (state.role === 'client') {
      this.sendCommand({
        type: 'UPDATE_PROFILE',
        profile: {
          name: profile.name,
          avatarColor: profile.avatarColor,
          image: sanitizeAvatarImage(profile.image),
          hasPremium: Boolean(profile.hasPremium),
          language: sanitizeLanguage(profile.language),
          customPhrases: sanitizePlayerPhrases(profile.customPhrases) ?? null,
        },
      });
    }
  }

  public async transferHost(targetClientId: string): Promise<boolean> {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot || !this.room) return false;
    const myClientId = this.getClientId();
    if (targetClientId === myClientId) return false;

    const target = state.snapshot.participants.find(
      (p) => p.clientId === targetClientId && !p.isGuest && p.connected
    );
    if (!target) return false;

    const now = Date.now();
    const migrated = applyHostMigrationToSnapshot(state.snapshot, targetClientId, now, {
      keepOldHostConnected: true,
    });
    const claim: HostMigrationClaim = {
      newHostClientId: targetClientId,
      oldHostClientId: myClientId,
      version: migrated.version,
      claimedAt: now,
    };

    await this.room.send('state', migrated);
    await this.room.send('migrate', claim);

    this.stepDownToClient(targetClientId);
    this.lastHostHeartbeatAt = now;
    this.store.getState().setSessionState({
      role: 'client',
      status: 'connected',
      hostClientId: targetClientId,
      participants: migrated.participants,
      snapshot: migrated,
      hostTakeoverActive: false,
    });
    this.showSystemNotice(`${target.name} is nu Host`);
    this.onSnapshotApplied?.(migrated, 'remote');
    triggerHaptic('medium');
    return true;
  }

  public toggleLock() {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot) return;
    const locked = !state.locked;
    this.broadcastSnapshot({ ...state.snapshot, locked });
    triggerHaptic('light');
  }

  public kickParticipant(targetClientId: string) {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot) return;
    if (targetClientId === this.getClientId()) return;

    const target = state.snapshot.participants.find((p) => p.clientId === targetClientId);
    if (!target) return;

    const peerId = this.clientIdToPeer.get(targetClientId);
    if (this.room && !target.isGuest) {
      void this.room.send(
        'ctrl',
        { type: 'KICKED', targetClientId, sentAt: Date.now() } satisfies ControlMessage,
        peerId
      );
    }

    this.participantLastSeen.delete(targetClientId);
    this.clientIdToPeer.delete(targetClientId);
    if (peerId && this.peerToClientId.get(peerId) === targetClientId) {
      this.peerToClientId.delete(peerId);
    }

    const nextBanned = target.isGuest
      ? state.snapshot.bannedClientIds
      : Array.from(new Set([...state.snapshot.bannedClientIds, targetClientId]));

    const versioned = this.broadcastSnapshot({
      ...state.snapshot,
      bannedClientIds: nextBanned,
      participants: state.snapshot.participants.filter((p) => p.clientId !== targetClientId),
      players: state.snapshot.players.filter((pl) => pl.id !== target.playerId),
      updatedAt: Date.now(),
    });
    if (versioned) this.onSnapshotApplied?.(versioned, 'roster');
    triggerHaptic('medium');
  }

  public reorderPlayers(fromIndex: number, toIndex: number): boolean {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot) return false;
    if (state.snapshot.phase !== GamePhase.SETUP) return false;
    const currentPlayers = state.snapshot.players;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= currentPlayers.length ||
      toIndex >= currentPlayers.length ||
      fromIndex === toIndex
    ) {
      return false;
    }

    const nextPlayers = [...currentPlayers];
    const [moved] = nextPlayers.splice(fromIndex, 1);
    nextPlayers.splice(toIndex, 0, moved);

    const participantByPlayerId = new Map(state.snapshot.participants.map((p) => [p.playerId, p]));
    const nextParticipants: RoomParticipant[] = [];
    const seen = new Set<string>();
    for (const pl of nextPlayers) {
      const part = participantByPlayerId.get(pl.id);
      if (part) {
        nextParticipants.push(part);
        seen.add(part.playerId);
      }
    }
    for (const part of state.snapshot.participants) {
      if (!seen.has(part.playerId)) {
        nextParticipants.push(part);
      }
    }

    const versioned = this.broadcastSnapshot({
      ...state.snapshot,
      players: nextPlayers,
      participants: nextParticipants,
      updatedAt: Date.now(),
    });
    if (versioned) this.onSnapshotApplied?.(versioned, 'roster');
    return true;
  }

  public addGuest(name: string, avatarColor?: string, image?: string) {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot) return;
    if (state.snapshot.players.length >= MAX_MULTIPLAYER_PLAYERS) return;
    const cleanName = name.trim().slice(0, 12);
    if (!cleanName) return;

    const hostClientId = this.getClientId();
    const now = Date.now();
    const guestId = `guest_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const color = avatarColor || AVATAR_COLORS[state.snapshot.players.length % AVATAR_COLORS.length];
    const cleanImg = sanitizeAvatarImage(image);

    const participant: RoomParticipant = {
      clientId: guestId,
      playerId: guestId,
      name: cleanName,
      avatarColor: color,
      image: cleanImg,
      isHost: false,
      isGuest: true,
      connected: true,
      joinedAt: now,
      lastSeenAt: now,
    };

    const player: Player = {
      id: guestId,
      name: cleanName,
      hand: [],
      drinksTaken: 0,
      drinksDistributed: 0,
      adtjes: 0,
      isDealer: false,
      avatarColor: color,
      image: cleanImg,
      ownerClientId: hostClientId,
      isGuest: true,
    };

    const versioned = this.broadcastSnapshot({
      ...state.snapshot,
      participants: [...state.snapshot.participants, participant],
      players: [...state.snapshot.players, player],
      updatedAt: now,
    });
    if (versioned) this.onSnapshotApplied?.(versioned, 'roster');
    triggerHaptic('light');
  }

  public removeGuest(guestPlayerId: string) {
    const state = this.store.getState();
    if (state.role !== 'host' || !state.snapshot) return;
    const target = state.snapshot.participants.find((p) => p.playerId === guestPlayerId && p.isGuest);
    if (!target) return;
    const versioned = this.broadcastSnapshot({
      ...state.snapshot,
      participants: state.snapshot.participants.filter((p) => p.playerId !== guestPlayerId),
      players: state.snapshot.players.filter((pl) => pl.id !== guestPlayerId),
      updatedAt: Date.now(),
    });
    if (versioned) this.onSnapshotApplied?.(versioned, 'roster');
  }

  public setHostTakeoverActive(active: boolean) {
    if (this.store.getState().role !== 'host') return;
    this.store.getState().setSessionState({ hostTakeoverActive: active });
  }

  public async tryResumePersistedSession(): Promise<boolean> {
    if (this.disablePersistence) return false;
    const ticket = loadSessionTicket();
    if (!ticket) return false;
    // Rejoin as client first; if nobody responds within 4s, clear the dead ticket cleanly
    // so the user is never trapped in `connecting` on reload.
    await this.joinRoom(ticket.roomCode, ticket.roomSecret, { clientId: ticket.clientId });
    this.resumeWatchdogTimer = setTimeout(() => {
      if (this.store.getState().role === 'client' && !this.store.getState().snapshot) {
        clearSessionTicket();
        void this.leaveRoom();
      }
    }, 4000);
    return true;
  }

  public handleWakeOrOnline() {
    clearNetworkKeyCache();
    this.transport.reconnectIfNeeded?.();
    const state = this.store.getState();
    if (state.role === 'client' && this.room) {
      this.lastHostHeartbeatAt = Date.now();
      this.sendJoinRequest();
      void this.room.send('ctrl', { type: 'REQUEST_SNAPSHOT', sentAt: Date.now() } satisfies ControlMessage);
    } else if (state.role === 'host' && this.room && state.snapshot) {
      void this.room.send('state', state.snapshot);
    }
  }

  public async leaveRoom(options?: { preserveProfile?: boolean; reason?: 'manual' | 'kicked' }) {
    if (this.activeLeavePromise) {
      await this.activeLeavePromise;
      if (!options?.preserveProfile) return;
    }

    this.isLeaving = true;
    const runLeave = async () => {
      try {
        const state = this.store.getState();

        if (this.room && state.role === 'host' && !options?.preserveProfile && state.snapshot) {
          const myClientId = this.getClientId();
          const nextHost = electNextHost(state.snapshot.participants, new Set([myClientId]));
          if (nextHost) {
            const now = Date.now();
            let migrated = applyHostMigrationToSnapshot(state.snapshot, nextHost.clientId, now);
            if (migrated.phase === GamePhase.SETUP) {
              const leavingParticipant = migrated.participants.find((p) => p.clientId === myClientId);
              migrated = {
                ...migrated,
                participants: migrated.participants.filter((p) => p.clientId !== myClientId),
                players: leavingParticipant
                  ? migrated.players.filter((pl) => pl.id !== leavingParticipant.playerId)
                  : migrated.players,
              };
            }
            const claim: HostMigrationClaim = {
              newHostClientId: nextHost.clientId,
              oldHostClientId: myClientId,
              version: migrated.version,
              claimedAt: now,
            };
            await this.room.send('state', migrated);
            await this.room.send('migrate', claim);
          }
        } else if (this.room && state.role === 'client' && options?.reason !== 'kicked') {
          const envelope: CommandEnvelope = {
            id: `cmd_${Date.now()}_leave`,
            senderClientId: this.getClientId(),
            command: { type: 'LEAVE' },
            sentAt: Date.now(),
          };
          void this.room.send('cmd', envelope);
        }

        this.clearTimers();
        this.clearRoomListeners();
        await this.nearby.stop();

        if (this.room) {
          await this.room.leave();
          this.room = null;
        }

        this.peerToClientId.clear();
        this.clientIdToPeer.clear();
        this.participantLastSeen.clear();
        this.seenSipEventIds.clear();
        this.seenCommandIds.clear();
        this.joinAttemptSecret = undefined;

        if (!this.disablePersistence && !options?.preserveProfile) {
          clearSessionTicket();
        }

        if (!options?.preserveProfile) {
          this.store.getState().resetSession();
        }
      } finally {
        this.isLeaving = false;
        this.activeLeavePromise = null;
      }
    };

    const promise = runLeave();
    this.activeLeavePromise = promise;
    await promise;
  }

  public getInviteUrl(): string {
    const state = this.store.getState();
    if (!state.roomCode) return '';
    return buildInviteUrl(state.roomCode, state.roomSecret ?? undefined, {
      isNative: Capacitor.isNativePlatform(),
      currentHref: typeof window !== 'undefined' ? window.location.href : undefined,
    });
  }
}

// Singleton used by App.tsx
export const mpSession = new MultiplayerSessionManager();
