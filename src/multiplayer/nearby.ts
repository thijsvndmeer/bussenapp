import { encodeGeohash, getGeohashNeighbors, hashBucketId } from './geohash';
import { discoverNetworkKeys } from './stunIp';
import { RoomHandle, TransportFactory } from './transport';
import {
  BEACON_BROADCAST_INTERVAL_MS,
  BEACON_STALE_MS,
  LobbyBeacon,
  NearbyPresence,
  NearbyStatus,
} from './types';

export type PresenceIdentity = { clientId: string; name: string };

export interface NearbyDiscoveryOptions {
  discoverIpFn?: () => Promise<string | null>;
  discoverKeysFn?: () => Promise<string[]>;
  getPositionFn?: () => Promise<{ lat: number; lng: number } | null>;
  broadcastIntervalMs?: number;
  beaconStaleMs?: number;
}

const defaultGetPosition = (): Promise<{ lat: number; lng: number } | null> => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        resolve(null);
      }
    }, 4500);

    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(null);
        },
        { enableHighAccuracy: false, timeout: 4000, maximumAge: 60000 }
      );
    } catch {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
};

export class NearbyDiscoveryManager {
  private transport: TransportFactory;
  private discoverKeysFn: () => Promise<string[]>;
  private getPositionFn: () => Promise<{ lat: number; lng: number } | null>;
  private broadcastIntervalMs: number;
  private beaconStaleMs: number;

  private activeRooms = new Map<string, RoomHandle>();
  private unsubscribers: (() => void)[] = [];
  private beacons = new Map<string, LobbyBeacon>();
  private broadcastTimer: ReturnType<typeof setInterval> | null = null;
  private pruneTimer: ReturnType<typeof setInterval> | null = null;
  private onBeaconsUpdate: ((beacons: LobbyBeacon[]) => void) | null = null;
  private onStatusUpdate: ((status: NearbyStatus) => void) | null = null;
  private getBeaconFn: (() => LobbyBeacon | null) | null = null;
  private presences = new Map<string, NearbyPresence>();
  private getPresenceFn: (() => PresenceIdentity | null) | null = null;
  private onPresenceUpdate: ((presences: NearbyPresence[]) => void) | null = null;

  private status: NearbyStatus = {
    wifiIpHash: null,
    geoStatus: 'idle',
    geoBucketsCount: 0,
    isScanning: false,
    isAdvertising: false,
  };

  private mode: 'idle' | 'scan' | 'advertise' | 'mesh' | 'presence' = 'idle';
  private generation = 0;

  constructor(transport: TransportFactory, options: NearbyDiscoveryOptions = {}) {
    this.transport = transport;
    if (options.discoverKeysFn) {
      this.discoverKeysFn = options.discoverKeysFn;
    } else if (options.discoverIpFn) {
      const ipFn = options.discoverIpFn;
      this.discoverKeysFn = async () => {
        const ip = await ipFn();
        return ip ? [ip] : [];
      };
    } else {
      this.discoverKeysFn = () => discoverNetworkKeys(2500);
    }
    this.getPositionFn = options.getPositionFn ?? defaultGetPosition;
    this.broadcastIntervalMs = options.broadcastIntervalMs ?? BEACON_BROADCAST_INTERVAL_MS;
    this.beaconStaleMs = options.beaconStaleMs ?? BEACON_STALE_MS;
  }

  public getStatus(): NearbyStatus {
    return { ...this.status };
  }

  public getMode() {
    return this.mode;
  }

  private emitPresences() {
    if (!this.onPresenceUpdate) return;
    const now = Date.now();
    const myId = this.getPresenceFn?.()?.clientId;
    const list: NearbyPresence[] = [];
    for (const [id, p] of this.presences.entries()) {
      if (now - p.updatedAt > this.beaconStaleMs) {
        this.presences.delete(id);
        continue;
      }
      if (myId && id === myId) continue;
      list.push(p);
    }
    list.sort((a, b) => a.clientId.localeCompare(b.clientId));
    this.onPresenceUpdate(list);
  }

  private sendPresence(room: RoomHandle, targetPeerId?: string) {
    const me = this.getPresenceFn?.();
    if (!me) return;
    void room.send('presence', { clientId: me.clientId, name: me.name, t: Date.now() }, targetPeerId);
  }

