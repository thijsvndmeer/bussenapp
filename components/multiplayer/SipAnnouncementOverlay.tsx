import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Beer } from 'lucide-react';
import { useMultiplayerStore } from '../../src/multiplayer/useMultiplayerStore';
import { mpSession } from '../../src/multiplayer/sessionManager';
import { triggerHaptic } from '../../services/haptics';

export const HOLD_TO_DISMISS_MS = 1500;
export const EXIT_ANIMATION_MS = 130;

interface SipAnnouncementOverlayProps {
  t: (key: string) => string;
  getSipsText: (sips: number) => string;
}

export const SipAnnouncementOverlay: React.FC<SipAnnouncementOverlayProps> = ({
  t,
  getSipsText,
}) => {
  const role = useMultiplayerStore((s) => s.role);
  const sipToast = useMultiplayerStore((s) => s.sipToast);
  const activeSipAlert = useMultiplayerStore((s) => s.activeSipAlert);

  const [isHolding, setIsHolding] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const halfwayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isClosingRef = useRef(false);
  isClosingRef.current = isClosing;

  const clearHoldTimers = useCallback(() => {
    if (halfwayTimerRef.current !== null) {
      clearTimeout(halfwayTimerRef.current);
      halfwayTimerRef.current = null;
    }
    if (completeTimerRef.current !== null) {
      clearTimeout(completeTimerRef.current);
      completeTimerRef.current = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    clearHoldTimers();
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, [clearHoldTimers]);

  const cancelHold = useCallback(() => {
    if (isClosingRef.current) return;
    clearHoldTimers();
    setIsHolding(false);
  }, [clearHoldTimers]);

  useEffect(() => {
    clearAllTimers();
    isClosingRef.current = false;
    setIsHolding(false);
    setIsClosing(false);
    return () => clearAllTimers();
  }, [activeSipAlert?.id, clearAllTimers]);

  const handleAnimationStart = (e: React.AnimationEvent<HTMLDivElement>) => {
    if (e.animationName === 'slideLeftEnter') {
      triggerHaptic('tick');
    }
  };

  const startHold = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (isClosingRef.current) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic/unsupported pointer capture
      }
      clearHoldTimers();
      setIsHolding(true);
      triggerHaptic('light');

      halfwayTimerRef.current = setTimeout(() => {
        halfwayTimerRef.current = null;
        triggerHaptic('tick');
      }, Math.floor(HOLD_TO_DISMISS_MS / 2));

      completeTimerRef.current = setTimeout(() => {
        clearHoldTimers();
        isClosingRef.current = true;
        setIsHolding(false);
        setIsClosing(true);
        triggerHaptic('success');
        exitTimerRef.current = setTimeout(() => {
          exitTimerRef.current = null;
          mpSession.dismissSipAlert();
        }, EXIT_ANIMATION_MS);
      }, HOLD_TO_DISMISS_MS);
    },
    [clearHoldTimers]
  );

  if (role === 'idle') return null;

  const formatToastText = () => {
    if (!sipToast) return '';
    if (sipToast.reason === 'disco') {
      return `DISCO! ${sipToast.sourceName} → ${t('iedereen')} ${getSipsText(sipToast.sips)}`;
    }
    if (sipToast.targetName) {
      if (sipToast.targetPlayerId === sipToast.sourcePlayerId) {
        return `${sipToast.sourceName} → ${t('jezelf')}: ${getSipsText(sipToast.sips)}`;
      }
      return `${sipToast.sourceName} → ${sipToast.targetName}: ${getSipsText(sipToast.sips)}`;
    }
    return `${sipToast.sourceName}: ${getSipsText(sipToast.sips)}`;
  };

  const showToast = Boolean(sipToast && sipToast.reason !== 'pyramid' && !activeSipAlert);

  const liveText = activeSipAlert
    ? `${t('DRINKEN!')} ${activeSipAlert.sourceName}: ${getSipsText(activeSipAlert.sips)}`
    : showToast
      ? formatToastText()
      : '';

  return (
    <>
      {/* Dedicated screen-reader announcement region */}
      <div className="sr-only" aria-live="assertive" aria-atomic="true">
        {liveText}
      </div>

      {/* Global announcement toast visible to everyone (skip pyramid — already shown by distributeBanner) */}
      {showToast && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-[110] pointer-events-none px-4 w-full max-w-sm"
          style={{ top: 'calc(var(--safe-top, 0px) + 46px)' }}
        >
          <div className="flex items-center justify-center gap-2 rounded-2xl bg-slate-950/90 border border-amber-400/40 px-4 py-2.5 text-center shadow-[0_12px_35px_rgba(0,0,0,0.65)] backdrop-blur-xl animate-in slide-in-from-top-4 fade-in duration-300">
            <Beer size={16} className="text-amber-400 shrink-0" />
            <span className="text-sm font-black text-white leading-tight">
              {formatToastText()}
            </span>
          </div>
        </div>
      )}

      {/* Prominent full-edge alert ONLY on target player's phone — same SlideMenuModal enter/exit, hold to dismiss */}
      {activeSipAlert && (
        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={cancelHold}
          onPointerCancel={cancelHold}
          onContextMenu={(e) => e.preventDefault()}
          className={`fixed inset-0 z-[150] flex items-center justify-center p-6 bg-red-950/55 backdrop-blur-sm cursor-pointer select-none touch-none ${
            isClosing ? 'animate-backdrop-fade-out pointer-events-none' : 'animate-backdrop-fade-in mp-sip-alert-pulse'
          }`}
        >
          <div
            data-sip-alert-panel="true"
            onAnimationStart={handleAnimationStart}
            className={`w-full max-w-sm ${isClosing ? 'animate-slide-left-exit' : 'animate-slide-left-enter'}`}
          >
            <div
              className={`w-full rounded-3xl border-4 border-amber-300 bg-gradient-to-b from-red-600 via-rose-700 to-red-900 p-6 text-center shadow-[0_0_80px_rgba(239,68,68,0.85)] transition-transform duration-150 ${
                isHolding ? 'scale-[0.98]' : ''
              }`}
            >
              <div className="mx-auto mb-3 w-16 h-16 rounded-full bg-amber-300/20 border-2 border-amber-200 flex items-center justify-center">
                <Beer size={36} className="text-amber-200" strokeWidth={2.5} />
              </div>
              <p className="text-xs font-black uppercase tracking-[0.3em] text-amber-200">
                {activeSipAlert.reason === 'disco' ? 'DISCO!' : t('Jij bent de klos!')}
              </p>
              <h2 className="mt-1 text-4xl font-black uppercase tracking-tight text-white drop-shadow-lg">
                {t('DRINKEN!')}
              </h2>
              <p className="mt-2 text-lg font-black text-amber-100">
                {activeSipAlert.sourceName} {t('geeft jou')} {getSipsText(activeSipAlert.sips)}
              </p>
              <div className="mt-5 flex flex-col items-center gap-2">
                <div
                  data-sip-hold-progress="true"
                  className="h-2.5 w-full rounded-full bg-black/35 overflow-hidden border border-white/15"
                >
                  <div
                    data-sip-hold-fill="true"
                    data-holding={isHolding ? 'true' : 'false'}
                    className="h-full w-full origin-left rounded-full bg-gradient-to-r from-amber-300 to-emerald-300 will-change-transform"
                    style={
                      isClosing
                        ? { transform: 'scaleX(1)' }
                        : isHolding
                          ? { animation: `sipHoldFill ${HOLD_TO_DISMISS_MS}ms linear forwards` }
                          : { transform: 'scaleX(0)', transition: 'transform 150ms ease-out' }
                    }
                  />
                </div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/80">
                  {isHolding ? t('Blijf vasthouden...') : t('Houd ingedrukt om te sluiten')}
                </p>
              </div>
            </div>
          </div>
        </button>
      )}
    </>
  );
};

export default SipAnnouncementOverlay;
