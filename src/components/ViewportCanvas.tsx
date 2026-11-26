import React, { useRef, useState } from 'react';
import { Columns2, Grid, Upload, Zap } from 'lucide-react';
import { PreviewScale } from '../types/shader';

interface ViewportCanvasProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  previewScale: PreviewScale;
  onChangePreviewScale: (scale: PreviewScale) => void;
  adaptiveDraft: boolean;
  onToggleAdaptiveDraft: (val: boolean) => void;
  isDraftActive: boolean;
  splitEnabled: boolean;
  onToggleSplit: () => void;
  splitPos: number;
  onChangeSplitPos: (pos: number) => void;
  showAlphaGrid: boolean;
  onToggleAlphaGrid: () => void;
  compWidth: number;
  compHeight: number;
  renderMs: number;
  gpuInfo: string;
  onDropMediaFile: (file: File) => void;
  webglError: string | null;
}

export const ViewportCanvas: React.FC<ViewportCanvasProps> = ({
  canvasRef,
  previewScale,
  onChangePreviewScale,
  adaptiveDraft,
  onToggleAdaptiveDraft,
  isDraftActive,
  splitEnabled,
  onToggleSplit,
  splitPos,
  onChangeSplitPos,
  showAlphaGrid,
  onToggleAlphaGrid,
  compWidth,
  compHeight,
  renderMs,
  gpuInfo,
  onDropMediaFile,
  webglError,
}) => {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState<'fit' | '100' | '150'>('fit');
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [dragOverFile, setDragOverFile] = useState(false);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const norm = Math.min(0.98, Math.max(0.02, (clientX - rect.left) / rect.width));
    onChangeSplitPos(norm);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingSplit) return;
    updateSplitFromClientX(e.clientX);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOverFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('video/') || file.type.startsWith('image/'))) {
      onDropMediaFile(file);
    }
  };

  const effectiveScale = isDraftActive ? Math.min(previewScale, 0.333) : previewScale;
  const activeW = Math.round(compWidth * effectiveScale);
  const activeH = Math.round(compHeight * effectiveScale);

  const scaleOptions: { val: PreviewScale; label: string }[] = [
    { val: 1, label: 'Full' },
    { val: 0.5, label: 'Half' },
    { val: 0.333, label: 'Third' },
    { val: 0.25, label: 'Quarter' },
  ];

  return (
    <div
      className="flex-1 min-w-0 flex flex-col bg-[#0A0B0E] relative select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOverFile(true);
      }}
      onDragLeave={() => setDragOverFile(false)}
      onDrop={handleDrop}
    >
      {/* Viewport Toolbar */}
      <div className="h-10 shrink-0 bg-[#111318] border-b border-[#242833] px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {/* Preview Resolution Segmented Control */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[#7D8596] whitespace-nowrap">Preview</span>
            <div className="flex items-center bg-[#0B0D11] border border-[#242833] rounded p-0.5">
              {scaleOptions.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onChangePreviewScale(opt.val)}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    previewScale === opt.val
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#8E95A5] hover:text-[#E6E8EE]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <span className="h-4 w-px bg-[#242833]" aria-hidden="true" />

          {/* Adaptive Draft-on-Drag Toggle */}
          <button
            type="button"
            onClick={() => onToggleAdaptiveDraft(!adaptiveDraft)}
            title="Temporarily drop render scale while scrubbing sliders or timeline for locked 60fps interaction"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
              adaptiveDraft
                ? 'bg-[#E5A93C]/15 border-[#E5A93C]/50 text-[#F4C15D]'
                : 'bg-[#161920] border-[#242833] text-[#8E95A5] hover:text-[#E6E8EE]'
            }`}
          >
            <Zap className="w-3 h-3" aria-hidden="true" />
            Fast Draft
          </button>

          {/* Split Screen Wipe */}
          <button
            type="button"
            onClick={onToggleSplit}
            title="Compare original source footage against ASCII shader output"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
              splitEnabled
                ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                : 'bg-[#161920] border-[#242833] text-[#8E95A5] hover:text-[#E6E8EE]'
            }`}
          >
            <Columns2 className="w-3 h-3" aria-hidden="true" />
            Split Wipe
          </button>

          {/* Alpha Checkerboard */}
          <button
            type="button"
            onClick={onToggleAlphaGrid}
            title="Toggle transparency checkerboard grid"
            className={`p-1.5 rounded border transition-colors ${
              showAlphaGrid
                ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                : 'bg-[#161920] border-[#242833] text-[#8E95A5] hover:text-[#E6E8EE]'
            }`}
          >
            <Grid className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Right Zoom + Clean Inline Resolution Readout */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden xl:flex items-center gap-2 text-[11px] text-[#7D8596] font-mono-tabular whitespace-nowrap">
            <span>
              {activeW}×{activeH}
            </span>
            <span aria-hidden="true">·</span>
            <span>{renderMs.toFixed(1)} ms</span>
            {isDraftActive && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#E5A93C]">Draft</span>
              </>
            )}
          </div>

          <select
            aria-label="Viewport zoom"
            value={zoom}
            onChange={(e) => setZoom(e.target.value as 'fit' | '100' | '150')}
            className="px-2 py-1 text-[11px] font-mono-tabular bg-[#0B0D11] border border-[#242833] rounded text-[#D5D9E2] focus:outline-none focus:border-[#3B82F6]"
          >
            <option value="fit">Fit</option>
            <option value="100">100%</option>
            <option value="150">150%</option>
          </select>
        </div>
      </div>

      {/* Composition Canvas Stage */}
      <div
        className="flex-1 min-h-0 overflow-auto studio-scroll flex items-center justify-center p-5 relative"
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDraggingSplit(false)}
        onPointerLeave={() => setDraggingSplit(false)}
      >
        {webglError ? (
          <div className="max-w-md text-center p-6 border border-[#2A2F3D] bg-[#111318] rounded">
            <p className="text-[14px] font-semibold text-[#F87171] mb-2">
              Hardware WebGL2 Context Unavailable
            </p>
            <p className="text-[12px] text-[#9AA2B4] leading-relaxed">{webglError}</p>
          </div>
        ) : (
          <div
            ref={frameRef}
            className={`relative border border-[#242833] shadow-2xl overflow-hidden ${
              showAlphaGrid ? 'alpha-checkerboard' : 'bg-black'
            }`}
            style={
              zoom === 'fit'
                ? {
                    width: '100%',
                    maxWidth: '1080px',
                    aspectRatio: `${compWidth} / ${compHeight}`,
                    maxHeight: '100%',
                  }
                : {
                    width: `${Math.round(compWidth * (zoom === '150' ? 1.05 : 0.72))}px`,
                    aspectRatio: `${compWidth} / ${compHeight}`,
                    flexShrink: 0,
                  }
            }
          >
            <canvas
              ref={canvasRef}
              className="w-full h-full block"
              style={{ imageRendering: effectiveScale < 0.6 ? 'pixelated' : 'auto' }}
            />

            {/* Interactive Split-Screen Wipe Handle */}
            {splitEnabled && (
              <div
                role="slider"
                aria-label="Before and after split divider"
                aria-valuemin={2}
                aria-valuemax={98}
                aria-valuenow={Math.round(splitPos * 100)}
                tabIndex={0}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingSplit(true);
                  updateSplitFromClientX(e.clientX);
                }}
                style={{ left: `${splitPos * 100}%` }}
                className="absolute top-0 bottom-0 -ml-3 w-6 cursor-ew-resize flex items-center justify-center z-10 group"
              >
                <div className="w-[1.5px] h-full bg-[#E5A93C] shadow-[0_0_8px_rgba(0,0,0,0.9)]" />
                <div className="absolute top-1/2 -translate-y-1/2 w-5 h-8 rounded bg-[#111318] border border-[#E5A93C] flex items-center justify-center text-[10px] font-mono-tabular text-[#E5A93C] shadow-md">
                  ↔
                </div>
                <span className="absolute top-2.5 right-4 text-[10px] font-medium text-[#E6E8EE] bg-black/75 px-1.5 py-0.5 rounded whitespace-nowrap pointer-events-none">
                  Source
                </span>
                <span className="absolute top-2.5 left-4 text-[10px] font-medium text-[#E6E8EE] bg-black/75 px-1.5 py-0.5 rounded whitespace-nowrap pointer-events-none">
                  ASCII Shader
                </span>
              </div>
            )}
          </div>
        )}

        {/* Drag-and-Drop Media Overlay */}
        {dragOverFile && (
          <div className="absolute inset-4 bg-[#0D1017]/90 border-2 border-dashed border-[#3B82F6] rounded-lg flex flex-col items-center justify-center gap-2 z-20 pointer-events-none">
            <Upload className="w-7 h-7 text-[#3B82F6]" aria-hidden="true" />
            <p className="text-[14px] font-semibold text-[#F3F4F6]">
              Drop video or image plate onto composition
            </p>
            <p className="text-[12px] text-[#8E95A5]">Supports MP4, WebM, MOV, PNG, JPG, WebP</p>
          </div>
        )}
      </div>

      {/* Subtle Composition Footer Line (real hardware info only) */}
      <div className="h-6 shrink-0 px-4 border-t border-[#1D202A] bg-[#0D0F14] flex items-center justify-between text-[11px] text-[#6E7687]">
        <span className="truncate max-w-[60%]">GPU: {gpuInfo}</span>
        <span className="font-mono-tabular whitespace-nowrap">
          Comp {compWidth}×{compHeight} · WebGL2
        </span>
      </div>
    </div>
  );
};
