import { encodeGeohash, getGeohashNeighbors, hashBucketId } from './geohash';
import { discoverPublicIp } from './stunIp';
import { RoomHandle, TransportFactory } from './transport';
import {
  BEACON_BROADCAST_INTERVAL_MS,
  BEACON_STALE_MS,
  LobbyBeacon,
  NearbyStatus,
} from './types';

export interface NearbyDiscoveryOptions {
  discoverIpFn?: () => Promise<string | null>;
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
  private discoverIpFn: () => Promise<string | null>;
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

  private status: NearbyStatus = {
    wifiIpHash: null,
    geoStatus: 'idle',
    geoBucketsCount: 0,
    isScanning: false,
    isAdvertising: false,
  };

  private mode: 'idle' | 'scan' | 'advertise' = 'idle';
  private generation = 0;

  constructor(transport: TransportFactory, options: NearbyDiscoveryOptions = {}) {
    this.transport = transport;
    this.discoverIpFn = options.discoverIpFn ?? (() => discoverPublicIp(2500));
    this.getPositionFn = options.getPositionFn ?? defaultGetPosition;
    this.broadcastIntervalMs = options.broadcastIntervalMs ?? BEACON_BROADCAST_INTERVAL_MS;
    this.beaconStaleMs = options.beaconStaleMs ?? BEACON_STALE_MS;
  }

  public getStatus(): NearbyStatus {
    return { ...this.status };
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
    const list: LobbyBeacon[] = [];
    for (const [code, beacon] of this.beacons.entries()) {
      if (now - beacon.updatedAt > this.beaconStaleMs) {
        this.beacons.delete(code);
        continue;
      }
      list.push(beacon);
    }
    list.sort((a, b) => b.updatedAt - a.updatedAt);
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

      if (this.mode === 'scan') {
        const unsub = room.onMessage('beacon', (payload) => {
          const data = payload as Partial<LobbyBeacon> | null;
          if (!data || !data.roomCode || !data.hostClientId) return;
          const beacon: LobbyBeacon = {
            roomCode: data.roomCode,
            roomSecret: data.roomSecret,
            hostClientId: data.hostClientId,
            hostName: data.hostName || 'Host',
            playerCount: typeof data.playerCount === 'number' ? data.playerCount : 1,
            maxPlayers: typeof data.maxPlayers === 'number' ? data.maxPlayers : 12,
            locked: Boolean(data.locked),
            started: Boolean(data.started),
            updatedAt: Date.now(),
            source,
          };
          this.beacons.set(beacon.roomCode, beacon);
          this.emitBeacons();
        });
        const unsubJoin = room.onPeerJoin((peerId) => {
          void room.send('bping', { t: Date.now() }, peerId);
        });
        this.unsubscribers.push(unsub, unsubJoin);
        void room.send('bping', { t: Date.now() });
      } else if (this.mode === 'advertise') {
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

  public async startAdvertising(getBeacon: () => LobbyBeacon | null) {
    await this.stop();
    const myGen = ++this.generation;
    this.mode = 'advertise';
    this.getBeaconFn = getBeacon;
    this.emitStatus({ isAdvertising: true, isScanning: false });

    const ip = await this.discoverIpFn();
    if (this.generation !== myGen) return;
    if (ip) {
      const bucketId = await hashBucketId('net', ip);
      if (this.generation !== myGen) return;
      this.emitStatus({ wifiIpHash: bucketId });
      await this.joinBucket(bucketId, 'wifi', myGen);
    }

    if (this.status.geoStatus === 'granted') {
      await this.joinGeoBuckets(myGen, false);
    }

    this.broadcastNow();
    this.broadcastTimer = setInterval(() => this.broadcastNow(), this.broadcastIntervalMs);
  }

  public broadcastNow() {
    if (this.mode !== 'advertise') return;
    const beacon = this.getBeaconFn?.();
    if (!beacon) return;
    this.activeRooms.forEach((room, bucketId) => {
      const source: 'wifi' | 'geo' = bucketId.includes('-geo-') ? 'geo' : 'wifi';
      void room.send('beacon', { ...beacon, source, updatedAt: Date.now() });
    });
  }

  public async startScanning(onBeaconsUpdate: (beacons: LobbyBeacon[]) => void) {
    await this.stop();
    const myGen = ++this.generation;
    this.mode = 'scan';
    this.onBeaconsUpdate = onBeaconsUpdate;
    this.beacons.clear();
    this.emitStatus({ isScanning: true, isAdvertising: false });

    this.pruneTimer = setInterval(() => this.emitBeacons(), 2500);

    const ip = await this.discoverIpFn();
    if (this.generation !== myGen) return;
    if (ip) {
      const bucketId = await hashBucketId('net', ip);
      if (this.generation !== myGen) return;
      this.emitStatus({ wifiIpHash: bucketId });
      await this.joinBucket(bucketId, 'wifi', myGen);
    }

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
    } else if (this.mode === 'scan') {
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
    this.getBeaconFn = null;
    this.onBeaconsUpdate = null;
    await Promise.all(roomsToLeave.map((r) => r.leave()));
    this.emitStatus({ isScanning: false, isAdvertising: false });
  }
}
