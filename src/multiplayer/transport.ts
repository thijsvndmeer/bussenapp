import { LightweightMqttClient } from './mqttWire';

export interface RoomHandle {
  roomId: string;
  send: (channel: string, payload: unknown, targetPeerId?: string) => Promise<void>;
  onMessage: (channel: string, handler: (payload: unknown, peerId: string) => void) => () => void;
  onPeerJoin: (handler: (peerId: string) => void) => () => void;
  onPeerLeave: (handler: (peerId: string) => void) => () => void;
  getPeerIds: () => string[];
  leave: () => Promise<void>;
}

export interface TransportFactory {
  joinRoom: (roomId: string, options?: { password?: string }) => Promise<RoomHandle>;
  getProviderName: () => string;
  getConnectedCount?: () => number;
  onConnectionChange?: (listener: (count: number) => void) => () => void;
  reconnectIfNeeded?: () => void;
}

const DEFAULT_MQTT_BROKERS = [
  'wss://mqtt-dashboard.com:8884/mqtt', // ~18ms RTT primary
  'wss://broker.emqx.io:8084/mqtt',     // reliable backup
];

const TOPIC_PREFIX = 'bussen/v1';
const PRESENCE_INTERVAL_MS = 8000;
const PRESENCE_STALE_MS = 45000;
const DEDUP_RING_SIZE = 600;

interface MqttEnvelope {
  mid: string;
  from: string;
  to?: string;
  p: unknown;
}

interface ActiveRoomEntry {
  roomId: string;
  topicBase: string;
  wildcard: string;
  dispatch: (channel: string, env: MqttEnvelope) => void;
  announcePresence: () => void;
}

type MqttClientLike = LightweightMqttClient;

const randomPeerToken = (): string =>
  `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

/**
 * Zero-backend cross-platform MQTT-over-WSS transport.
 * Works identically on desktop Chrome, mobile HTTP LAN (`http://192.168.x.x:3000`),
 * HTTPS PWAs, Android Capacitor, and iOS Safari — no `crypto.subtle` or WebRTC ICE required.
 * Connects redundantly to HiveMQ + EMQX public WSS brokers with client-side message dedup.
 */
