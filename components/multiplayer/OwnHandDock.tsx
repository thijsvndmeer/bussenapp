import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Card, CardStyle, Player, UITheme } from '../../types';
import { triggerHaptic } from '../../services/haptics';
import PlayingCard from '../PlayingCard';

interface OwnHandDockProps {
  player: Player | undefined;
  cardStyle?: CardStyle;
  highlightRank?: number | null;
  matchableRanks?: ReadonlySet<number>;
  onCardTap?: (card: Card) => void;
  onCardDropOnPyramid?: (card: Card, pyramidCardId: string) => void;
  onHoverPyramidCard?: (pyramidCardId: string | null) => void;
  t: (key: string) => string;
  theme?: UITheme;
}

const DRAG_THRESHOLD_PX = 8;

const findMatchingPyramidCardId = (x: number, y: number, rank: number): string | null => {
  const rankStr = String(rank);
  const els =
    typeof document.elementsFromPoint === 'function'
      ? document.elementsFromPoint(x, y)
      : (() => {
          const single = document.elementFromPoint?.(x, y);
          return single ? [single] : [];
        })();

  for (const el of els) {
    const target = el.closest?.('[data-pyramid-card="true"]') as HTMLElement | null;
    if (!target) continue;
    if (
      target.getAttribute('data-card-revealed') === 'true' &&
      target.getAttribute('data-card-distributable') !== 'false' &&
      target.getAttribute('data-card-rank') === rankStr
    ) {
      return target.getAttribute('data-card-id') || null;
    }
  }
  return null;
};

