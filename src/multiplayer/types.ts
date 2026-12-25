import { Card, CardStyle, GamePhase, Player, RoundStep } from '../../types';

export const MAX_MULTIPLAYER_PLAYERS = 12;
export const MULTIPLAYER_APP_ID = 'com.bussen.app.mp.v1';
export const PUBLIC_APP_BASE_URL = 'https://thijsvndmeer.github.io/bussenapp/';
export const BUSSEN_CUSTOM_SCHEME = 'bussen';
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const HOST_HEARTBEAT_INTERVAL_MS = 3500;
export const HOST_TIMEOUT_MS = 25000;
export const PEER_OFFLINE_TIMEOUT_MS = 35000;
export const BEACON_BROADCAST_INTERVAL_MS = 2000;
export const BEACON_STALE_MS = 10000;
export const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
export const MAX_AVATAR_IMAGE_BYTES = 16 * 1024;

export type MultiplayerRole = 'idle' | 'host' | 'client';
export type ConnectionStatus = 'idle' | 'scanning' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface SyncedPlayerPhrases {
  success?: string[];
  failure?: string[];
}

export interface PlayerProfile {
  clientId: string;
  name: string;
  avatarColor?: string;
  image?: string;
  hasPremium?: boolean;
  language?: 'nl' | 'en';
  customPhrases?: SyncedPlayerPhrases;
}

export interface RoomParticipant {
  clientId: string;
  playerId: string;
  name: string;
  avatarColor?: string;
  image?: string;
  isHost: boolean;
  isGuest: boolean;
  connected: boolean;
  ready?: boolean;
  hasPremium?: boolean;
  language?: 'nl' | 'en';
  customPhrases?: SyncedPlayerPhrases;
  joinedAt: number;
  lastSeenAt: number;
}

export interface LobbyBeacon {
  roomCode: string;
  roomSecret?: string;
  hostClientId: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  locked: boolean;
  started: boolean;
  createdAt: number;
  updatedAt: number;
  source: 'wifi' | 'geo';
}

/** Idle phone running Bussen on the same Wi-Fi/geo bucket (not hosting/joined yet). */
export interface NearbyPresence {
  clientId: string;
  name: string;
  updatedAt: number;
  source: 'wifi' | 'geo';
}

export interface NearbyStatus {
  wifiIpHash: string | null;
  geoStatus: 'idle' | 'pending' | 'granted' | 'denied' | 'unavailable';
  geoBucketsCount: number;
  isScanning: boolean;
  isAdvertising: boolean;
}

export interface SipAnnouncementEvent {
  id: string;
  sourcePlayerId: string;
  sourceName: string;
  targetPlayerId?: string;
  targetName?: string;
  sips: number;
  reason: 'pyramid' | 'disco';
  createdAt: number;
}

export interface BusTransitionSync {
  id: number;
  victimId: string;
  sharedBus: boolean;
  startedAt: number;
}

export interface SyncedGameSettings {
  pyramidRows: number;
  sharedBus: boolean;
  busLength: number;
  busDecks: number;
  doublePyramidCards: boolean;
  cardStyle?: CardStyle;
}

export interface SyncedFeedback {
  text: string;
  type: 'success' | 'error' | 'neutral' | 'info' | 'warning';
  sips?: number;
  subtitle?: string;
  feedbackId?: string;
}

export interface SyncedPendingMatchEntry {
  playerId: string;
  count: number;
  initialCount: number;
}

export interface SyncedPendingMatches {
  card: Card;
  sips: number;
  matches: SyncedPendingMatchEntry[];
  bannerPosition?: 'top' | 'bottom';
}

export interface SyncedDistributeBanner {
  resolutions: { name: string; sips: number; targetName?: string }[];
  id: number;
  position?: 'top' | 'bottom';
  isFadingOut?: boolean;
}

export interface SyncedGameSnapshot {
  roomCode: string;
  hostClientId: string;
  version: number;
  locked: boolean;
  bannedClientIds: string[];
  participants: RoomParticipant[];
  settings: SyncedGameSettings;
  phase: GamePhase;
  players: Player[];
  deck: Card[];
  immunePlayerId: string | null;
  activePlayerIndex: number;
  roundStep: RoundStep;
  feedback: SyncedFeedback | null;
  lastDrawnCard: Card | null;
  isDiscoActive: boolean;
  showConfetti: boolean;
  pyramid: (Card | null)[][];
  revealedPyramidCardIds: string[];
  doubledPyramidCardIds: string[];
  isPyramidDoubleSetup: boolean;
  pyramidDoubleSetupRow: number;
  isPyramidComplete: boolean;
  pendingMatches: SyncedPendingMatches | null;
  distributeBanner: SyncedDistributeBanner | null;
  busPassengerIds: string[];
  busDriverId: string | null;
  busCards: Card[];
  busDeck: Card[];
  extraDecks: Card[][];
  currentPackCards: Card[];
  currentBusIndex: number;
  busWrongCardIndex: number | null;
  isBusResetting: boolean;
  isBusWon: boolean;
  busSipsTaken: number;
  busAttempts: number;
  busDecksUsed: number;
  oldCardsInLayoutCount: number;
  discardedCardsCount: number;
  isSharedBusSelecting: boolean;
  busTransition: BusTransitionSync | null;
  recentSipEvents: SipAnnouncementEvent[];
  updatedAt: number;
}

