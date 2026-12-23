import { describe, it, expect, vi } from 'vitest';
import {
  createNoiseBuffer,
  SoundEffect,
  synthesizeSoundEffect,
} from '../src/lib/utils/audio';

function createMockAudioParam(initial = 0) {
  return {
    value: initial,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
}

function createMockAudioContext() {
  const oscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof createMockAudioParam>;
    detune: ReturnType<typeof createMockAudioParam>;
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];
  const bufferSources: Array<{
    buffer: AudioBuffer | null;
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];
  const filters: Array<{
    type: BiquadFilterType;
    frequency: ReturnType<typeof createMockAudioParam>;
    Q: ReturnType<typeof createMockAudioParam>;
    connect: ReturnType<typeof vi.fn>;
  }> = [];

  const ctx = {
    currentTime: 0,
    sampleRate: 44100,
    destination: { connect: vi.fn() },
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => ({
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    })),
    createOscillator: vi.fn(() => {
      const osc = {
        type: 'sine' as OscillatorType,
        frequency: createMockAudioParam(440),
        detune: createMockAudioParam(0),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      osc.connect.mockReturnValue(osc);
      oscillators.push(osc);
      return osc;
    }),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null as AudioBuffer | null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      src.connect.mockReturnValue(src);
      bufferSources.push(src);
      return src;
    }),
    createGain: vi.fn(() => {
      const node = {
        gain: createMockAudioParam(1),
        connect: vi.fn(),
      };
      node.connect.mockReturnValue(node);
      return node;
    }),
    createBiquadFilter: vi.fn(() => {
      const filter = {
        type: 'lowpass' as BiquadFilterType,
        frequency: createMockAudioParam(1000),
        Q: createMockAudioParam(1),
        connect: vi.fn(),
      };
      filter.connect.mockReturnValue(filter);
      filters.push(filter);
      return filter;
    }),
  };

  return {
    ctx: ctx as unknown as AudioContext,
    oscillators,
    bufferSources,
    filters,
  };
}

describe('Procedural Web Audio SFX', () => {
  const synthEffects: SoundEffect[] = [
    'draw',
    'success',
    'fail',
    'playerAdd',
    'playerRemove',
    'celebrate',
    'busStep',
    'busFail',
    'reshuffle',
    'busEnter',
    'busBrake',
  ];

  it('synthesizes every sound effect without throwing', () => {
    for (const effect of synthEffects) {
      const { ctx, oscillators, bufferSources } = createMockAudioContext();
      const noise = createNoiseBuffer(ctx, 0.4);
      expect(() => synthesizeSoundEffect(ctx, ctx.destination, noise, effect)).not.toThrow();
      expect(oscillators.length + bufferSources.length).toBeGreaterThan(0);
    }
  });

  it('uses filtered noise buffers for card foley (draw, reshuffle, busFail)', () => {
    const drawMock = createMockAudioContext();
    synthesizeSoundEffect(drawMock.ctx, drawMock.ctx.destination, createNoiseBuffer(drawMock.ctx, 0.2), 'draw');
    expect(drawMock.bufferSources.length).toBe(1);
    expect(drawMock.filters.length).toBe(1);

    const shuffleMock = createMockAudioContext();
    synthesizeSoundEffect(shuffleMock.ctx, shuffleMock.ctx.destination, createNoiseBuffer(shuffleMock.ctx, 0.2), 'reshuffle');
    expect(shuffleMock.bufferSources.length).toBe(8);

    const failMock = createMockAudioContext();
    synthesizeSoundEffect(failMock.ctx, failMock.ctx.destination, createNoiseBuffer(failMock.ctx, 0.2), 'busFail');
    expect(failMock.bufferSources.length).toBe(1);
    expect(failMock.oscillators.length).toBeGreaterThanOrEqual(4);
  });

  it('raises busStep pitch smoothly with stepIndex and caps safely', () => {
    const step0 = createMockAudioContext();
    synthesizeSoundEffect(step0.ctx, step0.ctx.destination, createNoiseBuffer(step0.ctx, 0.2), 'busStep', { stepIndex: 0 });
    const step4 = createMockAudioContext();
    synthesizeSoundEffect(step4.ctx, step4.ctx.destination, createNoiseBuffer(step4.ctx, 0.2), 'busStep', { stepIndex: 4 });
    const step99 = createMockAudioContext();
    synthesizeSoundEffect(step99.ctx, step99.ctx.destination, createNoiseBuffer(step99.ctx, 0.2), 'busStep', { stepIndex: 99 });

    const freq0 = step0.oscillators[0].frequency.setValueAtTime.mock.calls[0][0] as number;
    const freq4 = step4.oscillators[0].frequency.setValueAtTime.mock.calls[0][0] as number;
    const freq99 = step99.oscillators[0].frequency.setValueAtTime.mock.calls[0][0] as number;

    expect(freq4).toBeGreaterThan(freq0);
    expect(freq99).toBeGreaterThanOrEqual(freq4);
  });
});
