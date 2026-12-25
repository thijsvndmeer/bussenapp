import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, ShieldAlert, Wifi, X } from 'lucide-react';
import { UITheme } from '../../types';
import { useMultiplayerStore } from '../../src/multiplayer/useMultiplayerStore';
import { mpSession } from '../../src/multiplayer/sessionManager';
import { SlideMenuModal } from '../modals/SlideMenuModal';
import { triggerHaptic } from '../../services/haptics';
import { BusQrCode } from './BusQrCode';

export const NOTICE_EXIT_MS = 400;

interface MultiplayerHeaderIconProps {
  onClick: () => void;
  t: (key: string) => string;
  theme?: UITheme;
  className?: string;
}

export const MultiplayerHeaderIcon: React.FC<MultiplayerHeaderIconProps> = ({
  onClick,
  t,
  theme = UITheme.CLASSIC,
  className = '',
}) => {
  const role = useMultiplayerStore((s) => s.role);
  const status = useMultiplayerStore((s) => s.status);
  const brokerCount = useMultiplayerStore((s) => s.brokerCount);

  if (role === 'idle') return null;

  const isOnline = status === 'connected' && brokerCount > 0;
  const isMetro = theme === UITheme.METRO;

  return (
    <button
      type="button"
      onClick={() => {
        void triggerHaptic('light');
        onClick();
      }}
      data-mp-header-icon="true"
      aria-label={isOnline ? t('Verbonden') : t('Verbinden...')}
      className={`w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center border border-white/10 bg-white/5 hover:bg-white/10 transition-all active:scale-90 cursor-pointer shrink-0 ${
        isMetro ? 'rounded-none border-[var(--theme-accent,#fb7185)]/60 bg-black/80' : 'rounded-lg'
      } ${className}`}
    >
      {isOnline ? (
        <Wifi size={14} className="text-emerald-400" />
      ) : (
        <span className="relative flex h-3.5 w-3.5 items-center justify-center">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400/75" />
          <Wifi size={14} className="relative text-amber-300" />
        </span>
      )}
    </button>
  );
};

interface MultiplayerStatusBarProps {
  onOpenLobby?: () => void;
  isRoomInfoOpen?: boolean;
  onCloseRoomInfo?: () => void;
  t: (key: string) => string;
  theme?: UITheme;
  canOfferTakeover?: boolean;
  autoTakeoverActive?: boolean;
  hidden?: boolean;
}