export type MultiplayerCommand =
  | { type: 'JOIN_REQUEST'; profile: PlayerProfile; roomSecret?: string }
  | {
      type: 'UPDATE_PROFILE';
      profile: Pick<PlayerProfile, 'name' | 'avatarColor' | 'image' | 'hasPremium' | 'language'> & {
        customPhrases?: SyncedPlayerPhrases | null;
      };
    }
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'LEAVE' }
  | { type: 'START_GAME' }
  | { type: 'ROUND_GUESS'; guess: string }
  | { type: 'ROUND_DISCO' }
  | { type: 'ROUND_NEXT_PLAYER' }
  | { type: 'PYRAMID_DOUBLE_SELECT'; rowIndex: number; cardIndex: number }
  | { type: 'PYRAMID_REVEAL'; rowIndex: number; cardIndex: number }
  | { type: 'PYRAMID_RESOLVE_MATCH'; sourcePlayerId: string; targetPlayerId?: string; cardId?: string }
  | { type: 'PYRAMID_DISMISS_MATCH' }
  | { type: 'PROCEED_TO_BUS' }
  | { type: 'SHARED_BUS_SELECT'; partnerId: string | null }
  | { type: 'BUS_GUESS'; guess: 'HIGHER' | 'LOWER' | 'EQUAL' }
  | { type: 'GO_TO_GAME_OVER' }
  | { type: 'RETURN_TO_LOBBY' };

export interface CommandEnvelope {
  id: string;
  senderClientId: string;
  command: MultiplayerCommand;
  sentAt: number;
}

export interface HeartbeatMessage {
  senderClientId: string;
  hostClientId: string;
  version: number;
  sentAt: number;
}

export interface HostMigrationClaim {
  newHostClientId: string;
  oldHostClientId: string;
  version: number;
  claimedAt: number;
}

export interface ControlMessage {
  type: 'KICKED' | 'ROOM_LOCKED' | 'ROOM_FULL' | 'BAD_SECRET' | 'REQUEST_SNAPSHOT' | 'PING' | 'PONG';
  targetClientId?: string;
  reason?: string;
  sentAt: number;
}

export interface PersistedSessionTicket {
  roomCode: string;
  roomSecret?: string;
  role: 'host' | 'client';
  clientId: string;
  savedAt: number;
}

export const generateRandomChars = (alphabet: string, length: number): string => {
  const result: string[] = [];
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(length);
    crypto.getRandomValues(buf);
    for (let i = 0; i < length; i++) {
      result.push(alphabet[buf[i] % alphabet.length]);
    }
    return result.join('');
  }
  for (let i = 0; i < length; i++) {
    result.push(alphabet[Math.floor(Math.random() * alphabet.length)]);
  }
  return result.join('');
};

export const generateRoomCode = (): string => generateRandomChars(ROOM_CODE_ALPHABET, 4);

export const generateRoomSecret = (): string => generateRandomChars(ROOM_CODE_ALPHABET, 8);

export const generateClientId = (): string =>
  `c_${Date.now().toString(36)}_${generateRandomChars(ROOM_CODE_ALPHABET.toLowerCase(), 8)}`;

export const normalizeRoomCode = (raw: string): string =>
  raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

const isLocalhostHostname = (hostname: string): boolean => {
  const lower = (hostname || '').toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '0.0.0.0';
};

export const buildInviteUrl = (
  roomCode: string,
  roomSecret?: string,
  options?: { isNative?: boolean; currentHref?: string }
): string => {
  const code = normalizeRoomCode(roomCode);
  if (!code) return '';

  let base = PUBLIC_APP_BASE_URL;
  if (!options?.isNative && options?.currentHref) {
    try {
      const parsed = new URL(options.currentHref);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        !isLocalhostHostname(parsed.hostname)
      ) {
        base = `${parsed.origin}${parsed.pathname}`;
      }
    } catch {
      base = PUBLIC_APP_BASE_URL;
    }
  }

  const url = new URL(base);
  url.searchParams.set('join', code);
  if (roomSecret) {
    url.searchParams.set('s', roomSecret);
  }
  return url.toString();
};

export const buildAndroidAppIntentUrl = (roomCode: string, roomSecret?: string): string => {
  const code = normalizeRoomCode(roomCode);
  if (!code) return '';
  const publicUrl = buildInviteUrl(code, roomSecret, { isNative: true });
  const secretQuery = roomSecret ? `&s=${encodeURIComponent(roomSecret)}` : '';
  return `intent://join?join=${code}${secretQuery}#Intent;scheme=${BUSSEN_CUSTOM_SCHEME};package=com.bussen.app;S.browser_fallback_url=${encodeURIComponent(publicUrl)};end`;
};

export const parseJoinPayload = (raw: string): { code: string; secret?: string } | null => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const join = url.searchParams.get('join');
    if (join) {
      const code = normalizeRoomCode(join);
      if (code.length >= 4) {
        const secret = url.searchParams.get('s') || undefined;
        return { code, secret };
      }
    }
    if (url.protocol === `${BUSSEN_CUSTOM_SCHEME}:` || url.protocol === 'com.bussen.app:') {
      const pathSegments = url.pathname.split('/').filter(Boolean);
      const candidate = pathSegments[pathSegments.length - 1] || url.hostname;
      if (candidate && candidate.toLowerCase() !== 'join') {
        const code = normalizeRoomCode(candidate);
        if (code.length >= 4 && code.length <= 6) {
          const secret = url.searchParams.get('s') || undefined;
          return { code, secret };
        }
      }
    }
  } catch {
    // Not a URL; fall through to raw room code parsing
  }
  const code = normalizeRoomCode(trimmed);
  if (code.length >= 4 && code.length <= 6 && trimmed.length <= 12) {
    return { code };
  }
  return null;
};

export const sanitizeAvatarImage = (image?: string): string | undefined => {
  if (!image) return undefined;
  if (image.length > MAX_AVATAR_IMAGE_BYTES) return undefined;
  return image;
};
