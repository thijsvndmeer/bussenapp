import React from 'react';
import { Check, Crown, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import { SlideMenuModal } from './SlideMenuModal';
import { UITheme } from '../../types';

interface NoAdsPromoModalProps {
  isOpen: boolean;
  onClose: () => void;
  price: string;
  hasNoAdsPass: boolean;
  isPurchasing: boolean;
  isRestoring: boolean;
  statusMessage: string | null;
  context: 'after_ad' | 'manual';
  onPurchase: () => Promise<void> | void;
  onRestore: () => Promise<void> | void;
  t: (key: string) => string;
  theme?: UITheme;
}

export const NoAdsPromoModal: React.FC<NoAdsPromoModalProps> = React.memo(({
  isOpen,
  onClose,
  price,
  hasNoAdsPass,
  isPurchasing,
  isRestoring,
  statusMessage,
  context,
  onPurchase,
  onRestore,
  t,
  theme = UITheme.CLASSIC,
}) => {
  if (!isOpen) return null;

  const isMetro = theme === UITheme.METRO;
  const isAfterAd = context === 'after_ad';

  return (
    <SlideMenuModal
      isOpen={isOpen}
      onClose={onClose}
      zIndex="z-[220]"
      className={`w-full max-w-xs m-4 relative overflow-hidden no-calm-override ${
        isMetro
          ? 'rounded-none border-2 border-amber-400 bg-[#12100b] shadow-[6px_6px_0_rgba(0,0,0,0.95)]'
          : 'rounded-[2rem] border border-amber-300/35 bg-gradient-to-b from-[#1a1510] via-[#11131d] to-[#0a0c14] shadow-[0_24px_60px_rgba(0,0,0,0.85),0_0_40px_rgba(245,158,11,0.18)]'
      }`}
      backdropClassName="p-4 bg-black/75 backdrop-blur-md"
    >
      {({ close }) => (
        <div className="relative px-6 pt-7 pb-5 flex flex-col items-center text-center">
          {/* Subtle golden top specular sheen & radial glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/70 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 w-44 h-24 rounded-full bg-amber-400/20 blur-2xl"
          />

          <button
            type="button"
            onClick={close}
            aria-label={t('Sluiten')}
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>

          {hasNoAdsPass ? (
            <>
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center shadow-[0_10px_28px_rgba(16,185,129,0.4)] border border-emerald-200/50 mb-4">
                <Check size={32} strokeWidth={3.2} className="text-emerald-950" />
              </div>
              <h3 className="text-xl font-black text-white uppercase tracking-tight mb-1.5">
                {t('Premium Actief!')}
              </h3>
              <p className="text-slate-300 text-xs leading-relaxed mb-5 px-1">
                {t("Bedankt voor je steun! Alle advertenties zijn verwijderd en alle Premium thema's & kaartstijlen zijn ontgrendeld.")}
              </p>
              <button
                type="button"
                onClick={close}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-emerald-600 text-emerald-950 font-black uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-transform no-calm-override cursor-pointer"
              >
                {t('Geweldig!')}
              </button>
            </>
          ) : (
            <>
              {/* One-time forever pill */}
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-300/35 text-amber-200 text-[10px] font-black uppercase tracking-[0.18em] mb-4">
                <Sparkles size={11} className="text-amber-300" />
                <span>{t('Eenmalig • Voor altijd')}</span>
              </div>

              {/* Crown emblem */}
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 flex items-center justify-center shadow-[0_12px_30px_rgba(245,158,11,0.38)] border border-amber-100/60 mb-4">
                <Crown size={32} className="text-amber-950" strokeWidth={2.5} />
              </div>

              <h3 className="text-xl font-black text-white tracking-tight leading-tight mb-1.5">
                {isAfterAd ? t('Klaar met reclame?') : t('Premium')}
              </h3>

              <p className="text-slate-300 text-xs leading-relaxed mb-4 px-1">
                {isAfterAd
                  ? t("Ga voor Premium: nooit meer reclame plus alle exclusieve thema's & kaartstijlen.")
                  : t("Speel zonder advertenties en ontgrendel exclusieve thema's & kaartstijlen met één aankoop.")}
              </p>

              {/* Scannable benefits */}
              <div className="w-full space-y-2 mb-5 text-left bg-white/[0.04] border border-white/10 rounded-2xl p-3">
                <div className="flex items-center gap-2.5 text-xs font-bold text-slate-100">
                  <span className="w-5 h-5 rounded-full bg-amber-400/20 border border-amber-300/40 flex items-center justify-center shrink-0">
                    <Check size={12} strokeWidth={3} className="text-amber-300" />
                  </span>
                  <span>{t('Geen pop-up reclame meer')}</span>
                </div>
                <div className="flex items-center gap-2.5 text-xs font-bold text-slate-100">
                  <span className="w-5 h-5 rounded-full bg-amber-400/20 border border-amber-300/40 flex items-center justify-center shrink-0">
                    <Check size={12} strokeWidth={3} className="text-amber-300" />
                  </span>
                  <span>{t("Exclusieve Bus & Fris thema's en Neon & Klassiek kaartstijlen")}</span>
                </div>
                <div className="flex items-center gap-2.5 text-xs font-bold text-slate-100">
                  <span className="w-5 h-5 rounded-full bg-amber-400/20 border border-amber-300/40 flex items-center justify-center shrink-0">
                    <Check size={12} strokeWidth={3} className="text-amber-300" />
                  </span>
                  <span>{t('Direct thema\'s & kaartstijlen wisselen')}</span>
                </div>
                <div className="flex items-center gap-2.5 text-xs font-bold text-slate-100">
                  <span className="w-5 h-5 rounded-full bg-amber-400/20 border border-amber-300/40 flex items-center justify-center shrink-0">
                    <Check size={12} strokeWidth={3} className="text-amber-300" />
                  </span>
                  <span>{t('Eenmalige betaling — geen abonnement')}</span>
                </div>
              </div>

              {statusMessage && (
                <p className="text-[11px] font-bold text-amber-200/90 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2 mb-3 w-full">
                  {statusMessage}
                </p>
              )}

              {/* Primary CTA */}
              <button
                type="button"
                disabled={isPurchasing || isRestoring}
                onClick={onPurchase}
                className="w-full py-4 px-4 bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-amber-950 font-black rounded-2xl shadow-[0_6px_0_rgb(180,83,9),0_12px_28px_rgba(245,158,11,0.32)] hover:brightness-105 active:translate-y-1 active:shadow-none transition-all uppercase tracking-wider text-xs sm:text-sm flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-wait no-calm-override cursor-pointer"
              >
                {isPurchasing ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>{t('Bezig...')}</span>
                  </>
                ) : (
                  <>
                    <Crown size={16} strokeWidth={2.6} />
                    <span>{t('Ontgrendel Premium')} • {price}</span>
                  </>
                )}
              </button>

              {/* Secondary footer actions */}
              <div className="w-full flex items-center justify-between gap-2 mt-4 pt-2 border-t border-white/5">
                <button
                  type="button"
                  disabled={isPurchasing || isRestoring}
                  onClick={onRestore}
                  className="text-[11px] font-bold text-slate-400 hover:text-amber-200 transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw size={11} className={isRestoring ? 'animate-spin' : ''} />
                  <span>{t('Aankoop herstellen')}</span>
                </button>
                <button
                  type="button"
                  onClick={close}
                  className="text-[11px] font-bold text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  {t('Misschien later')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </SlideMenuModal>
  );
});

NoAdsPromoModal.displayName = 'NoAdsPromoModal';
