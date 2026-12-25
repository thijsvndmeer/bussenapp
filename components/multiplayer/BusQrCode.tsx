import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import { UITheme } from '../../types';

const APP_ICON_URL = `${(import.meta.env.BASE_URL || './').replace(/\/?$/, '/')}bussenicon.png`;

export interface BusQrMatrix {
  size: number;
  modules: boolean[][];
  cutoutHalf: number;
}

const isInsideFinderCorner = (row: number, col: number, size: number): boolean => {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= size - 7;
  const inBottomLeft = row >= size - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
};

/**
 * Generates a high-error-correction (Level H) QR matrix with finder corners and
 * a conservative center emblem cutout carved out so any scanner reliably decodes
 * the QR code around the centered bus badge.
 */
export const buildBusQrMatrix = (value: string): BusQrMatrix => {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'H' });
  const size = qr.modules.size;
  const center = (size - 1) / 2;
  const cutoutHalf = Math.max(2, Math.floor(size * 0.115));

  const modules: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      const inFinder = isInsideFinderCorner(r, c, size);
      const inCenter = Math.abs(r - center) <= cutoutHalf && Math.abs(c - center) <= cutoutHalf;
      row.push(!inFinder && !inCenter && Boolean(qr.modules.get(r, c)));
    }
    modules.push(row);
  }

  return { size, modules, cutoutHalf };
};

export interface BusQrCodeProps {
  value: string;
  theme?: UITheme;
  className?: string;
}

const BusFinderPattern: React.FC<{
  x: number;
  y: number;
  isMetro: boolean;
}> = ({ x, y, isMetro }) => {
  const outerRx = isMetro ? 0.4 : 1.7;
  const innerRx = isMetro ? 0.25 : 1.1;
  const coreRx = isMetro ? 0.2 : 0.85;
  return (
    <g>
      <rect x={x} y={y} width={7} height={7} rx={outerRx} fill="#991b1b" />
      <rect x={x + 1} y={y + 1} width={5} height={5} rx={innerRx} fill="#ffffff" />
      <rect x={x + 2} y={y + 2} width={3} height={3} rx={coreRx} fill="#111827" />
    </g>
  );
};

export const BusQrCode: React.FC<BusQrCodeProps> = ({
  value,
  theme = UITheme.CLASSIC,
  className = 'w-full h-full',
}) => {
  const isMetro = theme === UITheme.METRO;
  const margin = 2;

  const matrix = useMemo(() => {
    if (!value) return null;
    try {
      return buildBusQrMatrix(value);
    } catch {
      return null;
    }
  }, [value]);

  if (!matrix) {
    return (
      <div className={`${className} flex items-center justify-center`}>
        <span className="text-xs font-bold text-slate-500 animate-pulse">QR...</span>
      </div>
    );
  }

  const { size, modules, cutoutHalf } = matrix;
  const viewSize = size + margin * 2;
  const dotRadius = isMetro ? 0.12 : 0.34;
  const centerCoord = margin + size / 2;
  const haloSize = (cutoutHalf * 2 + 1) * 0.98;
  const badgePct = (((cutoutHalf * 2 + 1) / viewSize) * 100).toFixed(2);

  return (
    <div className={`relative ${className}`}>
      <svg
        data-bus-qr-code="true"
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        className="w-full h-full block"
        role="img"
        aria-label="Bussen QR-code"
        shapeRendering="geometricPrecision"
      >
        <rect x={0} y={0} width={viewSize} height={viewSize} fill="#ffffff" />

        {/* Custom Bus-themed Finder Corners (crimson outer + obsidian core for reliable scanning) */}
        <BusFinderPattern x={margin} y={margin} isMetro={isMetro} />
        <BusFinderPattern x={margin + size - 7} y={margin} isMetro={isMetro} />
        <BusFinderPattern x={margin} y={margin + size - 7} isMetro={isMetro} />

        {/* Rounded Data Modules */}
        <g fill="#18181b">
          {modules.map((row, r) =>
            row.map((active, c) =>
              active ? (
                <rect
                  key={`${r}-${c}`}
                  x={margin + c + 0.04}
                  y={margin + r + 0.04}
                  width={0.92}
                  height={0.92}
                  rx={dotRadius}
                />
              ) : null
            )
          )}
        </g>

        {/* Crisp white center halo backing for the app icon */}
        <rect
          x={centerCoord - haloSize / 2}
          y={centerCoord - haloSize / 2}
          width={haloSize}
          height={haloSize}
          rx={isMetro ? 0.5 : haloSize * 0.24}
          fill="#ffffff"
        />
      </svg>

      {/* Actual Bussen App Icon */}
      <div
        data-bus-qr-emblem="true"
        className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-white p-[3px] shadow-sm flex items-center justify-center ${
          isMetro ? 'rounded-none' : 'rounded-xl'
        }`}
        style={{ width: `${badgePct}%`, height: `${badgePct}%` }}
      >
        <img
          src={APP_ICON_URL}
          alt="Bussen"
          draggable={false}
          className={`w-full h-full object-cover bg-black ring-1 ring-red-600/60 ${
            isMetro ? 'rounded-none' : 'rounded-lg'
          }`}
        />
      </div>
    </div>
  );
};

export default BusQrCode;
