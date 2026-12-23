const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const IPV4_REGEX = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const CACHE_TTL_MS = 60_000;

let cachedKeys: string[] | null = null;
let cachedAt = 0;

export const clearNetworkKeyCache = () => {
  cachedKeys = null;
  cachedAt = 0;
};

/**
 * Normalizes a discovered public IP so devices on the same Wi-Fi/router share one key:
 * - IPv4 (public NAT) is returned verbatim.
 * - IPv6 (global, unique per device on dual-stack ISPs) is truncated to its shared `/64` prefix.
 * - Loopback, link-local, unspecified, and mDNS `.local` addresses return null.
 */
export const normalizeNetworkKey = (rawIp: string): string | null => {
  const ip = (rawIp || '').trim().toLowerCase();
  if (!ip || ip === '0.0.0.0' || ip === '::' || ip === '::1' || ip.endsWith('.local')) {
    return null;
  }

  if (IPV4_REGEX.test(ip)) {
    if (ip.startsWith('127.') || ip.startsWith('169.254.')) return null;
    return ip;
  }

  if (ip.includes(':')) {
    if (ip.startsWith('fe80:')) return null;
    const expanded = ip.split('::');
    let groups: string[];
    if (expanded.length === 2) {
      const left = expanded[0] ? expanded[0].split(':') : [];
      const right = expanded[1] ? expanded[1].split(':') : [];
      const fill = Math.max(0, 8 - left.length - right.length);
      groups = [...left, ...Array(fill).fill('0'), ...right];
    } else {
      groups = ip.split(':');
    }
    if (groups.length < 4) return null;
    return `${groups.slice(0, 4).map((g) => (g || '0').padStart(4, '0')).join(':')}::/64`;
  }

  return null;
};

/**
 * Extracts and normalizes the server-reflexive (public NAT) IP address from an ICE candidate SDP string.
 */
export const extractSrflxIpFromCandidate = (candidateStr: string): string | null => {
  if (!candidateStr || !candidateStr.includes('typ srflx')) return null;
  // Format: candidate:<foundation> <component> <protocol> <priority> <ip> <port> typ srflx ...
  const match = candidateStr.match(/candidate:\S+\s+\d+\s+\S+\s+\d+\s+([0-9a-fA-F.:]+)\s+\d+\s+typ\s+srflx/);
  if (!match) return null;
  return normalizeNetworkKey(match[1]);
};

const fetchPublicIpv4 = async (timeoutMs: number): Promise<string | null> => {
  if (typeof fetch === 'undefined') return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch('https://api4.ipify.org?format=json', {
      signal: controller?.signal,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ip?: string };
    const normalized = data?.ip ? normalizeNetworkKey(data.ip) : null;
    return normalized && IPV4_REGEX.test(normalized) ? normalized : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const discoverStunKeys = (timeoutMs: number): Promise<string[]> => {
  if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
    return Promise.resolve([]);
  }

  return new Promise((resolve) => {
    let settled = false;
    const keys = new Set<string>();
    let pc: RTCPeerConnection | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (pc) {
        try {
          pc.onicecandidate = null;
          pc.close();
        } catch {
          // ignore close errors
        }
        pc = null;
      }
      const list = Array.from(keys);
      list.sort((a, b) => (IPV4_REGEX.test(a) ? 0 : 1) - (IPV4_REGEX.test(b) ? 0 : 1));
      resolve(list);
    };

    timer = setTimeout(finish, timeoutMs);

    try {
      pc = new RTCPeerConnection({ iceServers: DEFAULT_STUN_SERVERS });
      pc.createDataChannel('bussen-stun');
      pc.onicecandidate = (event) => {
        if (!event.candidate) {
          finish();
          return;
        }
        const ip = extractSrflxIpFromCandidate(event.candidate.candidate);
        if (!ip) return;
        keys.add(ip);
        if (IPV4_REGEX.test(ip)) {
          finish();
        }
      };
      pc.createOffer()
        .then((offer) => pc?.setLocalDescription(offer))
        .catch(() => finish());
    } catch {
      finish();
    }
  });
};

/**
 * Discovers all shared public NAT keys (preferring IPv4 first, plus IPv6 `/64`).
 * Returning multiple keys handles iOS iCloud Private Relay / dual-stack Wi-Fi where
 * HTTPS (`api4.ipify.org`) and UDP STUN can expose different egress addresses.
 */
export const discoverNetworkKeys = async (timeoutMs: number = 2500): Promise<string[]> => {
  if (cachedKeys && cachedKeys.length > 0 && Date.now() - cachedAt < CACHE_TTL_MS) {
    return [...cachedKeys];
  }

  const stunPromise = discoverStunKeys(timeoutMs);
  const ipifyIp = await fetchPublicIpv4(timeoutMs);

  let stunKeys: string[] = [];
  if (ipifyIp) {
    // Once IPv4 returns fast via HTTPS, give STUN a short grace window for dual-stack / relay keys
    const graceMs = Math.min(600, timeoutMs);
    stunKeys = await Promise.race([
      stunPromise,
      new Promise<string[]>((resolve) => setTimeout(() => resolve([]), graceMs)),
    ]);
  } else {
    stunKeys = await stunPromise;
  }

  const merged = new Set<string>();
  if (ipifyIp) merged.add(ipifyIp);
  for (const key of stunKeys) merged.add(key);

  const list = Array.from(merged);
  list.sort((a, b) => (IPV4_REGEX.test(a) ? 0 : 1) - (IPV4_REGEX.test(b) ? 0 : 1));
  if (list.length > 0) {
    cachedKeys = list;
    cachedAt = Date.now();
  }
  return list;
};

/**
 * Discovers the device's primary shared public NAT key (backwards-compatible helper).
 */
export const discoverPublicIp = async (timeoutMs: number = 2500): Promise<string | null> => {
  const keys = await discoverNetworkKeys(timeoutMs);
  return keys[0] ?? null;
};