export const createMqttTransport = (brokers: string[] = DEFAULT_MQTT_BROKERS): TransportFactory => {
  const selfPeerId = randomPeerToken();
  const clients: MqttClientLike[] = [];
  const rooms = new Map<string, ActiveRoomEntry>();
  const connectionListeners = new Set<(count: number) => void>();
  let initPromise: Promise<void> | null = null;

  const getConnectedCount = () => clients.filter((c) => c.connected).length;

  const notifyConnectionChange = () => {
    const count = getConnectedCount();
    connectionListeners.forEach((fn) => fn(count));
  };

  const ensureBrokerPool = async (): Promise<void> => {
    if (clients.length > 0) {
      if (clients.some((c) => c.connected)) return;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 4000);
        const check = setInterval(() => {
          if (clients.some((c) => c.connected)) {
            clearTimeout(timer);
            clearInterval(check);
            resolve();
          }
        }, 100);
      });
      return;
    }

    if (initPromise) return initPromise;

    initPromise = (async () => {
      await new Promise<void>((resolveFirst) => {
        let resolved = false;
        const done = () => {
          if (!resolved) {
            resolved = true;
            clearTimeout(timeout);
            resolveFirst();
          }
        };
        const timeout = setTimeout(done, 5000);

        for (const url of brokers) {
          try {
            const client = new LightweightMqttClient(url, {
              reconnectPeriod: 2000,
              connectTimeout: 4000,
            });

            client.on('connect', () => {
              notifyConnectionChange();
              rooms.forEach((entry) => {
                client.subscribe(entry.wildcard, (err) => {
                  if (!err) entry.announcePresence();
                });
              });
              done();
            });

            client.on('close', () => {
              notifyConnectionChange();
            });

            client.on('error', () => {
              // Silent per-broker error; backup broker keeps room online
            });

            client.on('message', (topic: string, buffer: Uint8Array | string) => {
              if (!topic.startsWith(`${TOPIC_PREFIX}/`)) return;
              const lastSlash = topic.lastIndexOf('/');
              if (lastSlash === -1) return;
              const topicBase = topic.slice(0, lastSlash);
              const channel = topic.slice(lastSlash + 1);
              const roomId = topicBase.slice(TOPIC_PREFIX.length + 1);
              const entry = rooms.get(roomId);
              if (!entry) return;

              try {
                const text = typeof buffer === 'string' ? buffer : buffer.toString();
                const env = JSON.parse(text) as MqttEnvelope;
                if (!env || typeof env.mid !== 'string' || typeof env.from !== 'string') return;
                entry.dispatch(channel, env);
              } catch {
                // ignore malformed frames
              }
            });

            clients.push(client);
          } catch {
            // Skip invalid broker URL
          }
        }
      });
    })();

    try {
      await initPromise;
    } finally {
      initPromise = null;
    }
  };

  const publishRaw = (topic: string, env: MqttEnvelope) => {
    const encoded = JSON.stringify(env);
    for (const client of clients) {
      if (client.connected) {
        try {
          client.publish(topic, encoded);
        } catch {
          // ignore transient send error
        }
      }
    }
  };

  const makeMid = () => `${selfPeerId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  return {
    getProviderName: () => (getConnectedCount() > 0 ? 'mqtt' : 'mqtt-connecting'),
    getConnectedCount,
    onConnectionChange: (listener) => {
      connectionListeners.add(listener);
      return () => {
        connectionListeners.delete(listener);
      };
    },
    reconnectIfNeeded: () => {
      for (const client of clients) {
        if (!client.connected) {
          client.reconnectNow();
        }
      }
    },
    joinRoom: async (roomId: string) => {
      await ensureBrokerPool();

      const topicBase = `${TOPIC_PREFIX}/${roomId}`;
      const wildcard = `${topicBase}/+`;
      const messageHandlers = new Map<string, Set<(payload: unknown, peerId: string) => void>>();
      const joinHandlers = new Set<(peerId: string) => void>();
      const leaveHandlers = new Set<(peerId: string) => void>();
      const knownPeers = new Map<string, number>();
      const seenMids = new Set<string>();
      const midQueue: string[] = [];
      let active = true;

      const recordMid = (mid: string): boolean => {
        if (seenMids.has(mid)) return false;
        seenMids.add(mid);
        midQueue.push(mid);
        if (midQueue.length > DEDUP_RING_SIZE) {
          const old = midQueue.shift();
          if (old) seenMids.delete(old);
        }
        return true;
      };

      const markPeerSeen = (peerId: string) => {
        const isNew = !knownPeers.has(peerId);
        knownPeers.set(peerId, Date.now());
        if (isNew) {
          joinHandlers.forEach((fn) => fn(peerId));
          // Reply with our own presence so newcomer discovers us immediately
          announcePresence(peerId);
        }
      };

      const removePeer = (peerId: string) => {
        if (!knownPeers.delete(peerId)) return;
        leaveHandlers.forEach((fn) => fn(peerId));
      };

      const announcePresence = (targetPeerId?: string) => {
        if (!active) return;
        publishRaw(`${topicBase}/pjoin`, {
          mid: makeMid(),
          from: selfPeerId,
          to: targetPeerId,
          p: { t: Date.now() },
        });
      };

      const dispatch = (channel: string, env: MqttEnvelope) => {
        if (!active) return;
        if (env.from === selfPeerId) return;
        if (env.to && env.to !== selfPeerId) return;
        if (!recordMid(env.mid)) return;

        if (channel === 'pleave') {
          removePeer(env.from);
          return;
        }

        markPeerSeen(env.from);
        if (channel === 'pjoin') return;

        const handlers = messageHandlers.get(channel);
        if (handlers) {
          handlers.forEach((fn) => fn(env.p, env.from));
        }
      };

      const entry: ActiveRoomEntry = {
        roomId,
        topicBase,
        wildcard,
        dispatch,
        announcePresence: () => announcePresence(),
      };
      rooms.set(roomId, entry);

      // Subscribe on every currently connected broker (reconnects are handled in 'connect')
      await Promise.all(
        clients.map(
          (client) =>
            new Promise<void>((resolve) => {
              if (!client.connected) {
                resolve();
                return;
              }
              let done = false;
              const finish = () => {
                if (!done) {
                  done = true;
                  resolve();
                }
              };
              const timer = setTimeout(finish, 1500);
              client.subscribe(wildcard, () => {
                clearTimeout(timer);
                finish();
              });
            })
        )
      );

      setTimeout(() => announcePresence(), 25);

      const presenceTimer = setInterval(() => {
        if (!active) return;
        announcePresence();
        const now = Date.now();
        knownPeers.forEach((lastSeen, peerId) => {
          if (now - lastSeen > PRESENCE_STALE_MS) {
            removePeer(peerId);
          }
        });
      }, PRESENCE_INTERVAL_MS);

      return {
        roomId,
        send: async (channel, payload, targetPeerId) => {
          if (!active) return;
          publishRaw(`${topicBase}/${channel}`, {
            mid: makeMid(),
            from: selfPeerId,
            to: targetPeerId,
            p: payload,
          });
        },
        onMessage: (channel, handler) => {
          let set = messageHandlers.get(channel);
          if (!set) {
            set = new Set();
            messageHandlers.set(channel, set);
          }
          set.add(handler);
          return () => {
            set?.delete(handler);
          };
        },
        onPeerJoin: (handler) => {
          joinHandlers.add(handler);
          if (knownPeers.size > 0) {
            const existing = Array.from(knownPeers.keys());
            queueMicrotask(() => {
              if (!active || !joinHandlers.has(handler)) return;
              existing.forEach((pid) => handler(pid));
            });
          }
          return () => {
            joinHandlers.delete(handler);
          };
        },
        onPeerLeave: (handler) => {
          leaveHandlers.add(handler);
          return () => {
            leaveHandlers.delete(handler);
          };
        },
        getPeerIds: () => Array.from(knownPeers.keys()),
        leave: async () => {
          if (!active) return;
          active = false;
          clearInterval(presenceTimer);
          publishRaw(`${topicBase}/pleave`, {
            mid: makeMid(),
            from: selfPeerId,
            p: { t: Date.now() },
          });
          rooms.delete(roomId);
          for (const client of clients) {
            if (client.connected) {
              try {
                client.unsubscribe(wildcard);
              } catch {
                // ignore
              }
            }
          }
          messageHandlers.clear();
          joinHandlers.clear();
          leaveHandlers.clear();
          knownPeers.clear();
        },
      };
    },
  };
};

export const createDefaultTransport = createMqttTransport;

// --- In-Memory Hub for Deterministic Multi-Peer Vitest Integration Tests ---

interface HubPeer {
  peerId: string;
  roomId: string;
  messageHandlers: Map<string, Set<(payload: unknown, peerId: string) => void>>;
  joinHandlers: Set<(peerId: string) => void>;
  leaveHandlers: Set<(peerId: string) => void>;
  active: boolean;
}

export interface InMemoryTransportHub {
  createPeerTransport: (peerId: string) => TransportFactory;
  disconnectPeer: (peerId: string) => void;
  getRoomPeerIds: (roomId: string) => string[];
}

const clonePayload = <T>(val: T): T => {
  if (val === undefined || val === null) return val;
  return JSON.parse(JSON.stringify(val));
};

export const createInMemoryTransportHub = (): InMemoryTransportHub => {
  const rooms = new Map<string, Map<string, HubPeer>>();

  const ensureRoom = (roomId: string) => {
    let room = rooms.get(roomId);
    if (!room) {
      room = new Map();
      rooms.set(roomId, room);
    }
    return room;
  };

  const removePeerFromRoom = (roomId: string, peerId: string) => {
    const room = rooms.get(roomId);
    if (!room) return;
    const peer = room.get(peerId);
    if (!peer || !peer.active) return;
    peer.active = false;
    room.delete(peerId);
    room.forEach((other) => {
      if (other.active) {
        other.leaveHandlers.forEach((fn) => fn(peerId));
      }
    });
  };

  return {
    createPeerTransport: (peerId: string): TransportFactory => ({
      getProviderName: () => 'memory',
      getConnectedCount: () => 1,
      joinRoom: async (roomId: string) => {
        const room = ensureRoom(roomId);
        const existing = room.get(peerId);
        if (existing) {
          removePeerFromRoom(roomId, peerId);
        }

        const peer: HubPeer = {
          peerId,
          roomId,
          messageHandlers: new Map(),
          joinHandlers: new Set(),
          leaveHandlers: new Set(),
          active: true,
        };

        const currentPeers = Array.from(room.values()).filter((p) => p.active);
        room.set(peerId, peer);

        // Notify existing peers & new peer after caller attaches listeners
        setTimeout(() => {
          if (!peer.active) return;
          currentPeers.forEach((other) => {
            if (!other.active) return;
            other.joinHandlers.forEach((fn) => fn(peerId));
            peer.joinHandlers.forEach((fn) => fn(other.peerId));
          });
        }, 0);

        return {
          roomId,
          send: async (channel, payload, targetPeerId) => {
            if (!peer.active) return;
            const cloned = clonePayload(payload);
            const activeRoom = rooms.get(roomId);
            if (!activeRoom) return;

            const targets = targetPeerId
              ? [activeRoom.get(targetPeerId)].filter((p): p is HubPeer => Boolean(p && p.active))
              : Array.from(activeRoom.values()).filter((p) => p.active && p.peerId !== peerId);

            targets.forEach((target) => {
              const handlers = target.messageHandlers.get(channel);
              if (handlers) {
                handlers.forEach((fn) => fn(clonePayload(cloned), peerId));
              }
            });
          },
          onMessage: (channel, handler) => {
            let set = peer.messageHandlers.get(channel);
            if (!set) {
              set = new Set();
              peer.messageHandlers.set(channel, set);
            }
            set.add(handler);
            return () => {
              set?.delete(handler);
            };
          },
          onPeerJoin: (handler) => {
            peer.joinHandlers.add(handler);
            return () => {
              peer.joinHandlers.delete(handler);
            };
          },
          onPeerLeave: (handler) => {
            peer.leaveHandlers.add(handler);
            return () => {
              peer.leaveHandlers.delete(handler);
            };
          },
          getPeerIds: () => {
            const activeRoom = rooms.get(roomId);
            if (!activeRoom) return [];
            return Array.from(activeRoom.values())
              .filter((p) => p.active && p.peerId !== peerId)
              .map((p) => p.peerId);
          },
          leave: async () => {
            removePeerFromRoom(roomId, peerId);
          },
        };
      },
    }),
    disconnectPeer: (peerId: string) => {
      rooms.forEach((_, roomId) => {
        removePeerFromRoom(roomId, peerId);
      });
    },
    getRoomPeerIds: (roomId: string) => {
      const room = rooms.get(roomId);
      if (!room) return [];
      return Array.from(room.values()).filter((p) => p.active).map((p) => p.peerId);
    },
  };
};
