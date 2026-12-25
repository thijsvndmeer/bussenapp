import React, { useEffect, useState } from 'react';
import { Camera, Trash2, Users } from 'lucide-react';
import { UITheme } from '../../types';
import { PlayerProfile } from '../../src/multiplayer/types';
import { SlideMenuModal } from '../modals/SlideMenuModal';

export const isDefaultMultiplayerProfileName = (name?: string | null): boolean => {
  const trimmed = (name || '').trim();
  if (!trimmed) return true;
  if (/^(player|speler)(\s*\d+)?$/i.test(trimmed)) return true;
  if (/^host$/i.test(trimmed)) return true;
  return false;
};

export const needsMultiplayerProfileSetup = (
  profile: Pick<PlayerProfile, 'name' | 'image'>
): boolean => {
  const hasCustomImage = Boolean(profile.image && profile.image.trim().length > 0);
  return isDefaultMultiplayerProfileName(profile.name) && !hasCustomImage;
};

export interface MultiplayerProfileModalProps {
  isOpen: boolean;
  roomCode?: string | null;
  initialName?: string;
  image: string | null;
  onPickPhoto: () => void;
  onClearPhoto: () => void;
  onConfirm: (name: string) => void;
  onCancel: () => void;
  t: (key: string) => string;
  theme?: UITheme;
}

export const MultiplayerProfileModal: React.FC<MultiplayerProfileModalProps> = React.memo(({
  isOpen,
  roomCode = null,
  initialName = '',
  image,
  onPickPhoto,
  onClearPhoto,
  onConfirm,
  onCancel,
  t,
  theme = UITheme.CLASSIC,
}) => {
  const [draftName, setDraftName] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setDraftName(isDefaultMultiplayerProfileName(initialName) ? '' : initialName.trim().slice(0, 12));
  }, [isOpen, initialName]);

  const trimmed = draftName.trim().slice(0, 12);
  const canSubmit = trimmed.length > 0;
  const isMetro = theme === UITheme.METRO;
  const isStars = theme === UITheme.STARS;

  const surfaceClass = isMetro
    ? 'bg-black border-2 border-white rounded-none shadow-[8px_8px_0_rgba(0,0,0,0.95)]'
    : isStars
    ? 'bg-[#0a0d18]/95 border border-white/20 rounded-3xl shadow-[0_24px_60px_rgba(0,0,0,0.75)]'
    : 'bg-slate-900/95 border border-white/15 rounded-3xl shadow-2xl';

  const btnShapeClass = isMetro ? 'rounded-none' : 'rounded-xl';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm(trimmed);
  };

  return (
    <SlideMenuModal
      isOpen={isOpen}
      onClose={onCancel}
      zIndex="z-[105]"
      className={`w-full max-w-sm m-4 p-6 ${surfaceClass} backdrop-blur-xl`}
      backdropClassName="bg-black/75 backdrop-blur-sm"
    >
      {({ close }) => (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="text-center space-y-1.5">
            {roomCode && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[10px] font-mono font-black uppercase tracking-[0.2em] border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 ${
                  isMetro ? 'rounded-none' : 'rounded-full'
                }`}
              >
                <Users size={11} className="shrink-0" />
                {t('Kamer')} {roomCode}
              </span>
            )}
            <h3 className="text-xl font-black text-white tracking-tight">
              {t('Stel je profiel in')}
            </h3>
            <p className="text-xs text-slate-300 leading-snug">
              {t('Kies je naam en profielfoto voordat je deelneemt aan de tafel.')}
            </p>
          </div>

          <div className="flex flex-col items-center gap-2.5">
            <button
              type="button"
              data-mp-profile-avatar-btn="true"
              onClick={onPickPhoto}
              aria-label={t('Profielfoto kiezen')}
              className={`relative w-20 h-20 flex items-center justify-center border-2 border-white/25 bg-slate-800/90 hover:border-emerald-400/70 transition-all active:scale-95 overflow-visible cursor-pointer ${
                isMetro ? 'rounded-none' : 'rounded-full'
              }`}
            >
              <span
                className={`w-full h-full flex items-center justify-center overflow-hidden ${
                  isMetro ? 'rounded-none' : 'rounded-full'
                }`}
              >
                {image ? (
                  <img src={image} alt="" className="w-full h-full object-cover" />
                ) : trimmed ? (
                  <span className="text-3xl font-black text-white uppercase select-none">
                    {trimmed[0]}
                  </span>
                ) : (
                  <Camera size={28} className="text-slate-300" />
                )}
              </span>
              <span
                aria-hidden="true"
                className={`absolute -bottom-1 -right-1 w-7 h-7 bg-emerald-500 border-2 border-slate-900 text-slate-950 flex items-center justify-center shadow-lg ${
                  isMetro ? 'rounded-none' : 'rounded-full'
                }`}
              >
                <Camera size={13} strokeWidth={2.5} />
              </span>
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onPickPhoto}
                className="text-xs font-bold text-emerald-300 hover:text-emerald-200 underline underline-offset-4 cursor-pointer"
              >
                {image ? t('Foto wijzigen') : t('Foto kiezen (optioneel)')}
              </button>
              {image && (
                <button
                  type="button"
                  onClick={onClearPhoto}
                  className="inline-flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-red-300 cursor-pointer"
                >
                  <Trash2 size={12} />
                  {t('Foto verwijderen')}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mp-profile-name-input"
              className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
            >
              {t('Jouw naam')}
            </label>
            <input
              id="mp-profile-name-input"
              type="text"
              maxLength={12}
              autoFocus
              autoComplete="nickname"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder={t('Vul je naam in...')}
              className={`w-full h-12 bg-black/50 border border-slate-600 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/40 px-4 text-white text-base font-bold placeholder:text-slate-500 focus:outline-none transition-all ${btnShapeClass}`}
            />
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={close}
              className={`flex-1 py-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-sm active:scale-95 transition-all cursor-pointer ${btnShapeClass}`}
            >
              {t('Annuleren')}
            </button>
            <button
              type="submit"
              data-mp-profile-submit="true"
              disabled={!canSubmit}
              className={`flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:border-slate-700 border border-emerald-300/60 text-slate-950 font-black text-sm uppercase tracking-wider shadow-lg active:scale-95 disabled:active:scale-100 transition-all cursor-pointer disabled:cursor-not-allowed ${btnShapeClass}`}
            >
              {t('Deelnemen')}
            </button>
          </div>
        </form>
      )}
    </SlideMenuModal>
  );
});

MultiplayerProfileModal.displayName = 'MultiplayerProfileModal';
