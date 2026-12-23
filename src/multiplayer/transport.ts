import { MULTIPLAYER_APP_ID } from './types';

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
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

type TrysteroAction = {
  send: (data: unknown, options?: { target?: string | string[] | null }) => Promise<void>;
  onMessage: (handler: (data: unknown, context: { peerId: string }) => unknown) => () => void;
};

type TrysteroRoom = {
  ready?: Promise<void>;
  makeAction: (namespace: string) => TrysteroAction;
  onPeerJoin: (handler: (context: { peerId: string }) => unknown) => () => void;
  onPeerLeave: (handler: (context: { peerId: string }) => unknown) => () => void;
  getPeers: () => Record<string, unknown>;
  leave: () => Promise<void>;
};

const wrapTrysteroRoom = (roomId: string, room: TrysteroRoom): RoomHandle => {
  const actions = new Map<string, TrysteroAction>();

  const getAction = (channel: string): TrysteroAction => {
    const safeName = channel.slice(0, 12);
    let action = actions.get(safeName);
    if (!action) {
      action = room.makeAction(safeName);
      actions.set(safeName, action);
    }
    return action;
  };

  return {
    roomId,
    send: async (channel, payload, targetPeerId) => {
      try {
        const action = getAction(channel);
        await action.send(payload, targetPeerId ? { target: targetPeerId } : undefined);
      } catch {
        // Ignore transient peer send errors (handled by heartbeat / reconnect)
      }
    },
    onMessage: (channel, handler) => {
      const action = getAction(channel);
      return action.onMessage((data, ctx) => {
        handler(data, ctx.peerId);
      });
    },
    onPeerJoin: (handler) => room.onPeerJoin((ctx) => handler(ctx.peerId)),
    onPeerLeave: (handler) => room.onPeerLeave((ctx) => handler(ctx.peerId)),
    getPeerIds: () => {
      try {
        return Object.keys(room.getPeers() || {});
      } catch {
        return [];
      }
    },
    leave: async () => {
      try {
        await room.leave();
      } catch {
        // ignore leave error
      }
    },
  };
};

/**
 * Serverless WebRTC transport backed by `trystero` (Nostr relays by default,
 * automatic fallback to MQTT brokers if Nostr fails to initialize).
 * Dynamically imported so single-player cold start pays zero bundle cost.
 */
export const createTrysteroTransport = (appId: string = MULTIPLAYER_APP_ID): TransportFactory => {
  let providerName = 'nostr';

  return {
    getProviderName: () => providerName,
    joinRoom: async (roomId: string, options?: { password?: string }) => {
      const config: Record<string, unknown> = {
        appId,
        rtcConfig: { iceServers: DEFAULT_ICE_SERVERS },
      };
      if (options?.password) {
        config.password = options.password;
      }

      try {
        const nostrMod = await import('trystero');
        const room = nostrMod.joinRoom(config as any, roomId) as unknown as TrysteroRoom;
        providerName = 'nostr';
        if (room.ready) {
          await Promise.race([
            room.ready.catch(() => undefined),
            new Promise<void>((resolve) => setTimeout(resolve, 2500)),
          ]);
        }
        return wrapTrysteroRoom(roomId, room);
      } catch {
        const mqttMod = await import('@trystero-p2p/mqtt');
        const room = mqttMod.joinRoom(config as any, roomId) as unknown as TrysteroRoom;
        providerName = 'mqtt';
        if (room.ready) {
          await Promise.race([
            room.ready.catch(() => undefined),
            new Promise<void>((resolve) => setTimeout(resolve, 2500)),
          ]);
        }
        return wrapTrysteroRoom(roomId, room);
      }
    },
  };
};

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