export const OwnHandDock: React.FC<OwnHandDockProps> = ({
  player,
  cardStyle,
  highlightRank,
  matchableRanks,
  onCardTap,
  onCardDropOnPyramid,
  onHoverPyramidCard,
  t,
  theme = UITheme.CLASSIC,
}) => {
  const [draggedCard, setDraggedCard] = useState<Card | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [dragTilt, setDragTilt] = useState<number>(0);

  const dragRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    card: Card;
    isDragging: boolean;
    hoveredCardId: string | null;
  } | null>(null);
  const listenersRef = useRef<{
    move: (e: PointerEvent) => void;
    up: (e: PointerEvent) => void;
    cancel: () => void;
  } | null>(null);
  const callbacksRef = useRef({ onCardTap, onCardDropOnPyramid, onHoverPyramidCard });
  callbacksRef.current = { onCardTap, onCardDropOnPyramid, onHoverPyramidCard };

  const detachListeners = () => {
    const current = listenersRef.current;
    if (!current) return;
    window.removeEventListener('pointermove', current.move);
    window.removeEventListener('pointerup', current.up);
    window.removeEventListener('pointercancel', current.cancel);
    listenersRef.current = null;
  };

  useEffect(() => {
    return () => {
      detachListeners();
      if (dragRef.current?.hoveredCardId) {
        callbacksRef.current.onHoverPyramidCard?.(null);
      }
      dragRef.current = null;
    };
  }, []);

  if (!player) return null;

  const isMetro = theme === UITheme.METRO;
  const isStars = theme === UITheme.STARS;
  const interactive = Boolean(onCardTap || onCardDropOnPyramid);

  const isCardMatch = (card: Card): boolean => {
    if (matchableRanks) return matchableRanks.has(card.rank);
    return typeof highlightRank === 'number' && card.rank === highlightRank;
  };

  const hasAnyMatch = player.hand.some(isCardMatch);

  const handleCardPointerDown = (e: React.PointerEvent, card: Card) => {
    if (!interactive) return;
    e.stopPropagation();
    detachListeners();

    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      card,
      isDragging: false,
      hoveredCardId: null,
    };

    const move = (ev: PointerEvent) => {
      const state = dragRef.current;
      if (!state) return;

      const dx = ev.clientX - state.startX;
      const dy = ev.clientY - state.startY;
      if (!state.isDragging && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        state.isDragging = true;
        setDraggedCard(state.card);
      }
      if (!state.isDragging) return;

      const vx = ev.clientX - state.lastX;
      state.lastX = ev.clientX;
      const nextTilt = Math.max(-14, Math.min(14, vx * 0.65));

      setDragPos({ x: ev.clientX, y: ev.clientY });
      setDragTilt(nextTilt);

      const matchedCardId = findMatchingPyramidCardId(ev.clientX, ev.clientY, state.card.rank);
      if (matchedCardId !== state.hoveredCardId) {
        state.hoveredCardId = matchedCardId;
        callbacksRef.current.onHoverPyramidCard?.(matchedCardId);
        if (matchedCardId) {
          triggerHaptic('tick');
        }
      }
    };

    const finishDrag = (isCancel: boolean) => {
      detachListeners();
      const state = dragRef.current;
      dragRef.current = null;

      setDraggedCard(null);
      setDragPos(null);
      setDragTilt(0);
      callbacksRef.current.onHoverPyramidCard?.(null);

      if (!state || isCancel) return;
      if (state.isDragging) {
        if (state.hoveredCardId) {
          triggerHaptic('tick');
          callbacksRef.current.onCardDropOnPyramid?.(state.card, state.hoveredCardId);
        }
      } else {
        triggerHaptic('tick');
        callbacksRef.current.onCardTap?.(state.card);
      }
    };

    const up = () => finishDrag(false);
    const cancel = () => finishDrag(true);

    listenersRef.current = { move, up, cancel };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  return (
    <>
      <div
        className={`w-full max-w-md mx-auto px-3 py-2 flex flex-col items-center gap-1.5 ${
          isMetro
            ? 'bg-black/80 border-2 border-[var(--theme-accent,#fb7185)] rounded-none'
            : isStars
            ? 'bg-[#080b15]/85 border border-white/15 rounded-2xl backdrop-blur-xl'
            : 'bg-slate-950/75 border border-white/10 rounded-2xl backdrop-blur-md'
        }`}
      >
        <div className="w-full flex items-center justify-between gap-2 px-1">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-300 shrink-0">
            {t('Jouw hand')}
          </span>
          <div className="flex items-center gap-2 min-w-0">
            {hasAnyMatch && interactive && (
              <span className="text-[9px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 rounded-full truncate">
                {t('Tik of sleep naar piramide')}
              </span>
            )}
            <span className="text-[10px] font-bold text-amber-300 tabular-nums shrink-0">
              {player.hand.length}/4
            </span>
          </div>
        </div>
        {player.hand.length === 0 ? (
          <p className="text-[11px] font-bold text-slate-400 py-2">
            {t('Geen kaarten meer!')}
          </p>
        ) : (
          <div className="flex items-center justify-center gap-2 py-0.5">
            {player.hand.map((card) => {
              const isMatch = isCardMatch(card);
              const isThisDragged = draggedCard?.id === card.id;
              return (
                <div
                  key={card.id}
                  data-hand-card="true"
                  data-card-rank={card.rank}
                  data-matchable={isMatch ? 'true' : 'false'}
                  onPointerDown={isMatch && interactive ? (e) => handleCardPointerDown(e, card) : undefined}
                  className={`transition-all duration-200 ${
                    isMatch
                      ? `${interactive ? 'touch-none select-none cursor-grab active:cursor-grabbing' : ''} ${
                          isThisDragged ? 'opacity-25 scale-95' : '-translate-y-1.5 scale-105'
                        }`
                      : hasAnyMatch
                      ? 'opacity-75'
                      : ''
                  }`}
                >
                  <PlayingCard
                    card={card}
                    size="sm"
                    style={cardStyle}
                    highlight={isMatch}
                    className={
                      isMatch
                        ? 'ring-2 ring-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.75)] pointer-events-none'
                        : 'pointer-events-none'
                    }
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
      {draggedCard && dragPos && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed z-[999] pointer-events-none"
              style={{
                left: dragPos.x,
                top: dragPos.y,
                transform: `translate(-50%, -75%) rotate(${dragTilt}deg) scale(1.08)`,
              }}
            >
              <PlayingCard
                card={draggedCard}
                size="sm"
                style={cardStyle}
                highlight
                className="ring-2 ring-emerald-300 shadow-[0_18px_40px_rgba(52,211,153,0.65)]"
              />
            </div>,
            document.body
          )
        : null}
    </>
  );
};

export default OwnHandDock;
