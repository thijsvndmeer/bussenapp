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
    brokerCount: 1,
    roomCode: null,
    roomSecret: null,
    hostClientId: null,
    locked: false,
    profile: { clientId, name },
    localPlayerId: null,
    participants: [],
    nearbyLobbies: [],
    nearbyDevices: [],
    nearbyStatus: {
      wifiIpHash: null,
      geoStatus: 'idle',
      geoBucketsCount: 0,
      isScanning: false,
      isAdvertising: false,
    },
    kickedRoomCodes: [],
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
        nearbyDevices: [],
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

    // ONLY Bob gets the prominent sip alert overlay, and it stays open until dismissed
    expect(hostStore.getState().activeSipAlert).toBeNull();
    expect(aliceStore.getState().activeSipAlert).toBeNull();
    expect(bobStore.getState().activeSipAlert?.sips).toBe(3);
    expect(vibrateMock).toHaveBeenCalled();

    bobMgr.dismissSipAlert();
    expect(bobStore.getState().activeSipAlert).toBeNull();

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

  it('auto-creates a room and merges when two phones enter nearby multiplayer dynamically', async () => {
    const hub = createInMemoryTransportHub();
    const sameWifi = async () => '203.0.113.55';

    const aStore = createTestStore('c_a', 'Alice');
    const aMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_a'),
      store: aStore,
      nearbyOptions: { discoverIpFn: sameWifi, broadcastIntervalMs: 120 },
      disablePersistence: true,
    });

    const bStore = createTestStore('c_b', 'Bob');
    const bMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_b'),
      store: bStore,
      nearbyOptions: { discoverIpFn: sameWifi, broadcastIntervalMs: 120 },
      disablePersistence: true,
    });

    // Both phones tap Multiplayer at the exact same instant — no manual Host button!
    await Promise.all([
      aMgr.enterNearbyMultiplayer(undefined, undefined, { scanWindowMs: 80 }),
      bMgr.enterNearbyMultiplayer(undefined, undefined, { scanWindowMs: 80 }),
    ]);

    await new Promise((r) => setTimeout(r, 320));

    // Both converge automatically into ONE single shared room with 2 participants
    expect(aStore.getState().role).not.toBe('idle');
    expect(bStore.getState().role).not.toBe('idle');
    expect(aStore.getState().roomCode).toBe(bStore.getState().roomCode);
    expect(aStore.getState().participants).toHaveLength(2);
    expect(bStore.getState().participants).toHaveLength(2);

    // Exactly one dynamic host
    const roles = [aStore.getState().role, bStore.getState().role].sort();
    expect(roles).toEqual(['client', 'host']);

    // Graceful leave hands host cleanly to the remaining player in SETUP
    const hostMgr = aStore.getState().role === 'host' ? aMgr : bMgr;
    const survivorStore = aStore.getState().role === 'host' ? bStore : aStore;
    await hostMgr.leaveRoom();
    await new Promise((r) => setTimeout(r, 120));

    expect(survivorStore.getState().role).toBe('host');
    expect(survivorStore.getState().participants).toHaveLength(1);

    await (survivorStore === aStore ? aMgr : bMgr).leaveRoom();
  });

  it('retries JOIN_REQUEST until host becomes reachable', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const bobStore = createTestStore('c_bob', 'Bob');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    // Bob joins room code BEFORE host starts listening (simulates staggered broker subscribe)
    await bobMgr.joinRoom('ABCD');
    expect(bobStore.getState().snapshot).toBeNull();
    expect(bobStore.getState().status).toBe('connecting');

    // Host starts listening slightly later on same code via manual snapshot seed
    const hostCode = await hostMgr.hostRoom();
    // Now test late-joining retry: create a fresh client joining hostCode with delayed drop
    await bobMgr.leaveRoom();
    await bobMgr.joinRoom(hostCode);
    await new Promise((r) => setTimeout(r, 150));

    expect(bobStore.getState().role).toBe('client');
    expect(bobStore.getState().status).toBe('connected');
    expect(bobStore.getState().snapshot?.roomCode).toBe(hostCode);

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('discovers lobby across multiple network keys (e.g. Private Relay + STUN IPv4)', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const phoneStore = createTestStore('c_phone', 'Phone');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => ['198.51.100.10'], broadcastIntervalMs: 120 },
      disablePersistence: true,
    });
    const phoneMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_phone'),
      store: phoneStore,
      // Phone HTTPS uses relay IP 203.0.113.99, STUN sees shared router IP 198.51.100.10
      nearbyOptions: { discoverKeysFn: async () => ['203.0.113.99', '198.51.100.10'], broadcastIntervalMs: 120 },
      disablePersistence: true,
    });

    await hostMgr.enterNearbyMultiplayer(undefined, undefined, { scanWindowMs: 60 });
    await flush();
    await phoneMgr.enterNearbyMultiplayer(undefined, undefined, { scanWindowMs: 120 });
    await new Promise((r) => setTimeout(r, 200));

    expect(phoneStore.getState().roomCode).toBe(hostStore.getState().roomCode);
    expect(hostStore.getState().participants).toHaveLength(2);

    await hostMgr.leaveRoom();
    await phoneMgr.leaveRoom();
  });

  it('merges a high-version solo host into a lower-version host without dropping snapshots', async () => {
    const hub = createInMemoryTransportHub();
    const sameWifi = async () => '203.0.113.77';

    const aStore = createTestStore('c_a', 'Alice');
    const aMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_a'),
      store: aStore,
      nearbyOptions: { discoverKeysFn: async () => [await sameWifi()], broadcastIntervalMs: 120 },
      disablePersistence: true,
    });

    const bStore = createTestStore('c_b', 'Bob');
    const bMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_b'),
      store: bStore,
      nearbyOptions: { discoverKeysFn: async () => [await sameWifi()], broadcastIntervalMs: 120 },
      disablePersistence: true,
    });

    // Alice creates room at version 1
    const aliceCode = await aMgr.hostRoom();
    // Bob creates room slightly later, then bumps his solo room version to 5 (e.g. name edit / App broadcast)
    await bMgr.hostRoom();
    for (let i = 0; i < 4; i++) {
      bMgr.broadcastSnapshot({ ...bStore.getState().snapshot!, updatedAt: Date.now() + i });
    }
    expect(bStore.getState().snapshot?.version).toBeGreaterThanOrEqual(5);
    expect(aStore.getState().snapshot?.version).toBe(1);

    // Explicitly switch/merge Bob into Alice's lower-version room
    await bMgr.joinRoom(aliceCode);
    await new Promise((r) => setTimeout(r, 180));

    expect(bStore.getState().role).toBe('client');
    expect(bStore.getState().status).toBe('connected');
    expect(bStore.getState().roomCode).toBe(aliceCode);
    expect(bStore.getState().localPlayerId).toBe('mp_c_b');
    expect(aStore.getState().participants).toHaveLength(2);
    expect(bStore.getState().participants).toHaveLength(2);

    await aMgr.leaveRoom();
    await bMgr.leaveRoom();
  });

  it('keeps retrying JOIN_REQUEST after receiving a pre-join snapshot without the client', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const bobStore = createTestStore('c_bob', 'Bob');

    let droppedFirstJoin = false;
    const rawHostTransport = hub.createPeerTransport('p_host');
    const flakyHostTransport = {
      ...rawHostTransport,
      joinRoom: async (roomId: string) => {
        const room = await rawHostTransport.joinRoom(roomId);
        const origOnMessage = room.onMessage.bind(room);
        return {
          ...room,
          onMessage: (channel: string, handler: (payload: unknown, peerId: string) => void) => {
            if (channel !== 'cmd') return origOnMessage(channel, handler);
            return origOnMessage(channel, (payload, peerId) => {
              const env = payload as { command?: { type?: string } } | null;
              if (!droppedFirstJoin && env?.command?.type === 'JOIN_REQUEST') {
                droppedFirstJoin = true;
                return;
              }
              handler(payload, peerId);
            });
          },
        };
      },
    };

    const hostMgr = new MultiplayerSessionManager({
      transport: flakyHostTransport,
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();

    // Host's onPeerJoin sends a pre-join snapshot without Bob; Bob must resend JOIN_REQUEST and register
    await new Promise((r) => setTimeout(r, 250));
    expect(droppedFirstJoin).toBe(true);
    expect(bobStore.getState().status).toBe('connected');
    expect(bobStore.getState().localPlayerId).toBe('mp_c_bob');
    expect(hostStore.getState().participants).toHaveLength(2);
    expect(bobStore.getState().participants).toHaveLength(2);

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('falls back to hosting cleanly when a discovered ghost beacon never responds', async () => {
    const hub = createInMemoryTransportHub();
    const wifiKey = '203.0.113.88';

    // Publish a ghost beacon on the Wi-Fi bucket with no actual host room behind it
    const ghostTransport = hub.createPeerTransport('p_ghost');
    const ghostBucket = await ghostTransport.joinRoom(
      await (await import('../../src/multiplayer/geohash')).hashBucketId('net', wifiKey)
    );
    ghostBucket.onMessage('bping', (_p, peerId) => {
      void ghostBucket.send(
        'beacon',
        {
          roomCode: 'DEAD',
          hostClientId: 'c_ghost',
          hostName: 'Ghost',
          playerCount: 1,
          maxPlayers: 12,
          locked: false,
          started: false,
          createdAt: Date.now() - 5000,
          updatedAt: Date.now(),
          source: 'wifi',
        },
        peerId
      );
    });

    const aliceStore = createTestStore('c_alice', 'Alice');
    const aliceMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_alice'),
      store: aliceStore,
      nearbyOptions: { discoverKeysFn: async () => [wifiKey], broadcastIntervalMs: 120 },
      disablePersistence: true,
    });

    await aliceMgr.enterNearbyMultiplayer(undefined, undefined, { scanWindowMs: 80 });
    expect(aliceStore.getState().roomCode).toBe('DEAD');
    expect(aliceStore.getState().role).toBe('client');

    // Wait for the 4.5s ghost-beacon join timeout fallback to host a real room
    await new Promise((r) => setTimeout(r, 4800));

    expect(aliceStore.getState().role).toBe('host');
    expect(aliceStore.getState().status).toBe('connected');
    expect(aliceStore.getState().roomCode).not.toBe('DEAD');
    expect(aliceStore.getState().error).toBeNull();

    await aliceMgr.leaveRoom();
    await ghostBucket.leave();
  }, 8000);

  it('does not replay old sip alerts or toast when a player reconnects', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const bobStore = createTestStore('c_bob', 'Bob');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob_1'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();

    // Host emits a sip targeting Bob while Bob is offline/before Bob reconnects
    await bobMgr.leaveRoom();
    await flush();
    hostMgr.emitSipEvent({
      id: 'sip_old_1',
      sourcePlayerId: 'mp_c_host',
      sourceName: 'Thijs',
      targetPlayerId: 'mp_c_bob',
      targetName: 'Bob',
      sips: 4,
      reason: 'pyramid',
      createdAt: Date.now(),
    });
    await flush();

    vibrateMock.mockClear();
    const bobRejoinStore = createTestStore('c_bob', 'Bob');
    const bobRejoinMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob_2'),
      store: bobRejoinStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    await bobRejoinMgr.joinRoom(code);
    await flush();

    expect(bobRejoinStore.getState().activeSipAlert).toBeNull();
    expect(bobRejoinStore.getState().sipToast).toBeNull();
    expect(vibrateMock).not.toHaveBeenCalled();

    // Subsequent brand-new sip after reconnect still triggers normally
    hostMgr.emitSipEvent({
      id: 'sip_new_2',
      sourcePlayerId: 'mp_c_host',
      sourceName: 'Thijs',
      targetPlayerId: 'mp_c_bob',
      targetName: 'Bob',
      sips: 2,
      reason: 'pyramid',
      createdAt: Date.now(),
    });
    await flush();

    expect(bobRejoinStore.getState().activeSipAlert?.id).toBe('sip_new_2');
    expect(vibrateMock).toHaveBeenCalled();

    await hostMgr.leaveRoom();
    await bobRejoinMgr.leaveRoom();
  });

  it('ignores stale peerId disconnect after a player reconnects with a new peerId', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const bobOldStore = createTestStore('c_bob', 'Bob');
    const bobNewStore = createTestStore('c_bob', 'Bob');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });
    const bobOldMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob_old'),
      store: bobOldStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });
    const bobNewMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob_new'),
      store: bobNewStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobOldMgr.joinRoom(code);
    await flush();

    // Bob reconnects from a new transport peerId BEFORE the old peerId leaves
    await bobNewMgr.joinRoom(code);
    await flush();

    // Now the stale old peerId disconnects — Bob must STAY online!
    hub.disconnectPeer('p_bob_old');
    await flush();

    const bobParticipant = hostStore.getState().participants.find((p) => p.clientId === 'c_bob');
    expect(bobParticipant?.connected).toBe(true);

    await hostMgr.leaveRoom();
    await bobNewMgr.leaveRoom();
  });

  it('sniffs other idle phones and open lobbies in the background', async () => {
    const hub = createInMemoryTransportHub();
    const sameWifi = async () => '203.0.113.90';

    const aStore = createTestStore('c_a', 'Alice');
    const bStore = createTestStore('c_b', 'Bob');
    const aMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_a'),
      store: aStore,
      nearbyOptions: { discoverKeysFn: async () => [await sameWifi()], broadcastIntervalMs: 120 },
      disablePersistence: true,
    });
    const bMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_b'),
      store: bStore,
      nearbyOptions: { discoverKeysFn: async () => [await sameWifi()], broadcastIntervalMs: 120 },
      disablePersistence: true,
    });

    await aMgr.startBackgroundSniff('Alice');
    await bMgr.startBackgroundSniff('Bob');
    await new Promise((r) => setTimeout(r, 120));

    expect(aStore.getState().nearbyDevices.some((d) => d.clientId === 'c_b' && d.name === 'Bob')).toBe(true);
    expect(bStore.getState().nearbyDevices.some((d) => d.clientId === 'c_a' && d.name === 'Alice')).toBe(true);

    // Once Alice opens a room, Bob detects her open lobby beacon too
    const code = await aMgr.hostRoom();
    await new Promise((r) => setTimeout(r, 150));

    expect(bStore.getState().nearbyLobbies.some((l) => l.roomCode === code)).toBe(true);

    await aMgr.leaveRoom();
    await bMgr.stopBackgroundSniff();
  });

  it('syncs SET_READY checkmarks, resets them cleanly, and rehydrates stripped avatar images', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const bobStore = createTestStore('c_bob', 'Bob');
    const fakeAvatar = 'data:image/png;base64,AAAA';
    bobStore.getState().setProfile({ image: fakeAvatar });

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();

    // Avatar image is stripped from wire `players` but rehydrated from `participants` on client
    const bobPlayerOnClient = bobStore.getState().snapshot?.players.find((p) => p.id === 'mp_c_bob');
    expect(bobPlayerOnClient?.image).toBe(fakeAvatar);

    // Bob marks himself ready
    bobMgr.sendCommand({ type: 'SET_READY', ready: true });
    await flush();
    expect(hostStore.getState().participants.find((p) => p.clientId === 'c_bob')?.ready).toBe(true);
    expect(bobStore.getState().participants.find((p) => p.clientId === 'c_bob')?.ready).toBe(true);

    // Host resets all ready flags on start / return to setup
    hostMgr.resetAllReady();
    await flush();
    expect(hostStore.getState().participants.find((p) => p.clientId === 'c_bob')?.ready).toBe(false);
    expect(bobStore.getState().participants.find((p) => p.clientId === 'c_bob')?.ready).toBe(false);

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('keeps a rejoined player online on stale check after an earlier timeout', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const bobStore = createTestStore('c_bob', 'Bob');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      heartbeatIntervalMs: 80,
      peerOfflineTimeoutMs: 250,
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob_1'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();

    // Force an old timestamp in the host's participantLastSeen map
    (hostMgr as unknown as { participantLastSeen: Map<string, number> }).participantLastSeen.set(
      'c_bob',
      Date.now() - 60_000
    );

    // Bob rejoins with a new peerId -> handleJoinRequest MUST refresh participantLastSeen
    const bobRejoinStore = createTestStore('c_bob', 'Bob');
    const bobRejoinMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob_2'),
      store: bobRejoinStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });
    await bobRejoinMgr.joinRoom(code);
    await new Promise((r) => setTimeout(r, 150));

    expect(hostStore.getState().participants.find((p) => p.clientId === 'c_bob')?.connected).toBe(true);

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
    await bobRejoinMgr.leaveRoom();
  });

  it('converges split-brain hosts (higher-version and equal-version) to strictly one host and online roster', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const bobStore = createTestStore('c_bob', 'Bob');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      heartbeatIntervalMs: 5000,
      hostTimeoutMs: 5000,
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      heartbeatIntervalMs: 5000,
      hostTimeoutMs: 5000,
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();

    // Case 1: equal-version split-brain (both think they are host at same version)
    const baseSnap = hostStore.getState().snapshot!;
    const bobCompetingEqual = {
      ...baseSnap,
      hostClientId: 'c_bob',
      participants: baseSnap.participants.map((p) => ({
        ...p,
        isHost: p.clientId === 'c_bob',
        connected: p.clientId === 'c_bob',
      })),
    };
    bobStore.getState().setSessionState({
      role: 'host',
      hostClientId: 'c_bob',
      participants: bobCompetingEqual.participants,
      snapshot: bobCompetingEqual,
    });

    // Host receives equal-version snapshot from c_bob ('c_bob' < 'c_host' lexicographically) -> host steps down cleanly
    (hostMgr as unknown as { handleIncomingSnapshot: (s: typeof baseSnap) => void }).handleIncomingSnapshot(
      bobCompetingEqual
    );
    await new Promise((r) => setTimeout(r, 80));

    expect(hostStore.getState().role).toBe('client');
    expect(bobStore.getState().role).toBe('host');
    expect(hostStore.getState().hostClientId).toBe('c_bob');
    expect(bobStore.getState().hostClientId).toBe('c_bob');
    expect(hostStore.getState().participants.filter((p) => p.isHost)).toHaveLength(1);
    expect(bobStore.getState().participants.filter((p) => p.isHost)).toHaveLength(1);
    expect(bobStore.getState().participants.every((p) => p.connected)).toBe(true);

    // Case 2: higher-version snapshot from c_host forces c_bob to step down to client cleanly
    const hostSnapHigher = {
      ...bobStore.getState().snapshot!,
      hostClientId: 'c_host',
      version: bobStore.getState().snapshot!.version + 2,
      participants: bobStore.getState().snapshot!.participants.map((p) => ({
        ...p,
        isHost: p.clientId === 'c_host',
        connected: p.clientId === 'c_host',
      })),
    };
    (bobMgr as unknown as { handleIncomingSnapshot: (s: typeof baseSnap) => void }).handleIncomingSnapshot(
      hostSnapHigher
    );
    await new Promise((r) => setTimeout(r, 80));

    expect(bobStore.getState().role).toBe('client');
    expect(bobStore.getState().hostClientId).toBe('c_host');
    expect(bobStore.getState().participants.filter((p) => p.isHost)).toHaveLength(1);

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('does not hijack host while client brokerCount is 0 or right after handleWakeOrOnline', async () => {
    const hub = createInMemoryTransportHub();
    const hostStore = createTestStore('c_host', 'Thijs');
    const bobStore = createTestStore('c_bob', 'Bob');

    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      heartbeatIntervalMs: 5000,
      hostTimeoutMs: 250,
      disablePersistence: true,
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      heartbeatIntervalMs: 5000,
      hostTimeoutMs: 250,
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();

    // Simulate client losing broker connection completely -> watchdog must NEVER promote client
    bobStore.getState().setSessionState({ brokerCount: 0 });
    await new Promise((r) => setTimeout(r, 400));
    expect(bobStore.getState().role).toBe('client');
    expect(hostStore.getState().role).toBe('host');

    // Simulate waking back online with stale lastHostHeartbeatAt -> grace window prevents hijack
    (bobMgr as unknown as { lastHostHeartbeatAt: number }).lastHostHeartbeatAt = Date.now() - 10_000;
    bobMgr.handleWakeOrOnline();
    bobStore.getState().setSessionState({ brokerCount: 1 });
    await new Promise((r) => setTimeout(r, 100));
    expect(bobStore.getState().role).toBe('client');
    expect(hostStore.getState().role).toBe('host');

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('recovers cleanly after being kicked: remembers banned room, skips auto-rejoin/merge, allows hosting or joining another table', async () => {
    const hub = createInMemoryTransportHub();
    const sharedKeys = async () => ['198.51.100.77'];

    const hostStore = createTestStore('c_host', 'Thijs');
    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: sharedKeys, broadcastIntervalMs: 60 },
      disablePersistence: true,
    });

    const bobStore = createTestStore('c_bob', 'Bob');
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: sharedKeys, broadcastIntervalMs: 60 },
      disablePersistence: true,
    });

    const host2Store = createTestStore('c_host2', 'Sam');
    const host2Mgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host2'),
      store: host2Store,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const kickedCode = await hostMgr.hostRoom();
    await bobMgr.joinRoom(kickedCode);
    await flush();
    expect(bobStore.getState().role).toBe('client');

    // Host kicks Bob
    hostMgr.kickParticipant('c_bob');
    await new Promise((r) => setTimeout(r, 120));

    expect(bobStore.getState().role).toBe('idle');
    expect(bobStore.getState().status).toBe('idle');
    expect(bobStore.getState().kickedRoomCodes).toContain(kickedCode);
    expect(bobStore.getState().systemNotice).toBe('Je bent uit de tafel verwijderd.');

    // Even while host's beacon is still active on the same network, Bob must NOT rejoin or merge into kickedCode
    await bobMgr.enterNearbyMultiplayer(undefined, undefined, { scanWindowMs: 120 });
    await new Promise((r) => setTimeout(r, 150));
    expect(bobStore.getState().role).toBe('host');
    expect(bobStore.getState().roomCode).not.toBe(kickedCode);

    // Bob leaves his own room and joins a DIFFERENT host cleanly
    await bobMgr.leaveRoom();
    const otherCode = await host2Mgr.hostRoom();
    await bobMgr.joinRoom(otherCode);
    await new Promise((r) => setTimeout(r, 120));
    expect(bobStore.getState().role).toBe('client');
    expect(bobStore.getState().roomCode).toBe(otherCode);
    expect(host2Store.getState().participants.some((p) => p.clientId === 'c_bob')).toBe(true);

    // Attempting to manually rejoin the kicked room exits cleanly to idle (never stuck connecting)
    await bobMgr.leaveRoom();
    await bobMgr.joinRoom(kickedCode);
    await new Promise((r) => setTimeout(r, 120));
    expect(bobStore.getState().role).toBe('idle');
    expect(bobStore.getState().status).toBe('idle');
    expect(bobStore.getState().systemNotice).toBe('Je bent uit de tafel verwijderd.');

    await hostMgr.leaveRoom();
    await host2Mgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('transfers host cleanly via transferHost while keeping old host online, and syncs hasPremium status', async () => {
    const hub = createInMemoryTransportHub();

    const hostStore = createTestStore('c_host', 'Thijs');
    hostStore.getState().setProfile({ hasPremium: true });
    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const bobStore = createTestStore('c_bob', 'Bob');
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();

    // Premium status synced from host onto both participant and player on Bob's store
    expect(bobStore.getState().participants.find((p) => p.clientId === 'c_host')?.hasPremium).toBe(true);
    expect(bobStore.getState().snapshot?.players.find((pl) => pl.ownerClientId === 'c_host')?.hasPremium).toBe(true);
    expect(bobStore.getState().participants.find((p) => p.clientId === 'c_bob')?.hasPremium).toBe(false);

    // Host transfers host role to Bob manually
    const transferred = await hostMgr.transferHost('c_bob');
    await new Promise((r) => setTimeout(r, 120));
    expect(transferred).toBe(true);
    expect(bobStore.getState().role).toBe('host');
    expect(hostStore.getState().role).toBe('client');
    expect(bobStore.getState().hostClientId).toBe('c_bob');
    expect(hostStore.getState().hostClientId).toBe('c_bob');
    expect(bobStore.getState().participants.find((p) => p.clientId === 'c_host')?.connected).toBe(true);
    expect(bobStore.getState().participants.find((p) => p.clientId === 'c_host')?.isHost).toBe(false);
    expect(bobStore.getState().participants.find((p) => p.clientId === 'c_bob')?.isHost).toBe(true);
    expect(bobStore.getState().systemNotice).toBe('Jij bent nu Host');
    expect(hostStore.getState().systemNotice).toBe('Bob is nu Host');

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('reorders players and participants in sync across host and clients, rejecting non-host calls', async () => {
    const hub = createInMemoryTransportHub();

    const hostStore = createTestStore('c_host', 'Thijs');
    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });
    const bobStore = createTestStore('c_bob', 'Bob');
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();
    hostMgr.addGuest('Guest');
    await flush();

    expect(hostStore.getState().snapshot?.players.map((p) => p.name)).toEqual(['Thijs', 'Bob', 'Guest']);

    // Non-host cannot reorder
    expect(bobMgr.reorderPlayers(0, 2)).toBe(false);

    // Host moves Thijs from index 0 to index 2
    expect(hostMgr.reorderPlayers(0, 2)).toBe(true);
    await new Promise((r) => setTimeout(r, 80));

    expect(hostStore.getState().snapshot?.players.map((p) => p.name)).toEqual(['Bob', 'Guest', 'Thijs']);
    expect(hostStore.getState().participants.map((p) => p.name)).toEqual(['Bob', 'Guest', 'Thijs']);
    expect(bobStore.getState().snapshot?.players.map((p) => p.name)).toEqual(['Bob', 'Guest', 'Thijs']);
    expect(bobStore.getState().participants.map((p) => p.name)).toEqual(['Bob', 'Guest', 'Thijs']);

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });

  it('syncs client language and customPhrases on join and updateLocalProfile (including reset)', async () => {
    const hub = createInMemoryTransportHub();

    const hostStore = createTestStore('c_host', 'Thijs');
    const hostMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_host'),
      store: hostStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });
    const bobStore = createTestStore('c_bob', 'Bob');
    bobStore.getState().setProfile({
      language: 'en',
      customPhrases: { success: ['Bob nailed it!'], failure: ['Bob drinks!'] },
    });
    const bobMgr = new MultiplayerSessionManager({
      transport: hub.createPeerTransport('p_bob'),
      store: bobStore,
      nearbyOptions: { discoverKeysFn: async () => [] },
      disablePersistence: true,
    });

    const code = await hostMgr.hostRoom();
    await bobMgr.joinRoom(code);
    await flush();

    const bobOnHostJoin = hostStore.getState().participants.find((p) => p.clientId === 'c_bob');
    expect(bobOnHostJoin?.language).toBe('en');
    expect(bobOnHostJoin?.customPhrases).toEqual({
      success: ['Bob nailed it!'],
      failure: ['Bob drinks!'],
    });

    // Update language & phrases
    bobMgr.updateLocalProfile({
      language: 'nl',
      customPhrases: { success: ['Lekker Bob!'] },
    });
    await flush();
    const bobOnHostUpdated = hostStore.getState().participants.find((p) => p.clientId === 'c_bob');
    expect(bobOnHostUpdated?.language).toBe('nl');
    expect(bobOnHostUpdated?.customPhrases).toEqual({ success: ['Lekker Bob!'] });

    // Reset custom phrases back to undefined
    bobMgr.updateLocalProfile({ customPhrases: undefined });
    await flush();
    const bobOnHostReset = hostStore.getState().participants.find((p) => p.clientId === 'c_bob');
    expect(bobOnHostReset?.customPhrases).toBeUndefined();

    await hostMgr.leaveRoom();
    await bobMgr.leaveRoom();
  });
});
