import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, fireEvent } from '@testing-library/react';
import {
  EXIT_ANIMATION_MS,
  HOLD_TO_DISMISS_MS,
  TOAST_EXIT_ANIMATION_MS,
  SipAnnouncementOverlay,
} from '../../components/multiplayer/SipAnnouncementOverlay';
import { useMultiplayerStore } from '../../src/multiplayer/useMultiplayerStore';
import { mpSession } from '../../src/multiplayer/sessionManager';

describe('SipAnnouncementOverlay', () => {
  beforeEach(() => {
    useMultiplayerStore.setState({
      role: 'client',
      sipToast: null,
      activeSipAlert: null,
    });
  });

  it('does not render duplicate player -> player toast for pyramid distributions', () => {
    useMultiplayerStore.setState({
      sipToast: {
        id: 'sip_p1',
        sourcePlayerId: 'p1',
        sourceName: 'Alice',
        targetPlayerId: 'p2',
        targetName: 'Bob',
        sips: 2,
        reason: 'pyramid',
        createdAt: Date.now(),
      },
    });

    const { container } = render(
      <SipAnnouncementOverlay t={(k) => k} getSipsText={(n) => `${n} slokken`} />
    );

    expect(container.textContent).not.toContain('Alice → Bob');
    expect(container.textContent?.trim()).toBe('');
  });

  it('suppresses duplicate disco distribution toast when reason is disco', () => {
    useMultiplayerStore.setState({
      sipToast: {
        id: 'sip_d1',
        sourcePlayerId: 'p1',
        sourceName: 'Alice',
        sips: 3,
        reason: 'disco',
        createdAt: Date.now(),
      },
    });

    const { container } = render(
      <SipAnnouncementOverlay t={(k) => k} getSipsText={(n) => `${n} slokken`} />
    );

    expect(container.querySelector('[data-sip-toast="true"]')).toBeNull();
    expect(container.textContent?.trim()).toBe('');
  });

  it('animates non-pyramid, non-disco toasts in and out cleanly', () => {
    vi.useFakeTimers();
    try {
      useMultiplayerStore.setState({
        sipToast: {
          id: 'sip_o1',
          sourcePlayerId: 'p1',
          sourceName: 'Alice',
          targetPlayerId: 'p2',
          targetName: 'Bob',
          sips: 2,
          reason: 'manual' as any,
          createdAt: Date.now(),
        },
      });

      const { container } = render(
        <SipAnnouncementOverlay t={(k) => k} getSipsText={(n) => `${n} slokken`} />
      );

      const toast = container.querySelector('[data-sip-toast="true"]')!;
      expect(toast.textContent).toContain('Alice → Bob: 2 slokken');
      expect(toast.className).toContain('animate-slide-in-top');

      act(() => {
        useMultiplayerStore.setState({ sipToast: null });
      });

      expect(container.querySelector('[data-sip-toast="true"]')?.className).toContain(
        'animate-slide-out-top'
      );

      act(() => {
        vi.advanceTimersByTime(TOAST_EXIT_ANIMATION_MS);
      });

      expect(container.querySelector('[data-sip-toast="true"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses SlideMenuModal animations, fills bar via CSS animation while holding, and dismisses after exit', () => {
    vi.useFakeTimers();
    const dismissSpy = vi.spyOn(mpSession, 'dismissSipAlert').mockImplementation(() => {});
    try {
      useMultiplayerStore.setState({
        activeSipAlert: {
          id: 'sip_p2',
          sourcePlayerId: 'p1',
          sourceName: 'Alice',
          targetPlayerId: 'p2',
          targetName: 'Bob',
          sips: 4,
          reason: 'pyramid',
          createdAt: Date.now(),
        },
      });

      const { getByRole, container } = render(
        <SipAnnouncementOverlay t={(k) => k} getSipsText={(n) => `${n} slokken`} />
      );

      const btn = getByRole('button');
      const panel = container.querySelector('[data-sip-alert-panel="true"]')!;
      const fill = container.querySelector('[data-sip-hold-fill="true"]') as HTMLElement;

      expect(btn.className).toContain('animate-backdrop-fade-in');
      expect(panel.className).toContain('animate-slide-left-enter');
      expect(btn.textContent).toContain('DRINKEN!');
      expect(btn.textContent).toContain('Alice geeft jou 4 slokken');
      expect(btn.textContent).toContain('Houd ingedrukt om te sluiten');
      expect(fill.getAttribute('data-holding')).toBe('false');

      // Single click must NOT dismiss
      fireEvent.click(btn);
      expect(dismissSpy).not.toHaveBeenCalled();

      // Short hold starts CSS fill animation; releasing early cancels and resets
      fireEvent.pointerDown(btn);
      expect(btn.textContent).toContain('Blijf vasthouden...');
      expect(fill.getAttribute('data-holding')).toBe('true');
      expect(fill.style.animation).toContain(`sipHoldFill ${HOLD_TO_DISMISS_MS}ms linear forwards`);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      fireEvent.pointerUp(btn);
      expect(fill.getAttribute('data-holding')).toBe('false');
      act(() => {
        vi.advanceTimersByTime(HOLD_TO_DISMISS_MS + EXIT_ANIMATION_MS);
      });
      expect(dismissSpy).not.toHaveBeenCalled();

      // Full hold plays exit animations then calls dismissSipAlert once
      fireEvent.pointerDown(btn);
      act(() => {
        vi.advanceTimersByTime(HOLD_TO_DISMISS_MS);
      });
      expect(btn.className).toContain('animate-backdrop-fade-out');
      expect(panel.className).toContain('animate-slide-left-exit');
      expect(dismissSpy).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(EXIT_ANIMATION_MS);
      });
      expect(dismissSpy).toHaveBeenCalledTimes(1);
    } finally {
      dismissSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
