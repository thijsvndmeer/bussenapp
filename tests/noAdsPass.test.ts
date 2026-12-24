import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  evaluateNoAdsPromoAfterIntrusiveAd,
  getCachedNoAdsOwned,
  getDefaultNoAdsPrice,
  NO_ADS_PRODUCT_ID,
  NO_ADS_PROMO_COOLDOWN_MS,
  NO_ADS_STORAGE_KEY,
  setCachedNoAdsOwned,
} from '../services/billing';

describe('No More Ads Pass (€2.99)', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, String(v)); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => { store.clear(); },
    });
  });

  it('defaults to €2,99 (NL) and €2.99 (EN) with product id no_more_ads_pass', () => {
    expect(NO_ADS_PRODUCT_ID).toBe('no_more_ads_pass');
    expect(getDefaultNoAdsPrice('nl')).toBe('€2,99');
    expect(getDefaultNoAdsPrice('en')).toBe('€2.99');
  });

  it('caches ownership state safely in localStorage', () => {
    expect(getCachedNoAdsOwned()).toBe(false);
    setCachedNoAdsOwned(true);
    expect(localStorage.getItem(NO_ADS_STORAGE_KEY)).toBe('true');
    expect(getCachedNoAdsOwned()).toBe(true);
    setCachedNoAdsOwned(false);
    expect(getCachedNoAdsOwned()).toBe(false);
  });

  it('triggers post-intrusive-ad promo on cadence (1, 3, 5) with 5-minute cooldown and never when owned', () => {
    const t0 = 1_000_000;

    // Never shows when pass is owned
    const ownedRes = evaluateNoAdsPromoAfterIntrusiveAd({ adsSeenCount: 0, lastPromptAt: 0 }, t0, true);
    expect(ownedRes.shouldShow).toBe(false);

    // 1st intrusive ad shows promo
    const first = evaluateNoAdsPromoAfterIntrusiveAd({ adsSeenCount: 0, lastPromptAt: 0 }, t0, false);
    expect(first.shouldShow).toBe(true);
    expect(first.nextState).toEqual({ adsSeenCount: 1, lastPromptAt: t0 });

    // 2nd intrusive ad does not show promo
    const second = evaluateNoAdsPromoAfterIntrusiveAd(first.nextState, t0 + NO_ADS_PROMO_COOLDOWN_MS + 1, false);
    expect(second.shouldShow).toBe(false);
    expect(second.nextState.adsSeenCount).toBe(2);

    // 3rd intrusive ad inside cooldown does NOT show promo
    const thirdTooSoon = evaluateNoAdsPromoAfterIntrusiveAd(second.nextState, t0 + NO_ADS_PROMO_COOLDOWN_MS - 1000, false);
    expect(thirdTooSoon.shouldShow).toBe(false);

    // 3rd intrusive ad after cooldown DOES show promo
    const thirdOk = evaluateNoAdsPromoAfterIntrusiveAd(second.nextState, t0 + NO_ADS_PROMO_COOLDOWN_MS + 1000, false);
    expect(thirdOk.shouldShow).toBe(true);
    expect(thirdOk.nextState.adsSeenCount).toBe(3);
  });

  it('wires native Android Google Play Billing v7 plugin and R8 rules', () => {
    const gradle = fs.readFileSync(path.resolve(__dirname, '../android/app/build.gradle'), 'utf-8');
    const proguard = fs.readFileSync(path.resolve(__dirname, '../android/app/proguard-rules.pro'), 'utf-8');
    const mainActivity = fs.readFileSync(
      path.resolve(__dirname, '../android/app/src/main/java/com/bussen/app/MainActivity.java'),
      'utf-8'
    );
    const pluginJava = fs.readFileSync(
      path.resolve(__dirname, '../android/app/src/main/java/com/bussen/app/PlayBillingPlugin.java'),
      'utf-8'
    );

    expect(gradle).toContain('com.android.billingclient:billing:8.0.0');
    expect(proguard).toContain('com.android.billingclient.**');
    expect(proguard).toContain('com.bussen.app.PlayBillingPlugin');
    expect(mainActivity).toContain('registerPlugin(PlayBillingPlugin.class)');
    expect(pluginJava).toContain('@CapacitorPlugin(name = "PlayBilling")');
    expect(pluginJava).toContain('acknowledgePurchase');
    expect(pluginJava).toContain('enableOneTimeProducts');
    expect(pluginJava).toContain('enableAutoServiceReconnection');
    expect(pluginJava).toContain('getProductDetailsList');
  });

  it('bypasses all ads when owned and promotes NoAdsPromoModal across key touchpoints', () => {
    const appContent = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
    const modalContent = fs.readFileSync(path.resolve(__dirname, '../components/modals/NoAdsPromoModal.tsx'), 'utf-8');

    // Ad bypass
    expect(appContent).toContain('if (hasNoAdsPass) return true;');
    expect(appContent).toContain('if (hasNoAdsPass || isDeviceOffline() || players.some(p => p.isDev)) return false;');

    // Post-intrusive-ad trigger in both game-over and quit flows
    expect(appContent).toContain("const showedAd = await showInterstitialAd('LEADERBOARD')");
    expect(appContent).toContain("const showedAd = await showInterstitialAd('QUIT')");
    expect(appContent).toContain('recordIntrusiveAdAndCheckPromo(hasNoAdsPass)');

    // Promotions: More Settings, Setup header pill, video unlock modal, and Premium paywall
    expect(appContent).toContain('NoAdsPromoModal');
    expect(appContent).toContain('Of ga voor Premium');
    expect(appContent).toContain('Ontgrendel Premium');
    expect(appContent).toContain('t("Premium")');
    expect(modalContent).toContain('Aankoop herstellen');
    expect(modalContent).toContain('Premium Actief!');
    expect(modalContent).toContain('Ontgrendel Premium');

    // Premium themes (Soda / Bus) and card styles (Neon / Classic)
    expect(appContent).toContain('const PREMIUM_THEMES = new Set<UITheme>([UITheme.BEER, UITheme.METRO])');
    expect(appContent).toContain('const PREMIUM_CARD_STYLES = new Set<CardStyle>([CardStyle.NEON, CardStyle.CLASSIC])');
    expect(appContent).toContain('if (isPremiumTheme) {');
    expect(appContent).toContain('if (isPremiumStyle) {');

    // Online Multiplayer button sits below Card Styles in More Settings
    const cardStylesIdx = appContent.indexOf('t("Kaartstijl")');
    const mpSectionIdx = appContent.indexOf('t("Online Multiplayer")');
    expect(cardStylesIdx).toBeGreaterThan(-1);
    expect(mpSectionIdx).toBeGreaterThan(cardStylesIdx);

    // Modern (white) card style is default, migrates non-Premium saved styles, and is freely selectable
    expect(appContent).toContain('cardStyle: CardStyle.MODERN');
    expect(appContent).toContain('!ownsPremium && PREMIUM_CARD_STYLES.has(parsed.cardStyle)');
    expect(appContent).toContain('const isFreeDefaultStyle = style === CardStyle.MODERN');
    expect(appContent).toContain('previewDeckStyle === CardStyle.MODERN || previewDeckStyle === CardStyle.GALAXY || hasNoAdsPass');
  });
});