  /**
   * Background "sniffing" while idle on the setup screen: announces this phone and
   * listens for other idle phones (presence) and already-open lobbies (beacons) so the
   * UI can suggest connecting without the user opening the Multiplayer menu.
   */
  public async startPresence(
    getPresence: () => PresenceIdentity | null,
    onPresenceUpdate: (presences: NearbyPresence[]) => void,
    onBeaconsUpdate: (beacons: LobbyBeacon[]) => void
  ) {
    await this.stop();
    const myGen = ++this.generation;
    this.mode = 'presence';
    this.getPresenceFn = getPresence;
    this.onPresenceUpdate = onPresenceUpdate;
    this.onBeaconsUpdate = onBeaconsUpdate;
    this.beacons.clear();
    this.presences.clear();
    this.emitStatus({ isScanning: true, isAdvertising: false });

    this.pruneTimer = setInterval(() => {
      this.emitBeacons();
      this.emitPresences();
    }, 2500);

    await this.joinWifiBuckets(myGen);
    if (this.generation !== myGen) return;
    if (this.status.geoStatus === 'granted') {
      await this.joinGeoBuckets(myGen, false);
    }
    if (this.generation !== myGen) return;

    this.broadcastTimer = setInterval(() => {
      this.activeRooms.forEach((room) => this.sendPresence(room));
    }, this.broadcastIntervalMs * 2);
  }

  public setStatusListener(listener: ((status: NearbyStatus) => void) | null) {
    this.onStatusUpdate = listener;
  }

  private emitStatus(partial: Partial<NearbyStatus>) {
    this.status = { ...this.status, ...partial };
    this.onStatusUpdate?.(this.getStatus());
  }

  private emitBeacons() {
    if (!this.onBeaconsUpdate) return;
    const now = Date.now();
    const myHostId = this.getBeaconFn?.()?.hostClientId;
    const list: LobbyBeacon[] = [];
    for (const [code, beacon] of this.beacons.entries()) {
      if (now - beacon.updatedAt > this.beaconStaleMs) {
        this.beacons.delete(code);
        continue;
      }
      if (myHostId && beacon.hostClientId === myHostId) {
        continue;
      }
      list.push(beacon);
    }
    list.sort((a, b) => {
      if (b.playerCount !== a.playerCount) return b.playerCount - a.playerCount;
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return b.updatedAt - a.updatedAt;
    });
    this.onBeaconsUpdate(list);
  }

  private async joinBucket(bucketId: string, source: 'wifi' | 'geo', expectedGen: number) {
    if (this.activeRooms.has(bucketId) || this.generation !== expectedGen) return;

    try {
      const room = await this.transport.joinRoom(bucketId);
      if (this.generation !== expectedGen) {
        await room.leave();
        return;
      }
      this.activeRooms.set(bucketId, room);

      if (this.mode === 'scan' || this.mode === 'mesh' || this.mode === 'presence') {
        const unsub = room.onMessage('beacon', (payload) => {
          const data = payload as Partial<LobbyBeacon> | null;
          if (!data || !data.roomCode || !data.hostClientId) return;
          const myBeacon = this.getBeaconFn?.();
          if (myBeacon && data.hostClientId === myBeacon.hostClientId) return;
          const now = Date.now();
          const beacon: LobbyBeacon = {
            roomCode: data.roomCode,
            roomSecret: data.roomSecret,
            hostClientId: data.hostClientId,
            hostName: data.hostName || 'Host',
            playerCount: typeof data.playerCount === 'number' ? data.playerCount : 1,
            maxPlayers: typeof data.maxPlayers === 'number' ? data.maxPlayers : 12,
            locked: Boolean(data.locked),
            started: Boolean(data.started),
            createdAt: typeof data.createdAt === 'number' ? data.createdAt : now,
            updatedAt: now,
            source,
          };
          this.beacons.set(beacon.roomCode, beacon);
          this.emitBeacons();
        });
        this.unsubscribers.push(unsub);
      }

      if (this.mode === 'scan' || this.mode === 'mesh' || this.mode === 'presence') {
        const unsubJoin = room.onPeerJoin((peerId) => {
          void room.send('bping', { t: Date.now() }, peerId);
        });
        this.unsubscribers.push(unsubJoin);
        void room.send('bping', { t: Date.now() });
      }

      if (this.mode === 'presence') {
        const unsubPresence = room.onMessage('presence', (payload, peerId) => {
          const data = payload as { clientId?: string; name?: string } | null;
          if (!data || typeof data.clientId !== 'string') return;
          const myId = this.getPresenceFn?.()?.clientId;
          if (myId && data.clientId === myId) return;
          const isNew = !this.presences.has(data.clientId);
          this.presences.set(data.clientId, {
            clientId: data.clientId,
            name: (data.name || '').slice(0, 12),
            updatedAt: Date.now(),
            source,
          });
          if (isNew) this.sendPresence(room, peerId);
          this.emitPresences();
        });
        const unsubPresenceJoin = room.onPeerJoin((peerId) => this.sendPresence(room, peerId));
        this.unsubscribers.push(unsubPresence, unsubPresenceJoin);
        this.sendPresence(room);
      }

      if (this.mode === 'advertise' || this.mode === 'mesh') {
        const unsubJoin = room.onPeerJoin((peerId) => {
          const beacon = this.getBeaconFn?.();
          if (beacon) {
            void room.send('beacon', { ...beacon, source, updatedAt: Date.now() }, peerId);
          }
        });
        const unsubPing = room.onMessage('bping', (_payload, peerId) => {
          const beacon = this.getBeaconFn?.();
          if (beacon) {
            void room.send('beacon', { ...beacon, source, updatedAt: Date.now() }, peerId);
          }
        });
        this.unsubscribers.push(unsubJoin, unsubPing);
        const beacon = this.getBeaconFn?.();
        if (beacon) {
          void room.send('beacon', { ...beacon, source, updatedAt: Date.now() });
        }
      }
    } catch {
      // Non-fatal: discovery continues via other buckets or room code
    }
  }

