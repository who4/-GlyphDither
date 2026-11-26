import React, { useRef, useState } from 'react';
import { Download, FileCode2, FileText, Film, Image as ImageIcon, X } from 'lucide-react';
import { KeyframeTracks, ShaderParams, SourceKind, TimelineState } from '../types/shader';
import { buildGlyphAtlas } from '../engine/glyphAtlas';
import { evaluateParamsAtTime } from '../engine/timelineUtils';
import { renderProceduralOrPlateFrame } from '../engine/proceduralSources';
import {
  WebGLAsciiEngine,
  extractAsciiSvg,
  extractAsciiText,
} from '../engine/webglAsciiEngine';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  params: ShaderParams;
  keyframes: KeyframeTracks;
  timeline: TimelineState;
  sourceKind: SourceKind;
  plateImage: HTMLImageElement | null;
  animatePlate: boolean;
  uploadedVideoEl: HTMLVideoElement | null;
  webcamVideoEl: HTMLVideoElement | null;
}

type ResolutionKey = '1080p' | '1440p' | '4k' | '720p';

const RESOLUTIONS: Record<ResolutionKey, { width: number; height: number; label: string }> = {
  '720p': { width: 1280, height: 720, label: '720p HD (1280×720)' },
  '1080p': { width: 1920, height: 1080, label: '1080p Full HD (1920×1080)' },
  '1440p': { width: 2560, height: 1440, label: '1440p QHD (2560×1440)' },
  '4k': { width: 3840, height: 2160, label: '4K UHD (3840×2160)' },
};

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  params,
  keyframes,
  timeline,
  sourceKind,
  plateImage,
  animatePlate,
  uploadedVideoEl,
  webcamVideoEl,
}) => {
  const [resolution, setResolution] = useState<ResolutionKey>('1080p');
  const [fps, setFps] = useState<24 | 30 | 60>(timeline.fps === 25 ? 30 : timeline.fps);
  const [bitrateMbps, setBitrateMbps] = useState<number>(20);
  const [rangeMode, setRangeMode] = useState<'work' | 'full'>('work');
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const cancelRef = useRef(false);

  if (!open) return null;

  const activeFont =
    params.fontFamily === 'monospace'
      ? `"${params.customFontFamily || 'Consolas'}", monospace`
      : params.fontFamily;

  const getStartEnd = () => {
    if (rangeMode === 'work') {
      return { start: timeline.workAreaStart, end: timeline.workAreaEnd };
    }
    return { start: 0, end: timeline.duration };
  };

  const renderSourceToCanvas = (
    srcCanvas: HTMLCanvasElement,
    srcCtx: CanvasRenderingContext2D,
    tSec: number
  ) => {
    if (sourceKind === 'upload_video' && uploadedVideoEl && uploadedVideoEl.readyState >= 2) {
      srcCtx.drawImage(uploadedVideoEl, 0, 0, srcCanvas.width, srcCanvas.height);
    } else if (sourceKind === 'webcam' && webcamVideoEl && webcamVideoEl.readyState >= 2) {
      srcCtx.drawImage(webcamVideoEl, 0, 0, srcCanvas.width, srcCanvas.height);
    } else {
      renderProceduralOrPlateFrame(
        srcCtx,
        srcCanvas.width,
        srcCanvas.height,
        sourceKind,
        tSec,
        plateImage,
        animatePlate
      );
    }
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleExportVideo = async () => {
    if (exporting) return;
    cancelRef.current = false;
    setExporting(true);
    setProgress(0);
    setStatusNote('Initializing hardware WebGL2 encoder...');

    const { width, height } = RESOLUTIONS[resolution];
    const { start, end } = getStartEnd();
    const durationSec = Math.max(0.5, end - start);
    const totalFrames = Math.max(1, Math.round(durationSec * fps));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = Math.min(width, 1920);
    srcCanvas.height = Math.min(height, 1080);
    const srcCtx = srcCanvas.getContext('2d');

    if (!srcCtx) {
      setStatusNote('Unable to allocate 2D source canvas.');
      setExporting(false);
      return;
    }

    let engine: WebGLAsciiEngine | null = null;
    try {
      engine = new WebGLAsciiEngine(outCanvas);
      const atlas = buildGlyphAtlas(
        params.charset,
        activeFont,
        params.fontWeight,
        params.invertRamp
      );
      engine.updateGlyphAtlas(atlas, params.fontCrisp);

      const mimeCandidates = [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
        'video/mp4',
      ];
      const mimeType =
        mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';

      const stream = outCanvas.captureStream(fps);
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: bitrateMbps * 1_000_000,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingDone = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      recorder.start();

      const frameIntervalMs = 1000 / fps;

      for (let f = 0; f < totalFrames; f++) {
        if (cancelRef.current) break;

        const tSec = start + f / fps;
        if (sourceKind === 'upload_video' && uploadedVideoEl) {
          uploadedVideoEl.currentTime = tSec % Math.max(0.1, uploadedVideoEl.duration || 10);
          await new Promise<void>((r) => {
            const onSeeked = () => {
              uploadedVideoEl.removeEventListener('seeked', onSeeked);
              r();
            };
            uploadedVideoEl.addEventListener('seeked', onSeeked, { once: true });
            setTimeout(r, 80);
          });
        }

        renderSourceToCanvas(srcCanvas, srcCtx, tSec);
        const frameParams = evaluateParamsAtTime(params, keyframes, tSec);
        engine.render(srcCanvas, width, height, frameParams, tSec, -1, f > 0);

        setProgress(Math.round(((f + 1) / totalFrames) * 100));
        setStatusNote(`Rendering frame ${f + 1} of ${totalFrames} (${width}×${height})`);

        await new Promise((r) => setTimeout(r, Math.max(8, frameIntervalMs * 0.55)));
      }

      recorder.stop();
      const videoBlob = await recordingDone;

      if (!cancelRef.current && videoBlob.size > 0) {
        triggerDownload(videoBlob, `GlyphDither_${resolution}_${fps}fps.${ext}`);
        setStatusNote(`Exported ${(videoBlob.size / (1024 * 1024)).toFixed(2)} MB ${ext.toUpperCase()} file.`);
      } else {
        setStatusNote('Export cancelled.');
      }
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Video export failed.');
    } finally {
      engine?.dispose();
      setExporting(false);
    }
  };

  const handleExportStillPng = () => {
    const { width, height } = RESOLUTIONS[resolution];
    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = Math.min(width, 1920);
    srcCanvas.height = Math.min(height, 1080);
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) return;

    renderSourceToCanvas(srcCanvas, srcCtx, timeline.currentTime);
    const engine = new WebGLAsciiEngine(outCanvas);
    const atlas = buildGlyphAtlas(
      params.charset,
      activeFont,
      params.fontWeight,
      params.invertRamp
    );
    engine.updateGlyphAtlas(atlas, params.fontCrisp);
    const frameParams = evaluateParamsAtTime(params, keyframes, timeline.currentTime);
    engine.render(srcCanvas, width, height, frameParams, timeline.currentTime, -1, false);

    outCanvas.toBlob((blob) => {
      if (blob) triggerDownload(blob, `GlyphDither_${resolution}_Frame.png`);
      engine.dispose();
    }, 'image/png');
  };

  const handleExportVectorSvg = () => {
    const { width, height } = RESOLUTIONS[resolution];
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = 1280;
    srcCanvas.height = 720;
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) return;
    renderSourceToCanvas(srcCanvas, srcCtx, timeline.currentTime);
    const atlas = buildGlyphAtlas(
      params.charset,
      activeFont,
      params.fontWeight,
      params.invertRamp
    );
    const frameParams = evaluateParamsAtTime(params, keyframes, timeline.currentTime);
    const svg = extractAsciiSvg(srcCanvas, frameParams, atlas.chars, width, height);
    triggerDownload(new Blob([svg], { type: 'image/svg+xml' }), `GlyphDither_${resolution}.svg`);
  };

  const handleExportPlainText = () => {
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = 1280;
    srcCanvas.height = 720;
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) return;
    renderSourceToCanvas(srcCanvas, srcCtx, timeline.currentTime);
    const atlas = buildGlyphAtlas(
      params.charset,
      activeFont,
      params.fontWeight,
      params.invertRamp
    );
    const frameParams = evaluateParamsAtTime(params, keyframes, timeline.currentTime);
    const txt = extractAsciiText(srcCanvas, frameParams, atlas.chars);
    triggerDownload(new Blob([txt], { type: 'text/plain' }), 'GlyphDither_Frame.txt');
  };

  const { start, end } = getStartEnd();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[540px] bg-[#111318] border border-[#2A2F3D] rounded-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#242833] flex items-center justify-between">
          <div>
            <h2 id="export-modal-title" className="text-[14px] font-semibold text-[#F3F4F6]">
              Export High-Resolution Render
            </h2>
            <p className="text-[12px] text-[#8E95A5]">
              Hardware-accelerated offscreen WebGL2 video & vector output
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 text-[#8E95A5] hover:text-white rounded hover:bg-[#1B1F29] transition-colors disabled:opacity-40"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="export-res" className="block text-[12px] text-[#B4BAC8]">
                Output Resolution
              </label>
              <select
                id="export-res"
                disabled={exporting}
                value={resolution}
                onChange={(e) => setResolution(e.target.value as ResolutionKey)}
                className="w-full px-3 py-2 text-[12px] bg-[#0B0D11] border border-[#2A2F3D] rounded text-[#E6E8EE] focus:outline-none focus:border-[#3B82F6]"
              >
                {(Object.keys(RESOLUTIONS) as ResolutionKey[]).map((k) => (
                  <option key={k} value={k}>
                    {RESOLUTIONS[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="export-fps" className="block text-[12px] text-[#B4BAC8]">
                Frame Rate
              </label>
              <select
                id="export-fps"
                disabled={exporting}
                value={fps}
                onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)}
                className="w-full px-3 py-2 text-[12px] font-mono-tabular bg-[#0B0D11] border border-[#2A2F3D] rounded text-[#E6E8EE] focus:outline-none focus:border-[#3B82F6]"
              >
                <option value={24}>24 fps (Cinema)</option>
                <option value={30}>30 fps (Broadcast)</option>
                <option value={60}>60 fps (High Motion)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[#B4BAC8]">Target Bitrate</span>
                <span className="font-mono-tabular text-[#E6E8EE]">{bitrateMbps} Mbps</span>
              </div>
              <input
                type="range"
                disabled={exporting}
                min={8}
                max={50}
                step={2}
                value={bitrateMbps}
                onChange={(e) => setBitrateMbps(Number(e.target.value))}
                className="w-full studio-slider"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-[12px] text-[#B4BAC8]">Time Range</span>
              <div className="grid grid-cols-2 gap-1 bg-[#0B0D11] p-0.5 rounded border border-[#242833]">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setRangeMode('work')}
                  className={`py-1.5 text-[11px] font-medium rounded transition-colors ${
                    rangeMode === 'work'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#8E95A5] hover:text-[#E6E8EE]'
                  }`}
                >
                  Work Area
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setRangeMode('full')}
                  className={`py-1.5 text-[11px] font-medium rounded transition-colors ${
                    rangeMode === 'full'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#8E95A5] hover:text-[#E6E8EE]'
                  }`}
                >
                  Full Comp
                </button>
              </div>
            </div>
          </div>

          {/* Summary Row */}
          <div className="px-3.5 py-2.5 bg-[#0C0E13] border border-[#242833] rounded flex items-center justify-between text-[12px]">
            <span className="text-[#8E95A5]">
              Range: {start.toFixed(1)}s – {end.toFixed(1)}s ({Math.round((end - start) * fps)} frames)
            </span>
            <span className="font-mono-tabular text-[#D5D9E2]">
              {RESOLUTIONS[resolution].width}×{RESOLUTIONS[resolution].height} · {fps} fps
            </span>
          </div>

          {/* Progress Bar */}
          {(exporting || statusNote) && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5CBD8]">{statusNote}</span>
                {exporting && (
                  <span className="font-mono-tabular text-[#E5A93C]">{progress}%</span>
                )}
              </div>
              {exporting && (
                <div className="h-1.5 w-full bg-[#1C202B] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#3B82F6] transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Primary Video Export Action */}
          <div className="flex items-center gap-2 pt-1">
            {exporting ? (
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="flex-1 py-2.5 px-4 text-[13px] font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded transition-colors"
              >
                Cancel Render
              </button>
            ) : (
              <button
                type="button"
                onClick={handleExportVideo}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-[13px] font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded transition-colors"
              >
                <Film className="w-4 h-4" aria-hidden="true" />
                Render & Download Video ({resolution.toUpperCase()})
              </button>
            )}
          </div>

          {/* Secondary Single-Frame Outputs */}
          <div className="pt-3 border-t border-[#242833]">
            <p className="text-[11px] font-medium text-[#7D8596] mb-2">
              Current Frame Instant Exports
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportStillPng}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-[12px] font-medium bg-[#181B22] hover:bg-[#222632] border border-[#2A2F3D] text-[#E6E8EE] rounded transition-colors disabled:opacity-40"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#8E95A5]" aria-hidden="true" />
                PNG ({resolution})
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportVectorSvg}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-[12px] font-medium bg-[#181B22] hover:bg-[#222632] border border-[#2A2F3D] text-[#E6E8EE] rounded transition-colors disabled:opacity-40"
              >
                <FileCode2 className="w-3.5 h-3.5 text-[#8E95A5]" aria-hidden="true" />
                Vector SVG
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportPlainText}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-[12px] font-medium bg-[#181B22] hover:bg-[#222632] border border-[#2A2F3D] text-[#E6E8EE] rounded transition-colors disabled:opacity-40"
              >
                <FileText className="w-3.5 h-3.5 text-[#8E95A5]" aria-hidden="true" />
                ASCII .TXT
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#242833] bg-[#0D0F14] flex items-center justify-between text-[11px] text-[#7D8596]">
          <span>Keyframes & temporal frame-blending included in render</span>
          <Download className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
};
