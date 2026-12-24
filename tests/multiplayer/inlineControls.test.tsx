import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { parseJoinPayload } from '../../src/multiplayer/types';
import * as qrDecode from '../../src/multiplayer/qrDecode';
import { MultiplayerInlineControls } from '../../components/multiplayer/MultiplayerInlineControls';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('parseJoinPayload', () => {
  it('extracts room code and secret from invite URL', () => {
    expect(parseJoinPayload('https://example.com/?join=k7mp&s=ABCD1234')).toEqual({
      code: 'K7MP',
      secret: 'ABCD1234',
    });
  });

  it('extracts room code from invite URL without secret', () => {
    expect(parseJoinPayload('http://192.168.1.11:3000/?join=ab12')).toEqual({
      code: 'AB12',
      secret: undefined,
    });
  });

  it('parses raw 4-6 char room codes and rejects invalid input', () => {
    expect(parseJoinPayload('xy9z')).toEqual({ code: 'XY9Z' });
    expect(parseJoinPayload('ab')).toBeNull();
    expect(parseJoinPayload('https://example.com/no-code')).toBeNull();
  });
});

describe('MultiplayerInlineControls', () => {
  it('joins a typed room code and toggles show/scan QR panels', () => {
    const onJoinRoom = vi.fn();
    const { getByLabelText, getByText, queryByText } = render(
      <MultiplayerInlineControls roomCode="K7MP" onJoinRoom={onJoinRoom} t={(k) => k} />
    );

    const input = getByLabelText('Kamercode') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'ab34' } });
    expect(input.value).toBe('AB34');
    fireEvent.click(getByText('Join'));
    expect(onJoinRoom).toHaveBeenCalledWith('AB34');

    fireEvent.click(getByLabelText('QR tonen'));
    expect(getByText('Scan om direct mee te doen')).toBeTruthy();

    fireEvent.click(getByLabelText('QR scannen'));
    expect(queryByText('Scan om direct mee te doen')).toBeNull();
    // jsdom has no camera API -> shows clean fallback text + photo scan button
    expect(getByText('Scan met je telefooncamera of typ de code hierboven.')).toBeTruthy();
    expect(getByText('Foto van QR-code')).toBeTruthy();
  });

  it('scans via live camera without BarcodeDetector and does not restart stream when onJoinRoom changes', async () => {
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

    const decodeSpy = vi
      .spyOn(qrDecode, 'decodeQrFromVideo')
      .mockResolvedValue('https://bussen.app/?join=ZX9Q&s=SECRET99');

    const firstOnJoin = vi.fn();
    const secondOnJoin = vi.fn();
    const { container, getByLabelText, rerender } = render(
      <MultiplayerInlineControls roomCode="K7MP" onJoinRoom={firstOnJoin} t={(k) => k} />
    );

    fireEvent.click(getByLabelText('QR scannen'));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    const videoEl = container.querySelector('video')!;
    Object.defineProperty(videoEl, 'readyState', { configurable: true, get: () => 2 });

    // Re-rendering with a new onJoinRoom reference must NOT restart getUserMedia
    rerender(<MultiplayerInlineControls roomCode="K7MP" onJoinRoom={secondOnJoin} t={(k) => k} />);
    await waitFor(() => expect(secondOnJoin).toHaveBeenCalledWith('ZX9Q', 'SECRET99'), { timeout: 1000 });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(firstOnJoin).not.toHaveBeenCalled();
    expect(decodeSpy).toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalled();

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });
  });

  it('decodes QR code from uploaded/captured photo and shows error on invalid image', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });

    const blobSpy = vi
      .spyOn(qrDecode, 'decodeQrFromBlobOrUrl')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('https://bussen.app/?join=ABCD&s=KEY12345');

    const onJoinRoom = vi.fn();
    const { container, getByLabelText, getByText } = render(
      <MultiplayerInlineControls roomCode="K7MP" onJoinRoom={onJoinRoom} t={(k) => k} />
    );

    fireEvent.click(getByLabelText('QR scannen'));
    const fileInput = container.querySelector('[data-qr-file-input="true"]') as HTMLInputElement;
    const dummyFile = new File(['abc'], 'qr.png', { type: 'image/png' });

    fireEvent.change(fileInput, { target: { files: [dummyFile] } });
    await waitFor(() => expect(getByText('Geen QR-code gevonden')).toBeTruthy());
    expect(onJoinRoom).not.toHaveBeenCalled();

    fireEvent.change(fileInput, { target: { files: [dummyFile] } });
    await waitFor(() => expect(onJoinRoom).toHaveBeenCalledWith('ABCD', 'KEY12345'));
    expect(blobSpy).toHaveBeenCalledTimes(2);
  });

  it('shows camera permission prompt and retries getUserMedia on click after NotAllowedError', async () => {
    const stopTrack = vi.fn();
    const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
    const deniedErr = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(deniedErr)
      .mockResolvedValueOnce(fakeStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

    const { getByLabelText, getByText } = render(
      <MultiplayerInlineControls roomCode="K7MP" onJoinRoom={vi.fn()} t={(k) => k} />
    );

    fireEvent.click(getByLabelText('QR scannen'));
    await waitFor(() => expect(getByText('Geen cameratoegang')).toBeTruthy());
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    fireEvent.click(getByText('Camera toestaan'));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(getByText('Richt camera op de QR-code')).toBeTruthy());

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });
  });
});

describe('App.tsx modal-free multiplayer integration', () => {
  const appSource = fs.readFileSync(path.resolve(__dirname, '../../App.tsx'), 'utf-8');

  it('does not render MultiplayerModal, shows room code top-right, and uses icon-only status indicator', () => {
    expect(appSource).not.toContain('<MultiplayerModal');
    expect(appSource).toContain('<MultiplayerInlineControls');
    expect(appSource).toContain('{mpRoomCode}');
    expect(appSource).not.toContain("t('Live')");
    expect(appSource).toContain('animate-ping');
  });
});
