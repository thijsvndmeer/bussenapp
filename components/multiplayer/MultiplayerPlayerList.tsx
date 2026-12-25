import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Crown, GripVertical, KeyRound, LogOut, MoreVertical, Pencil, Radio, Shield, UserX } from 'lucide-react';
import { Player, UITheme } from '../../types';
import { ConnectionStatus, RoomParticipant } from '../../src/multiplayer/types';
import { ScrollIndicatorContainer } from '../../src/components/ui/ScrollIndicatorContainer';
import { SlideMenuModal } from '../modals/SlideMenuModal';

export interface MultiplayerPlayerListProps {
  participants: RoomParticipant[];
  players: Player[];
  localClientId: string;
  hostClientId: string | null;
  isHost: boolean;
  renderAvatar: (player: Player) => React.ReactNode;
  onLeave: () => void;
  onRemove: (participant: RoomParticipant) => void;
  onTransferHost?: (targetClientId: string) => void;
  dragPlayerIndex?: number | null;
  dragOverIndex?: number | null;
  listRef?: React.RefObject<HTMLDivElement | null>;
  onDragStart?: (event: React.TouchEvent | React.MouseEvent, index: number) => void;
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
  hasPremium: p.hasPremium,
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
  onTransferHost,
  dragPlayerIndex = null,
  dragOverIndex = null,
  listRef,
  onDragStart,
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
  const [managedPlayerId, setManagedPlayerId] = useState<string | null>(null);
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

  const hostParticipant = participants.find(
    (p) => !p.isGuest && (p.isHost || p.clientId === hostClientId)
  );
  const hostName = hostParticipant?.name?.trim() || t('Host');
  const guestStatusLabel = t('Speelt mee op telefoon van {host}').replace('{host}', hostName);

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

  const managedEntry = managedPlayerId
    ? ordered.find((entry) => entry.participant.playerId === managedPlayerId) ?? null
    : null;
  const isManagedPremium = Boolean(
    managedEntry && (managedEntry.participant.hasPremium || managedEntry.player.hasPremium)
  );
  const isMetro = theme === UITheme.METRO;
  const modalBtnClass = isMetro ? 'rounded-none' : 'rounded-xl';

