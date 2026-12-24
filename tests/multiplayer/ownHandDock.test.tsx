import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { OwnHandDock } from '../../components/multiplayer/OwnHandDock';
import { CardStyle, Rank, Suit, UITheme } from '../../types';

const player = {
  id: 'p1',
  name: 'Alice',
  hand: [
    { id: 'h1', suit: Suit.HEARTS, rank: Rank.NINE },
    { id: 'h2', suit: Suit.SPADES, rank: Rank.KING },
  ],
  drinksTaken: 0,
  drinksDistributed: 0,
  adtjes: 0,
  isDealer: false,
};

afterEach(() => {
  vi.restoreAllMocks();
  document.querySelectorAll('[data-pyramid-card="true"]').forEach((el) => el.remove());
});

describe('OwnHandDock multiplayer tap and drag', () => {
  it('highlights only matchable cards and shows the tap/drag hint when a match exists', () => {
    const { container } = render(
      <OwnHandDock
        player={player}
        cardStyle={CardStyle.MODERN}
        theme={UITheme.CLASSIC}
        matchableRanks={new Set([Rank.NINE])}
        onCardTap={vi.fn()}
        onCardDropOnPyramid={vi.fn()}
        t={(k) => k}
      />
    );

    const nineCard = container.querySelector('[data-hand-card="true"][data-card-rank="9"]');
    const kingCard = container.querySelector('[data-hand-card="true"][data-card-rank="13"]');
    expect(nineCard?.getAttribute('data-matchable')).toBe('true');
    expect(kingCard?.getAttribute('data-matchable')).toBe('false');
    expect(container.textContent).toContain('Tik of sleep naar piramide');
    expect(container.querySelector('.animate-pulse')).toBeNull();
  });

  it('invokes onCardTap for matching cards and ignores taps on non-matching cards', () => {
    const onCardTap = vi.fn();
    const { container } = render(
      <OwnHandDock
        player={player}
        cardStyle={CardStyle.MODERN}
        theme={UITheme.CLASSIC}
        matchableRanks={new Set([Rank.NINE])}
        onCardTap={onCardTap}
        onCardDropOnPyramid={vi.fn()}
        t={(k) => k}
      />
    );

    const kingCard = container.querySelector('[data-hand-card="true"][data-card-rank="13"]')!;
    fireEvent.pointerDown(kingCard, { clientX: 50, clientY: 500 });
    fireEvent.pointerUp(window, { clientX: 50, clientY: 500 });
    expect(onCardTap).not.toHaveBeenCalled();

    const nineCard = container.querySelector('[data-hand-card="true"][data-card-rank="9"]')!;
    fireEvent.pointerDown(nineCard, { clientX: 100, clientY: 500 });
    fireEvent.pointerUp(window, { clientX: 102, clientY: 499 });
    expect(onCardTap).toHaveBeenCalledTimes(1);
    expect(onCardTap).toHaveBeenCalledWith(player.hand[0]);
  });

  it('drags a matching card onto a revealed matching pyramid card and triggers onCardDropOnPyramid', () => {
    const pyramidTarget = document.createElement('div');
    pyramidTarget.setAttribute('data-pyramid-card', 'true');
    pyramidTarget.setAttribute('data-card-id', 'pyr-9');
    pyramidTarget.setAttribute('data-card-rank', String(Rank.NINE));
    pyramidTarget.setAttribute('data-card-revealed', 'true');
    document.body.appendChild(pyramidTarget);

    const origElementsFromPoint = document.elementsFromPoint;
    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: vi.fn((x: number, y: number) => (x === 200 && y === 200 ? [pyramidTarget] : [])),
    });

    const onCardTap = vi.fn();
    const onCardDropOnPyramid = vi.fn();
    const onHoverPyramidCard = vi.fn();

    const { container } = render(
      <OwnHandDock
        player={player}
        cardStyle={CardStyle.MODERN}
        theme={UITheme.CLASSIC}
        matchableRanks={new Set([Rank.NINE])}
        onCardTap={onCardTap}
        onCardDropOnPyramid={onCardDropOnPyramid}
        onHoverPyramidCard={onHoverPyramidCard}
        t={(k) => k}
      />
    );

    const nineCard = container.querySelector('[data-hand-card="true"][data-card-rank="9"]')!;
    fireEvent.pointerDown(nineCard, { clientX: 100, clientY: 500 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 200 });
    fireEvent.pointerUp(window, { clientX: 200, clientY: 200 });

    expect(onHoverPyramidCard).toHaveBeenCalledWith('pyr-9');
    expect(onHoverPyramidCard).toHaveBeenLastCalledWith(null);
    expect(onCardDropOnPyramid).toHaveBeenCalledTimes(1);
    expect(onCardDropOnPyramid).toHaveBeenCalledWith(player.hand[0], 'pyr-9');
    expect(onCardTap).not.toHaveBeenCalled();

    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: origElementsFromPoint,
    });
  });

  it('cancels cleanly when dropped outside a matching pyramid card', () => {
    const origElementsFromPoint = document.elementsFromPoint;
    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: vi.fn(() => []),
    });

    const onCardTap = vi.fn();
    const onCardDropOnPyramid = vi.fn();
    const onHoverPyramidCard = vi.fn();

    const { container } = render(
      <OwnHandDock
        player={player}
        cardStyle={CardStyle.MODERN}
        theme={UITheme.CLASSIC}
        matchableRanks={new Set([Rank.NINE])}
        onCardTap={onCardTap}
        onCardDropOnPyramid={onCardDropOnPyramid}
        onHoverPyramidCard={onHoverPyramidCard}
        t={(k) => k}
      />
    );

    const nineCard = container.querySelector('[data-hand-card="true"][data-card-rank="9"]')!;
    fireEvent.pointerDown(nineCard, { clientX: 100, clientY: 500 });
    fireEvent.pointerMove(window, { clientX: 150, clientY: 300 });
    fireEvent.pointerUp(window, { clientX: 150, clientY: 300 });

    expect(onCardDropOnPyramid).not.toHaveBeenCalled();
    expect(onCardTap).not.toHaveBeenCalled();
    expect(onHoverPyramidCard).toHaveBeenLastCalledWith(null);

    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: origElementsFromPoint,
    });
  });

  it('ignores drops onto older revealed pyramid cards with data-card-distributable="false"', () => {
    const oldPyramidTarget = document.createElement('div');
    oldPyramidTarget.setAttribute('data-pyramid-card', 'true');
    oldPyramidTarget.setAttribute('data-card-id', 'pyr-9-old');
    oldPyramidTarget.setAttribute('data-card-rank', String(Rank.NINE));
    oldPyramidTarget.setAttribute('data-card-revealed', 'true');
    oldPyramidTarget.setAttribute('data-card-distributable', 'false');
    document.body.appendChild(oldPyramidTarget);

    const origElementsFromPoint = document.elementsFromPoint;
    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: vi.fn(() => [oldPyramidTarget]),
    });

    const onCardDropOnPyramid = vi.fn();
    const onHoverPyramidCard = vi.fn();

    const { container } = render(
      <OwnHandDock
        player={player}
        cardStyle={CardStyle.MODERN}
        theme={UITheme.CLASSIC}
        matchableRanks={new Set([Rank.NINE])}
        onCardTap={vi.fn()}
        onCardDropOnPyramid={onCardDropOnPyramid}
        onHoverPyramidCard={onHoverPyramidCard}
        t={(k) => k}
      />
    );

    const nineCard = container.querySelector('[data-hand-card="true"][data-card-rank="9"]')!;
    fireEvent.pointerDown(nineCard, { clientX: 100, clientY: 500 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 200 });
    fireEvent.pointerUp(window, { clientX: 200, clientY: 200 });

    expect(onHoverPyramidCard).not.toHaveBeenCalledWith('pyr-9-old');
    expect(onCardDropOnPyramid).not.toHaveBeenCalled();

    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: origElementsFromPoint,
    });
  });
});
