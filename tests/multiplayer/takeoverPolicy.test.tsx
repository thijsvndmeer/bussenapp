import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { TAKEOVER_OFFER_DELAY_MS, shouldAutoTakeoverActors } from '../../src/multiplayer/authority';
import { MultiplayerStatusBar } from '../../components/multiplayer/MultiplayerStatusBar';
import { useMultiplayerStore } from '../../src/multiplayer/useMultiplayerStore';
import { RoomParticipant } from '../../src/multiplayer/types';
import { UITheme } from '../../types';

const makeP = (overrides: Partial<RoomParticipant> & { clientId: string; playerId: string }): RoomParticipant => ({
  name: overrides.clientId,
  isHost: false,
  isGuest: false,
  connected: true,
  joinedAt: 1,
  lastSeenAt: 1,
  ...overrides,
});

describe('takeover policy', () => {
  const host = makeP({ clientId: 'c_host', playerId: 'mp_host', isHost: true, connected: true });
  const guest = makeP({ clientId: 'c_host', playerId: 'guest_1', isGuest: true, connected: true });
  const aliceOnline = makeP({ clientId: 'c_alice', playerId: 'mp_alice', connected: true });
  const bobOffline = makeP({ clientId: 'c_bob', playerId: 'mp_bob', connected: false });

  it('uses a 10s delay before offering manual takeover', () => {
    expect(TAKEOVER_OFFER_DELAY_MS).toBe(10_000);
  });

  it('auto-takes over only when all acting remote players are disconnected on host', () => {
    const parts = [host, guest, aliceOnline, bobOffline];

    // Bob disconnected -> auto takeover on host
    expect(shouldAutoTakeoverActors(['mp_bob'], parts, 'c_host', 'c_host')).toBe(true);
    // Not on non-host phone
    expect(shouldAutoTakeoverActors(['mp_bob'], parts, 'c_host', 'c_alice')).toBe(false);
    // Alice online -> NO auto takeover
    expect(shouldAutoTakeoverActors(['mp_alice'], parts, 'c_host', 'c_host')).toBe(false);
    // Duo with one online -> NO auto takeover
    expect(shouldAutoTakeoverActors(['mp_alice', 'mp_bob'], parts, 'c_host', 'c_host')).toBe(false);
    // Host or guest acting -> NO auto takeover
    expect(shouldAutoTakeoverActors(['mp_host'], parts, 'c_host', 'c_host')).toBe(false);
    expect(shouldAutoTakeoverActors(['guest_1'], parts, 'c_host', 'c_host')).toBe(false);
    // Empty actor list -> NO auto takeover
    expect(shouldAutoTakeoverActors([], parts, 'c_host', 'c_host')).toBe(false);
  });

  it('renders auto takeover badge on disconnect and manual button only when offered', () => {
    useMultiplayerStore.setState({
      role: 'host',
      status: 'connected',
      brokerCount: 1,
      roomCode: 'ABCD',
      participants: [host, bobOffline],
      hostTakeoverActive: false,
      systemNotice: null,
    });

    const { container, rerender } = render(
      <MultiplayerStatusBar t={(k) => k} theme={UITheme.CLASSIC} canOfferTakeover={false} autoTakeoverActive={false} />
    );
    expect(container.querySelector('[data-mp-auto-takeover="true"]')).toBeNull();
    expect(container.querySelector('[data-mp-takeover-btn="true"]')).toBeNull();

    rerender(
      <MultiplayerStatusBar t={(k) => k} theme={UITheme.CLASSIC} canOfferTakeover={false} autoTakeoverActive={true} />
    );
    expect(container.querySelector('[data-mp-auto-takeover="true"]')?.textContent).toContain('Automatische overname');
    expect(container.querySelector('[data-mp-takeover-btn="true"]')).toBeNull();

    rerender(
      <MultiplayerStatusBar t={(k) => k} theme={UITheme.CLASSIC} canOfferTakeover={true} autoTakeoverActive={false} />
    );
    expect(container.querySelector('[data-mp-auto-takeover="true"]')).toBeNull();
    expect(container.querySelector('[data-mp-takeover-btn="true"]')?.textContent).toContain('Overnemen');
  });
});
