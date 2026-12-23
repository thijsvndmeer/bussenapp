import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Lock,
  LogOut,
  MapPin,
  Play,
  Plus,
  QrCode,
  Radio,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { UITheme } from '../../types';
import { PlayerAvatar } from '../../src/components/ui/PlayerAvatar';
import { useMultiplayerStore } from '../../src/multiplayer/useMultiplayerStore';
import { mpSession } from '../../src/multiplayer/sessionManager';
import { MAX_MULTIPLAYER_PLAYERS, SyncedGameSettings, normalizeRoomCode } from '../../src/multiplayer/types';

interface MultiplayerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartMultiplayerGame: () => void;
  onHostCreated?: () => void;
  onJoinedRoom?: () => void;
  onLeaveRoom?: () => void;
  initialSettings?: Partial<SyncedGameSettings>;
  defaultPlayerName?: string;
  initialJoinCode?: string | null;
  initialJoinSecret?: string | null;
  t: (key: string) => string;
  theme?: UITheme;
}

function legacyCopy(text: string): boolean {
  const prevFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    prevFocus?.focus?.({ preventScroll: true });
  }
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  isOpen,
  onClose,
  onStartMultiplayerGame,
  onHostCreated,
  onJoinedRoom,
  onLeaveRoom,
  initialSettings,
  defaultPlayerName,
  initialJoinCode,
  initialJoinSecret,
  t,
  theme = UITheme.CLASSIC,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const lastCopyMsgRef = useRef('');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoEnteredRef = useRef(false);

  const role = useMultiplayerStore((s) => s.role);
  const status = useMultiplayerStore((s) => s.status);
  const brokerCount = useMultiplayerStore((s) => s.brokerCount);
  const roomCode = useMultiplayerStore((s) => s.roomCode);
  const locked = useMultiplayerStore((s) => s.locked);
  const profile = useMultiplayerStore((s) => s.profile);
  const participants = useMultiplayerStore((s) => s.participants);
  const nearbyLobbies = useMultiplayerStore((s) => s.nearbyLobbies);
  const nearbyStatus = useMultiplayerStore((s) => s.nearbyStatus);
  const error = useMultiplayerStore((s) => s.error);

  const [nameInput, setNameInput] = useState(profile.name || defaultPlayerName || '');
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode || '');
  const [guestNameInput, setGuestNameInput] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copyAnnouncement, setCopyAnnouncement] = useState('');

  const isMetro = theme === UITheme.METRO;
  const isStars = theme === UITheme.STARS;
  const isBeer = theme === UITheme.BEER;
  const isCalm = theme === UITheme.CALM;

  // Open/close native <dialog> and automatically discover/create a shared nearby room
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }

      const currentProfile = useMultiplayerStore.getState().profile;
      const resolvedName = (currentProfile.name || defaultPlayerName || '').trim().slice(0, 12);
      setNameInput(resolvedName);

      if (useMultiplayerStore.getState().role === 'idle' && !autoEnteredRef.current) {
        autoEnteredRef.current = true;
        onHostCreated?.();
        if (initialJoinCode) {
          const code = normalizeRoomCode(initialJoinCode);
          setJoinCodeInput(code);
          onJoinedRoom?.();
          void mpSession.joinRoom(code, initialJoinSecret ?? undefined, resolvedName ? { name: resolvedName } : undefined);
        } else {
          void mpSession.enterNearbyMultiplayer(
            initialSettings,
            resolvedName ? { name: resolvedName } : undefined
          );
        }
      }
    } else {
      autoEnteredRef.current = false;
      if (dialog.open) dialog.close();
      if (useMultiplayerStore.getState().role === 'idle') {
        void mpSession.stopNearbyScan();
      }
    }
  }, [isOpen, initialJoinCode, initialJoinSecret]);

  // Fallback light-dismiss for browsers lacking `closedby` (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Generate QR SVG lazily when toggled on
  useEffect(() => {
    if (!showQr || !roomCode) {
      setQrSvg('');
      return;
    }
    let cancelled = false;
    const url = mpSession.getInviteUrl();
    if (!url) return;
    import('qrcode')
      .then((QRCode) => QRCode.toString(url, { type: 'svg', margin: 1, width: 180, color: { dark: '#0f172a', light: '#ffffff' } }))
      .then((svg) => {
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => {
        if (!cancelled) setQrSvg('');
      });
    return () => {
      cancelled = true;
    };
  }, [showQr, roomCode, locked]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    onClose();
  };

  const commitName = () => {
    const trimmed = nameInput.trim().slice(0, 12);
    if (trimmed) {
      mpSession.updateLocalProfile({ name: trimmed });
    }
    return trimmed || 'Player';
  };

  const handleHostNewClick = async () => {
    const name = commitName();
    onHostCreated?.();
    await mpSession.hostRoom(initialSettings, { name });
  };

  const handleJoinClick = async (code: string, secret?: string) => {
    const name = commitName();
    onJoinedRoom?.();
    await mpSession.joinRoom(code, secret, { name });
    setJoinCodeInput('');
  };

  const handleAddGuest = () => {
    const g = guestNameInput.trim().slice(0, 12);
    if (!g) return;
    mpSession.addGuest(g);
    setGuestNameInput('');
  };

  const handleCopyInvite = async () => {
    const text = mpSession.getInviteUrl() || roomCode || '';
    if (!text) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = legacyCopy(text);
    }

    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    let msg = ok ? t('Gekopieerd') : t('Kopiëren mislukt');
    if (msg === lastCopyMsgRef.current) msg += '\u00A0';
    lastCopyMsgRef.current = msg;
    setCopyStatus(ok ? 'copied' : 'failed');
    setCopyAnnouncement('');
    requestAnimationFrame(() => setCopyAnnouncement(msg));

    copyTimerRef.current = setTimeout(() => {
      setCopyStatus('idle');
      setCopyAnnouncement('');
    }, 2000);
  };

  const surfaceClass = isMetro
    ? 'bg-[#0b0b0c] border-2 border-[var(--theme-accent,#fb7185)] rounded-none shadow-[8px_8px_0_rgba(0,0,0,1)] font-mono'
    : isStars
    ? 'bg-[#070a14]/95 border border-white/20 border-t-white/40 rounded-3xl shadow-[0_24px_60px_rgba(0,0,0,0.9)] backdrop-blur-2xl'
    : isBeer
    ? 'bg-gradient-to-b from-[#042d14] to-[#02190b] border-2 border-amber-500/40 rounded-3xl shadow-[0_24px_60px_rgba(0,0,0,0.85)]'
    : isCalm
    ? 'bg-[#0b0d19]/95 border border-white/15 rounded-[2rem] shadow-[0_24px_60px_rgba(0,0,0,0.8)] backdrop-blur-2xl'
    : 'bg-slate-900/95 border border-white/15 rounded-3xl shadow-[0_24px_60px_rgba(0,0,0,0.85)] backdrop-blur-xl';

  const isOnline = status === 'connected' && brokerCount > 0;
  const otherNearbyLobbies = nearbyLobbies.filter((b) => b.roomCode !== roomCode);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
      {...({ closedby: 'any' } as any)}
      className="m-auto w-[min(94vw,440px)] max-h-[88dvh] bg-transparent p-0 text-white backdrop:bg-black/70 backdrop:backdrop-blur-sm overflow-visible"
    >
      <div className={`w-full max-h-[88dvh] overflow-y-auto p-5 flex flex-col gap-4 ${surfaceClass}`}>
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-9 h-9 flex items-center justify-center shrink-0 ${isMetro ? 'bg-[var(--theme-accent,#fb7185)] text-black rounded-none' : 'bg-white/10 border border-white/15 rounded-xl text-white'}`}>
              <Radio size={18} className={status === 'scanning' || status === 'connecting' ? 'animate-pulse text-emerald-400' : 'text-emerald-300'} />
            </div>
            <div className="min-w-0">
              <h1 id={titleId} className="text-lg font-black uppercase tracking-wider leading-tight truncate">
                {t('Multiplayer')}
              </h1>
              <p className="text-[11px] text-slate-400 font-bold uppercase tracking-widest leading-tight">
                {role === 'idle'
                  ? t('Automatisch verbinden...')
                  : `${t('Kamer')} ${roomCode || ''}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label={t('Sluiten')}
            className={`w-9 h-9 flex items-center justify-center shrink-0 cursor-pointer transition-colors ${isMetro ? 'border-2 border-zinc-600 text-zinc-200 hover:border-white' : 'rounded-full bg-white/10 hover:bg-white/20 text-slate-200'}`}
          >
            <X size={18} />
          </button>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-950/60 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-red-200">
            <span className="min-w-0">{t(error)}</span>
            <button
              type="button"
              onClick={async () => {
                await mpSession.leaveRoom();
                const name = commitName();
                onHostCreated?.();
                void mpSession.enterNearbyMultiplayer(initialSettings, { name });
              }}
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[10px] font-black uppercase tracking-wider text-white shrink-0 cursor-pointer"
            >
              {t('Opnieuw proberen')}
            </button>
          </div>
        )}

        {/* BRIEF AUTO-SCAN / CONNECTING VIEW */}
        {role === 'idle' && (
          <div className="flex flex-col gap-4 py-2">
            <div className="rounded-2xl border border-white/10 bg-black/30 p-6 flex flex-col items-center justify-center gap-3 text-center">
              <div className="relative flex h-12 w-12 items-center justify-center">
                <span className="mp-radar-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400/50" />
                <Wifi size={24} className="relative text-emerald-300" />
              </div>
              <p className="text-sm font-black uppercase tracking-wider text-white">
                {t('Zoeken naar tafel in de buurt...')}
              </p>
              <p className="text-xs text-slate-400 font-medium">
                {t('Maakt automatisch verbinding of opent direct een tafel.')}
              </p>
            </div>

            <button
              type="button"
              onClick={handleHostNewClick}
              className="w-full py-3 rounded-xl border border-white/15 bg-white/10 hover:bg-white/15 text-xs font-black uppercase tracking-widest text-white cursor-pointer"
            >
              {t('Direct eigen tafel maken')}
            </button>
          </div>
        )}

        {/* UNIFIED DYNAMIC ROOM VIEW */}
        {role !== 'idle' && (
          <div className="flex flex-col gap-3.5">
            {/* Inline Editable Player Name */}
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 shrink-0">
                {t('Jouw naam')}
              </label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => e.key === 'Enter' && commitName()}
                maxLength={12}
                placeholder={t('Naam...')}
                className="flex-1 min-w-0 rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-sm font-bold text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {/* Compact Room Code + Share / QR / Lock Bar */}
            <div className="rounded-2xl border border-white/10 bg-black/30 p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isOnline ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`} />
                  <div className="min-w-0">
                    <span className="font-mono text-2xl font-black tracking-[0.2em] text-white leading-none block">
                      {roomCode || '----'}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      {brokerCount === 0
                        ? t('Server verbinden...')
                        : isOnline
                        ? locked
                          ? t('Vergrendeld (auto-join uit)')
                          : t('Open (auto-join aan)')
                        : t('Verbinden...')}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="relative inline-flex items-center">
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      aria-label={t('Kopieer uitnodigingslink')}
                      className="min-w-[36px] min-h-[36px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer"
                    >
                      {copyStatus === 'copied' ? <Check size={16} className="text-emerald-400" /> : <Copy size={16} />}
                    </button>
                    <span
                      role="status"
                      className={`absolute -bottom-7 right-0 whitespace-nowrap rounded-md bg-slate-950 px-2 py-0.5 text-[10px] font-bold text-white border border-white/15 transition-opacity pointer-events-none ${
                        copyAnnouncement ? 'opacity-100' : 'opacity-0'
                      }`}
                    >
                      {copyAnnouncement}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQr((v) => !v)}
                    aria-label={t('QR-code')}
                    className={`min-w-[36px] min-h-[36px] rounded-xl border flex items-center justify-center cursor-pointer ${
                      showQr ? 'bg-white text-slate-950 border-white' : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                    }`}
                  >
                    <QrCode size={16} />
                  </button>
                  {role === 'host' && (
                    <button
                      type="button"
                      onClick={() => mpSession.toggleLock()}
                      aria-label={locked ? t('Ontgrendel tafel') : t('Vergrendel tafel')}
                      className={`min-w-[36px] min-h-[36px] rounded-xl border flex items-center justify-center cursor-pointer ${
                        locked ? 'bg-amber-500/25 border-amber-400/50 text-amber-300' : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                      }`}
                    >
                      {locked ? <Lock size={16} /> : <Unlock size={16} />}
                    </button>
                  )}
                </div>
              </div>

              {showQr && qrSvg && (
                <div className="flex flex-col items-center gap-2 pt-2 border-t border-white/10">
                  <div
                    className="rounded-xl bg-white p-2 shadow-inner"
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    {t('Scan om direct mee te doen')}
                  </p>
                </div>
              )}
            </div>

            {/* Live Players List */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                  <Users size={13} />
                  {t('Spelers')} ({participants.length}/{MAX_MULTIPLAYER_PLAYERS})
                </span>
                {brokerCount === 0 ? (
                  <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1 font-mono">
                    <Wifi size={11} className="animate-pulse" />
                    {t('Server verbinden...')}
                  </span>
                ) : nearbyStatus.wifiIpHash ? (
                  <span className="text-[10px] font-bold text-emerald-300 flex items-center gap-1 font-mono">
                    <Wifi size={11} />
                    {t('Wi-Fi actief')} #{nearbyStatus.wifiIpHash.slice(-4)}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
                {participants.map((p) => (
                  <div
                    key={p.playerId}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white/5 border border-white/10 px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <PlayerAvatar
                          player={{
                            id: p.playerId,
                            name: p.name,
                            hand: [],
                            drinksTaken: 0,
                            drinksDistributed: 0,
                            adtjes: 0,
                            isDealer: false,
                            avatarColor: p.avatarColor,
                            image: p.image,
                          }}
                          size="custom"
                          className="w-8 h-8 text-xs"
                          theme={theme}
                        />
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-slate-900 ${
                            p.connected ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                          {p.name}
                          {p.isHost && <Crown size={12} className="text-amber-400 shrink-0" />}
                        </p>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {p.isGuest ? t('Gast (op host)') : p.connected ? t('Online') : t('Offline')}
                        </p>
                      </div>
                    </div>
                    {role === 'host' && !p.isHost && (
                      <button
                        type="button"
                        onClick={() => (p.isGuest ? mpSession.removeGuest(p.playerId) : mpSession.kickParticipant(p.clientId))}
                        aria-label={`${t('Verwijder')} ${p.name}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer shrink-0"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {role === 'host' && participants.length < MAX_MULTIPLAYER_PLAYERS && (
                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    type="text"
                    value={guestNameInput}
                    onChange={(e) => setGuestNameInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddGuest()}
                    maxLength={12}
                    placeholder={t('Gast toevoegen (lege batterij)...')}
                    className="flex-1 min-w-0 rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs font-bold text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="button"
                    disabled={!guestNameInput.trim()}
                    onClick={handleAddGuest}
                    aria-label={t('Gast toevoegen')}
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white disabled:opacity-40 cursor-pointer shrink-0 flex items-center gap-1 text-xs font-bold"
                  >
                    <UserPlus size={14} />
                  </button>
                </div>
              )}
            </div>

            {/* Other nearby tables surfaced directly for 1-tap switch */}
            {otherNearbyLobbies.length > 0 && (
              <div className="flex flex-col gap-1.5 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-2.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300 px-1">
                  {t('Andere tafel in de buurt')}
                </span>
                {otherNearbyLobbies.map((lobby) => (
                  <button
                    key={lobby.roomCode}
                    type="button"
                    disabled={lobby.locked || lobby.started}
                    onClick={() => handleJoinClick(lobby.roomCode, lobby.roomSecret)}
                    className="w-full flex items-center justify-between rounded-xl bg-black/30 hover:bg-black/45 border border-white/10 px-3 py-2 text-left text-xs disabled:opacity-50 cursor-pointer"
                  >
                    <span className="font-bold text-white truncate">
                      {lobby.hostName} ({lobby.roomCode})
                    </span>
                    <span className="font-black uppercase text-emerald-300 shrink-0">
                      {lobby.playerCount}/{lobby.maxPlayers} · {t('Deelnemen')}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Primary Start Action — ANY connected player can start once >=2 players are in! */}
            {participants.length >= 2 ? (
              <button
                type="button"
                onClick={() => {
                  onStartMultiplayerGame();
                  dialogRef.current?.close();
                }}
                className={`w-full py-3.5 font-black text-sm uppercase tracking-widest flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all ${
                  isMetro
                    ? 'bg-[var(--theme-accent,#fb7185)] text-slate-950 border-2 border-white shadow-[4px_4px_0_rgba(0,0,0,0.9)]'
                    : isBeer
                    ? 'rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 shadow-lg'
                    : 'rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-lg'
                }`}
              >
                <Play size={18} fill="currentColor" />
                {t('Start Multiplayer')}
              </button>
            ) : (
              <div className="w-full py-3 px-4 rounded-2xl bg-white/5 border border-white/10 text-center text-xs font-bold text-slate-300 animate-pulse">
                {t('Open Multiplayer op een andere telefoon om samen te spelen')}
              </div>
            )}

            {/* Collapsible Code / Switch Table / 4G Nearby */}
            <div className="rounded-xl border border-white/10 bg-black/20 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowMoreOptions((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-400 hover:text-white cursor-pointer"
              >
                <span>{t('Code / Andere tafel / 4G')}</span>
                {showMoreOptions ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {showMoreOptions && (
                <div className="px-3 pb-3 pt-1 flex flex-col gap-2.5 border-t border-white/10">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(normalizeRoomCode(e.target.value))}
                      placeholder="K7MP"
                      maxLength={6}
                      className="flex-1 min-w-0 rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-center font-mono text-sm font-black uppercase tracking-[0.25em] text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400"
                    />
                    <button
                      type="button"
                      disabled={joinCodeInput.length < 4}
                      onClick={() => handleJoinClick(joinCodeInput)}
                      className="px-3.5 py-2 rounded-xl bg-white text-slate-950 font-black text-xs uppercase tracking-wider disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      {t('Join')}
                    </button>
                  </div>

                  {nearbyStatus.geoStatus !== 'granted' && (
                    <button
                      type="button"
                      onClick={() => void mpSession.enableGeoNearby()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 py-2 text-[11px] font-bold text-slate-200 cursor-pointer"
                    >
                      <MapPin size={13} />
                      {nearbyStatus.geoStatus === 'denied'
                        ? t('Locatie geweigerd — gebruik kamercode')
                        : t('Locatie aanzetten voor 4G/5G in de buurt')}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleHostNewClick}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 py-2 text-[11px] font-bold text-slate-200 cursor-pointer"
                  >
                    <Plus size={13} />
                    {t('Nieuwe aparte tafel')}
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onLeaveRoom?.();
                void mpSession.leaveRoom();
                dialogRef.current?.close();
              }}
              className="w-full py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-red-300 hover:bg-red-500/10 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut size={14} />
              {t('Tafel verlaten')}
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
};

export default MultiplayerModal;
