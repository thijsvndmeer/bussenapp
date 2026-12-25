import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { BusWinOverlay } from '../../components/BusWinOverlay';
import { Player, UITheme } from '../../types';

const alice: Player = {
  id: 'p1',
  name: 'Alice',
  hand: [],
  drinksTaken: 0,
  drinksDistributed: 0,
  adtjes: 0,
  isDealer: false,
};

const enT = (key: string) => {
  const map: Record<string, string> = {
    'Je mag uit de bus! 🎉': 'You can leave the bus! 🎉',
    'Jullie mogen uit de bus! 🎉': 'You can leave the bus! 🎉',
  };
  return map[key] || key;
};

describe('BusWinOverlay device-relevant copy', () => {
  it('keeps single-player first-try and multi-try copy unchanged', () => {
    const { container, rerender } = render(
      <BusWinOverlay
        busPassengers={[alice]}
        busCardsLength={5}
        busLengthSetting={5}
        busAttempts={1}
        busSipsTaken={0}
        theme={UITheme.CLASSIC}
        lang="en"
        t={enT}
        isMultiplayer={false}
      />
    );
    expect(container.textContent).toContain('You can leave the bus! 🎉');
    expect(container.textContent).toContain('Well done, you got out on the first try!');

    rerender(
      <BusWinOverlay
        busPassengers={[alice]}
        busCardsLength={5}
        busLengthSetting={5}
        busAttempts={2}
        busSipsTaken={4}
        theme={UITheme.CLASSIC}
        lang="en"
        t={enT}
        isMultiplayer={false}
      />
    );
    expect(container.textContent).toContain('Double check if Alice really drank 4 sips');
  });

  it('shows self leave-bus and well-done on bus passenger device on first try, and second-person double-check on multi-try', () => {
    const { container, rerender } = render(
      <BusWinOverlay
        busPassengers={[alice]}
        busCardsLength={5}
        busLengthSetting={5}
        busAttempts={1}
        busSipsTaken={0}
        theme={UITheme.CLASSIC}
        lang="en"
        t={enT}
        isMultiplayer={true}
        isLocalInBus={true}
      />
    );
    expect(container.textContent).toContain('You can leave the bus! 🎉');
    expect(container.textContent).toContain('Well done, you got out on the first try!');

    rerender(
      <BusWinOverlay
        busPassengers={[alice]}
        busCardsLength={5}
        busLengthSetting={5}
        busAttempts={2}
        busSipsTaken={3}
        theme={UITheme.CLASSIC}
        lang="en"
        t={enT}
        isMultiplayer={true}
        isLocalInBus={true}
      />
    );
    expect(container.textContent).toContain('You can leave the bus! 🎉');
    expect(container.textContent).toContain('Double check if you really drank 3 sips');
    expect(container.textContent).not.toContain('Well done');
  });

  it('shows third-person leave-bus and always shows double-check (never well-done) on spectator devices', () => {
    const { container, rerender } = render(
      <BusWinOverlay
        busPassengers={[alice]}
        busCardsLength={5}
        busLengthSetting={5}
        busAttempts={1}
        busSipsTaken={0}
        theme={UITheme.CLASSIC}
        lang="en"
        t={enT}
        isMultiplayer={true}
        isLocalInBus={false}
      />
    );
    expect(container.textContent).not.toContain('You can leave the bus! 🎉');
    expect(container.textContent).toContain('Alice can leave the bus! 🎉');
    expect(container.textContent).not.toContain('Well done');
    expect(container.textContent).not.toContain('Double check');
    expect(container.textContent).not.toContain('0 sips');

    rerender(
      <BusWinOverlay
        busPassengers={[alice]}
        busCardsLength={5}
        busLengthSetting={5}
        busAttempts={3}
        busSipsTaken={5}
        theme={UITheme.CLASSIC}
        lang="nl"
        t={(k) => k}
        isMultiplayer={true}
        isLocalInBus={false}
      />
    );
    expect(container.textContent).toContain('Alice mag uit de bus! 🎉');
    expect(container.textContent).toContain('Controleer nog even of Alice echt 5 slokken heeft gedronken');
  });
});
