/**
 * Zero-dependency pure-TypeScript MQTT 3.1.1 client over native browser WebSocket.
 * Eliminates the 343 KB `mqtt` Node-shim bundle and works instantaneously on Vite HMR,
 * desktop Chrome, mobile HTTP LAN, HTTPS PWAs, Android Capacitor, and iOS Safari.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const encodeRemainingLength = (length: number): number[] => {
  const bytes: number[] = [];
  let x = length;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 128;
    bytes.push(encodedByte);
  } while (x > 0);
  return bytes;
};

export const decodeRemainingLength = (
  buf: Uint8Array,
  offset: number
): { value: number; bytesRead: number } | null => {
  let multiplier = 1;
  let value = 0;
  let bytesRead = 0;
  while (true) {
    if (offset + bytesRead >= buf.length) return null;
    const encodedByte = buf[offset + bytesRead];
    bytesRead++;
    value += (encodedByte & 127) * multiplier;
    if ((encodedByte & 128) === 0) break;
    if (bytesRead >= 4) throw new Error('Malformed MQTT remaining length');
    multiplier *= 128;
  }
  return { value, bytesRead };
};

const encodeUtf8String = (str: string): number[] => {
  const utf8 = textEncoder.encode(str);
  return [(utf8.length >>> 8) & 0xff, utf8.length & 0xff, ...utf8];
};

const buildPacket = (headerByte: number, payload: number[]): Uint8Array => {
  const rem = encodeRemainingLength(payload.length);
  const out = new Uint8Array(1 + rem.length + payload.length);
  out[0] = headerByte;
  out.set(rem, 1);
  out.set(payload, 1 + rem.length);
  return out;
};

export const encodeConnect = (clientId: string, keepAliveSec: number = 45): Uint8Array => {
  const variableHeader = [
    ...encodeUtf8String('MQTT'), // Protocol Name
    0x04, // Protocol Level 4 (MQTT 3.1.1)
    0x02, // Connect Flags: Clean Session
    (keepAliveSec >>> 8) & 0xff,
    keepAliveSec & 0xff,
  ];
  const payload = encodeUtf8String(clientId);
  return buildPacket(0x10, [...variableHeader, ...payload]);
};

export const encodeSubscribe = (packetId: number, topic: string): Uint8Array => {
  const payload = [
    (packetId >>> 8) & 0xff,
    packetId & 0xff,
    ...encodeUtf8String(topic),
    0x00, // QoS 0
  ];
  return buildPacket(0x82, payload);
};

export const encodeUnsubscribe = (packetId: number, topic: string): Uint8Array => {
  const payload = [
    (packetId >>> 8) & 0xff,
    packetId & 0xff,
    ...encodeUtf8String(topic),
  ];
  return buildPacket(0xa2, payload);
};

export const encodePublish = (topic: string, message: string): Uint8Array => {
  const topicBytes = encodeUtf8String(topic);
  const msgBytes = textEncoder.encode(message);
  const payload = new Uint8Array(topicBytes.length + msgBytes.length);
  payload.set(topicBytes, 0);
  payload.set(msgBytes, topicBytes.length);

  const rem = encodeRemainingLength(payload.length);
  const out = new Uint8Array(1 + rem.length + payload.length);
  out[0] = 0x30; // PUBLISH, QoS 0, retain false
  out.set(rem, 1);
  out.set(payload, 1 + rem.length);
  return out;
};

export const encodePingReq = (): Uint8Array => new Uint8Array([0xc0, 0x00]);
export const encodeDisconnect = (): Uint8Array => new Uint8Array([0xe0, 0x00]);

export type ParsedMqttPacket =
  | { type: 'CONNACK'; returnCode: number }
  | { type: 'SUBACK'; packetId: number }
  | { type: 'UNSUBACK'; packetId: number }
  | { type: 'PINGRESP' }
  | { type: 'PUBLISH'; topic: string; message: string; qos: number }
  | { type: 'OTHER'; packetType: number };

export const parseIncomingPackets = (
  input: Uint8Array
): { packets: ParsedMqttPacket[]; remainder: Uint8Array } => {
  const packets: ParsedMqttPacket[] = [];
  let offset = 0;

  while (offset < input.length) {
    const headerByte = input[offset];
    const packetType = (headerByte >>> 4) & 0x0f;
    const decoded = decodeRemainingLength(input, offset + 1);
    if (!decoded) break;

    const frameStart = offset + 1 + decoded.bytesRead;
    const frameEnd = frameStart + decoded.value;
    if (frameEnd > input.length) break;

    const body = input.subarray(frameStart, frameEnd);
    offset = frameEnd;

    if (packetType === 2 && body.length >= 2) {
      packets.push({ type: 'CONNACK', returnCode: body[1] });
    } else if (packetType === 9 && body.length >= 2) {
      packets.push({ type: 'SUBACK', packetId: (body[0] << 8) | body[1] });
    } else if (packetType === 11 && body.length >= 2) {
      packets.push({ type: 'UNSUBACK', packetId: (body[0] << 8) | body[1] });
    } else if (packetType === 13) {
      packets.push({ type: 'PINGRESP' });
    } else if (packetType === 3 && body.length >= 2) {
      const qos = (headerByte >>> 1) & 0x03;
      const topicLen = (body[0] << 8) | body[1];
      let pos = 2 + topicLen;
      if (pos > body.length) continue;
      const topic = textDecoder.decode(body.subarray(2, pos));
      if (qos > 0) {
        pos += 2; // Skip 2-byte Packet Identifier for QoS 1/2
      }
      if (pos > body.length) continue;
      const message = textDecoder.decode(body.subarray(pos));
      packets.push({ type: 'PUBLISH', topic, message, qos });
    } else {
      packets.push({ type: 'OTHER', packetType });
    }
  }

  return { packets, remainder: input.subarray(offset) };
};

export type MqttEventListener = (...args: any[]) => void;

export interface LightweightMqttOptions {
  reconnectPeriod?: number;
  connectTimeout?: number;
  keepAliveSec?: number;
  clientId?: string;
}

const concatBytes = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  if (a.length === 0) return b;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
};

export class LightweightMqttClient {
  public connected = false;
  private url: string;
  private baseReconnectPeriod: number;
  private currentReconnectPeriod: number;
  private connectTimeout: number;
  private keepAliveSec: number;
  private clientId: string;
  private ws: WebSocket | null = null;
  private closedManually = false;
  private packetId = 1;
  private pendingBuf: Uint8Array = new Uint8Array(0);
  private lastActivityAt = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pingInFlightTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Map<string, Set<MqttEventListener>>();
  private subCallbacks = new Map<number, (err?: Error | null) => void>();

  constructor(url: string, options: LightweightMqttOptions = {}) {
    this.url = url;
    this.baseReconnectPeriod = options.reconnectPeriod ?? 2000;
    this.currentReconnectPeriod = this.baseReconnectPeriod;
    this.connectTimeout = options.connectTimeout ?? 5000;
    this.keepAliveSec = options.keepAliveSec ?? 30;
    this.clientId =
      options.clientId ??
      `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 22);

    this.connectSocket();
  }

  private nextPacketId(): number {
    this.packetId = (this.packetId % 65535) + 1;
    return this.packetId;
  }

  private emit(event: string, ...args: any[]) {
    this.listeners.get(event)?.forEach((fn) => fn(...args));
  }

  public on(event: string, listener: MqttEventListener): this {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return this;
  }

  private clearTimers() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.pingInFlightTimer) {
      clearTimeout(this.pingInFlightTimer);
      this.pingInFlightTimer = null;
    }
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.closedManually || this.reconnectTimer) return;
    const delay = this.currentReconnectPeriod;
    this.currentReconnectPeriod = Math.min(15_000, Math.round(delay * 1.6));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closedManually) this.connectSocket();
    }, delay);
  }

  public reconnectNow() {
    if (this.closedManually || this.connected) return;
    this.currentReconnectPeriod = this.baseReconnectPeriod;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connectSocket();
  }

  private connectSocket() {
    if (this.closedManually || typeof WebSocket === 'undefined') return;
    this.clearTimers();
    this.pendingBuf = new Uint8Array(0);

    try {
      const ws = new WebSocket(this.url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      this.connectTimer = setTimeout(() => {
        if (!this.connected && this.ws === ws) {
          try {
            ws.close();
          } catch {
            // ignore
          }
        }
      }, this.connectTimeout);

      ws.addEventListener('open', () => {
        if (this.ws !== ws || this.closedManually) return;
        this.lastActivityAt = Date.now();
        ws.send(encodeConnect(this.clientId, this.keepAliveSec));
      });

      ws.addEventListener('message', (event: MessageEvent) => {
        if (this.ws !== ws) return;
        const processChunk = (chunk: Uint8Array) => {
          if (this.ws !== ws) return;
          this.lastActivityAt = Date.now();
          if (this.pingInFlightTimer) {
            clearTimeout(this.pingInFlightTimer);
            this.pingInFlightTimer = null;
          }
          this.pendingBuf = concatBytes(this.pendingBuf, chunk);
          const { packets, remainder } = parseIncomingPackets(this.pendingBuf);
          this.pendingBuf = remainder;

          for (const pkt of packets) {
            if (pkt.type === 'CONNACK') {
              if (this.connectTimer) {
                clearTimeout(this.connectTimer);
                this.connectTimer = null;
              }
              if (pkt.returnCode === 0) {
                this.connected = true;
                this.currentReconnectPeriod = this.baseReconnectPeriod;
                this.pingTimer = setInterval(() => {
                  if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) {
                    const pingSentAt = Date.now();
                    this.ws.send(encodePingReq());
                    if (this.pingInFlightTimer) clearTimeout(this.pingInFlightTimer);
                    this.pingInFlightTimer = setTimeout(() => {
                      this.pingInFlightTimer = null;
                      if (this.ws === ws && this.connected && this.lastActivityAt < pingSentAt) {
                        try {
                          ws.close();
                        } catch {
                          // ignore
                        }
                      }
                    }, 10_000);
                  }
                }, Math.max(10000, Math.floor((this.keepAliveSec * 1000) / 2)));
                this.emit('connect');
              } else {
                this.emit('error', new Error(`MQTT CONNACK rejected (${pkt.returnCode})`));
                ws.close();
              }
            } else if (pkt.type === 'SUBACK') {
              const cb = this.subCallbacks.get(pkt.packetId);
              if (cb) {
                this.subCallbacks.delete(pkt.packetId);
                cb(null);
              }
            } else if (pkt.type === 'PUBLISH') {
              this.emit('message', pkt.topic, pkt.message);
            }
          }
        };

        if (event.data instanceof ArrayBuffer) {
          processChunk(new Uint8Array(event.data));
        } else if (event.data instanceof Uint8Array) {
          processChunk(event.data);
        } else if (typeof Blob !== 'undefined' && event.data instanceof Blob) {
          void event.data.arrayBuffer().then((ab) => processChunk(new Uint8Array(ab)));
        }
      });

      ws.addEventListener('error', () => {
        if (this.ws !== ws) return;
        this.emit('error', new Error(`WebSocket error on ${this.url}`));
      });

      ws.addEventListener('close', () => {
        if (this.ws !== ws) return;
        const wasConnected = this.connected;
        this.connected = false;
        this.clearTimers();
        this.subCallbacks.forEach((cb) => cb(new Error('Disconnected')));
        this.subCallbacks.clear();
        if (wasConnected) {
          this.emit('close');
        }
        this.scheduleReconnect();
      });
    } catch (err) {
      this.emit('error', err);
      this.scheduleReconnect();
    }
  }

  public subscribe(topic: string, cb?: (err?: Error | null) => void): this {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      cb?.(new Error('Not connected'));
      return this;
    }
    const id = this.nextPacketId();
    if (cb) this.subCallbacks.set(id, cb);
    this.ws.send(encodeSubscribe(id, topic));
    return this;
  }

  public unsubscribe(topic: string): this {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return this;
    }
    this.ws.send(encodeUnsubscribe(this.nextPacketId(), topic));
    return this;
  }

  public publish(topic: string, message: string): this {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return this;
    }
    this.ws.send(encodePublish(topic, message));
    return this;
  }

  public end(): this {
    this.closedManually = true;
    this.connected = false;
    this.clearTimers();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(encodeDisconnect());
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.subCallbacks.clear();
    return this;
  }
}
