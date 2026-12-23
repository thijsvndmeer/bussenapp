const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

/**
 * Extracts the server-reflexive (public NAT) IP address from an ICE candidate SDP string.
 */
export const extractSrflxIpFromCandidate = (candidateStr: string): string | null => {
  if (!candidateStr || !candidateStr.includes('typ srflx')) return null;
  // Format: candidate:<foundation> <component> <protocol> <priority> <ip> <port> typ srflx ...
  const match = candidateStr.match(/candidate:\S+\s+\d+\s+\S+\s+\d+\s+([0-9a-fA-F.:]+)\s+\d+\s+typ\s+srflx/);
  if (!match) return null;
  const ip = match[1].trim();
  if (!ip || ip === '0.0.0.0' || ip.endsWith('.local')) return null;
  return ip;
};

/**
 * Discovers the device's public NAT IP using Google STUN (no permissions prompt).
 * Returns null if WebRTC is unavailable, blocked, or times out.
 */
export const discoverPublicIp = (timeoutMs: number = 2500): Promise<string | null> => {
  if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    let pc: RTCPeerConnection | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = (ip: string | null) => {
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
      resolve(ip);
    };

    timer = setTimeout(() => finish(null), timeoutMs);

    try {
      pc = new RTCPeerConnection({ iceServers: DEFAULT_STUN_SERVERS });
      pc.createDataChannel('bussen-stun');
      pc.onicecandidate = (event) => {
        const candidateStr = event.candidate?.candidate;
        if (!candidateStr) return;
        const ip = extractSrflxIpFromCandidate(candidateStr);
        if (ip) finish(ip);
      };
      pc.createOffer()
        .then((offer) => pc?.setLocalDescription(offer))
        .catch(() => finish(null));
    } catch {
      finish(null);
    }
  });
};
