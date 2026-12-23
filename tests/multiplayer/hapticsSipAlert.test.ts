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

import { triggerSipAlertHaptic, _buildSipAlertPattern } from '../../services/haptics';

describe('triggerSipAlertHaptic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vibrateMock.mockResolvedValue(undefined);
    vi.useFakeTimers();
  });

  it('builds scaled vibration patterns capped at 4 pulses plus final buzz', () => {
    expect(_buildSipAlertPattern(0)).toEqual([220, 100, 380]);
    expect(_buildSipAlertPattern(1)).toEqual([220, 100, 380]);
    expect(_buildSipAlertPattern(3)).toEqual([220, 100, 220, 100, 220, 100, 380]);
    expect(_buildSipAlertPattern(10)).toEqual([220, 100, 220, 100, 220, 100, 220, 100, 380]);
  });

  it('fires multiple strong native vibration pulses for received sips', async () => {
    const p = triggerSipAlertHaptic(3);
    await vi.runAllTimersAsync();
    await p;

    expect(vibrateMock).toHaveBeenCalledTimes(4);
    expect(vibrateMock).toHaveBeenNthCalledWith(1, { duration: 240 });
    expect(vibrateMock).toHaveBeenNthCalledWith(2, { duration: 240 });
    expect(vibrateMock).toHaveBeenNthCalledWith(3, { duration: 240 });
    expect(vibrateMock).toHaveBeenNthCalledWith(4, { duration: 380 });
  });

  it('falls back to web navigator.vibrate when native haptics reject', async () => {
    vibrateMock.mockRejectedValue(new Error('not native'));
    const navVibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: navVibrate, configurable: true, writable: true });

    const p = triggerSipAlertHaptic(2);
    await vi.runAllTimersAsync();
    await p;

    expect(navVibrate).toHaveBeenCalledWith([220, 100, 220, 100, 380]);
  });
});
