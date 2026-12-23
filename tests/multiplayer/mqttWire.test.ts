import { describe, it, expect } from 'vitest';
import {
  decodeRemainingLength,
  encodeConnect,
  encodePublish,
  encodeRemainingLength,
  encodeSubscribe,
  parseIncomingPackets,
} from '../../src/multiplayer/mqttWire';

describe('mqttWire pure-WebSocket MQTT 3.1.1 codec', () => {
  it('round-trips single-byte and multi-byte remaining lengths', () => {
    for (const len of [0, 1, 127, 128, 321, 16383, 16384, 65535]) {
      const encoded = new Uint8Array(encodeRemainingLength(len));
      const decoded = decodeRemainingLength(encoded, 0);
      expect(decoded).toEqual({ value: len, bytesRead: encoded.length });
    }
  });

  it('encodes valid CONNECT and SUBSCRIBE frames', () => {
    const conn = encodeConnect('bussen_test_1');
    expect(conn[0]).toBe(0x10); // CONNECT
    expect(conn[1]).toBe(conn.length - 2);

    const sub = encodeSubscribe(7, 'bussen/v1/room/+');
    expect(sub[0]).toBe(0x82); // SUBSCRIBE QoS 1 header
    expect(sub[2]).toBe(0x00);
    expect(sub[3]).toBe(0x07);
  });

  it('round-trips large multi-byte PUBLISH payloads and handles concatenated/fragmented chunks', () => {
    const largePayload = JSON.stringify({
      type: 'state',
      cards: Array.from({ length: 120 }, (_, i) => ({ id: `c_${i}`, rank: (i % 13) + 2 })),
    });
    expect(largePayload.length).toBeGreaterThan(2000);

    const connack = new Uint8Array([0x20, 0x02, 0x00, 0x00]);
    const pub1 = encodePublish('bussen/v1/K7MP/state', largePayload);
    const pingresp = new Uint8Array([0xd0, 0x00]);

    const combined = new Uint8Array(connack.length + pub1.length + pingresp.length);
    combined.set(connack, 0);
    combined.set(pub1, connack.length);
    combined.set(pingresp, connack.length + pub1.length);

    // Split right in the middle of the PUBLISH frame to simulate TCP/WS fragmentation
    const splitAt = connack.length + 100;
    const part1 = parseIncomingPackets(combined.subarray(0, splitAt));
    expect(part1.packets).toEqual([{ type: 'CONNACK', returnCode: 0 }]);
    expect(part1.remainder.length).toBe(100);

    const rest = new Uint8Array(part1.remainder.length + (combined.length - splitAt));
    rest.set(part1.remainder, 0);
    rest.set(combined.subarray(splitAt), part1.remainder.length);
    const part2 = parseIncomingPackets(rest);
    expect(part2.remainder.length).toBe(0);
    expect(part2.packets).toEqual([
      { type: 'PUBLISH', topic: 'bussen/v1/K7MP/state', message: largePayload, qos: 0 },
      { type: 'PINGRESP' },
    ]);
  });

  it('skips 2-byte packetId on incoming QoS 1 PUBLISH frames', () => {
    const topic = 'bussen/v1/t';
    const msg = 'hi';
    const body = new Uint8Array([
      0x00, topic.length, ...new TextEncoder().encode(topic),
      0x00, 0x2a, // packetId = 42
      ...new TextEncoder().encode(msg),
    ]);
    const frame = new Uint8Array(2 + body.length);
    frame[0] = 0x32; // PUBLISH QoS 1
    frame[1] = body.length;
    frame.set(body, 2);

    const parsed = parseIncomingPackets(frame);
    expect(parsed.packets).toEqual([
      { type: 'PUBLISH', topic, message: msg, qos: 1 },
    ]);
  });
});
