import React from 'react';
import { CardStyle, Player, UITheme } from '../../types';
import PlayingCard from '../PlayingCard';

interface OwnHandDockProps {
  player: Player | undefined;
  cardStyle?: CardStyle;
  highlightRank?: number | null;
  t: (key: string) => string;
  theme?: UITheme;
}

export const OwnHandDock: React.FC<OwnHandDockProps> = ({
  player,
  cardStyle,
  highlightRank,
  t,
  theme = UITheme.CLASSIC,
}) => {
  if (!player) return null;

  const isMetro = theme === UITheme.METRO;
  const isStars = theme === UITheme.STARS;

  return (
    <div
      className={`w-full max-w-md mx-auto px-3 py-2 flex flex-col items-center gap-1.5 ${
        isMetro
          ? 'bg-black/80 border-2 border-[var(--theme-accent,#fb7185)] rounded-none'
          : isStars
          ? 'bg-[#080b15]/85 border border-white/15 rounded-2xl backdrop-blur-xl'
          : 'bg-slate-950/75 border border-white/10 rounded-2xl backdrop-blur-md'
      }`}
    >
      <div className="w-full flex items-center justify-between px-1">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-300">
          {t('Jouw hand')}
        </span>
        <span className="text-[10px] font-bold text-amber-300 tabular-nums">
          {player.hand.length}/4
        </span>
      </div>
      {player.hand.length === 0 ? (
        <p className="text-[11px] font-bold text-slate-400 py-2">
          {t('Geen kaarten meer!')}
        </p>
      ) : (
        <div className="flex items-center justify-center gap-2 py-0.5">
          {player.hand.map((card) => {
            const isMatch = typeof highlightRank === 'number' && card.rank === highlightRank;
            return (
              <div
                key={card.id}
                className={`transition-transform duration-200 ${
                  isMatch ? '-translate-y-1.5 scale-105' : ''
                }`}
              >
                <PlayingCard
                  card={card}
                  size="sm"
                  style={cardStyle}
                  highlight={isMatch}
                  className={isMatch ? 'ring-2 ring-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.75)]' : ''}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default OwnHandDock;
