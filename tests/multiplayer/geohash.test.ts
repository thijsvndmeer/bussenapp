import { describe, it, expect } from 'vitest';
import { encodeGeohash, getGeohashNeighbors, hashBucketId, sha256Hex } from '../../src/multiplayer/geohash';
import { extractSrflxIpFromCandidate, normalizeNetworkKey } from '../../src/multiplayer/stunIp';

describe('geohash & nearby discovery helpers', () => {
  it('encodes Amsterdam coordinates deterministically at precision 7', () => {
    const h1 = encodeGeohash(52.3676, 4.9041, 7);
    const h2 = encodeGeohash(52.36761, 4.90411, 7);
    expect(h1).toHaveLength(7);
    expect(h1).toBe(h2);
  });

  it('returns center plus 8 unique neighbor geohash cells', () => {
    const center = encodeGeohash(52.3676, 4.9041, 7);
    const neighbors = getGeohashNeighbors(center);
    expect(neighbors).toContain(center);
    expect(neighbors.length).toBe(9);
    expect(new Set(neighbors).size).toBe(9);
  });

  it('hashes bucket IDs deterministically using pure-JS SHA-256 without crypto.subtle', async () => {
    const origCrypto = globalThis.crypto;
    try {
      Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
      const aNoSubtle = await hashBucketId('net', '203.0.113.42');
      Object.defineProperty(globalThis, 'crypto', { value: origCrypto, configurable: true, writable: true });
      const aWithCrypto = await hashBucketId('net', '203.0.113.42');
      const c = await hashBucketId('net', '203.0.113.99');

      // Standard NIST SHA-256 test vector check
      expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
      expect(aNoSubtle).toBe(aWithCrypto);
      expect(aNoSubtle).not.toBe(c);
      expect(aNoSubtle.startsWith('bussen-v1-net-')).toBe(true);
      expect(aNoSubtle).not.toContain('203.0.113');
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: origCrypto, configurable: true, writable: true });
    }
  });

  it('extracts IPv4, normalizes IPv6 to shared /64 prefix, and ignores host/mDNS/link-local', () => {
    expect(
      extractSrflxIpFromCandidate(
        'candidate:842163049 1 udp 1677729535 198.51.100.24 54321 typ srflx raddr 192.168.1.12 rport 54321 generation 0'
      )
    ).toBe('198.51.100.24');

    expect(normalizeNetworkKey('2001:db8:abcd:0012:1111:2222:3333:4444')).toBe('2001:0db8:abcd:0012::/64');
    expect(normalizeNetworkKey('2001:db8:abcd:12::9999')).toBe('2001:0db8:abcd:0012::/64');
    expect(normalizeNetworkKey('fe80::1')).toBeNull();
    expect(normalizeNetworkKey('127.0.0.1')).toBeNull();

    expect(
      extractSrflxIpFromCandidate(
        'candidate:1234 1 udp 2122260223 192.168.1.12 54321 typ host generation 0'
      )
    ).toBeNull();

    expect(
      extractSrflxIpFromCandidate(
        'candidate:1234 1 udp 1677729535 abc.local 54321 typ srflx raddr 0.0.0.0 rport 0'
      )
    ).toBeNull();
  });
});
