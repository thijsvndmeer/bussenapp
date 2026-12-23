import React from 'react';
import { Beer } from 'lucide-react';
import { useMultiplayerStore } from '../../src/multiplayer/useMultiplayerStore';
import { mpSession } from '../../src/multiplayer/sessionManager';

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

  const liveText = activeSipAlert
    ? `${t('DRINKEN!')} ${activeSipAlert.sourceName}: ${getSipsText(activeSipAlert.sips)}`
    : formatToastText();

  return (
    <>
      {/* Dedicated screen-reader announcement region */}
      <div className="sr-only" aria-live="assertive" aria-atomic="true">
        {liveText}
      </div>

      {/* Global announcement toast visible to everyone */}
      {sipToast && !activeSipAlert && (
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

      {/* Prominent full-edge pulsing alert ONLY on target player's phone */}
      {activeSipAlert && (
        <button
          type="button"
          onClick={() => mpSession.dismissSipAlert()}
          className="fixed inset-0 z-[150] flex items-center justify-center p-6 bg-red-950/55 backdrop-blur-sm cursor-pointer mp-sip-alert-pulse"
        >
          <div className="w-full max-w-sm rounded-3xl border-4 border-amber-300 bg-gradient-to-b from-red-600 via-rose-700 to-red-900 p-6 text-center shadow-[0_0_80px_rgba(239,68,68,0.85)]">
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
            <p className="mt-4 text-[11px] font-bold uppercase tracking-widest text-white/70">
              {t('Tik om te sluiten')}
            </p>
          </div>
        </button>
      )}
    </>
  );
};

export default SipAnnouncementOverlay;
