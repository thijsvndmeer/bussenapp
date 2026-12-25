import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import * as qrDecode from '../../src/multiplayer/qrDecode';
import { MultiplayerQrScanModal } from '../../components/multiplayer/MultiplayerQrScanModal';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MultiplayerQrScanModal', () => {
  it('uses SlideMenuModal animations, scans live camera, stops tracks, closes, and joins room', async () => {
    const stopTrack = vi.fn();
    const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    Object.defineProperty(window, 'BarcodeDetector', {
      configurable: true,
      value: undefined,
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(qrDecode, 'decodeQrFromVideo').mockResolvedValue('https://bussen.app/?join=PQ9R&s=SEC123');

    const onClose = vi.fn();
    const onJoinRoom = vi.fn();
    const { container } = render(
      <MultiplayerQrScanModal isOpen={true} onClose={onClose} onJoinRoom={onJoinRoom} t={(k) => k} />
    );

    const backdrop = container.querySelector('[data-mp-qr-scan-modal="true"]')!;
    expect(backdrop.className).toContain('animate-backdrop-fade-in');
    expect(backdrop.firstElementChild?.className).toContain('animate-slide-left-enter');

    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    const videoEl = container.querySelector('video')!;
    Object.defineProperty(videoEl, 'readyState', { configurable: true, get: () => 2 });

    await waitFor(() => expect(onJoinRoom).toHaveBeenCalledWith('PQ9R', 'SEC123'), { timeout: 1000 });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalled();

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });
  });

  it('decodes QR code from uploaded/captured photo fallback', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });
    vi.spyOn(qrDecode, 'decodeQrFromBlobOrUrl').mockResolvedValue('https://bussen.app/?join=LM4N&s=KEY9');

    const onClose = vi.fn();
    const onJoinRoom = vi.fn();
    const { container } = render(
      <MultiplayerQrScanModal isOpen={true} onClose={onClose} onJoinRoom={onJoinRoom} t={(k) => k} />
    );

    const fileInput = container.querySelector('[data-qr-modal-file-input="true"]') as HTMLInputElement;
    const dummyFile = new File(['abc'], 'qr.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [dummyFile] } });

    await waitFor(() => expect(onJoinRoom).toHaveBeenCalledWith('LM4N', 'KEY9'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('places the QR scan button right next to Multiplayer starten in App.tsx', () => {
    const appSource = fs.readFileSync(path.resolve(__dirname, '../../App.tsx'), 'utf-8');
    const mpStartIdx = appSource.indexOf('t("Multiplayer starten")');
    expect(mpStartIdx).toBeGreaterThan(-1);
    const snippet = appSource.slice(Math.max(0, mpStartIdx - 200), mpStartIdx + 900);
    expect(snippet).toContain('data-mp-start-qr-scan="true"');
    expect(snippet).toContain('setIsMpQrScanModalOpen(true)');
    expect(appSource).toContain('<MultiplayerQrScanModal');
  });
});
