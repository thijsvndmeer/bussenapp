import { useCallback, useEffect, useRef } from 'react';
import {
  createNoiseBuffer,
  PlaySoundOptions,
  SoundEffect,
  synthesizeSoundEffect,
} from '../src/lib/utils/audio';

export type { SoundEffect, PlaySoundOptions };

const DANGER_ALARM_SRC = '/assets/sounds/danger_alarm.m4a';

export const useAudio = () => {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterOutRef = useRef<AudioNode | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);
  const discoAudioRef = useRef<HTMLAudioElement | null>(null);
  const dangerAlarmRef = useRef<HTMLAudioElement | null>(null);

  const ensureAudioContext = useCallback(() => {
    if (typeof window === 'undefined') return null;
    if (!audioCtxRef.current) {
      const AudioCtor =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      const ctx = new AudioCtor();
      audioCtxRef.current = ctx;

      if (typeof ctx.createDynamicsCompressor === 'function' && typeof ctx.createGain === 'function') {
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-16, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(4, ctx.currentTime);
        compressor.attack.setValueAtTime(0.004, ctx.currentTime);
        compressor.release.setValueAtTime(0.14, ctx.currentTime);

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(0.9, ctx.currentTime);

        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);
        masterOutRef.current = compressor;
      } else {
        masterOutRef.current = ctx.destination;
      }

      if (typeof ctx.createBuffer === 'function') {
        noiseBufferRef.current = createNoiseBuffer(ctx, 0.6);
      }
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(e => console.warn('Audio context resume failed', e));
    }
    return audioCtxRef.current;
  }, []);

  useEffect(() => {
    if (typeof Audio === 'undefined') return;

    const dangerAlarm = new Audio(DANGER_ALARM_SRC);
    dangerAlarm.preload = 'auto';
    dangerAlarm.load();
    dangerAlarmRef.current = dangerAlarm;

    return () => {
      dangerAlarm.pause();
      dangerAlarmRef.current = null;
      discoAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const unlock = () => {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'suspended') {
        ensureAudioContext();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, [ensureAudioContext]);

  const playSound = useCallback(
    (sound: SoundEffect, options?: PlaySoundOptions) => {
      if (sound === 'disco') {
        const baseAudio = dangerAlarmRef.current;
        const audio = baseAudio ? (baseAudio.cloneNode(true) as HTMLAudioElement) : null;
        if (!audio) return;

        if (discoAudioRef.current) {
          discoAudioRef.current.pause();
          discoAudioRef.current.currentTime = 0;
        }

        audio.volume = 1.0;
        audio.play().catch(e => console.warn('Disco sound failed', e));
        discoAudioRef.current = audio;
        return;
      }
      if (sound === 'stopDisco') {
        if (discoAudioRef.current) {
          discoAudioRef.current.pause();
          discoAudioRef.current.currentTime = 0;
          discoAudioRef.current = null;
        }
        return;
      }

      const ctx = ensureAudioContext();
      if (!ctx) return;
      const dest = masterOutRef.current || ctx.destination;
      synthesizeSoundEffect(ctx, dest, noiseBufferRef.current, sound, options);
    },
    [ensureAudioContext]
  );

  return { playSound, ensureAudioContext };
};
