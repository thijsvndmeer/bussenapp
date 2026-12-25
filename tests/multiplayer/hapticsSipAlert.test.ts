import { describe, it, expect, vi, beforeEach } from 'vitest';

const vibrateMock = vi.fn().mockResolvedValue(undefined);
const impactMock = vi.fn().mockResolvedValue(undefined);
const notificationMock = vi.fn().mockResolvedValue(undefined);

vi.mock('@capacitor/haptics', () => ({
  Haptics: {
    vibrate: (...args: unknown[]) => vibrateMock(...args),
    impact: (...args: unknown[]) => impactMock(...args),
    notification: (...args: unknown[]) => notificationMock(...args),
  },
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM', Heavy: 'HEAVY' },
  NotificationType: { Success: 'SUCCESS', Warning: 'WARNING', Error: 'ERROR' },
}));

import {
  triggerSipAlertHaptic,
  _buildSipAlertPattern,
  startDiscoRhythmHaptics,
  stopDiscoRhythmHaptics,
  _DISCO_RHYTHM_BARS,
} from '../../services/haptics';

describe('triggerSipAlertHaptic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vibrateMock.mockResolvedValue(undefined);
    vi.useFakeTimers();
  });

  it('builds heavy scaled vibration patterns across distinct rhythmic variants', () => {
    const v0 = _buildSipAlertPattern(1, 0);
    const v1 = _buildSipAlertPattern(1, 1);
    const v2 = _buildSipAlertPattern(1, 2);
    const v3 = _buildSipAlertPattern(1, 3);

    expect(v0).not.toEqual(v1);
    expect(v1).not.toEqual(v2);
    expect(v2).not.toEqual(v3);

    // Every finale buzz is heavy and long (>= 600ms)
    for (const pat of [v0, v1, v2, v3]) {
      expect(pat[pat.length - 1]).toBeGreaterThanOrEqual(600);
    }

    // Extra sips add extra heavy pulses, capped at 5 sips
    const sips1 = _buildSipAlertPattern(1, 0);
    const sips3 = _buildSipAlertPattern(3, 0);
    const sips10 = _buildSipAlertPattern(10, 0);
    expect(sips3.length).toBeGreaterThan(sips1.length);
    expect(sips10.length).toBeGreaterThan(sips3.length);
    expect(_buildSipAlertPattern(20, 0)).toEqual(sips10);
  });

  it('fires multiple heavy native vibration pulses for received sips and varies between calls', async () => {
    const p1 = triggerSipAlertHaptic(2);
    await vi.runAllTimersAsync();
    await p1;
    const firstCallDurations = vibrateMock.mock.calls.map((c) => c[0].duration);
    expect(firstCallDurations.length).toBeGreaterThanOrEqual(4);
    expect(firstCallDurations[firstCallDurations.length - 1]).toBeGreaterThanOrEqual(600);

    vibrateMock.mockClear();
    const p2 = triggerSipAlertHaptic(2);
    await vi.runAllTimersAsync();
    await p2;
    const secondCallDurations = vibrateMock.mock.calls.map((c) => c[0].duration);
    expect(secondCallDurations).not.toEqual(firstCallDurations);
  });

  it('falls back to web navigator.vibrate with the same heavy pattern when native haptics reject', async () => {
    vibrateMock.mockRejectedValue(new Error('not native'));
    const navVibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: navVibrate, configurable: true, writable: true });

    const p = triggerSipAlertHaptic(2);
    await vi.runAllTimersAsync();
    await p;

    expect(navVibrate).toHaveBeenCalledTimes(1);
    const pattern = (navVibrate.mock.calls[0] as unknown as [number[]])[0];
    expect(Array.isArray(pattern)).toBe(true);
    expect(pattern[pattern.length - 1]).toBeGreaterThanOrEqual(600);
  });

  it('loops rhythmic disco vibrations continuously across bars and halts cleanly when stopped', async () => {
    const navVibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: navVibrate, configurable: true, writable: true });

    try {
      const stop1 = startDiscoRhythmHaptics();
      const stop2 = startDiscoRhythmHaptics();
      expect(stop1).toBe(stop2);

      // Advance past more than two full bars
      await vi.advanceTimersByTimeAsync(4500);
      const callsBeforeStop = vibrateMock.mock.calls.length;
      expect(callsBeforeStop).toBeGreaterThan(_DISCO_RHYTHM_BARS[0].length / 2);

      stopDiscoRhythmHaptics();
      expect(navVibrate).toHaveBeenCalledWith(0);

      await vi.advanceTimersByTimeAsync(3000);
      expect(vibrateMock.mock.calls.length).toBe(callsBeforeStop);
    } finally {
      stopDiscoRhythmHaptics();
    }
  });

  it('falls back to web navigator.vibrate bar patterns during disco loop when native haptics reject', async () => {
    vibrateMock.mockRejectedValue(new Error('not native'));
    const navVibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: navVibrate, configurable: true, writable: true });

    try {
      startDiscoRhythmHaptics();
      await vi.advanceTimersByTimeAsync(2500);
      const barCalls = navVibrate.mock.calls.filter((c) => Array.isArray((c as unknown[])[0]));
      expect(barCalls.length).toBeGreaterThanOrEqual(2);
      stopDiscoRhythmHaptics();
      expect(navVibrate).toHaveBeenLastCalledWith(0);
    } finally {
      stopDiscoRhythmHaptics();
    }
  });
});
