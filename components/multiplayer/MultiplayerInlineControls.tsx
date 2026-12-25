import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera as CapCamera } from '@capacitor/camera';
import { Camera, Check, Copy, QrCode, ScanLine, X } from 'lucide-react';
import { UITheme } from '../../types';
import { mpSession } from '../../src/multiplayer/sessionManager';
import { normalizeRoomCode, parseJoinPayload } from '../../src/multiplayer/types';
import { BarcodeDetectorLike, decodeQrFromBlobOrUrl, decodeQrFromVideo } from '../../src/multiplayer/qrDecode';
import { triggerHaptic } from '../../services/haptics';
import { BusQrCode } from './BusQrCode';

export interface MultiplayerInlineControlsProps {
  roomCode: string | null;
  onJoinRoom: (code: string, secret?: string) => void;
  activePanel?: 'none' | 'show' | 'scan';
  onActivePanelChange?: (panel: 'none' | 'show' | 'scan') => void;
  t: (key: string) => string;
  theme?: UITheme;
}

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
type ScanMode = 'starting' | 'live' | 'denied' | 'unavailable';
type InlinePanel = 'none' | 'show' | 'scan';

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

export const MultiplayerInlineControls: React.FC<MultiplayerInlineControlsProps> = ({
  roomCode,
  onJoinRoom,
  activePanel: controlledPanel,
  onActivePanelChange,
  t,
  theme = UITheme.CLASSIC,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [internalPanel, setInternalPanel] = useState<InlinePanel>('none');
  const [closingPanel, setClosingPanel] = useState<InlinePanel>('none');
  const activePanel = controlledPanel ?? internalPanel;
  const setActivePanel = useCallback(
    (next: InlinePanel | ((prev: InlinePanel) => InlinePanel)) => {
      const resolved = typeof next === 'function' ? next(activePanel) : next;
      if (onActivePanelChange) {
        onActivePanelChange(resolved);
      } else {
        setInternalPanel(resolved);
      }
    },
    [activePanel, onActivePanelChange]
  );
  const [copied, setCopied] = useState(false);
  const [scanMode, setScanMode] = useState<ScanMode>('starting');
  const [scanError, setScanError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closePanelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevPanelRef = useRef<InlinePanel>('none');
  const isDecodingRef = useRef(false);
  const scanSessionIdRef = useRef(0);
  const onJoinRoomRef = useRef(onJoinRoom);
  onJoinRoomRef.current = onJoinRoom;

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

    // Explicitly request native camera permission on Android/iOS Capacitor inside the user gesture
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
          setActivePanel('none');
          onJoinRoomRef.current(parsed.code, parsed.secret);
        }
      } catch {
        // ignore transient frame decode error
      } finally {
        isDecodingRef.current = false;
      }
    }, 180);
  }, [stopCamera]);

  // Bind live stream after React mounts the <video> element on panel transition
  useEffect(() => {
    if (activePanel === 'scan' && scanMode === 'live' && streamRef.current) {
      attachStreamToVideo(videoRef.current, streamRef.current);
    }
  }, [activePanel, scanMode]);

  useEffect(() => {
    if (activePanel !== 'scan') {
      stopCamera();
      setScanError(null);
    }
  }, [activePanel, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (closePanelTimerRef.current) clearTimeout(closePanelTimerRef.current);
    };
  }, [stopCamera]);

  useEffect(() => {
    const prev = prevPanelRef.current;
    prevPanelRef.current = activePanel;
    if (activePanel !== 'scan') {
      stopCamera();
    }
    if (closePanelTimerRef.current) {
      clearTimeout(closePanelTimerRef.current);
      closePanelTimerRef.current = null;
    }
    if (activePanel !== 'none') {
      setClosingPanel('none');
    } else if (prev !== 'none') {
      setClosingPanel(prev);
      closePanelTimerRef.current = setTimeout(() => {
        setClosingPanel('none');
        closePanelTimerRef.current = null;
      }, 250);
    }
  }, [activePanel, stopCamera]);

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
        setActivePanel('none');
        onJoinRoomRef.current(parsed.code, parsed.secret);
        return;
      }
      setScanError(t('Geen QR-code gevonden'));
    } catch {
      setScanError(t('Geen QR-code gevonden'));
    }
  };

  const handleJoinSubmit = () => {
    const code = normalizeRoomCode(codeInput);
    if (code.length < 4) return;
    void triggerHaptic('light');
    setCodeInput('');
    setActivePanel('none');
    onJoinRoom(code);
  };

  const handleCopy = async () => {
    const text = mpSession.getInviteUrl() || roomCode || '';
    if (!text) return;
    void triggerHaptic('light');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard errors on insecure context
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  const isMetro = theme === UITheme.METRO;
  const roundedClass = isMetro ? 'rounded-none' : 'rounded-xl';
  const stageRoundedClass = isMetro ? 'rounded-none' : 'rounded-2xl';
  const qrBtnClass = (active: boolean) =>
    `w-8 h-8 flex items-center justify-center border shrink-0 cursor-pointer transition-all active:scale-95 disabled:opacity-35 ${roundedClass} ${
      active
        ? 'bg-emerald-400 text-slate-950 border-emerald-300 shadow-[0_0_16px_rgba(52,211,153,0.28)]'
        : 'bg-white/10 hover:bg-white/20 text-white border-white/15'
    }`;
  const isExpanded = (activePanel === 'show' && Boolean(roomCode)) || activePanel === 'scan';
  const renderedPanel = activePanel !== 'none' ? activePanel : closingPanel;

  return (
    <div className="px-3 pt-2.5 pb-1.5 border-b border-slate-700/40 bg-slate-900/35 flex flex-col shrink-0">
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={codeInput}
          onChange={(e) => setCodeInput(normalizeRoomCode(e.target.value))}
          onKeyDown={(e) => e.key === 'Enter' && handleJoinSubmit()}
          maxLength={6}
          placeholder={t('Code...')}
          aria-label={t('Kamercode')}
          className={`flex-1 min-w-0 bg-black/40 border border-white/15 px-3 py-1.5 text-center font-mono text-xs font-black uppercase tracking-[0.22em] text-white placeholder:text-slate-500 placeholder:tracking-normal focus:outline-none focus:border-emerald-400 ${roundedClass}`}
        />
        <button
          type="button"
          disabled={codeInput.length < 4}
          onClick={handleJoinSubmit}
          className={`px-3 py-1.5 bg-white text-slate-950 text-[11px] font-black uppercase tracking-wider disabled:opacity-35 cursor-pointer shrink-0 active:scale-95 transition-transform ${roundedClass}`}
        >
          {t('Join')}
        </button>
        <button
          type="button"
          disabled={!roomCode}
          onClick={() => {
            void triggerHaptic(activePanel === 'show' ? 'tick' : 'light');
            setActivePanel((p) => (p === 'show' ? 'none' : 'show'));
          }}
          aria-label={t('QR tonen')}
          title={t('QR tonen')}
          className={qrBtnClass(activePanel === 'show')}
        >
          <QrCode size={15} />
        </button>
        <button
          type="button"
          onClick={() => {
            void triggerHaptic(activePanel === 'scan' ? 'tick' : 'light');
            if (activePanel === 'scan') {
              stopCamera();
              setActivePanel('none');
            } else {
              setActivePanel('scan');
              void startLiveCameraScan();
            }
          }}
          aria-label={t('QR scannen')}
          title={t('QR scannen')}
          className={qrBtnClass(activePanel === 'scan')}
        >
          <ScanLine size={15} />
        </button>
      </div>

      <div
        data-mp-inline-expansion="true"
        aria-hidden={!isExpanded}
        className={`grid transition-[grid-template-rows,opacity,margin] duration-250 ease-out transform-gpu ${
          isExpanded
            ? 'grid-rows-[1fr] opacity-100 mt-2'
            : 'grid-rows-[0fr] opacity-0 pointer-events-none mt-0'
        }`}
      >
        <div className="overflow-hidden min-h-0">
          {renderedPanel === 'show' && roomCode && (
            <div
              className={`flex flex-col items-center gap-3 bg-black/45 border border-white/15 p-3.5 transition-transform duration-250 ease-out ${stageRoundedClass} ${
                isExpanded ? 'translate-y-0' : '-translate-y-1'
              }`}
            >
              <div className="w-full flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <QrCode size={15} className="text-emerald-400 shrink-0" />
                  <h3 className="text-xs font-black uppercase tracking-wider text-white truncate">
                    {t('QR tonen')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void triggerHaptic('tick');
                    setActivePanel('none');
                  }}
                  aria-label={t('Sluiten')}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X size={15} />
                </button>
              </div>
              <div
                className={`w-[200px] h-[200px] bg-white p-2 border-2 border-amber-400/50 shadow-[0_0_20px_rgba(239,68,68,0.2)] flex items-center justify-center overflow-hidden ${stageRoundedClass}`}
              >
                <BusQrCode value={mpSession.getInviteUrl() || roomCode} theme={theme} />
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-black tracking-[0.22em] text-white">{roomCode}</span>
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label={t('Kopieer uitnodigingslink')}
                  className={`w-8 h-8 flex items-center justify-center border border-white/15 bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0 ${roundedClass}`}
                >
                  {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                </button>
              </div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-300 text-center">
                {t('Scan om direct mee te doen')}
              </p>
            </div>
          )}

          {renderedPanel === 'scan' && (
            <div
              className={`relative bg-black/45 border border-white/15 p-3.5 flex flex-col items-center gap-3 transition-transform duration-250 ease-out ${stageRoundedClass} ${
                isExpanded ? 'translate-y-0' : '-translate-y-1'
              }`}
            >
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
                    void triggerHaptic('tick');
                    stopCamera();
                    setActivePanel('none');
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
                data-qr-file-input="true"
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
                  {t('Scan met je telefooncamera of typ de code hierboven.')}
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
        </div>
      </div>
    </div>
  );
};

export default MultiplayerInlineControls;
