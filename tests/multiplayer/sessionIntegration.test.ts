import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createStore } from 'zustand';

const vibrateMock = vi.fn().mockResolvedValue(undefined);
vi.mock('@capacitor/haptics', () => ({
  Haptics: {
    vibrate: (...args: unknown[]) => vibrateMock(...args),
    impact: vi.fn().mockResolvedValue(undefined),
    notification: vi.fn().mockResolvedValue(undefined),
  },
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM', Heavy: 'HEAVY' },
  NotificationType: { Success: 'SUCCESS', Warning: 'WARNING', Error: 'ERROR' },
}));

import { createInMemoryTransportHub } from '../../src/multiplayer/transport';
import { MultiplayerSessionManager } from '../../src/multiplayer/sessionManager';
import { MultiplayerStoreState } from '../../src/multiplayer/useMultiplayerStore';
import { GamePhase } from '../../types';

const createTestStore = (clientId: string, name: string) =>
  createStore<MultiplayerStoreState>((set) => ({
    role: 'idle',
    status: 'idle',
    roomCode: null,
    roomSecret: null,
    hostClientId: null,
    locked: false,
    profile: { clientId, name },
    localPlayerId: null,
    participants: [],
    nearbyLobbies: [],
    nearbyStatus: {
      wifiIpHash: null,
      geoStatus: 'idle',
      geoBucketsCount: 0,
      isScanning: false,
      isAdvertising: false,
    },
    hostTakeoverActive: false,
    activeSipAlert: null,
    sipToast: null,
    systemNotice: null,
    error: null,
    snapshot: null,
    setProfile: (update) => set((s) => ({ profile: { ...s.profile, ...update } })),
    setSessionState: (partial) => set(partial),
    resetSession: () =>
      set({
        role: 'idle',
        status: 'idle',
        roomCode: null,
        roomSecret: null,
        hostClientId: null,
        locked: false,
        localPlayerId: null,
        participants: [],
        nearbyLobbies: [],
        hostTakeoverActive: false,
        activeSipAlert: null,
        sipToast: null,
        systemNotice: null,
        error: null,
        snapshot: null,
      }),
  }));

const flush = () => new Promise((r) => setTimeout(r, 30));

