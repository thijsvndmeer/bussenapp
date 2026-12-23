export type SoundEffect =
  | 'draw'
  | 'success'
  | 'fail'
  | 'playerAdd'
  | 'playerRemove'
  | 'celebrate'
  | 'busEnter'
  | 'busBrake'
  | 'busStep'
  | 'busFail'
  | 'reshuffle'
  | 'disco'
  | 'stopDisco';

export interface PlaySoundOptions {
  stepIndex?: number;
}

export const createOscillatorSound = (
  ctx: AudioContext,
  {
    frequency,
    duration = 0.15,
    type = 'sine',
    volume = 0.12,
    attack = 0.01,
    decay = 0.12,
  }: {
    frequency: number;
    duration?: number;
    type?: OscillatorType;
    volume?: number;
    attack?: number;
    decay?: number;
  }
) => {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, ctx.currentTime);

  const now = ctx.currentTime;
  const start = now + 0.001;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration + decay);

  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + decay + 0.05);
};

export const createNoiseBuffer = (ctx: AudioContext, durationSec = 0.6): AudioBuffer => {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
};

interface ToneSpec {
  freq: number;
  endFreq?: number;
  startOffset?: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  attack?: number;
  detune?: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterEndFreq?: number;
  filterQ?: number;
}

const scheduleTone = (ctx: AudioContext, dest: AudioNode, spec: ToneSpec) => {
  const {
    freq,
    endFreq,
    startOffset = 0,
    duration,
    type = 'sine',
    volume = 0.14,
    attack = 0.006,
    detune,
    filterType = 'lowpass',
    filterFreq,
    filterEndFreq,
    filterQ = 1,
  } = spec;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + 0.001 + startOffset;
  const end = start + Math.max(0.015, duration);

  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), start);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), end);
  }
  if (detune !== undefined && osc.detune) {
    osc.detune.setValueAtTime(detune, start);
  }

  const safeAttack = Math.min(attack, duration * 0.45);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + safeAttack);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  if (filterFreq !== undefined && typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(filterQ, start);
    filter.frequency.setValueAtTime(Math.max(40, filterFreq), start);
    if (filterEndFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEndFreq), end);
    }
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(dest);
  osc.start(start);
  osc.stop(end + 0.04);
};

interface NoiseSpec {
  startOffset?: number;
  duration: number;
  volume?: number;
  attack?: number;
  filterType?: BiquadFilterType;
  freq: number;
  endFreq?: number;
  q?: number;
}

const scheduleNoiseBurst = (
  ctx: AudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer | null,
  spec: NoiseSpec
) => {
  if (!noiseBuffer || typeof ctx.createBufferSource !== 'function') return;
  const {
    startOffset = 0,
    duration,
    volume = 0.12,
    attack = 0.004,
    filterType = 'bandpass',
    freq,
    endFreq,
    q = 2.2,
  } = spec;

  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const gain = ctx.createGain();
  const start = ctx.currentTime + 0.001 + startOffset;
  const end = start + Math.max(0.012, duration);
  const safeAttack = Math.min(attack, duration * 0.4);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + safeAttack);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  if (typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, start);
    filter.frequency.setValueAtTime(Math.max(60, freq), start);
    if (endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), end);
    }
    src.connect(filter);
    filter.connect(gain);
  } else {
    src.connect(gain);
  }

  gain.connect(dest);
  const maxOffset = Math.max(0, noiseBuffer.duration - duration - 0.01);
  const bufferOffset = maxOffset > 0 ? Math.random() * maxOffset : 0;
  src.start(start, bufferOffset, duration + 0.02);
  src.stop(end + 0.03);
};

// Major pentatonic ascending scale for building tension across bus steps
const BUS_STEP_FREQS = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66,// D6
  1318.51,// E6
  1567.98,// G6
];

