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
  it('shows only other players as targets, uses "Jij hebt deze kaart", and resolves on 1-tap', () => {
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
        localPlayerId="p1"
      />
    );

    expect(container.querySelector('[data-target-player-id="p1"]')).toBeNull();
    const bobTarget = container.querySelector('[data-target-player-id="p2"]');
    expect(bobTarget).not.toBeNull();
    expect(container.textContent).toContain('Jij hebt deze kaart');
    expect(container.textContent).not.toContain('Alice heeft deze kaart');
    expect(container.textContent).toContain('Tik op wie moet drinken');
    expect(container.textContent).not.toContain('Jouw match');

    fireEvent.click(bobTarget!);
    expect(onResolveMatch).toHaveBeenCalledWith('p1', 'p2');
  });

  it('resolves 1-tap for selected source matcher when multiple matchers are shown in multiplayer', () => {
    const onResolveMatch = vi.fn();
    const multiMatch = {
      card: { id: 'c_multi', suit: Suit.HEARTS, rank: Rank.TEN },
      sips: 2,
      matches: [
        { player: players[0], count: 1, initialCount: 1 },
        { player: players[1], count: 2, initialCount: 2 },
      ],
    };
    const { container } = render(
      <PyramidMatchModal
        pendingMatches={multiMatch}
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

  it('does not auto-dismiss a second match modal after previous isClosing transition and allows outside/X dismiss after mount guard', () => {
    vi.useFakeTimers();
    try {
      const onDismiss = vi.fn();
      const firstProps = {
        pendingMatches,
        players,
        cardStyle: CardStyle.MODERN,
        theme: UITheme.CLASSIC,
        onResolveMatch: vi.fn(),
        onDismiss,
        t: (k: string) => k,
        getSipsText: (n: number) => `${n} slokken`,
        alwaysShowTargets: true,
        requireTargetSelection: true,
        localPlayerId: 'p1',
      };

      const { rerender, container } = render(<PyramidMatchModal {...firstProps} isClosing={false} />);
      // X button is available so players can dismiss and distribute to no one
      const closeBtn = container.querySelector('button svg.lucide-x')?.closest('button') as HTMLElement;
      expect(closeBtn).not.toBeNull();

      // Close first modal then open a second card
      rerender(<PyramidMatchModal {...firstProps} isClosing={true} />);
      vi.advanceTimersByTime(130);
      const secondMatch = {
        card: { id: 'c2', suit: Suit.SPADES, rank: Rank.KING },
        sips: 3,
        matches: [{ player: players[0], count: 1, initialCount: 1 }],
      };
      rerender(<PyramidMatchModal {...firstProps} pendingMatches={secondMatch} isClosing={false} />);

      // Even after 600ms, no stale timer from the previous close should fire onDismiss
      vi.advanceTimersByTime(600);
      expect(onDismiss).not.toHaveBeenCalled();

      // Tapping outside after mount guard dismisses the modal
      const backdrop = container.querySelector('.fixed.inset-0.z-50') as HTMLElement;
      fireEvent.click(backdrop);
      expect(onDismiss).toHaveBeenCalledTimes(1);

      // Clicking X also dismisses
      fireEvent.click(closeBtn);
      expect(onDismiss).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