  private async joinWifiBuckets(expectedGen: number) {
    const rawKeys = await this.discoverKeysFn();
    if (this.generation !== expectedGen || rawKeys.length === 0) return;
    const uniqueKeys = Array.from(new Set(rawKeys.filter(Boolean)));
    const bucketIds = await Promise.all(uniqueKeys.map((key) => hashBucketId('net', key)));
    if (this.generation !== expectedGen || bucketIds.length === 0) return;
    this.emitStatus({ wifiIpHash: bucketIds[0] });
    await Promise.all(bucketIds.map((id) => this.joinBucket(id, 'wifi', expectedGen)));
  }

  public async startAdvertising(getBeacon: () => LobbyBeacon | null) {
    await this.stop();
    const myGen = ++this.generation;
    this.mode = 'advertise';
    this.getBeaconFn = getBeacon;
    this.emitStatus({ isAdvertising: true, isScanning: false });

    await this.joinWifiBuckets(myGen);
    if (this.generation !== myGen) return;

    if (this.status.geoStatus === 'granted') {
      await this.joinGeoBuckets(myGen, false);
    }

    this.broadcastNow();
    this.broadcastTimer = setInterval(() => this.broadcastNow(), this.broadcastIntervalMs);
  }

  /**
   * Simultaneously advertises this host's lobby AND scans for other open nearby
   * lobbies so two phones that auto-create a room at the same instant merge automatically.
   */
  public async startMesh(
    getBeacon: () => LobbyBeacon | null,
    onBeaconsUpdate: (beacons: LobbyBeacon[]) => void
  ) {
    await this.stop();
    const myGen = ++this.generation;
    this.mode = 'mesh';
    this.getBeaconFn = getBeacon;
    this.onBeaconsUpdate = onBeaconsUpdate;
    this.beacons.clear();
    this.emitStatus({ isAdvertising: true, isScanning: true });

    this.pruneTimer = setInterval(() => this.emitBeacons(), 2500);

    await this.joinWifiBuckets(myGen);
    if (this.generation !== myGen) return;

    if (this.status.geoStatus === 'granted') {
      await this.joinGeoBuckets(myGen, true);
    }

    this.broadcastNow();
    this.broadcastTimer = setInterval(() => this.broadcastNow(), this.broadcastIntervalMs);
  }

  /**
   * Upgrades an active scan into mesh mode without tearing down or re-subscribing
   * existing discovery buckets, avoiding any unsubscribe/subscribe race gap.
   */
  public async promoteToMesh(
    getBeacon: () => LobbyBeacon | null,
    onBeaconsUpdate: (beacons: LobbyBeacon[]) => void
  ) {
    if (this.mode === 'scan' && this.activeRooms.size > 0) {
      this.mode = 'mesh';
      this.getBeaconFn = getBeacon;
      this.onBeaconsUpdate = onBeaconsUpdate;
      this.emitStatus({ isAdvertising: true, isScanning: true });

      this.activeRooms.forEach((room, bucketId) => {
        const source: 'wifi' | 'geo' = bucketId.includes('-geo-') ? 'geo' : 'wifi';
        const unsubJoin = room.onPeerJoin((peerId) => {
          const beacon = this.getBeaconFn?.();
          if (beacon) {
            void room.send('beacon', { ...beacon, source, updatedAt: Date.now() }, peerId);
          }
        });
        const unsubPing = room.onMessage('bping', (_payload, peerId) => {
          const beacon = this.getBeaconFn?.();
          if (beacon) {
            void room.send('beacon', { ...beacon, source, updatedAt: Date.now() }, peerId);
          }
        });
        this.unsubscribers.push(unsubJoin, unsubPing);
      });

      this.broadcastNow();
      this.emitBeacons();
      if (this.broadcastTimer) clearInterval(this.broadcastTimer);
      this.broadcastTimer = setInterval(() => this.broadcastNow(), this.broadcastIntervalMs);
      return;
    }

    await this.startMesh(getBeacon, onBeaconsUpdate);
  }

