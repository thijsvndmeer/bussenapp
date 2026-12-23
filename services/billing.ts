import { Capacitor, registerPlugin } from '@capacitor/core';

export const NO_ADS_PRODUCT_ID =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_NO_ADS_PRODUCT_ID ||
  'no_more_ads_pass';

export const NO_ADS_STORAGE_KEY = 'bus-app-no-ads-pass-v1';
export const NO_ADS_PROMPT_STATE_KEY = 'bus-app-no-ads-prompt-v1';
export const NO_ADS_PROMO_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes minimum between pop-ups

export interface PlayBillingProductResult {
  available: boolean;
  productId: string;
  formattedPrice?: string;
  title?: string;
  description?: string;
}

export interface PlayBillingEntitlementResult {
  owned: boolean;
  verified?: boolean;
  acknowledged?: boolean;
}

export type NoAdsPurchaseStatus =
  | 'purchased'
  | 'already_owned'
  | 'cancelled'
  | 'pending'
  | 'unavailable'
  | 'busy'
  | 'error';

export interface NoAdsPurchaseResult {
  purchased: boolean;
  status: NoAdsPurchaseStatus;
  message?: string;
}

export interface NoAdsRestoreResult {
  owned: boolean;
  status: 'restored' | 'not_found' | 'unavailable' | 'error';
}

interface PlayBillingPluginInterface {
  queryProduct(options: { productId: string }): Promise<PlayBillingProductResult>;
  queryEntitlement(options: { productId: string }): Promise<PlayBillingEntitlementResult>;
  purchaseProduct(options: { productId: string }): Promise<NoAdsPurchaseResult>;
}

const PlayBilling = registerPlugin<PlayBillingPluginInterface>('PlayBilling');

export const getDefaultNoAdsPrice = (lang: string): string =>
  lang === 'en' ? '€2.99' : '€2,99';

export const getCachedNoAdsOwned = (): boolean => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(NO_ADS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

export const setCachedNoAdsOwned = (owned: boolean): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    if (owned) {
      localStorage.setItem(NO_ADS_STORAGE_KEY, 'true');
    } else {
      localStorage.removeItem(NO_ADS_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
};

export const fetchNoAdsProductPrice = async (lang: string): Promise<string> => {
  const fallback = getDefaultNoAdsPrice(lang);
  if (!Capacitor.isNativePlatform()) return fallback;
  try {
    const info = await PlayBilling.queryProduct({ productId: NO_ADS_PRODUCT_ID });
    if (info?.available && info.formattedPrice) {
      return info.formattedPrice;
    }
  } catch {
    // Fall back to default €2,99 / €2.99 display
  }
  return fallback;
};

export const syncNoAdsEntitlement = async (): Promise<boolean> => {
  const cached = getCachedNoAdsOwned();
  if (!Capacitor.isNativePlatform()) return cached;
  try {
    const res = await PlayBilling.queryEntitlement({ productId: NO_ADS_PRODUCT_ID });
    if (res?.verified) {
      setCachedNoAdsOwned(Boolean(res.owned));
      return Boolean(res.owned);
    }
    if (res?.owned) {
      setCachedNoAdsOwned(true);
      return true;
    }
  } catch {
    // Offline or Play Store unreachable: keep cached entitlement so paying users stay ad-free
  }
  return cached;
};

export const purchaseNoAdsPass = async (options?: {
  allowDevSimulation?: boolean;
}): Promise<NoAdsPurchaseResult> => {
  if (!Capacitor.isNativePlatform()) {
    if (options?.allowDevSimulation) {
      setCachedNoAdsOwned(true);
      return { purchased: true, status: 'purchased' };
    }
    return { purchased: false, status: 'unavailable' };
  }

  try {
    const result = await PlayBilling.purchaseProduct({ productId: NO_ADS_PRODUCT_ID });
    if (result?.purchased) {
      setCachedNoAdsOwned(true);
      return { purchased: true, status: result.status || 'purchased' };
    }
    return {
      purchased: false,
      status: result?.status || 'error',
      message: result?.message,
    };
  } catch (err) {
    return {
      purchased: false,
      status: 'error',
      message: err instanceof Error ? err.message : undefined,
    };
  }
};

export const restoreNoAdsPurchase = async (): Promise<NoAdsRestoreResult> => {
  if (!Capacitor.isNativePlatform()) {
    const cached = getCachedNoAdsOwned();
    return { owned: cached, status: cached ? 'restored' : 'unavailable' };
  }

  try {
    const res = await PlayBilling.queryEntitlement({ productId: NO_ADS_PRODUCT_ID });
    if (res?.owned) {
      setCachedNoAdsOwned(true);
      return { owned: true, status: 'restored' };
    }
    if (res?.verified) {
      setCachedNoAdsOwned(false);
      return { owned: false, status: 'not_found' };
    }
    return { owned: getCachedNoAdsOwned(), status: 'error' };
  } catch {
    return { owned: getCachedNoAdsOwned(), status: 'error' };
  }
};

export interface NoAdsPromoState {
  adsSeenCount: number;
  lastPromptAt: number;
}

export const evaluateNoAdsPromoAfterIntrusiveAd = (
  state: NoAdsPromoState,
  nowMs: number,
  hasNoAdsPass: boolean
): { shouldShow: boolean; nextState: NoAdsPromoState } => {
  if (hasNoAdsPass) {
    return { shouldShow: false, nextState: state };
  }

  const nextCount = Math.max(0, state.adsSeenCount) + 1;
  const cooldownElapsed =
    state.lastPromptAt <= 0 || nowMs - state.lastPromptAt >= NO_ADS_PROMO_COOLDOWN_MS;
  // Show after the 1st intrusive ad, then every 2nd intrusive ad (1, 3, 5, ...) once cooldown passed
  const isCadenceHit = nextCount === 1 || (nextCount >= 3 && (nextCount - 1) % 2 === 0);
  const shouldShow = isCadenceHit && cooldownElapsed;

  return {
    shouldShow,
    nextState: {
      adsSeenCount: nextCount,
      lastPromptAt: shouldShow ? nowMs : state.lastPromptAt,
    },
  };
};

export const recordIntrusiveAdAndCheckPromo = (
  hasNoAdsPass: boolean,
  nowMs: number = Date.now()
): boolean => {
  if (hasNoAdsPass) return false;
  let current: NoAdsPromoState = { adsSeenCount: 0, lastPromptAt: 0 };
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(NO_ADS_PROMPT_STATE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NoAdsPromoState>;
      current = {
        adsSeenCount: typeof parsed.adsSeenCount === 'number' ? parsed.adsSeenCount : 0,
        lastPromptAt: typeof parsed.lastPromptAt === 'number' ? parsed.lastPromptAt : 0,
      };
    }
  } catch {
    // Fallback to clean state
  }

  const { shouldShow, nextState } = evaluateNoAdsPromoAfterIntrusiveAd(current, nowMs, hasNoAdsPass);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(NO_ADS_PROMPT_STATE_KEY, JSON.stringify(nextState));
    }
  } catch {
    // Ignore storage errors
  }
  return shouldShow;
};
