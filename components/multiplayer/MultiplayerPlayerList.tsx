import React from 'react';
import { Crown, LogOut, Shield, X } from 'lucide-react';
import { Player, UITheme } from '../../types';
import { RoomParticipant } from '../../src/multiplayer/types';
import { ScrollIndicatorContainer } from '../../src/components/ui/ScrollIndicatorContainer';

export interface MultiplayerPlayerListProps {
  participants: RoomParticipant[];
  players: Player[];
  localClientId: string;
  hostClientId: string | null;
  isHost: boolean;
  renderAvatar: (player: Player) => React.ReactNode;
  onLeave: () => void;
  onRemove: (participant: RoomParticipant) => void;
  t: (key: string) => string;
  immunePlayerId?: string | null;
  theme?: UITheme;
}

const toPlayer = (p: RoomParticipant): Player => ({
  id: p.playerId,
  name: p.name,
  hand: [],
  drinksTaken: 0,
  drinksDistributed: 0,
  adtjes: 0,
  isDealer: false,
  avatarColor: p.avatarColor,
  image: p.image,
  ownerClientId: p.clientId,
  isGuest: p.isGuest,
});

/**
 * Setup-screen players list while connected to a multiplayer table.
 * Mirrors the lobby roster: host crown, online dot, "you" highlight, leave button
 * on your own row and kick buttons only for the host.
 */
export const MultiplayerPlayerList: React.FC<MultiplayerPlayerListProps> = ({
  participants,
  players,
  localClientId,
  hostClientId,
  isHost,
  renderAvatar,
  onLeave,
  onRemove,
  t,
  immunePlayerId,
  theme = UITheme.CLASSIC,
}) => {
  // Follow authoritative player order; append any participant not (yet) in players
  const ordered: { participant: RoomParticipant; player: Player }[] = [];
  const seen = new Set<string>();
  for (const pl of players) {
    const participant = participants.find((p) => p.playerId === pl.id);
    if (!participant) continue;
    ordered.push({ participant, player: pl });
    seen.add(participant.playerId);
  }
  for (const participant of participants) {
    if (!seen.has(participant.playerId)) {
      ordered.push({ participant, player: toPlayer(participant) });
    }
  }

  return (
    <ScrollIndicatorContainer
      orientation="vertical"
      theme={theme}
      className="flex-1 min-h-0"
      scrollClassName="p-3 space-y-2 scroll-smooth"
    >
      {ordered.map(({ participant: p, player }) => {
        const isSelf = !p.isGuest && p.clientId === localClientId;
        const isRoomHost = !p.isGuest && (p.isHost || p.clientId === hostClientId);
        const isImmune = player.isImmune || player.id === immunePlayerId;
        return (
          <div
            key={p.playerId}
            data-mp-player-row
            data-self={isSelf ? 'true' : undefined}
            className={`flex justify-between items-center backdrop-blur-md p-3 rounded-2xl border shadow-lg animate-card-hand-subtle relative overflow-hidden transition-colors ${
              isSelf
                ? 'bg-emerald-500/15 border-emerald-400/60 ring-1 ring-emerald-400/40'
                : 'bg-slate-800/40 border-slate-700/50'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative flex-none">
                {renderAvatar(player)}
                {!p.isGuest && (
                  <span
                    aria-hidden="true"
                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-900 ${
                      p.connected ? 'bg-emerald-400' : 'bg-slate-500'
                    }`}
                  />
                )}
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold text-white text-sm tracking-tight truncate">{p.name}</span>
                  {isRoomHost && (
                    <Crown size={14} aria-label={t('Host')} className="text-amber-400 drop-shadow-md shrink-0" />
                  )}
                  {isImmune && <Shield size={14} className="text-yellow-400 drop-shadow-md shrink-0" />}
                  {isSelf && (
                    <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-400/25 border border-emerald-300/50 text-emerald-100 shrink-0">
                      {t('Jij')}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {p.isGuest ? t('Gast (op host)') : p.connected ? t('Online') : t('Offline')}
                </span>
              </div>
            </div>
            {isSelf ? (
              <button
                type="button"
                onClick={onLeave}
                aria-label={t('Tafel verlaten')}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider text-red-300 hover:text-red-200 hover:bg-red-500/15 border border-red-400/30 transition-all active:scale-95 cursor-pointer shrink-0"
              >
                <LogOut size={13} />
                {t('Verlaten')}
              </button>
            ) : isHost ? (
              <button
                type="button"
                onClick={() => onRemove(p)}
                aria-label={`${t('Verwijder')} ${p.name}`}
                className="text-slate-500 hover:text-red-500 p-2 transition-all active:scale-90 cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            ) : null}
          </div>
        );
      })}
    </ScrollIndicatorContainer>
  );
};

export default MultiplayerPlayerList;
