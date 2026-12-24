import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { MultiplayerHeaderIcon, MultiplayerStatusBar } from '../../components/multiplayer/MultiplayerStatusBar';
import { useMultiplayerStore } from '../../src/multiplayer/useMultiplayerStore';
import { UITheme } from '../../types';

vi.mock('qrcode', () => ({
  toString: vi.fn(async () => '<svg data-testid="mock-qr"></svg>'),
}));

vi.mock('../../src/multiplayer/sessionManager', () => ({
  mpSession: {
    getInviteUrl: vi.fn(() => 'https://bussen.app/?join=ABCD'),
    setHostTakeoverActive: vi.fn(),
  },
}));

describe('MultiplayerHeaderIcon and room QR modal', () => {
  beforeEach(() => {
    useMultiplayerStore.setState({
      role: 'idle',
      status: 'idle',
      brokerCount: 0,
      roomCode: null,
      participants: [],
      hostTakeoverActive: false,
      systemNotice: null,
    });
  });

  it('returns null when multiplayer is idle', () => {
    const { container } = render(
      <MultiplayerHeaderIcon onClick={vi.fn()} t={(k) => k} theme={UITheme.CLASSIC} />
    );
    expect(container.querySelector('[data-mp-header-icon="true"]')).toBeNull();
  });

  it('shows emerald icon when connected and animated ping when connecting', () => {
    useMultiplayerStore.setState({
      role: 'client',
      status: 'connected',
      brokerCount: 1,
      roomCode: 'ABCD',
    });

    const onClick = vi.fn();
    const { container, rerender } = render(
      <MultiplayerHeaderIcon onClick={onClick} t={(k) => k} theme={UITheme.CLASSIC} />
    );

    const btn = container.querySelector('[data-mp-header-icon="true"]')!;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toBe('Verbonden');
    expect(btn.querySelector('.text-emerald-400')).not.toBeNull();
    expect(btn.querySelector('.animate-ping')).toBeNull();

    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    useMultiplayerStore.setState({ status: 'connecting', brokerCount: 0 });
    rerender(<MultiplayerHeaderIcon onClick={onClick} t={(k) => k} theme={UITheme.CLASSIC} />);
    expect(btn.getAttribute('aria-label')).toBe('Verbinden...');
    expect(btn.querySelector('.animate-ping')).not.toBeNull();
  });

  it('does not render floating connected pill when modal is closed and no notice/takeover exists', () => {
    useMultiplayerStore.setState({
      role: 'host',
      status: 'connected',
      brokerCount: 1,
      roomCode: 'ABCD',
      participants: [
        {
          clientId: 'c1',
          name: 'Alice',
          avatarColor: '#fff',
          playerId: 'p1',
          isHost: true,
          isGuest: false,
          connected: true,
          joinedAt: Date.now(),
          lastSeenAt: Date.now(),
        },
      ],
    });

    const { container } = render(
      <MultiplayerStatusBar
        isRoomInfoOpen={false}
        onCloseRoomInfo={vi.fn()}
        t={(k) => k}
        theme={UITheme.CLASSIC}
      />
    );

    expect(container.textContent).toBe('');
  });

  it('renders QR code and room code when modal opens and closes on backdrop or X', async () => {
    useMultiplayerStore.setState({
      role: 'host',
      status: 'connected',
      brokerCount: 1,
      roomCode: 'WXYZ',
      participants: [
        {
          clientId: 'c1',
          name: 'Alice',
          avatarColor: '#fff',
          playerId: 'p1',
          isHost: true,
          isGuest: false,
          connected: true,
          joinedAt: Date.now(),
          lastSeenAt: Date.now(),
        },
      ],
    });

    const onCloseRoomInfo = vi.fn();
    const { container } = render(
      <MultiplayerStatusBar
        isRoomInfoOpen={true}
        onCloseRoomInfo={onCloseRoomInfo}
        t={(k) => k}
        theme={UITheme.CLASSIC}
      />
    );

    expect(container.querySelector('[data-mp-room-code="true"]')?.textContent).toBe('WXYZ');
    await waitFor(() => {
      expect(container.querySelector('[data-mp-room-qr="true"] svg')).not.toBeNull();
    });

    const backdrop = container.querySelector('[data-mp-room-info-modal="true"]')!;
    fireEvent.click(backdrop);
    expect(onCloseRoomInfo).toHaveBeenCalledTimes(1);

    const closeBtn = container.querySelector('button[aria-label="Close"]')!;
    fireEvent.click(closeBtn);
    expect(onCloseRoomInfo).toHaveBeenCalledTimes(2);
  });
});
