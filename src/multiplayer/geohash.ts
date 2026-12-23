const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

const NEIGHBOR_BORDERS: Record<'right' | 'left' | 'top' | 'bottom', Record<'even' | 'odd', string>> = {
  right: { even: 'bcfguvyz', odd: 'prxz' },
  left: { even: '0145hjnp', odd: '028b' },
  top: { even: 'prxz', odd: 'bcfguvyz' },
  bottom: { even: '028b', odd: '0145hjnp' },
};

const NEIGHBOR_TABLES: Record<'right' | 'left' | 'top' | 'bottom', Record<'even' | 'odd', string>> = {
  right: {
    even: 'p0r21436x8zb9dcf5h7kjnmqesgutwvy',
    odd: 'bc01fg45238967deuvhjyznpkmstqrwx',
  },
  left: {
    even: '14365h7k9dcfesgujnmqp0r2twvyx8zb',
    odd: '238967debc01fg45kmstqrwxuvhjyznp',
  },
  top: {
    even: 'bc01fg45238967deuvhjyznpkmstqrwx',
    odd: 'p0r21436x8zb9dcf5h7kjnmqesgutwvy',
  },
  bottom: {
    even: '238967debc01fg45kmstqrwxuvhjyznp',
    odd: '14365h7k9dcfesgujnmqp0r2twvyx8zb',
  },
};

export const encodeGeohash = (lat: number, lng: number, precision: number = 7): string => {
  let latMin = -90;
  let latMax = 90;
  let lngMin = -180;
  let lngMax = 180;
  let isEven = true;
  let bit = 0;
  let ch = 0;
  let geohash = '';

  const clampedLat = Math.max(-90, Math.min(90, lat));
  const clampedLng = Math.max(-180, Math.min(180, lng));

  while (geohash.length < precision) {
    if (isEven) {
      const mid = (lngMin + lngMax) / 2;
      if (clampedLng >= mid) {
        ch |= 1 << (4 - bit);
        lngMin = mid;
      } else {
        lngMax = mid;
      }
    } else {
      const mid = (latMin + latMax) / 2;
      if (clampedLat >= mid) {
        ch |= 1 << (4 - bit);
        latMin = mid;
      } else {
        latMax = mid;
      }
    }

    isEven = !isEven;
    if (bit < 4) {
      bit++;
    } else {
      geohash += BASE32[ch];
      bit = 0;
      ch = 0;
    }
  }

  return geohash;
};

const adjacent = (hash: string, direction: 'right' | 'left' | 'top' | 'bottom'): string => {
  const lower = hash.toLowerCase();
  if (!lower) return '';
  const lastChar = lower[lower.length - 1];
  let parent = lower.slice(0, -1);
  const parity: 'even' | 'odd' = lower.length % 2 === 0 ? 'even' : 'odd';

  if (NEIGHBOR_BORDERS[direction][parity].indexOf(lastChar) !== -1 && parent.length > 0) {
    parent = adjacent(parent, direction);
  }

  const idx = NEIGHBOR_TABLES[direction][parity].indexOf(lastChar);
  if (idx === -1) return lower;
  return parent + BASE32[idx];
};

export const getGeohashNeighbors = (hash: string): string[] => {
  if (!hash) return [];
  const center = hash.toLowerCase();
  const n = adjacent(center, 'top');
  const s = adjacent(center, 'bottom');
  const e = adjacent(center, 'right');
  const w = adjacent(center, 'left');
  const ne = adjacent(n, 'right');
  const nw = adjacent(n, 'left');
  const se = adjacent(s, 'right');
  const sw = adjacent(s, 'left');

  return Array.from(new Set([center, n, s, e, w, ne, nw, se, sw].filter(Boolean)));
};

const fnvFallbackHex = (input: string): string => {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
};

export const hashBucketId = async (prefix: string, rawKey: string): Promise<string> => {
  const payload = `${prefix}:${rawKey}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const encoded = new TextEncoder().encode(payload);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      const bytes = Array.from(new Uint8Array(digest));
      const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
      return `bussen-v1-${prefix}-${hex}`;
    }
  } catch {
    // Fall through to deterministic non-crypto hash
  }
  return `bussen-v1-${prefix}-${fnvFallbackHex(payload)}`;
};