describe('MultiplayerSessionManager integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('auto-joins nearby single unlocked lobby on same Wi-Fi STUN IP', async () => {
    const hub = createInMemoryTransportHub();
    const sameWifi = async () => '203.0.113.10';

    const hostStore = createTestStore('c_host', 'Thijs');
    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverIpFn: sameWifi, broadcastIntervalMs: 500 },
      disablePersistence: true,
    });

    const bobStore = createTestStore('c_bob', 'Bob');
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverIpFn: sameWifi, broadcastIntervalMs: 500 },
      autoJoinSettleMs: 50,
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await flush();
    await bobMgr.startNearbyScan({ autoJoin: true });
    await new Promise((r) => setTimeout(r, 180));

    expect(bobStore.getState().role).toBe('client');
    expect(bobStore.getState().roomCode).toBe(code);
    expect(hostStore.getState().participants).toHaveLength(2);
    expect(bobStore.getState().participants).toHaveLength(2);

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('announces sips globally and triggers prominent vibration ONLY on target phone', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const aliceStore = createTestStore('c_alice', 'Alice');
    const bobStore = createTestStore('c_bob', 'Bob');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverIpFn: async () => null },
      disablePersistence: true,
    });
    const aliceMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_alice'),
      store: aliceStore,
      nearbyOptions: { discoverIpFn: async () => null },
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverIpFn: async () => null },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await aliceMgr.joinRoom(code);
    await bobMgr.joinRoom(code);
    await flush();

    vibrateMock.mockClear();
    hostMgr.emitSipEvent({
      id: 'sip_1',
      sourcePlayerId: 'mp_c_alice',
      sourceName: 'Alice',
      targetPlayerId: 'mp_c_bob',
      targetName: 'Bob',
      sips: 3,
      reason: 'pyramid',
      createdAt: Date.now(),
    });
    await flush();

    // Everyone sees toast announcement
    expect(hostStore.getState().sipToast?.id).toBe('sip_1');
    expect(aliceStore.getState().sipToast?.id).toBe('sip_1');
    expect(bobStore.getState().sipToast?.id).toBe('sip_1');

    // ONLY Bob gets the prominent sip alert overlay
    expect(hostStore.getState().activeSipAlert).toBeNull();
    expect(aliceStore.getState().activeSipAlert).toBeNull();
    expect(bobStore.getState().activeSipAlert?.sips).toBe(3);
    expect(vibrateMock).toHaveBeenCalled();

    // Re-broadcasting same snapshot does NOT re-trigger vibration
    vibrateMock.mockClear();
    hostMgr.broadcastSnapshot({ ...hostStore.getState().snapshot!, updatedAt: Date.now() });
    await flush();
    expect(vibrateMock).not.toHaveBeenCalled();

    await hostMgr.leaveRoom();
    await aliceMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('migrates host automatically when host disconnects and transfers local guests', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const aliceStore = createTestStore('c_alice', 'Alice');
    const bobStore = createTestStore('c_bob', 'Bob');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverIpFn: async () => null },
      hostTimeoutMs: 5000,
      disablePersistence: true,
    });
    const aliceMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_alice'),
      store: aliceStore,
      nearbyOptions: { discoverIpFn: async () => null },
      hostTimeoutMs: 5000,
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverIpFn: async () => null },
      hostTimeoutMs: 5000,
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await aliceMgr.joinRoom(code);
    await flush();
    await bobMgr.joinRoom(code);
    await flush();
    hostMgr.addGuest('DeadBatteryFriend');
    await flush();

    // Move game into Pyramid phase
    hostMgr.broadcastSnapshot({ ...hostStore.getState().snapshot!, phase: GamePhase.PYRAMID });
    await flush();

    // Simulate host dropping completely
    hub.disconnectPeer('p_host');
    await new Promise((r) => setTimeout(r, 120));

    // Alice joined earlier -> Alice promoted to Host automatically
    expect(aliceStore.getState().role).toBe('host');
    expect(bobStore.getState().role).toBe('client');
    expect(bobStore.getState().hostClientId).toBe('c_alice');

    // Old host's guest reassigned to Alice
    const guest = aliceStore.getState().snapshot?.players.find((p) => p.isGuest);
    expect(guest?.ownerClientId).toBe('c_alice');
    expect(aliceStore.getState().snapshot?.phase).toBe(GamePhase.PYRAMID);

    await aliceMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('supports lock and kick with banlist', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const bobStore = createTestStore('c_bob', 'Bob');
    const eveStore = createTestStore('c_eve', 'Eve');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverIpFn: async () => null },
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverIpFn: async () => null },
      disablePersistence: true,
    });
    const eveMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_eve'),
      store: eveStore,
      nearbyOptions: { discoverIpFn: async () => null },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();

    hostMgr.toggleLock();
    await flush();
    expect(hostStore.getState().locked).toBe(true);

    // Eve tries joining locked lobby without secret
    await eveMgr.joinRoom(code);
    await flush();
    expect(eveStore.getState().status).toBe('error');
    expect(hostStore.getState().participants.find((p) => p.clientId === 'c_eve')).toBeUndefined();

    // Host kicks Bob
    hostMgr.kickParticipant('c_bob');
    await flush();
    expect(hostStore.getState().participants.find((p) => p.clientId === 'c_bob')).toBeUndefined();
    expect(bobStore.getState().role).toBe('idle');
    expect(hostStore.getState().snapshot?.bannedClientIds).toContain('c_bob');

    await hostMgr.leaveRoom();
    await eveMgr.leaveRoom();
  });

  it('notifies host with source="roster" on hostRoom, client join, and guest add', async () => {
    const hub = createInMemoryTransportHub();
    const hostEvents: { source: string; names: string[] }[] = [];

    const hostStore = createTestStore('c_host', 'Thijs');
    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverIpFn: async () => null },
      disablePersistence: true,
      onSnapshotApplied: (snap, source) => {
        hostEvents.push({ source, names: snap.players.map((p) => p.name) });
      },
    });

    const bobStore = createTestStore('c_bob', 'Bob');
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverIpFn: async () => null },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();
    hostMgr.addGuest('Guest');
    await flush();

    expect(hostEvents).toEqual([
      { source: 'roster', names: ['Thijs'] },
      { source: 'roster', names: ['Thijs', 'Bob'] },
      { source: 'roster', names: ['Thijs', 'Bob', 'Guest'] },
    ]);

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });
});
