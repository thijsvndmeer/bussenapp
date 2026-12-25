import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, fireEvent } from '@testing-library/react';
import {
  PARTNER_ALERT_EXIT_MS,
  SHARED_BUS_TOAST_DURATION_MS,
  SHARED_BUS_TOAST_EXIT_MS,
  SharedBusAnnouncementOverlay,
} from '../../components/SharedBusAnnouncementOverlay';
import * as haptics from '../../services/haptics';
import { Player } from '../../types';

const makePlayer = (id: string, name: string): Player => ({
  id,
  name,
  drinksTaken: 0,
  drinksDistributed: 0,
  adtjes: 0,
  isDealer: false,
  hand: [],
  avatarColor: '#3b82f6',
});

describe('SharedBusAnnouncementOverlay', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders prominent alert dialog for chosen partner, does not auto-close, and dismisses on tap with tick haptic', () => {
    vi.useFakeTimers();
    const hapticSpy = vi.spyOn(haptics, 'triggerHaptic').mockResolvedValue();
    const onDismiss = vi.fn();
    try {
      const chooser = makePlayer('p1', 'Alice');
      const partner = makePlayer('p2', 'Bob');
      const enDict: Record<string, string> = {
        'Je gaat mee de bus in!': "You're going into the bus too!",
        '{chooser} neemt jou mee de bus in!': '{chooser} is bringing you into the bus!',
        'Ga de bus in': 'Get in the bus',
      };

      const { container, rerender } = render(
        <SharedBusAnnouncementOverlay
          announcement={{ id: 1, chooser, partner, isLocalPartner: true }}
          onDismiss={onDismiss}
          t={(k) => k}
        />
      );

      const alert = container.querySelector('[data-shared-bus-partner-alert="true"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent).toContain('Je gaat mee de bus in!');
      expect(alert?.textContent).toContain('Alice neemt jou mee de bus in!');
      expect(alert?.textContent).toContain('Ga de bus in');

      // Stays open past 5 seconds without auto-closing
      act(() => {
        vi.advanceTimersByTime(5500);
      });
      expect(onDismiss).not.toHaveBeenCalled();
      expect(container.querySelector('[data-shared-bus-partner-alert="true"]')).not.toBeNull();

      // Verify English translation rendering too
      rerender(
        <SharedBusAnnouncementOverlay
          announcement={{ id: 2, chooser, partner, isLocalPartner: true }}
          onDismiss={onDismiss}
          t={(k) => enDict[k] || k}
        />
      );
      expect(container.querySelector('[data-shared-bus-partner-alert="true"]')?.textContent).toContain(
        "You're going into the bus too!"
      );
      expect(container.querySelector('[data-shared-bus-partner-alert="true"]')?.textContent).toContain(
        'Alice is bringing you into the bus!'
      );

      const dialog = container.querySelector('[role="alertdialog"]')!;
      fireEvent.click(dialog);
      fireEvent.click(dialog); // double tap guarded

      expect(hapticSpy).toHaveBeenCalledWith('tick');
      expect(hapticSpy).toHaveBeenCalledTimes(1);
      expect(onDismiss).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(PARTNER_ALERT_EXIT_MS);
      });
      expect(onDismiss).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('animates shared bus toast in and out for non-partner viewers and calls onDismiss', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    try {
      const chooser = makePlayer('p1', 'Alice');
      const partner = makePlayer('p2', 'Bob');

      const { container } = render(
        <SharedBusAnnouncementOverlay
          announcement={{ id: 10, chooser, partner, isLocalPartner: false }}
          onDismiss={onDismiss}
          t={(k) => k}
        />
      );

      const toast = container.querySelector('[data-shared-bus-toast="true"]')!;
      expect(toast).not.toBeNull();
      expect(toast.textContent).toContain('Alice neemt Bob mee de bus in!');
      expect(toast.className).toContain('animate-slide-in-top');

      act(() => {
        vi.advanceTimersByTime(SHARED_BUS_TOAST_DURATION_MS);
      });
      expect(container.querySelector('[data-shared-bus-toast="true"]')?.className).toContain(
        'animate-slide-out-top'
      );
      expect(onDismiss).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(SHARED_BUS_TOAST_EXIT_MS);
      });
      expect(container.querySelector('[data-shared-bus-toast="true"]')).toBeNull();
      expect(onDismiss).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
