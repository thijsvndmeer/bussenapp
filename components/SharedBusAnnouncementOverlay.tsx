import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bus } from 'lucide-react';
import { Player, UITheme } from '../types';
import { PlayerAvatar } from '../src/components/ui/PlayerAvatar';
import { triggerHaptic } from '../services/haptics';

export const PARTNER_ALERT_EXIT_MS = 130;
export const SHARED_BUS_TOAST_DURATION_MS = 3800;
export const SHARED_BUS_TOAST_EXIT_MS = 400;

export interface SharedBusAnnouncement {
  id: number;
  chooser: Player;
  partner: Player;
  isLocalPartner: boolean;
}

interface SharedBusAnnouncementOverlayProps {
  announcement: SharedBusAnnouncement | null;
  onDismiss: () => void;
  t: (key: string) => string;
  theme?: UITheme;
}

export const SharedBusAnnouncementOverlay: React.FC<SharedBusAnnouncementOverlayProps> = ({
  announcement,
  onDismiss,
  t,
  theme = UITheme.CLASSIC,
}) => {
  const [isClosing, setIsClosing] = useState(false);
  const [displayedToast, setDisplayedToast] = useState<SharedBusAnnouncement | null>(() =>
    announcement && !announcement.isLocalPartner ? announcement : null
  );
  const [isToastExiting, setIsToastExiting] = useState(false);

  const isClosingRef = useRef(false);
  isClosingRef.current = isClosing;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAllTimers = useCallback(() => {
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (toastHoldTimerRef.current !== null) {
      clearTimeout(toastHoldTimerRef.current);
      toastHoldTimerRef.current = null;
    }
    if (toastExitTimerRef.current !== null) {
      clearTimeout(toastExitTimerRef.current);
      toastExitTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearAllTimers();
    isClosingRef.current = false;
    setIsClosing(false);

    if (!announcement) {
      setDisplayedToast(null);
      setIsToastExiting(false);
      return;
    }

    if (announcement.isLocalPartner) {
      setDisplayedToast(null);
      setIsToastExiting(false);
      return () => clearAllTimers();
    }

    setDisplayedToast(announcement);
    setIsToastExiting(false);

    toastHoldTimerRef.current = setTimeout(() => {
      toastHoldTimerRef.current = null;
      setIsToastExiting(true);
      toastExitTimerRef.current = setTimeout(() => {
        toastExitTimerRef.current = null;
        setDisplayedToast(null);
        setIsToastExiting(false);
        onDismissRef.current();
      }, SHARED_BUS_TOAST_EXIT_MS);
    }, SHARED_BUS_TOAST_DURATION_MS);

    return () => clearAllTimers();
  }, [announcement?.id, announcement?.isLocalPartner, clearAllTimers]);

  const handleAnimationStart = (e: React.AnimationEvent<HTMLDivElement>) => {
    if (e.animationName === 'slideLeftEnter') {
      void triggerHaptic('tick');
    }
  };

  const handleDismissPartnerAlert = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    setIsClosing(true);
    void triggerHaptic('tick');
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
    }
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      onDismissRef.current();
    }, PARTNER_ALERT_EXIT_MS);
  }, []);

  const isMetro = theme === UITheme.METRO;
  const activePartnerAlert = announcement?.isLocalPartner ? announcement : null;

  if (!activePartnerAlert && !displayedToast) return null;

  const toastText = displayedToast
    ? t('{chooser} neemt {partner} mee de bus in!')
        .replace('{chooser}', displayedToast.chooser.name)
        .replace('{partner}', displayedToast.partner.name)
    : '';

  const partnerSubtitle = activePartnerAlert
    ? t('{chooser} neemt jou mee de bus in!').replace('{chooser}', activePartnerAlert.chooser.name)
    : '';

  return (
    <>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">
        {activePartnerAlert
          ? `${t('Je gaat mee de bus in!')} ${partnerSubtitle}`
          : toastText}
      </div>

      {displayedToast && !activePartnerAlert && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-[115] pointer-events-none px-4 w-full max-w-sm"
          style={{ top: 'calc(var(--safe-top, 0px) + 46px)' }}
        >
          <div
            key={displayedToast.id}
            data-shared-bus-toast="true"
            role="status"
            className={`flex items-center justify-center gap-2.5 bg-slate-950/92 border border-amber-400/50 px-4 py-2.5 text-center shadow-[0_12px_35px_rgba(0,0,0,0.65)] backdrop-blur-xl ${
              isMetro ? 'rounded-none border-[var(--theme-accent,#fb7185)] bg-black/95 font-mono' : 'rounded-2xl'
            } ${isToastExiting ? 'animate-slide-out-top' : 'animate-slide-in-top'}`}
          >
            <Bus size={16} className="text-amber-400 shrink-0" />
            <PlayerAvatar
              player={displayedToast.partner}
              size="custom"
              className="w-6 h-6 text-[10px] shrink-0"
              theme={theme}
            />
            <span className="text-sm font-black text-white leading-tight break-words">
              {toastText}
            </span>
          </div>
        </div>
      )}

      {activePartnerAlert && (
        <button
          type="button"
          role="alertdialog"
          aria-modal="true"
          onClick={handleDismissPartnerAlert}
          className={`fixed inset-0 z-[145] flex items-center justify-center p-6 bg-amber-950/60 backdrop-blur-sm cursor-pointer select-none ${
            isClosing ? 'animate-backdrop-fade-out pointer-events-none' : 'animate-backdrop-fade-in'
          }`}
        >
          <div
            onAnimationStart={handleAnimationStart}
            className={`w-full max-w-sm ${isClosing ? 'animate-slide-left-exit' : 'animate-slide-left-enter'}`}
          >
            <div
              data-shared-bus-partner-alert="true"
              className={`w-full p-6 text-center shadow-[0_0_80px_rgba(245,158,11,0.75)] ${
                isMetro
                  ? 'rounded-none border-2 border-[var(--theme-accent,#fb7185)] bg-black font-mono text-white'
                  : 'rounded-3xl border-4 border-amber-300 bg-gradient-to-b from-amber-500 via-orange-600 to-red-800 text-white'
              }`}
            >
              <div
                className={`mx-auto mb-3 w-16 h-16 rounded-full flex items-center justify-center border-2 ${
                  isMetro
                    ? 'bg-[var(--theme-accent,#fb7185)]/15 border-[var(--theme-accent,#fb7185)] text-[var(--theme-accent,#fb7185)]'
                    : 'bg-amber-200/20 border-amber-200 text-amber-100'
                }`}
              >
                <Bus size={36} strokeWidth={2.4} />
              </div>

              <div className="flex items-center justify-center gap-2 mb-3">
                <PlayerAvatar
                  player={activePartnerAlert.chooser}
                  size="custom"
                  className="w-11 h-11 text-base"
                  theme={theme}
                />
                <span className="text-lg font-black text-amber-200">→</span>
                <PlayerAvatar
                  player={activePartnerAlert.partner}
                  size="custom"
                  className="w-11 h-11 text-base"
                  theme={theme}
                />
              </div>

              <p className="text-xs font-black uppercase tracking-[0.28em] text-amber-200">
                {t('Gedeelde Bus')}
              </p>
              <h2 className="mt-1 text-3xl font-black uppercase tracking-tight text-white drop-shadow-lg leading-tight">
                {t('Je gaat mee de bus in!')}
              </h2>
              <p className="mt-2 text-base font-black text-amber-100">
                {partnerSubtitle}
              </p>

              <div className="mt-5 flex justify-center">
                <span
                  className={`inline-flex items-center justify-center px-6 py-2.5 text-xs font-black uppercase tracking-widest border ${
                    isMetro
                      ? 'rounded-none bg-[var(--theme-accent,#fb7185)] border-white text-slate-950'
                      : 'rounded-full bg-white/95 border-amber-100 text-slate-950 shadow-lg'
                  }`}
                >
                  {t('Ga de bus in')}
                </span>
              </div>
            </div>
          </div>
        </button>
      )}
    </>
  );
};

export default SharedBusAnnouncementOverlay;