  return (
    <>
      <ScrollIndicatorContainer
        orientation="vertical"
        theme={theme}
        scrollRef={listRef}
        className="flex-1 min-h-0"
        scrollClassName="p-3 space-y-2 scroll-smooth"
      >
        {ordered.map(({ participant: p, player }, index) => {
          const isSelf = !p.isGuest && p.clientId === localClientId;
          const isRoomHost = !p.isGuest && (hostClientId ? p.clientId === hostClientId : p.isHost);
          const isImmune = player.isImmune || player.id === immunePlayerId;
          const isPremium = Boolean(p.hasPremium || player.hasPremium);
          const canManage = isHost && !isSelf;
          const isDragging = dragPlayerIndex === index;
          const isOver = dragOverIndex === index && dragPlayerIndex !== null && dragPlayerIndex !== index;
          const showDragHandle = Boolean(isHost && onDragStart && ordered.length > 1);
          return (
            <div
              key={p.playerId}
              data-player-item
              className={`relative transition-transform duration-150 ${isDragging ? 'opacity-40 scale-95' : ''}`}
            >
              {isOver && dragPlayerIndex !== null && dragPlayerIndex > index && (
                <div className="absolute -top-1.5 left-2 right-2 h-[3px] bg-red-500 rounded-full shadow-[0_0_8px_rgba(239,68,68,0.6)] z-10" />
              )}
              <div
                data-mp-player-row
                data-self={isSelf ? 'true' : undefined}
                onClick={canManage ? () => setManagedPlayerId(p.playerId) : undefined}
                className={`flex justify-between items-center bg-slate-800/40 backdrop-blur-md p-3 rounded-2xl border border-slate-700/50 shadow-lg animate-card-hand-subtle relative overflow-hidden transition-all ${
                  canManage ? 'cursor-pointer hover:bg-slate-800/65 hover:border-slate-600/70 active:scale-[0.99]' : ''
                }`}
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
                      onClick={(e) => {
                        e.stopPropagation();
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
                        <span
                          className={`font-bold text-sm tracking-tight truncate ${
                            isPremium ? 'premium-gold-name no-calm-override' : 'text-white'
                          }`}
                        >
                          {p.name}
                        </span>
                        {isRoomHost && (
                          <KeyRound size={14} aria-label={t('Host')} className="text-sky-400 drop-shadow-md shrink-0" />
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
                            onClick={(e) => {
                              e.stopPropagation();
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
                  <span
                    className={`text-[10px] font-bold text-slate-400 leading-tight ${
                      p.isGuest ? 'tracking-normal' : 'uppercase tracking-wider'
                    }`}
                  >
                    {p.isGuest ? guestStatusLabel : p.connected ? t('Online') : t('Offline')}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                {showDragHandle && (
                  <div
                    role="button"
                    tabIndex={-1}
                    data-mp-drag-handle="true"
                    aria-label={t('Volgorde wijzigen')}
                    onClick={(e) => e.stopPropagation()}
                    onTouchStart={(event) => onDragStart?.(event, index)}
                    onMouseDown={(event) => onDragStart?.(event, index)}
                    className="text-slate-600 hover:text-slate-400 p-2 cursor-grab active:cursor-grabbing transition-colors touch-none select-none"
                  >
                    <GripVertical size={18} />
                  </div>
                )}
                {isSelf ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLeave();
                    }}
                    aria-label={t('Tafel verlaten')}
                    className="text-slate-400 hover:text-red-400 p-2 transition-all active:scale-90 cursor-pointer shrink-0"
                  >
                    <LogOut size={18} />
                  </button>
                ) : isHost ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setManagedPlayerId(p.playerId);
                    }}
                    aria-label={`${t('Speler opties')} ${p.name}`}
                    className="text-slate-400 hover:text-white p-2 transition-all active:scale-90 cursor-pointer shrink-0"
                  >
                    <MoreVertical size={18} />
                  </button>
                ) : null}
              </div>
              </div>
              {isOver && dragPlayerIndex !== null && dragPlayerIndex < index && (
                <div className="absolute -bottom-1.5 left-2 right-2 h-[3px] bg-red-500 rounded-full shadow-[0_0_8px_rgba(239,68,68,0.6)] z-10" />
              )}
            </div>
          );
        })}
      </ScrollIndicatorContainer>

      <SlideMenuModal
        isOpen={Boolean(managedEntry)}
        onClose={() => setManagedPlayerId(null)}
        zIndex="z-[110]"
        backdropClassName="bg-black/75 backdrop-blur-sm p-4"
        backdropAttributes={{ 'data-mp-player-action-modal': 'true' }}
        className={`w-full max-w-xs p-5 shadow-2xl border ${
          isMetro
            ? '!bg-black border-2 border-white !rounded-none font-mono text-white'
            : '!bg-slate-900/95 border-white/15 rounded-3xl text-slate-100'
        }`}
      >
        {({ close }) =>
          managedEntry && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="relative flex-none">{renderAvatar(managedEntry.player)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3
                      className={`text-lg font-black truncate ${
                        isManagedPremium ? 'premium-gold-name no-calm-override' : 'text-white'
                      }`}
                    >
                      {managedEntry.participant.name}
                    </h3>
                    {isManagedPremium && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[9px] font-black uppercase tracking-wider shrink-0">
                        <Crown size={10} className="text-amber-300" />
                        {t('Premium')}
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-[11px] font-bold text-slate-400 leading-snug ${
                      managedEntry.participant.isGuest ? 'tracking-normal' : 'uppercase tracking-wider'
                    }`}
                  >
                    {managedEntry.participant.isGuest
                      ? guestStatusLabel
                      : managedEntry.participant.connected
                      ? t('Online')
                      : t('Offline')}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {!managedEntry.participant.isGuest && onTransferHost && (
                  <button
                    type="button"
                    data-mp-make-host-btn="true"
                    disabled={!managedEntry.participant.connected}
                    onClick={() => {
                      onTransferHost(managedEntry.participant.clientId);
                      close();
                    }}
                    className={`w-full py-3 px-4 flex items-center justify-center gap-2 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 font-black text-xs uppercase tracking-wider transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${modalBtnClass}`}
                  >
                    <KeyRound size={15} className="shrink-0" />
                    {t('Maak host')}
                  </button>
                )}

                <button
                  type="button"
                  data-mp-kick-player-btn="true"
                  onClick={() => {
                    onRemove(managedEntry.participant);
                    close();
                  }}
                  className={`w-full py-3 px-4 flex items-center justify-center gap-2 bg-red-500/15 hover:bg-red-500/25 border border-red-400/40 text-red-200 font-black text-xs uppercase tracking-wider transition-colors active:scale-95 cursor-pointer ${modalBtnClass}`}
                >
                  <UserX size={15} className="shrink-0" />
                  {managedEntry.participant.isGuest
                    ? t('Gast verwijderen')
                    : t('Uit tafel verwijderen')}
                </button>

                <button
                  type="button"
                  onClick={close}
                  className={`w-full py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 font-bold text-xs uppercase tracking-wider transition-colors active:scale-95 cursor-pointer ${modalBtnClass}`}
                >
                  {t('Annuleren')}
                </button>
              </div>
            </div>
          )
        }
      </SlideMenuModal>
    </>
  );
};

export default MultiplayerPlayerList;