export const synthesizeSoundEffect = (
  ctx: AudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer | null,
  sound: SoundEffect,
  options?: PlaySoundOptions
) => {
  switch (sound) {
    case 'draw': {
      // Crisp paper card flick + subtle table body thump
      scheduleNoiseBurst(ctx, dest, noiseBuffer, {
        duration: 0.038,
        volume: 0.16,
        freq: 1800,
        endFreq: 3400,
        q: 1.8,
      });
      scheduleTone(ctx, dest, {
        freq: 160,
        endFreq: 75,
        duration: 0.045,
        type: 'sine',
        volume: 0.09,
        attack: 0.003,
      });
      break;
    }
    case 'success': {
      // Warm musical fifth chime (C5 -> G5) with soft octave shimmer
      scheduleTone(ctx, dest, {
        freq: 523.25,
        duration: 0.19,
        type: 'triangle',
        volume: 0.16,
        attack: 0.005,
        filterFreq: 2800,
      });
      scheduleTone(ctx, dest, {
        freq: 1046.5,
        duration: 0.14,
        type: 'sine',
        volume: 0.06,
        attack: 0.006,
      });
      scheduleTone(ctx, dest, {
        startOffset: 0.065,
        freq: 783.99,
        duration: 0.28,
        type: 'triangle',
        volume: 0.17,
        attack: 0.006,
        filterFreq: 2800,
      });
      scheduleTone(ctx, dest, {
        startOffset: 0.065,
        freq: 1567.98,
        duration: 0.22,
        type: 'sine',
        volume: 0.06,
        attack: 0.008,
      });
      break;
    }
    case 'fail': {
      // Punchy low-mid thud + warm muted descending minor drop
      scheduleTone(ctx, dest, {
        freq: 135,
        endFreq: 58,
        duration: 0.17,
        type: 'sine',
        volume: 0.2,
        attack: 0.004,
      });
      scheduleTone(ctx, dest, {
        freq: 260,
        endFreq: 185,
        duration: 0.22,
        type: 'sawtooth',
        volume: 0.11,
        attack: 0.008,
        filterFreq: 650,
        filterEndFreq: 280,
      });
      scheduleTone(ctx, dest, {
        freq: 260,
        endFreq: 185,
        duration: 0.24,
        type: 'triangle',
        volume: 0.12,
        attack: 0.008,
      });
      break;
    }
    case 'playerAdd': {
      // Tactile bubbly upward pop + harmonic ping
      scheduleTone(ctx, dest, {
        freq: 340,
        endFreq: 680,
        duration: 0.11,
        type: 'sine',
        volume: 0.15,
        attack: 0.004,
      });
      scheduleTone(ctx, dest, {
        startOffset: 0.04,
        freq: 880,
        duration: 0.12,
        type: 'triangle',
        volume: 0.09,
        attack: 0.004,
        filterFreq: 3200,
      });
      break;
    }
    case 'playerRemove': {
      // Clean soft downward pluck + gentle air release
      scheduleTone(ctx, dest, {
        freq: 420,
        endFreq: 190,
        duration: 0.14,
        type: 'triangle',
        volume: 0.13,
        attack: 0.004,
        filterFreq: 1600,
        filterEndFreq: 500,
      });
      scheduleTone(ctx, dest, {
        freq: 210,
        endFreq: 95,
        duration: 0.13,
        type: 'sine',
        volume: 0.08,
        attack: 0.005,
      });
      scheduleNoiseBurst(ctx, dest, noiseBuffer, {
        duration: 0.05,
        volume: 0.05,
        filterType: 'lowpass',
        freq: 1400,
        endFreq: 400,
        q: 1,
      });
      break;
    }
    case 'celebrate': {
      // Ascending major-9th arpeggio fanfare with warm detuned layers + sparkle
      const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1046.5];
      notes.forEach((freq, idx) => {
        const offset = idx * 0.068;
        const isLast = idx === notes.length - 1;
        scheduleTone(ctx, dest, {
          startOffset: offset,
          freq,
          duration: isLast ? 0.48 : 0.24,
          type: 'triangle',
          volume: isLast ? 0.16 : 0.12,
          attack: 0.006,
          detune: idx % 2 === 0 ? -4 : 4,
          filterFreq: 3600,
        });
        scheduleTone(ctx, dest, {
          startOffset: offset,
          freq: freq * 2,
          duration: isLast ? 0.36 : 0.16,
          type: 'sine',
          volume: isLast ? 0.07 : 0.045,
          attack: 0.008,
        });
      });
      scheduleNoiseBurst(ctx, dest, noiseBuffer, {
        startOffset: 0.28,
        duration: 0.26,
        volume: 0.055,
        filterType: 'highpass',
        freq: 4200,
        endFreq: 6800,
        q: 0.8,
      });
      break;
    }
    case 'busStep': {
      // Crisp card flick + ascending pentatonic chime synced to stepIndex
      const rawIdx = typeof options?.stepIndex === 'number' && Number.isFinite(options.stepIndex)
        ? Math.floor(options.stepIndex)
        : 0;
      const clampedIdx = Math.max(0, Math.min(BUS_STEP_FREQS.length - 1, rawIdx));
      const baseFreq = BUS_STEP_FREQS[clampedIdx];

      scheduleNoiseBurst(ctx, dest, noiseBuffer, {
        duration: 0.032,
        volume: 0.13,
        freq: 1900 + clampedIdx * 120,
        endFreq: 3200 + clampedIdx * 140,
        q: 2.0,
      });
      scheduleTone(ctx, dest, {
        freq: baseFreq,
        duration: 0.2,
        type: 'triangle',
        volume: 0.15,
        attack: 0.004,
        filterFreq: 3200,
      });
      scheduleTone(ctx, dest, {
        startOffset: 0.015,
        freq: baseFreq * 1.5,
        duration: 0.14,
        type: 'sine',
        volume: 0.065,
        attack: 0.006,
      });
      break;
    }
    case 'busFail': {
      // Dramatic bust: sub-bass thud + stamp slap transient + two-step brassy drop
      scheduleTone(ctx, dest, {
        freq: 145,
        endFreq: 42,
        duration: 0.28,
        type: 'sine',
        volume: 0.24,
        attack: 0.004,
      });
      scheduleNoiseBurst(ctx, dest, noiseBuffer, {
        duration: 0.045,
        volume: 0.18,
        freq: 1200,
        endFreq: 680,
        q: 1.4,
      });
      // First brassy drop (Eb4 -> Db4)
      scheduleTone(ctx, dest, {
        freq: 311.13,
        endFreq: 277.18,
        duration: 0.2,
        type: 'sawtooth',
        volume: 0.12,
        attack: 0.008,
        filterFreq: 950,
        filterEndFreq: 420,
      });
      // Second heavier drop (C4 -> G3)
      scheduleTone(ctx, dest, {
        startOffset: 0.17,
        freq: 261.63,
        endFreq: 196.0,
        duration: 0.34,
        type: 'sawtooth',
        volume: 0.13,
        attack: 0.008,
        filterFreq: 780,
        filterEndFreq: 260,
      });
      scheduleTone(ctx, dest, {
        startOffset: 0.17,
        freq: 130.81,
        endFreq: 98.0,
        duration: 0.36,
        type: 'triangle',
        volume: 0.15,
        attack: 0.008,
      });
      break;
    }
    case 'reshuffle': {
      // Authentic 8-tap riffle-shuffle cascade sweeping upward
      const taps = 8;
      for (let i = 0; i < taps; i++) {
        const progress = i / (taps - 1);
        const swell = Math.sin(progress * Math.PI) * 0.45 + 0.55;
        scheduleNoiseBurst(ctx, dest, noiseBuffer, {
          startOffset: i * 0.028,
          duration: 0.026,
          volume: 0.11 * swell,
          freq: 1500 + progress * 1100,
          endFreq: 2100 + progress * 1200,
          q: 2.3,
        });
      }
      break;
    }
    case 'busEnter': {
      // Warm low rumble + air brake hiss + double soft horn
      scheduleTone(ctx, dest, {
        freq: 85,
        endFreq: 120,
        duration: 0.42,
        type: 'sawtooth',
        volume: 0.1,
        attack: 0.04,
        filterFreq: 320,
      });
      scheduleNoiseBurst(ctx, dest, noiseBuffer, {
        startOffset: 0.65,
        duration: 0.22,
        volume: 0.08,
        filterType: 'highpass',
        freq: 2600,
        endFreq: 1400,
        q: 1.0,
      });
      [0.95, 1.15].forEach((offset) => {
        scheduleTone(ctx, dest, {
          startOffset: offset,
          freq: 392,
          duration: 0.14,
          type: 'triangle',
          volume: 0.12,
          attack: 0.01,
          filterFreq: 1600,
        });
        scheduleTone(ctx, dest, {
          startOffset: offset,
          freq: 493.88,
          duration: 0.14,
          type: 'sine',
          volume: 0.09,
          attack: 0.01,
        });
      });
      break;
    }
    case 'busBrake': {
      // Tire chirp + damped brake slide
      scheduleNoiseBurst(ctx, dest, noiseBuffer, {
        duration: 0.34,
        volume: 0.11,
        filterType: 'bandpass',
        freq: 1600,
        endFreq: 720,
        q: 3.0,
      });
      scheduleTone(ctx, dest, {
        freq: 620,
        endFreq: 210,
        duration: 0.32,
        type: 'sawtooth',
        volume: 0.07,
        attack: 0.01,
        filterFreq: 1200,
        filterEndFreq: 380,
      });
      break;
    }
    case 'disco':
    case 'stopDisco':
      // Handled externally via HTMLAudioElement in useAudio
      break;
  }
};
