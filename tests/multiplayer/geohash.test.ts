import { describe, it, expect } from 'vitest';
import { encodeGeohash, getGeohashNeighbors, hashBucketId } from '../../src/multiplayer/geohash';
import { extractSrflxIpFromCandidate } from '../../src/multiplayer/stunIp';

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

  it('hashes bucket IDs deterministically without leaking raw IP/coords', async () => {
    const a = await hashBucketId('net', '203.0.113.42');
    const b = await hashBucketId('net', '203.0.113.42');
    const c = await hashBucketId('net', '203.0.113.99');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a.startsWith('bussen-v1-net-')).toBe(true);
    expect(a).not.toContain('203.0.113');
  });

  it('extracts public srflx IPv4 and ignores host/mDNS candidates', () => {
    expect(
      extractSrflxIpFromCandidate(
        'candidate:842163049 1 udp 1677729535 198.51.100.24 54321 typ srflx raddr 192.168.1.12 rport 54321 generation 0'
      )
    ).toBe('198.51.100.24');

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
