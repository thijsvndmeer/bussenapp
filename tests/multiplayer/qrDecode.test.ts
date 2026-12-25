import { describe, it, expect } from 'vitest';
import QRCode from 'qrcode';
import { decodeQrFromCanvas } from '../../src/multiplayer/qrDecode';
import { PUBLIC_APP_BASE_URL, parseJoinPayload } from '../../src/multiplayer/types';
import { buildBusQrMatrix } from '../../components/multiplayer/BusQrCode';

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

  it('decodes the custom bus-themed QR matrix with center emblem cutout and finder patterns', async () => {
    const payload = `${PUBLIC_APP_BASE_URL}?join=K7MP&s=ABCD1234`;
    const { size, modules } = buildBusQrMatrix(payload);
    const scale = 5;
    const margin = 2;
    const width = (size + margin * 2) * scale;
    const height = width;
    const rgba = new Uint8ClampedArray(width * height * 4);
    rgba.fill(255);

    const fillRect = (gx: number, gy: number, gw: number, gh: number, r: number, g: number, b: number) => {
      for (let y = (gy + margin) * scale; y < (gy + margin + gh) * scale; y++) {
        for (let x = (gx + margin) * scale; x < (gx + margin + gw) * scale; x++) {
          const idx = (y * width + x) * 4;
          rgba[idx] = r;
          rgba[idx + 1] = g;
          rgba[idx + 2] = b;
          rgba[idx + 3] = 255;
        }
      }
    };

    // Draw custom crimson/obsidian finder corners
    const drawFinder = (fx: number, fy: number) => {
      fillRect(fx, fy, 7, 7, 0x99, 0x1b, 0x1b);
      fillRect(fx + 1, fy + 1, 5, 5, 0xff, 0xff, 0xff);
      fillRect(fx + 2, fy + 2, 3, 3, 0x11, 0x18, 0x27);
    };
    drawFinder(0, 0);
    drawFinder(size - 7, 0);
    drawFinder(0, size - 7);

    // Draw carved data modules (center bus emblem cutout remains blank white)
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (modules[r][c]) {
          fillRect(c, r, 1, 1, 0x18, 0x18, 0x1b);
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
