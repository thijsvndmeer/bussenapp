import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera as CapCamera } from '@capacitor/camera';
import { Camera, ScanLine, X } from 'lucide-react';
import { UITheme } from '../../types';
import { parseJoinPayload } from '../../src/multiplayer/types';
import { BarcodeDetectorLike, decodeQrFromBlobOrUrl, decodeQrFromVideo } from '../../src/multiplayer/qrDecode';
import { SlideMenuModal } from '../modals/SlideMenuModal';
import { triggerHaptic } from '../../services/haptics';

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
type ScanMode = 'starting' | 'live' | 'denied' | 'unavailable';

const attachStreamToVideo = (video: HTMLVideoElement | null, stream: MediaStream | null) => {
  if (!video || !stream) return;
  if (video.srcObject !== stream) {
    video.srcObject = stream;
  }
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', 'true');
  video.setAttribute('webkit-playsinline', 'true');
  void video.play().catch(() => undefined);
};

export interface MultiplayerQrScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onJoinRoom: (code: string, secret?: string) => void;
  t: (key: string) => string;
  theme?: UITheme;
}

export const MultiplayerQrScanModal: React.FC<MultiplayerQrScanModalProps> = React.memo(({
  isOpen,
  onClose,
  onJoinRoom,
  t,
  theme = UITheme.CLASSIC,
}) => {
  const [scanMode, setScanMode] = useState<ScanMode>('starting');
  const [scanError, setScanError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isDecodingRef = useRef(false);
  const scanSessionIdRef = useRef(0);
  const onJoinRoomRef = useRef(onJoinRoom);
  onJoinRoomRef.current = onJoinRoom;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const stopCamera = useCallback(() => {
    scanSessionIdRef.current += 1;
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    isDecodingRef.current = false;
  }, []);

  const startLiveCameraScan = useCallback(async () => {
    stopCamera();
    const sessionId = scanSessionIdRef.current;
    setScanError(null);
    setScanMode('starting');

    if (Capacitor.isNativePlatform()) {
      try {
        const perm = await CapCamera.checkPermissions();
        if (sessionId !== scanSessionIdRef.current) return;
        if (perm.camera !== 'granted') {
          const req = await CapCamera.requestPermissions({ permissions: ['camera'] });
          if (sessionId !== scanSessionIdRef.current) return;
          if (req.camera === 'denied') {
            setScanMode('denied');
            return;
          }
        }
      } catch {
        // Proceed to getUserMedia check if native plugin check fails
      }
    }

    if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      if (sessionId === scanSessionIdRef.current) {
        setScanMode('unavailable');
      }
      return;
    }

    let stream: MediaStream;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 720 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (err) {
        const errName = (err as { name?: string })?.name;
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
          throw err;
        }
        if (errName === 'OverconstrainedError' || errName === 'NotFoundError') {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw err;
        }
      }
    } catch (err) {
      if (sessionId !== scanSessionIdRef.current) return;
      const errName = (err as { name?: string })?.name;
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
        setScanMode('denied');
      } else {
        setScanMode('unavailable');
      }
      return;
    }

    if (sessionId !== scanSessionIdRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    streamRef.current = stream;
    setScanMode('live');
    attachStreamToVideo(videoRef.current, stream);

    if (!offscreenCanvasRef.current) {
      offscreenCanvasRef.current = document.createElement('canvas');
    }

    let detector: BarcodeDetectorLike | null = null;
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (Detector) {
      try {
        detector = new Detector({ formats: ['qr_code'] });
      } catch {
        detector = null;
      }
    }

    scanTimerRef.current = setInterval(async () => {
      if (sessionId !== scanSessionIdRef.current || isDecodingRef.current) return;
      const video = videoRef.current;
      const canvas = offscreenCanvasRef.current;
      if (!video || !canvas) return;
      if (video.readyState < 2 && !(video.videoWidth > 0 && video.videoHeight > 0)) return;
      isDecodingRef.current = true;
      try {
        const raw = await decodeQrFromVideo(video, canvas, detector);
        if (!raw || sessionId !== scanSessionIdRef.current) return;
        const parsed = parseJoinPayload(raw);
        if (parsed) {
          void triggerHaptic('success');
          stopCamera();
          onCloseRef.current();
          onJoinRoomRef.current(parsed.code, parsed.secret);
        }
      } catch {
        // ignore transient frame decode error
      } finally {
        isDecodingRef.current = false;
      }
    }, 180);
  }, [stopCamera]);

  useEffect(() => {
    if (isOpen) {
      void startLiveCameraScan();
    } else {
      stopCamera();
      setScanError(null);
    }
    return () => stopCamera();
  }, [isOpen, startLiveCameraScan, stopCamera]);

  useEffect(() => {
    if (isOpen && scanMode === 'live' && streamRef.current) {
      attachStreamToVideo(videoRef.current, streamRef.current);
    }
  }, [isOpen, scanMode]);

  const handleQrPhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError(null);
    try {
      const raw = await decodeQrFromBlobOrUrl(file);
      const parsed = raw ? parseJoinPayload(raw) : null;
      if (parsed) {
        void triggerHaptic('success');
        stopCamera();
        onCloseRef.current();
        onJoinRoomRef.current(parsed.code, parsed.secret);
        return;
      }
      setScanError(t('Geen QR-code gevonden'));
    } catch {
      setScanError(t('Geen QR-code gevonden'));
    }
  };

  const isMetro = theme === UITheme.METRO;
  const roundedClass = isMetro ? 'rounded-none' : 'rounded-xl';
  const stageRoundedClass = isMetro ? 'rounded-none' : 'rounded-2xl';

  return (
    <SlideMenuModal
      isOpen={isOpen}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      zIndex="z-[120]"
      backdropClassName="bg-black/75 backdrop-blur-sm p-4"
      backdropAttributes={{ 'data-mp-qr-scan-modal': 'true' }}
      className={`w-full max-w-xs p-5 shadow-2xl border relative ${
        isMetro
          ? '!bg-black border-2 border-[var(--theme-accent,#fb7185)] !rounded-none font-mono text-white'
          : '!bg-slate-900/95 border-white/15 rounded-3xl text-slate-100'
      }`}
    >
      {({ close }) => (
        <div className="flex flex-col items-center gap-3">
          <div className="w-full flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ScanLine size={15} className="text-emerald-400 shrink-0" />
              <h3 className="text-xs font-black uppercase tracking-wider text-white truncate">
                {t('QR scannen')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                close();
              }}
              aria-label={t('Sluiten')}
              className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X size={15} />
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            data-qr-modal-file-input="true"
            onChange={handleQrPhotoFile}
            className="hidden"
          />

          {scanMode === 'denied' ? (
            <div className="flex flex-col items-center gap-2.5 py-4 px-2 text-center">
              <p className="text-xs font-bold text-amber-200">{t('Geen cameratoegang')}</p>
              <button
                type="button"
                onClick={() => {
                  void triggerHaptic('light');
                  void startLiveCameraScan();
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer active:scale-95 transition-transform ${roundedClass}`}
              >
                <Camera size={14} />
                {t('Camera toestaan')}
              </button>
            </div>
          ) : scanMode === 'unavailable' ? (
            <p className="text-xs font-bold text-slate-300 text-center py-4 px-2">
              {t('Camera niet beschikbaar. Kies een foto van de QR-code.')}
            </p>
          ) : (
            <>
              <div className={`relative w-[200px] h-[200px] overflow-hidden bg-black border border-emerald-400/40 ${stageRoundedClass}`}>
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
                <span aria-hidden="true" className="pointer-events-none absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-emerald-400 rounded-tl-md" />
                <span aria-hidden="true" className="pointer-events-none absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-emerald-400 rounded-tr-md" />
                <span aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-emerald-400 rounded-bl-md" />
                <span aria-hidden="true" className="pointer-events-none absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-emerald-400 rounded-br-md" />
                {scanMode === 'starting' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/70">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                      {t('Camera wordt gestart...')}
                    </span>
                  </div>
                )}
              </div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-300 text-center">
                {t('Richt camera op de QR-code')}
              </p>
            </>
          )}

          {scanError && (
            <p role="alert" className="text-[11px] font-bold text-red-300 text-center">
              {scanError}
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              void triggerHaptic('light');
              fileInputRef.current?.click();
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white cursor-pointer transition-colors active:scale-95 ${roundedClass}`}
          >
            <Camera size={13} />
            {t('Foto van QR-code')}
          </button>
        </div>
      )}
    </SlideMenuModal>
  );
});

MultiplayerQrScanModal.displayName = 'MultiplayerQrScanModal';
