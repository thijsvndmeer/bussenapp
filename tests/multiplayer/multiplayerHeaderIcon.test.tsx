import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, fireEvent, waitFor } from '@testing-library/react';
import { MultiplayerHeaderIcon, MultiplayerStatusBar, NOTICE_EXIT_MS } from '../../components/multiplayer/MultiplayerStatusBar';
import { useMultiplayerStore } from '../../src/multiplayer/useMultiplayerStore';
import { UITheme } from '../../types';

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
      expect(container.querySelector('[data-mp-room-qr="true"] [data-bus-qr-code="true"]')).not.toBeNull();
      expect(container.querySelector('[data-mp-room-qr="true"] [data-bus-qr-emblem="true"]')).not.toBeNull();
    });

    const backdrop = container.querySelector('[data-mp-room-info-modal="true"]')!;
    const panel = backdrop.firstElementChild as HTMLElement;
    expect(backdrop.className).toContain('animate-backdrop-fade-in');
    expect(panel.className).toContain('animate-slide-left-enter');

    fireEvent.click(backdrop);
    expect(backdrop.className).toContain('animate-backdrop-fade-out');
    expect(panel.className).toContain('animate-slide-left-exit');
    await waitFor(() => expect(onCloseRoomInfo).toHaveBeenCalledTimes(1));

    const closeBtn = container.querySelector('button[aria-label="Close"]')!;
    fireEvent.click(closeBtn);
    expect(backdrop.className).toContain('animate-backdrop-fade-out');
    expect(panel.className).toContain('animate-slide-left-exit');
    await waitFor(() => expect(onCloseRoomInfo).toHaveBeenCalledTimes(2));
  });

  it('shows systemNotice even when idle and hidden (e.g. after being kicked to setup screen)', () => {
    useMultiplayerStore.setState({
      role: 'idle',
      status: 'idle',
      systemNotice: 'Je bent uit de tafel verwijderd.',
    });

    const { container, getByRole } = render(
      <MultiplayerStatusBar
        isRoomInfoOpen={true}
        onCloseRoomInfo={vi.fn()}
        t={(k) => (k === 'Je bent uit de tafel verwijderd.' ? 'You were removed from the table.' : k)}
        theme={UITheme.CLASSIC}
        hidden={true}
      />
    );

    expect(getByRole('status').textContent).toBe('You were removed from the table.');
    expect(container.querySelector('[data-mp-room-info-modal="true"]')).toBeNull();
  });

  it('animates systemNotice in with animate-slide-in-top and out with animate-slide-out-top before unmounting', () => {
    vi.useFakeTimers();
    try {
      useMultiplayerStore.setState({
        role: 'client',
        status: 'connected',
        brokerCount: 1,
        systemNotice: 'Thijs is nu Host',
      });

      const { container } = render(
        <MultiplayerStatusBar
          isRoomInfoOpen={false}
          onCloseRoomInfo={vi.fn()}
          t={(k) => k}
          theme={UITheme.CLASSIC}
        />
      );

      const noticeEl = container.querySelector('[data-mp-system-notice="true"]')!;
      expect(noticeEl).not.toBeNull();
      expect(noticeEl.textContent).toBe('Thijs is nu Host');
      expect(noticeEl.className).toContain('animate-slide-in-top');

      act(() => {
        useMultiplayerStore.setState({ systemNotice: null });
      });

      expect(container.querySelector('[data-mp-system-notice="true"]')?.className).toContain(
        'animate-slide-out-top'
      );

      act(() => {
        vi.advanceTimersByTime(NOTICE_EXIT_MS);
      });

      expect(container.querySelector('[data-mp-system-notice="true"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