export const MultiplayerStatusBar: React.FC<MultiplayerStatusBarProps> = ({
  isRoomInfoOpen = false,
  onCloseRoomInfo,
  t,
  theme = UITheme.CLASSIC,
  canOfferTakeover = false,
  autoTakeoverActive = false,
  hidden = false,
}) => {
  const role = useMultiplayerStore((s) => s.role);
  const status = useMultiplayerStore((s) => s.status);
  const brokerCount = useMultiplayerStore((s) => s.brokerCount);
  const roomCode = useMultiplayerStore((s) => s.roomCode);
  const participants = useMultiplayerStore((s) => s.participants);
  const hostTakeoverActive = useMultiplayerStore((s) => s.hostTakeoverActive);
  const systemNotice = useMultiplayerStore((s) => s.systemNotice);

  const [copied, setCopied] = useState(false);
  const [displayedNotice, setDisplayedNotice] = useState<string | null>(systemNotice);
  const [isNoticeExiting, setIsNoticeExiting] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayedNoticeRef = useRef<string | null>(systemNotice);
  displayedNoticeRef.current = displayedNotice;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (noticeExitTimerRef.current) clearTimeout(noticeExitTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (noticeExitTimerRef.current) {
      clearTimeout(noticeExitTimerRef.current);
      noticeExitTimerRef.current = null;
    }
    if (systemNotice) {
      setDisplayedNotice(systemNotice);
      setIsNoticeExiting(false);
      return;
    }
    if (displayedNoticeRef.current) {
      setIsNoticeExiting(true);
      noticeExitTimerRef.current = setTimeout(() => {
        noticeExitTimerRef.current = null;
        setDisplayedNotice(null);
        setIsNoticeExiting(false);
      }, NOTICE_EXIT_MS);
    }
  }, [systemNotice]);

  const showFullControls = role !== 'idle' && !hidden;
  if (!showFullControls && !displayedNotice) return null;

  const onlineCount = participants.filter((p) => p.connected && !p.isGuest).length;
  const totalPhones = participants.filter((p) => !p.isGuest).length;
  const isOnline = status === 'connected' && brokerCount > 0;
  const isMetro = theme === UITheme.METRO;
  const showAutoTakeover = showFullControls && role === 'host' && Boolean(autoTakeoverActive);
  const showTakeover = showFullControls && role === 'host' && !showAutoTakeover && (canOfferTakeover || hostTakeoverActive);
  const showTopBar = showTakeover || showAutoTakeover || Boolean(displayedNotice);

  const handleCopy = async () => {
    const text = mpSession.getInviteUrl() || roomCode || '';
    if (!text) return;
    void triggerHaptic('light');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard errors on insecure context
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  return (
    <>
      {showTopBar && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-[80] flex flex-col items-center gap-1.5 pointer-events-none px-2"
          style={{ top: 'calc(var(--safe-top, 0px) + 4px)' }}
        >
          {showAutoTakeover && (
            <div
              data-mp-auto-takeover="true"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-full border shadow-lg bg-amber-500/90 text-slate-950 border-amber-300 animate-slide-in-top"
            >
              <ShieldAlert size={11} />
              {t('Automatische overname')}
            </div>
          )}

          {showTakeover && (
            <div className="flex items-center gap-1.5 pointer-events-auto animate-slide-in-top">
              <button
                type="button"
                data-mp-takeover-btn="true"
                onClick={() => mpSession.setHostTakeoverActive(!hostTakeoverActive)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-full border shadow-lg cursor-pointer transition-colors ${
                  hostTakeoverActive
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-slate-950/80 text-amber-300 border-amber-400/40'
                }`}
              >
                <ShieldAlert size={11} />
                {hostTakeoverActive ? t('Overname aan') : t('Overnemen')}
              </button>
            </div>
          )}

          {displayedNotice && (
            <div
              key={displayedNotice}
              data-mp-system-notice="true"
              role="status"
              className={`px-3.5 py-1.5 rounded-full bg-amber-500/95 text-slate-950 text-[11px] font-black uppercase tracking-wider shadow-xl backdrop-blur-md ${
                isNoticeExiting ? 'animate-slide-out-top' : 'animate-slide-in-top'
              }`}
            >
              {t(displayedNotice)}
            </div>
          )}
        </div>
      )}

      <SlideMenuModal
        isOpen={Boolean(showFullControls && isRoomInfoOpen)}
        onClose={() => onCloseRoomInfo?.()}
        zIndex="z-[120]"
        backdropClassName="bg-black/75 backdrop-blur-sm p-4"
        backdropAttributes={{ 'data-mp-room-info-modal': 'true' }}
        className={`w-full max-w-xs p-5 shadow-2xl border relative ${
          isMetro
            ? '!bg-black border-2 border-[var(--theme-accent,#fb7185)] !rounded-none font-mono text-white'
            : '!bg-slate-900/95 border-white/15 rounded-3xl text-slate-100'
        }`}
      >
        {({ close }) => (
          <>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2 min-w-0">
                {isOnline ? (
                  <Wifi size={16} className="text-emerald-400 shrink-0" />
                ) : (
                  <span className="relative flex h-4 w-4 items-center justify-center shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400/75" />
                    <Wifi size={16} className="relative text-amber-300" />
                  </span>
                )}
                <span className="text-xs font-black uppercase tracking-wider truncate">
                  {isOnline ? t('Verbonden') : t('Verbinden...')}
                </span>
                <span className="text-[11px] font-bold text-slate-400 tabular-nums shrink-0">
                  {onlineCount}/{totalPhones}
                </span>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            {roomCode && (
              <div className="mb-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5 text-center">
                  {t('Kamercode')}
                </p>
                <div className="flex items-center justify-center gap-2">
                  <span
                    data-mp-room-code="true"
                    className="text-2xl font-black font-mono tracking-[0.25em] text-white"
                  >
                    {roomCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    aria-label={copied ? t('Gekopieerd') : t('Kopieer')}
                    className={`w-8 h-8 flex items-center justify-center border border-white/15 bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0 ${
                      isMetro ? 'rounded-none' : 'rounded-xl'
                    }`}
                  >
                    {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col items-center gap-2.5">
              <div
                data-mp-room-qr="true"
                className={`w-[200px] h-[200px] bg-white p-2 border-2 border-amber-400/50 flex items-center justify-center shadow-[0_0_20px_rgba(239,68,68,0.2)] overflow-hidden ${
                  isMetro ? 'rounded-none' : 'rounded-2xl'
                }`}
              >
                <BusQrCode value={mpSession.getInviteUrl() || roomCode || ''} theme={theme} />
              </div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-300 text-center">
                {t('Scan QR om mee te doen')}
              </p>
            </div>
          </>
        )}
      </SlideMenuModal>
    </>
  );
};

export default MultiplayerStatusBar;
