import { Player } from '../../types';
import { RoomParticipant } from './types';

export const resolvePlayingPlayerPhrasePool = (
  playingPlayer: Player | undefined,
  participants: RoomParticipant[],
  hostClientId: string | null,
  fallbackLang: 'nl' | 'en',
  fallbackCustomPhrases: Record<string, Partial<Record<'success' | 'failure' | 'loser', string[]>>>,
  defaultPhrases: Record<'nl' | 'en', Record<'success' | 'failure', string[]>>,
  category: 'success' | 'failure'
): { lang: 'nl' | 'en'; pool: string[] } => {
  const directParticipant = playingPlayer
    ? participants.find((p) => p.playerId === playingPlayer.id)
    : undefined;
  const ownerParticipant =
    directParticipant && !directParticipant.isGuest
      ? directParticipant
      : participants.find((p) => !p.isGuest && (p.isHost || p.clientId === hostClientId));

  if (ownerParticipant) {
    const playerLang: 'nl' | 'en' =
      ownerParticipant.language === 'en'
        ? 'en'
        : ownerParticipant.language === 'nl'
          ? 'nl'
          : fallbackLang;
    const customPool = ownerParticipant.customPhrases?.[category];
    if (customPool && customPool.length > 0) {
      return { lang: playerLang, pool: customPool };
    }
    return {
      lang: playerLang,
      pool: defaultPhrases[playerLang][category] || defaultPhrases.nl[category],
    };
  }

  const fallbackCustom = fallbackCustomPhrases[fallbackLang]?.[category];
  if (fallbackCustom && fallbackCustom.length > 0) {
    return { lang: fallbackLang, pool: fallbackCustom };
  }
  return {
    lang: fallbackLang,
    pool: defaultPhrases[fallbackLang][category] || defaultPhrases.nl[category],
  };
};