  public broadcastNow() {
    if (this.mode !== 'advertise' && this.mode !== 'mesh') return;
    const beacon = this.getBeaconFn?.();
    if (!beacon) return;
    this.activeRooms.forEach((room, bucketId) => {
      const source: 'wifi' | 'geo' = bucketId.includes('-geo-') ? 'geo' : 'wifi';
      void room.send('beacon', { ...beacon, source, updatedAt: Date.now() });
    });
  }

  public async startScanning(onBeaconsUpdate: (beacons: LobbyBeacon[]) => void) {
    if (this.mode === 'presence' && this.activeRooms.size > 0) {
      this.mode = 'scan';
      this.onBeaconsUpdate = onBeaconsUpdate;
      this.getPresenceFn = null;
      this.onPresenceUpdate = null;
      this.presences.clear();
      if (this.broadcastTimer) {
        clearInterval(this.broadcastTimer);
        this.broadcastTimer = null;
      }
      this.emitStatus({ isScanning: true, isAdvertising: false });
      this.activeRooms.forEach((room) => {
        void room.send('bping', { t: Date.now() });
      });
      this.emitBeacons();
      return;
    }

    await this.stop();
    const myGen = ++this.generation;
    this.mode = 'scan';
    this.onBeaconsUpdate = onBeaconsUpdate;
    this.beacons.clear();
    this.emitStatus({ isScanning: true, isAdvertising: false });

    this.pruneTimer = setInterval(() => this.emitBeacons(), 2500);

    await this.joinWifiBuckets(myGen);
    if (this.generation !== myGen) return;

    if (this.status.geoStatus === 'granted') {
      await this.joinGeoBuckets(myGen, true);
    }
  }

  public async enableGeoDiscovery(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.emitStatus({ geoStatus: 'unavailable' });
      return false;
    }

    const myGen = this.generation;
    this.emitStatus({ geoStatus: 'pending' });
    const pos = await this.getPositionFn();
    if (this.generation !== myGen) return false;

    if (!pos) {
      this.emitStatus({ geoStatus: 'denied' });
      return false;
    }

    this.emitStatus({ geoStatus: 'granted' });
    if (this.mode === 'advertise') {
      await this.joinGeoBuckets(myGen, false);
    } else if (this.mode === 'scan' || this.mode === 'mesh') {
      await this.joinGeoBuckets(myGen, true);
    }
    return true;
  }

  private async joinGeoBuckets(expectedGen: number, includeNeighbors: boolean) {
    const pos = await this.getPositionFn();
    if (!pos || this.generation !== expectedGen) return;
    const center = encodeGeohash(pos.lat, pos.lng, 7);
    const cells = includeNeighbors ? getGeohashNeighbors(center) : [center];
    const bucketIds = await Promise.all(cells.map((cell) => hashBucketId('geo', cell)));
    if (this.generation !== expectedGen) return;

    this.emitStatus({ geoBucketsCount: bucketIds.length });
    await Promise.all(bucketIds.map((id) => this.joinBucket(id, 'geo', expectedGen)));
  }

  public async stop() {
    this.generation++;
    this.mode = 'idle';
    if (this.broadcastTimer) {
      clearInterval(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    this.unsubscribers.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
    this.unsubscribers = [];
    const roomsToLeave = Array.from(this.activeRooms.values());
    this.activeRooms.clear();
    this.beacons.clear();
    this.presences.clear();
    this.getBeaconFn = null;
    this.onBeaconsUpdate = null;
    this.getPresenceFn = null;
    this.onPresenceUpdate = null;
    await Promise.all(roomsToLeave.map((r) => r.leave()));
    this.emitStatus({ isScanning: false, isAdvertising: false });
  }
}
