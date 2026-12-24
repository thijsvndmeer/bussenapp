import { describe, it, expect } from 'vitest';
import QRCode from 'qrcode';
import { decodeQrFromCanvas } from '../../src/multiplayer/qrDecode';
import { parseJoinPayload } from '../../src/multiplayer/types';

describe('qrDecode end-to-end with jsQR', () => {
  it('decodes a real generated invite QR matrix back to room code and secret', async () => {
    const payload = 'https://bussen.app/?join=K7MP&s=ABCD1234';
    const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const scale = 4;
    const margin = 4;
    const width = (size + margin * 2) * scale;
    const height = width;
    const rgba = new Uint8ClampedArray(width * height * 4);
    rgba.fill(255);

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!qr.modules.get(r, c)) continue;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const x = (c + margin) * scale + dx;
            const y = (r + margin) * scale + dy;
            const idx = (y * width + x) * 4;
            rgba[idx] = 0;
            rgba[idx + 1] = 0;
            rgba[idx + 2] = 0;
            rgba[idx + 3] = 255;
          }
        }
      }
    }

    const mockCtx = {
      getImageData: () => ({ data: rgba, width, height }),
    } as unknown as CanvasRenderingContext2D;

    const decoded = await decodeQrFromCanvas(mockCtx, width, height);
    expect(decoded).toBe(payload);
    expect(parseJoinPayload(decoded!)).toEqual({ code: 'K7MP', secret: 'ABCD1234' });
  });
});
