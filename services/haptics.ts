import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticType =
  | 'subtle'
  | 'tick'
  | 'light'
  | 'medium'
  | 'heavy'
  | 'success'
  | 'warning'
  | 'error'
  | 'majorLoss'
  | 'turnAlert'
  | 'sipAlert';

const HAPTIC_DEDUPLICATION_WINDOW_MS = 150;
const HAPTIC_TICK_DEDUPLICATION_WINDOW_MS = 35;
const HAPTIC_SUBTLE_DEDUPLICATION_WINDOW_MS = 25;
const lastTriggeredAtByType = new Map<HapticType, number>();

const webVibrationPatterns: Record<HapticType, VibratePattern> = {
  subtle: 3,
  tick: 5,
  light: 15,
  medium: 40,
  heavy: 80,
  success: [25, 30, 25],
  warning: [50, 30, 50],
  error: [90, 40, 90],
  majorLoss: [200, 150, 200, 150, 300],
  turnAlert: [30, 50, 30],
  sipAlert: [200, 90, 240, 90, 360],
};

const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const buildSipAlertPattern = (sips: number): number[] => {
  const pulses = Math.min(Math.max(Math.round(sips || 1), 1), 4);
  const pattern: number[] = [];
  for (let i = 0; i < pulses; i++) {
    pattern.push(220);
    pattern.push(100);
  }
  pattern.push(380);
  return pattern;
};

const triggerNativeHaptic = async (type: HapticType) => {
  switch (type) {
    case 'subtle':
      try {
        await Haptics.vibrate({ duration: 3 });
      } catch {
        try {
          await Haptics.impact({ style: ImpactStyle.Light });
        } catch {}
      }
      break;
    case 'tick':
      try {
        await Haptics.vibrate({ duration: 5 });
      } catch {
        try {
          await Haptics.impact({ style: ImpactStyle.Light });
        } catch {}
      }
      break;
    case 'light':
      await Haptics.impact({ style: ImpactStyle.Light });
      break;
    case 'medium':
      await Haptics.impact({ style: ImpactStyle.Medium });
      break;
    case 'heavy':
      await Haptics.impact({ style: ImpactStyle.Heavy });
      break;
    case 'success':
      await Haptics.notification({ type: NotificationType.Success });
      break;
    case 'warning':
      await Haptics.notification({ type: NotificationType.Warning });
      break;
    case 'error':
      await Haptics.impact({ style: ImpactStyle.Heavy });
      break;
    case 'majorLoss':
      await Haptics.vibrate({ duration: 650 });
      break;
    case 'turnAlert':
      await Haptics.impact({ style: ImpactStyle.Medium });
      await sleepMs(80);
      await Haptics.impact({ style: ImpactStyle.Light });
      break;
    case 'sipAlert':
      await triggerNativeSipAlert(1);
      break;
  }
};

const triggerNativeSipAlert = async (sips: number) => {
  const pulses = Math.min(Math.max(Math.round(sips || 1), 1), 4);
  for (let i = 0; i < pulses; i++) {
    await Haptics.vibrate({ duration: 240 });
    await sleepMs(120);
  }
  await Haptics.vibrate({ duration: 380 });
};

const triggerWebVibration = (type: HapticType) => {
  if (typeof navigator === 'undefined' || !navigator.vibrate) {
    return;
  }

  navigator.vibrate(webVibrationPatterns[type]);
};

export const triggerHaptic = async (type: HapticType) => {
  const now = Date.now();
  const lastTriggeredAt = lastTriggeredAtByType.get(type) ?? 0;
  const deduplicationWindow = type === 'subtle' ? HAPTIC_SUBTLE_DEDUPLICATION_WINDOW_MS :
    type === 'tick' ? HAPTIC_TICK_DEDUPLICATION_WINDOW_MS : HAPTIC_DEDUPLICATION_WINDOW_MS;

  if (now - lastTriggeredAt < deduplicationWindow) {
    return;
  }

  lastTriggeredAtByType.set(type, now);

  try {
    await triggerNativeHaptic(type);
  } catch {
    triggerWebVibration(type);
  }
};

/**
 * Prominent multi-pulse vibration used when a player receives sips in multiplayer.
 * Fires `min(max(sips, 1), 4)` strong pulses plus a final long buzz.
 */
export const triggerSipAlertHaptic = async (sips: number) => {
  try {
    await triggerNativeSipAlert(sips);
  } catch {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(buildSipAlertPattern(sips));
    }
  }
};

export const _buildSipAlertPattern = buildSipAlertPattern;
