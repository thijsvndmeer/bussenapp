import React from 'react';
import { ShieldAlert, Wifi, WifiOff } from 'lucide-react';
import { UITheme } from '../../types';
import { useMultiplayerStore } from '../../src/multiplayer/useMultiplayerStore';
import { mpSession } from '../../src/multiplayer/sessionManager';

interface MultiplayerStatusBarProps {
  onOpenLobby: () => void;
  t: (key: string) => string;
  theme?: UITheme;
  canOfferTakeover?: boolean;
}

export const MultiplayerStatusBar: React.FC<MultiplayerStatusBarProps> = ({
  onOpenLobby,
  t,
  theme = UITheme.CLASSIC,
  canOfferTakeover = false,
}) => {
  const role = useMultiplayerStore((s) => s.role);
  const status = useMultiplayerStore((s) => s.status);
  const roomCode = useMultiplayerStore((s) => s.roomCode);
  const participants = useMultiplayerStore((s) => s.participants);
  const hostTakeoverActive = useMultiplayerStore((s) => s.hostTakeoverActive);
  const systemNotice = useMultiplayerStore((s) => s.systemNotice);

  if (role === 'idle') return null;

  const onlineCount = participants.filter((p) => p.connected && !p.isGuest).length;
  const totalPhones = participants.filter((p) => !p.isGuest).length;
  const isMetro = theme === UITheme.METRO;

  return (
    <div className="fixed left-1/2 -translate-x-1/2 z-[80] flex flex-col items-center gap-1.5 pointer-events-none px-2" style={{ top: 'calc(var(--safe-top, 0px) + 4px)' }}>
      <div className="flex items-center gap-1.5 pointer-events-auto">
        <button
          type="button"
          onClick={onOpenLobby}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider backdrop-blur-md border shadow-lg cursor-pointer ${
            isMetro
              ? 'bg-black/90 border-[var(--theme-accent,#fb7185)] rounded-none text-white font-mono'
              : 'bg-slate-950/75 border-white/15 rounded-full text-slate-100'
          }`}
        >
          {status === 'connected' ? (
            <Wifi size={11} className="text-emerald-400" />
          ) : (
            <WifiOff size={11} className="text-amber-400 animate-pulse" />
          )}
          <span className="font-mono tracking-widest">{roomCode}</span>
          <span className="text-slate-400">
            {onlineCount}/{totalPhones}
          </span>
        </button>

        {role === 'host' && (canOfferTakeover || hostTakeoverActive) && (
          <button
            type="button"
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
        )}
      </div>

      {systemNotice && (
        <div
          role="status"
          className="px-3 py-1 rounded-full bg-amber-500/90 text-slate-950 text-[11px] font-black uppercase tracking-wider shadow-xl"
        >
          {systemNotice}
        </div>
      )}
    </div>
  );
};

export default MultiplayerStatusBar;
