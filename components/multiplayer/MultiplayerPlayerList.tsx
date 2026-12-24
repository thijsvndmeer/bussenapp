import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Crown, LogOut, Pencil, Radio, Shield, UserX } from 'lucide-react';
import { Player, UITheme } from '../../types';
import { ConnectionStatus, RoomParticipant } from '../../src/multiplayer/types';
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
  onRenameSelf?: (newName: string) => void;
  onChangeAvatarSelf?: () => void;
  status?: ConnectionStatus;
  error?: string | null;
  onRetry?: () => void;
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
  onRenameSelf,
  onChangeAvatarSelf,
  status,
  error,
  onRetry,
  t,
  immunePlayerId,
  theme = UITheme.CLASSIC,
}) => {
  const [isEditingSelf, setIsEditingSelf] = useState(false);
  const [draftName, setDraftName] = useState('');
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditingSelf) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [isEditingSelf]);

  const commitRename = () => {
    const trimmed = draftName.trim().slice(0, 12);
    setIsEditingSelf(false);
    if (trimmed && onRenameSelf) {
      onRenameSelf(trimmed);
    }
  };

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

  if (ordered.length === 0) {
    return (
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-5 text-center gap-3">
        {error ? (
          <>
            <p className="text-xs font-bold text-red-300 max-w-[260px]">{t(error)}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black uppercase tracking-wider text-white cursor-pointer"
              >
                {t('Opnieuw proberen')}
              </button>
            )}
          </>
        ) : (
          <>
            <div className="relative flex h-12 w-12 items-center justify-center">
              <span className="mp-radar-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400/40" />
              <Radio size={22} className="relative text-emerald-300" />
            </div>
            <p className="text-xs font-black uppercase tracking-widest text-slate-300">
              {status === 'scanning' ? t('Zoeken naar spelers...') : t('Verbinden...')}
            </p>
          </>
        )}
        <button
          type="button"
          onClick={onLeave}
          className="mt-1 px-3 py-1.5 rounded-xl text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          {t('Annuleren')}
        </button>
      </div>
    );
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
        const isRoomHost = !p.isGuest && (hostClientId ? p.clientId === hostClientId : p.isHost);
        const isImmune = player.isImmune || player.id === immunePlayerId;
        return (
          <div
            key={p.playerId}
            data-mp-player-row
            data-self={isSelf ? 'true' : undefined}
            className="flex justify-between items-center bg-slate-800/40 backdrop-blur-md p-3 rounded-2xl border border-slate-700/50 shadow-lg animate-card-hand-subtle relative overflow-hidden transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1 pr-2">
              <div className="relative flex-none">
                {renderAvatar(player)}
                {isSelf && isEditingSelf && onChangeAvatarSelf && (
                  <button
                    type="button"
                    data-mp-edit-avatar="true"
                    aria-label={t('Profielfoto aanpassen')}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      commitRename();
                      onChangeAvatarSelf();
                    }}
                    className="absolute inset-0 rounded-full bg-black/55 hover:bg-black/70 border-2 border-emerald-400 flex items-center justify-center text-white cursor-pointer z-20 transition-colors active:scale-95"
                  >
                    <Pencil size={15} />
                  </button>
                )}
                {!p.isGuest && (
                  <span
                    aria-hidden="true"
                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-900 ${
                      p.connected ? 'bg-emerald-400' : 'bg-slate-500'
                    }`}
                  />
                )}
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  {isSelf && isEditingSelf ? (
                    <input
                      ref={nameInputRef}
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename();
                        if (e.key === 'Escape') setIsEditingSelf(false);
                      }}
                      maxLength={12}
                      aria-label={t('Jouw naam')}
                      className="min-w-0 w-full max-w-[140px] rounded-lg bg-black/50 border border-emerald-400/60 px-2 py-0.5 text-sm font-bold text-white focus:outline-none"
                    />
                  ) : (
                    <>
                      <span className="font-bold text-white text-sm tracking-tight truncate">{p.name}</span>
                      {isRoomHost && (
                        <Crown size={14} aria-label={t('Host')} className="text-amber-400 drop-shadow-md shrink-0" />
                      )}
                      {!isRoomHost && p.ready && (
                        <CheckCircle2 size={16} aria-label={t('Klaar')} className="text-emerald-400 drop-shadow-md shrink-0" />
                      )}
                      {isImmune && <Shield size={14} className="text-yellow-400 drop-shadow-md shrink-0" />}
                      {isSelf && (
                        <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-400/25 border border-emerald-300/50 text-emerald-100 shrink-0">
                          {t('Jij')}
                        </span>
                      )}
                      {isSelf && (onRenameSelf || onChangeAvatarSelf) && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftName(p.name);
                            setIsEditingSelf(true);
                          }}
                          aria-label={t('Naam aanpassen')}
                          className="p-1 rounded-lg text-emerald-200/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                        >
                          <Pencil size={12} />
                        </button>
                      )}
                    </>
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
                className="text-slate-400 hover:text-red-400 p-2 transition-all active:scale-90 cursor-pointer shrink-0"
              >
                <LogOut size={18} />
              </button>
            ) : isHost ? (
              <button
                type="button"
                onClick={() => onRemove(p)}
                aria-label={`${t('Verwijder')} ${p.name}`}
                className="text-slate-400 hover:text-red-500 p-2 transition-all active:scale-90 cursor-pointer shrink-0"
              >
                <UserX size={18} />
              </button>
            ) : null}
          </div>
        );
      })}
    </ScrollIndicatorContainer>
  );
};

export default MultiplayerPlayerList;
