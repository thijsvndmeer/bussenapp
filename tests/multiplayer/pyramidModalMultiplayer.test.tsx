import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { PyramidMatchModal } from '../../components/modals/PyramidMatchModal';
import { CardStyle, Rank, Suit, UITheme } from '../../types';

const players = [
  { id: 'p1', name: 'Alice', hand: [], drinksTaken: 0, drinksDistributed: 0, adtjes: 0, isDealer: false },
  { id: 'p2', name: 'Bob', hand: [], drinksTaken: 0, drinksDistributed: 0, adtjes: 0, isDealer: false },
];

const pendingMatches = {
  card: { id: 'c1', suit: Suit.HEARTS, rank: Rank.NINE },
  sips: 2,
  matches: [{ player: players[0], count: 1, initialCount: 1 }],
};

describe('PyramidMatchModal multiplayer options', () => {
  it('shows Victims Dock immediately and resolves on 1-tap when alwaysShowTargets=true', () => {
    const onResolveMatch = vi.fn();
    const { container } = render(
      <PyramidMatchModal
        pendingMatches={pendingMatches}
        players={players}
        cardStyle={CardStyle.MODERN}
        theme={UITheme.CLASSIC}
        onResolveMatch={onResolveMatch}
        onDismiss={vi.fn()}
        t={(k) => k}
        getSipsText={(n) => `${n} slokken`}
        alwaysShowTargets={true}
        requireTargetSelection={true}
      />
    );

    const bobTarget = container.querySelector('[data-target-player-id="p2"]');
    expect(bobTarget).not.toBeNull();

    fireEvent.click(bobTarget!);
    expect(onResolveMatch).toHaveBeenCalledWith('p1', 'p2');
  });

  it('keeps Victims Dock hidden until dragging in single-player default mode', () => {
    const { container } = render(
      <PyramidMatchModal
        pendingMatches={pendingMatches}
        players={players}
        cardStyle={CardStyle.MODERN}
        theme={UITheme.CLASSIC}
        onResolveMatch={vi.fn()}
        onDismiss={vi.fn()}
        t={(k) => k}
        getSipsText={(n) => `${n} slokken`}
      />
    );

    expect(container.querySelector('[data-target-player-id="p2"]')).toBeNull();
  });
});
