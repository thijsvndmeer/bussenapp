import { create } from 'zustand';
import {
  ConnectionStatus,
  LobbyBeacon,
  MultiplayerRole,
  NearbyStatus,
  NearbyPresence,
  PersistedSessionTicket,
  PlayerProfile,
  RoomParticipant,
  SESSION_TTL_MS,
  SipAnnouncementEvent,
  SyncedGameSnapshot,
  generateClientId,
} from './types';

export const MP_PROFILE_STORAGE_KEY = 'bus-mp-profile-v1';
export const MP_SESSION_STORAGE_KEY = 'bus-mp-session-v2';

const loadProfile = (): PlayerProfile => {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(MP_PROFILE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
        if (parsed.clientId && typeof parsed.name === 'string') {
          return {
            clientId: parsed.clientId,
            name: parsed.name,
            avatarColor: parsed.avatarColor,
            image: parsed.image,
            hasPremium: Boolean(parsed.hasPremium),
            language: parsed.language === 'en' || parsed.language === 'nl' ? parsed.language : undefined,
            customPhrases: parsed.customPhrases,
          };
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return {
    clientId: generateClientId(),
    name: '',
  };
};

export const saveProfileToStorage = (profile: PlayerProfile) => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(MP_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
};

export const saveSessionTicket = (ticket: PersistedSessionTicket) => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(MP_SESSION_STORAGE_KEY, JSON.stringify(ticket));
  } catch {
    // ignore storage errors
  }
};

export const loadSessionTicket = (): PersistedSessionTicket | null => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(MP_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedSessionTicket;
    if (!parsed.roomCode || !parsed.clientId || !parsed.savedAt) return null;
    if (Date.now() - parsed.savedAt > SESSION_TTL_MS) {
      localStorage.removeItem(MP_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

export const clearSessionTicket = () => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(MP_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
};

export interface MultiplayerStoreState {
  role: MultiplayerRole;
  status: ConnectionStatus;
  brokerCount: number;
  roomCode: string | null;
  roomSecret: string | null;
  hostClientId: string | null;
  locked: boolean;
  profile: PlayerProfile;
  localPlayerId: string | null;
  participants: RoomParticipant[];
  nearbyLobbies: LobbyBeacon[];
  nearbyDevices: NearbyPresence[];
  nearbyStatus: NearbyStatus;
  kickedRoomCodes: string[];
  hostTakeoverActive: boolean;
  activeSipAlert: SipAnnouncementEvent | null;
  sipToast: SipAnnouncementEvent | null;
  systemNotice: string | null;
  error: string | null;
  snapshot: SyncedGameSnapshot | null;

  setProfile: (update: Partial<PlayerProfile>) => void;
  setSessionState: (partial: Partial<MultiplayerStoreState>) => void;
  resetSession: () => void;
}

const initialNearbyStatus: NearbyStatus = {
  wifiIpHash: null,
  geoStatus: 'idle',
  geoBucketsCount: 0,
  isScanning: false,
  isAdvertising: false,
};

export const useMultiplayerStore = create<MultiplayerStoreState>((set) => ({
  role: 'idle',
  status: 'idle',
  brokerCount: 0,
  roomCode: null,
  roomSecret: null,
  hostClientId: null,
  locked: false,
  profile: loadProfile(),
  localPlayerId: null,
  participants: [],
  nearbyLobbies: [],
  nearbyDevices: [],
  nearbyStatus: initialNearbyStatus,
  kickedRoomCodes: [],
  hostTakeoverActive: false,
  activeSipAlert: null,
  sipToast: null,
  systemNotice: null,
  error: null,
  snapshot: null,

  setProfile: (update) =>
    set((state) => {
      const next: PlayerProfile = {
        ...state.profile,
        ...update,
        clientId: update.clientId || state.profile.clientId || generateClientId(),
      };
      saveProfileToStorage(next);
      return { profile: next };
    }),

  setSessionState: (partial) => set(partial),

  resetSession: () =>
    set({
      role: 'idle',
      status: 'idle',
      roomCode: null,
      roomSecret: null,
      hostClientId: null,
      locked: false,
      localPlayerId: null,
      participants: [],
      nearbyLobbies: [],
      nearbyDevices: [],
      nearbyStatus: initialNearbyStatus,
      hostTakeoverActive: false,
      activeSipAlert: null,
      sipToast: null,
      systemNotice: null,
      error: null,
      snapshot: null,
    }),
}));
