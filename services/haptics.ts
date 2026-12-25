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
  light: 18,
  medium: 60,
  heavy: 120,
  success: [45, 45, 70],
  warning: [80, 50, 90],
  error: [160, 60, 220],
  majorLoss: [320, 120, 320, 120, 550],
  turnAlert: [70, 60, 110],
  sipAlert: [320, 90, 420, 110, 650],
};

const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Four distinct heavy rhythmic alert motifs so consecutive drink alerts never feel flat
const SIP_ALERT_VARIANTS: number[][] = [
  [320, 90, 420, 110, 650],                // escalating heavy slams
  [180, 70, 180, 70, 180, 110, 700],       // rapid triple-hit into long rumble
  [420, 100, 220, 90, 420, 110, 720],      // heartbeat-boom into siren hold
  [260, 130, 380, 100, 260, 120, 680],     // syncopated heavy knocks into finale buzz
];

let sipVariantCounter = 0;

const buildSipAlertPattern = (sips: number, variant?: number): number[] => {
  const idx =
    typeof variant === 'number'
      ? Math.abs(Math.floor(variant)) % SIP_ALERT_VARIANTS.length
      : sipVariantCounter++ % SIP_ALERT_VARIANTS.length;
  const base = SIP_ALERT_VARIANTS[idx];
  const count = Math.min(Math.max(Math.round(sips || 1), 1), 5);
  const extraPulses = count - 1;
  if (extraPulses <= 0) return [...base];

  const intro = base.slice(0, -1);
  const finale = base[base.length - 1];
  const pattern = [...intro];
  for (let i = 0; i < extraPulses; i++) {
    pattern.push(320 + (i % 2) * 100);
    pattern.push(100);
  }
  pattern.push(finale);
  return pattern;
};

const playNativeVibratePattern = async (pattern: number[]) => {
  for (let i = 0; i < pattern.length; i++) {
    const duration = pattern[i];
    if (i % 2 === 0) {
      await Haptics.vibrate({ duration });
    } else {
      await sleepMs(duration);
    }
  }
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
      await Haptics.vibrate({ duration: 180 });
      await sleepMs(70);
      await Haptics.vibrate({ duration: 240 });
      break;
    case 'majorLoss':
      await playNativeVibratePattern([320, 120, 320, 120, 550]);
      break;
    case 'turnAlert':
      await Haptics.impact({ style: ImpactStyle.Heavy });
      await sleepMs(90);
      await Haptics.vibrate({ duration: 120 });
      break;
    case 'sipAlert':
      await triggerNativeSipAlert(1);
      break;
  }
};

const triggerNativeSipAlert = async (sips: number, pattern?: number[]) => {
  const seq = pattern ?? buildSipAlertPattern(sips);
  await playNativeVibratePattern(seq);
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
  const pattern = buildSipAlertPattern(sips);
  try {
    await triggerNativeSipAlert(sips, pattern);
  } catch {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(pattern);
    }
  }
};

// Three alternating ~125 BPM (480ms beat) funky disco grooves so continuous vibration feels alive
const DISCO_RHYTHM_BARS: number[][] = [
  // Classic 4-on-the-floor kick + crisp upbeat hi-hat bounce
  [110, 130, 55, 185, 110, 130, 55, 185, 130, 110, 55, 185, 110, 130, 65, 175],
  // Syncopated snare-clap + double offbeat push
  [120, 120, 55, 100, 65, 100, 140, 100, 60, 100, 115, 125, 65, 115, 75, 115],
  // Groovy bass build-up with brief finale roll
  [130, 110, 60, 180, 130, 110, 60, 180, 95, 65, 95, 65, 140, 100, 220, 160],
];

let discoRhythmActive = false;
let discoLoopToken = 0;

export const stopDiscoRhythmHaptics = () => {
  discoRhythmActive = false;
  discoLoopToken += 1;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // ignore unsupported vibrate cancellation
  }
};

/**
 * Loops funky rhythmic vibrations continuously across native and web while DISCO is active.
 * Returns a stop function that immediately halts the loop and cancels active vibration.
 */
export const startDiscoRhythmHaptics = (): (() => void) => {
  if (discoRhythmActive) return stopDiscoRhythmHaptics;
  discoRhythmActive = true;
  const myToken = ++discoLoopToken;

  const runLoop = async () => {
    let barIndex = 0;
    while (discoRhythmActive && discoLoopToken === myToken) {
      const bar = DISCO_RHYTHM_BARS[barIndex % DISCO_RHYTHM_BARS.length];
      barIndex += 1;

      try {
        for (let i = 0; i < bar.length; i++) {
          if (!discoRhythmActive || discoLoopToken !== myToken) return;
          const duration = bar[i];
          if (i % 2 === 0) {
            await Haptics.vibrate({ duration });
          } else {
            await sleepMs(duration);
          }
        }
      } catch {
        if (!discoRhythmActive || discoLoopToken !== myToken) return;
        const totalMs = bar.reduce((acc, ms) => acc + ms, 0);
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(bar);
          }
        } catch {
          // ignore web vibration errors
        }
        await sleepMs(totalMs);
      }
    }
  };

  void runLoop();
  return stopDiscoRhythmHaptics;
};

export const _buildSipAlertPattern = buildSipAlertPattern;
export const _DISCO_RHYTHM_BARS = DISCO_RHYTHM_BARS;
