export interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement | HTMLCanvasElement) => Promise<{ rawValue?: string }[]>;
}

type JsQrFn = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { inversionAttempts?: 'dontInvert' | 'onlyInvert' | 'attemptBoth' | 'invertFirst' }
) => { data: string } | null;

let cachedJsQr: JsQrFn | null = null;

export const loadJsQr = async (): Promise<JsQrFn> => {
  if (cachedJsQr) return cachedJsQr;
  const mod = (await import('jsqr')) as unknown as { default?: JsQrFn } | JsQrFn;
  const fn = typeof mod === 'function' ? mod : mod.default;
  if (typeof fn !== 'function') {
    throw new Error('jsQR module failed to load');
  }
  cachedJsQr = fn;
  return fn;
};

export const decodeQrFromCanvas = async (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): Promise<string | null> => {
  if (width <= 0 || height <= 0) return null;
  const imageData = ctx.getImageData(0, 0, width, height);
  const jsQR = await loadJsQr();
  const result = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
  return result?.data ? result.data : null;
};

export const decodeQrFromVideo = async (
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  detector?: BarcodeDetectorLike | null
): Promise<string | null> => {
  if (detector) {
    try {
      const codes = await detector.detect(video);
      for (const item of codes) {
        if (item.rawValue) return item.rawValue;
      }
    } catch {
      // Fall through to jsQR decoder
    }
  }

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const width = Math.max(1, Math.round(vw * scale));
  const height = Math.max(1, Math.round(vh * scale));

  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, width, height);
  return decodeQrFromCanvas(ctx, width, height);
};

export const decodeQrFromBlobOrUrl = async (source: Blob | string): Promise<string | null> => {
  const isBlob = typeof source !== 'string';
  const url = isBlob ? URL.createObjectURL(source) : source;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load QR image'));
      el.src = url;
    });

    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;

    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(iw, ih));
    const width = Math.max(1, Math.round(iw * scale));
    const height = Math.max(1, Math.round(ih * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, width, height);

    const Detector = (
      typeof window !== 'undefined'
        ? (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike })
            .BarcodeDetector
        : undefined
    );
    if (Detector) {
      try {
        const detector = new Detector({ formats: ['qr_code'] });
        const codes = await detector.detect(canvas);
        for (const item of codes) {
          if (item.rawValue) return item.rawValue;
        }
      } catch {
        // Fall through to jsQR decoder
      }
    }

    return await decodeQrFromCanvas(ctx, width, height);
  } finally {
    if (isBlob) {
      URL.revokeObjectURL(url);
    }
  }
};
