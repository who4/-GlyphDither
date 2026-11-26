import React, { useState } from 'react';
import {
  ArrowDownUp,
  ChevronDown,
  ChevronRight,
  Clock,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ColorMode,
  DitherAlgorithm,
  FrameBlendMode,
  KeyframeTracks,
  KeyframeableParam,
  ShaderParams,
} from '../types/shader';
import { CHARSET_PRESETS, COLOR_SWATCHES, FONT_OPTIONS } from '../data/presets';
import { sortCharsetByVisualWeight } from '../engine/glyphAtlas';

interface EffectInspectorProps {
  params: ShaderParams;
  effectiveParams: ShaderParams;
  keyframes: KeyframeTracks;
  histogram: number[];
  onChangeParam: <K extends keyof ShaderParams>(key: K, value: ShaderParams[K]) => void;
  onToggleKeyframeTrack: (key: KeyframeableParam) => void;
  onFlushTemporalBuffer: () => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
}

interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

const InspectorSection: React.FC<SectionProps> = ({ title, defaultOpen = true, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-[#242833]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-[#161922] transition-colors"
      >
        <span className="text-[12px] font-semibold text-[#D5D9E2]">{title}</span>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-[#7D8596]" aria-hidden="true" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-[#7D8596]" aria-hidden="true" />
        )}
      </button>
      {open && <div className="px-4 pb-4 pt-1 space-y-3">{children}</div>}
    </div>
  );
};

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (val: number) => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
  keyframeKey?: KeyframeableParam;
  isKeyframed?: boolean;
  onToggleKeyframe?: (key: KeyframeableParam) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
  onScrubStart,
  onScrubEnd,
  keyframeKey,
  isKeyframed,
  onToggleKeyframe,
}) => {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {keyframeKey && onToggleKeyframe && (
            <button
              type="button"
              onClick={() => onToggleKeyframe(keyframeKey)}
              title={isKeyframed ? 'Disable keyframes for this property' : 'Enable timeline keyframes'}
              className={`p-0.5 rounded transition-colors ${
                isKeyframed
                  ? 'text-[#E5A93C] hover:text-[#F4C15D]'
                  : 'text-[#5A6275] hover:text-[#A0A7B8]'
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <span className="text-[12px] text-[#B4BAC8] truncate">{label}</span>
        </div>
        <span className="text-[11px] font-mono-tabular text-[#E6E8EE] shrink-0">
          {displayValue}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={onScrubStart}
        onPointerUp={onScrubEnd}
        onPointerCancel={onScrubEnd}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full studio-slider"
      />
    </div>
  );
};

export const EffectInspector: React.FC<EffectInspectorProps> = ({
  params,
  effectiveParams,
  keyframes,
  histogram,
  onChangeParam,
  onToggleKeyframeTrack,
  onFlushTemporalBuffer,
  onScrubStart,
  onScrubEnd,
}) => {
  const isTrackActive = (k: KeyframeableParam) => (keyframes[k]?.length ?? 0) > 0;

  const handleSortCharset = () => {
    const activeFont =
      params.fontFamily === 'monospace'
        ? `"${params.customFontFamily || 'Consolas'}", monospace`
        : params.fontFamily;
    const sorted = sortCharsetByVisualWeight(params.charset, activeFont, params.fontWeight);
    onChangeParam('charset', sorted);
    onChangeParam('charsetPresetId', 'custom');
  };

  const activeFontOption =
    FONT_OPTIONS.find((f) => f.family === params.fontFamily)?.id ?? 'custom';

  const ditherModes: { id: DitherAlgorithm; label: string }[] = [
    { id: 'bayer4', label: 'Bayer 4×4' },
    { id: 'bayer8', label: 'Bayer 8×8' },
    { id: 'bayer2', label: 'Bayer 2×2' },
    { id: 'ign', label: 'Gradient Noise' },
    { id: 'halftone', label: 'Halftone' },
    { id: 'edge_sobel', label: 'Sobel Edge' },
    { id: 'none', label: 'None' },
  ];

  const blendModes: { id: FrameBlendMode; label: string }[] = [
    { id: 'off', label: 'Off' },
    { id: 'mix', label: 'Frame Mix' },
    { id: 'trails', label: 'Optical Trails' },
    { id: 'shutter', label: 'Shutter Avg' },
  ];

  const colorModes: { id: ColorMode; label: string }[] = [
    { id: 'monochrome', label: 'Monochrome' },
    { id: 'source', label: 'Source Color' },
    { id: 'duotone', label: 'Duotone' },
    { id: 'tint_source', label: 'Tinted' },
  ];

  return (
    <aside className="w-[336px] shrink-0 bg-[#111318] border-l border-[#242833] flex flex-col min-h-0 select-none">
      {/* Inspector Header */}
      <div className="h-10 shrink-0 px-4 border-b border-[#242833] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#8E95A5]" aria-hidden="true" />
          <h2 className="text-[12px] font-semibold text-[#F3F4F6]">Effect Controls</h2>
        </div>
        <span className="text-[11px] text-[#7D8596]">GlyphDither FX</span>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll">
        {/* 1. Character Grid & Density */}
        <InspectorSection title="Character Density & Grid" defaultOpen>
          <SliderRow
            label="Character Density"
            value={effectiveParams.density}
            min={24}
            max={240}
            step={1}
            displayValue={`${Math.round(effectiveParams.density)} cols`}
            onChange={(v) => onChangeParam('density', Math.round(v))}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
            keyframeKey="density"
            isKeyframed={isTrackActive('density')}
            onToggleKeyframe={onToggleKeyframeTrack}
          />
          <SliderRow
            label="Cell Aspect Ratio"
            value={params.cellAspect}
            min={0.45}
            max={1.2}
            step={0.01}
            displayValue={params.cellAspect.toFixed(2)}
            onChange={(v) => onChangeParam('cellAspect', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
          />
          <SliderRow
            label="Glyph Scale"
            value={params.glyphScale}
            min={0.55}
            max={1.35}
            step={0.01}
            displayValue={`${Math.round(params.glyphScale * 100)}%`}
            onChange={(v) => onChangeParam('glyphScale', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
          />
          <SliderRow
            label="Organic Jitter"
            value={params.cellJitter}
            min={0}
            max={1}
            step={0.01}
            displayValue={`${Math.round(params.cellJitter * 100)}%`}
            onChange={(v) => onChangeParam('cellJitter', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
          />
        </InspectorSection>

        {/* 2. Typography & Custom Character Map */}
        <InspectorSection title="Typography & Character Map" defaultOpen>
          <div className="space-y-1.5">
            <label htmlFor="font-select" className="block text-[12px] text-[#B4BAC8]">
              Font Family
            </label>
            <select
              id="font-select"
              value={activeFontOption}
              onChange={(e) => {
                const chosen = FONT_OPTIONS.find((f) => f.id === e.target.value);
                if (chosen) {
                  onChangeParam('fontFamily', chosen.family);
                }
              }}
              className="w-full px-2.5 py-1.5 text-[12px] bg-[#0B0D11] border border-[#2A2F3D] rounded text-[#E6E8EE] focus:outline-none focus:border-[#3B82F6]"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label} — {f.styleNote}
                </option>
              ))}
            </select>
          </div>

          {activeFontOption === 'custom' && (
            <div className="space-y-1">
              <label htmlFor="custom-font-input" className="block text-[11px] text-[#8E95A5]">
                Windows Installed Font Name
              </label>
              <input
                id="custom-font-input"
                type="text"
                value={params.customFontFamily}
                onChange={(e) => onChangeParam('customFontFamily', e.target.value)}
                placeholder="e.g. Consolas, Cascadia Mono, OCR A"
                className="w-full px-2.5 py-1.5 text-[12px] bg-[#0B0D11] border border-[#2A2F3D] rounded text-[#E6E8EE] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          )}

          {/* Weight + Crispness */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 bg-[#0B0D11] p-0.5 rounded border border-[#242833]">
              {([400, 500, 600, 700] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onChangeParam('fontWeight', w)}
                  className={`px-2 py-1 text-[11px] font-mono-tabular rounded transition-colors ${
                    params.fontWeight === w
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#8E95A5] hover:text-[#E6E8EE]'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 text-[12px] text-[#B4BAC8] cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={params.fontCrisp}
                onChange={(e) => onChangeParam('fontCrisp', e.target.checked)}
                className="accent-[#3B82F6] rounded"
              />
              Crisp edges
            </label>
          </div>

          {/* Character Map Preset */}
          <div className="space-y-1.5">
            <label htmlFor="charset-preset" className="block text-[12px] text-[#B4BAC8]">
              Character Map Preset
            </label>
            <select
              id="charset-preset"
              value={params.charsetPresetId}
              onChange={(e) => {
                const preset = CHARSET_PRESETS.find((c) => c.id === e.target.value);
                if (preset) {
                  onChangeParam('charsetPresetId', preset.id);
                  onChangeParam('charset', preset.chars);
                }
              }}
              className="w-full px-2.5 py-1.5 text-[12px] bg-[#0B0D11] border border-[#2A2F3D] rounded text-[#E6E8EE] focus:outline-none focus:border-[#3B82F6]"
            >
              {CHARSET_PRESETS.map((cp) => (
                <option key={cp.id} value={cp.id}>
                  {cp.name}
                </option>
              ))}
              {params.charsetPresetId === 'custom' && (
                <option value="custom">Custom Map ({Array.from(params.charset).length} glyphs)</option>
              )}
            </select>
          </div>

          {/* Editable Custom Character Map */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="custom-charset" className="text-[12px] text-[#B4BAC8]">
                Custom Ramp (Dark to Light)
              </label>
              <span className="text-[11px] font-mono-tabular text-[#7D8596]">
                {Array.from(params.charset).length} chars
              </span>
            </div>
            <input
              id="custom-charset"
              type="text"
              value={params.charset}
              onChange={(e) => {
                onChangeParam('charset', e.target.value);
                onChangeParam('charsetPresetId', 'custom');
              }}
              spellCheck={false}
              className="w-full px-2.5 py-1.5 text-[13px] font-mono-tabular tracking-wider bg-[#0B0D11] border border-[#2A2F3D] rounded text-[#F3F4F6] focus:outline-none focus:border-[#3B82F6]"
            />

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={handleSortCharset}
                title="Measure pixel ink density of each character in the selected font and sort automatically"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-[#181B22] hover:bg-[#212530] border border-[#2A2F3D] text-[#D5D9E2] rounded transition-colors whitespace-nowrap"
              >
                <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                Auto-Sort Weight
              </button>
              <button
                type="button"
                onClick={() => onChangeParam('invertRamp', !params.invertRamp)}
                className={`px-3 py-1.5 text-[11px] font-medium border rounded transition-colors whitespace-nowrap ${
                  params.invertRamp
                    ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                    : 'bg-[#181B22] hover:bg-[#212530] border-[#2A2F3D] text-[#D5D9E2]'
                }`}
              >
                Invert Ramp
              </button>
            </div>
          </div>
        </InspectorSection>

        {/* 3. Brightness & Threshold */}
        <InspectorSection title="Brightness & Threshold" defaultOpen>
          {/* Live Luminance Histogram with Threshold Cutoffs */}
          <div className="bg-[#0B0D11] border border-[#242833] rounded p-2">
            <div className="flex items-center justify-between text-[10px] text-[#7D8596] mb-1 font-mono-tabular">
              <span>0%</span>
              <span>Luminance Distribution</span>
              <span>100%</span>
            </div>
            <div className="relative h-12 w-full">
              <svg
                viewBox="0 0 320 48"
                preserveAspectRatio="none"
                className="w-full h-full block"
                aria-label="Frame luminance histogram"
              >
                {histogram.map((h, i) => {
                  const normX = i / 32;
                  const inside =
                    normX >= effectiveParams.thresholdLow &&
                    normX <= effectiveParams.thresholdHigh;
                  const barH = Math.max(1.5, h * 44);
                  return (
                    <rect
                      key={i}
                      x={i * 10 + 1}
                      y={48 - barH}
                      width={8}
                      height={barH}
                      fill={inside ? '#525C72' : '#232836'}
                      rx={1}
                    />
                  );
                })}
                {/* Low threshold cutoff line */}
                <line
                  x1={effectiveParams.thresholdLow * 320}
                  y1={0}
                  x2={effectiveParams.thresholdLow * 320}
                  y2={48}
                  stroke="#3B82F6"
                  strokeWidth={2}
                />
                {/* High threshold cutoff line */}
                <line
                  x1={effectiveParams.thresholdHigh * 320}
                  y1={0}
                  x2={effectiveParams.thresholdHigh * 320}
                  y2={48}
                  stroke="#E5A93C"
                  strokeWidth={2}
                />
              </svg>
            </div>
          </div>

          <SliderRow
            label="Black Threshold"
            value={effectiveParams.thresholdLow}
            min={0}
            max={0.9}
            step={0.01}
            displayValue={`${Math.round(effectiveParams.thresholdLow * 100)}%`}
            onChange={(v) => {
              onChangeParam('thresholdLow', Math.min(v, params.thresholdHigh - 0.05));
            }}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
            keyframeKey="thresholdLow"
            isKeyframed={isTrackActive('thresholdLow')}
            onToggleKeyframe={onToggleKeyframeTrack}
          />
          <SliderRow
            label="White Threshold"
            value={effectiveParams.thresholdHigh}
            min={0.1}
            max={1}
            step={0.01}
            displayValue={`${Math.round(effectiveParams.thresholdHigh * 100)}%`}
            onChange={(v) => {
              onChangeParam('thresholdHigh', Math.max(v, params.thresholdLow + 0.05));
            }}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
            keyframeKey="thresholdHigh"
            isKeyframed={isTrackActive('thresholdHigh')}
            onToggleKeyframe={onToggleKeyframeTrack}
          />
          <SliderRow
            label="Gamma"
            value={params.gamma}
            min={0.25}
            max={2.8}
            step={0.02}
            displayValue={params.gamma.toFixed(2)}
            onChange={(v) => onChangeParam('gamma', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
          />
          <SliderRow
            label="Brightness"
            value={params.brightness}
            min={-0.5}
            max={0.5}
            step={0.01}
            displayValue={`${params.brightness >= 0 ? '+' : ''}${Math.round(params.brightness * 100)}%`}
            onChange={(v) => onChangeParam('brightness', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
          />
          <SliderRow
            label="Contrast"
            value={effectiveParams.contrast}
            min={0.2}
            max={2.5}
            step={0.02}
            displayValue={`${Math.round(effectiveParams.contrast * 100)}%`}
            onChange={(v) => onChangeParam('contrast', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
            keyframeKey="contrast"
            isKeyframed={isTrackActive('contrast')}
            onToggleKeyframe={onToggleKeyframeTrack}
          />
        </InspectorSection>

        {/* 4. Dithering Engine */}
        <InspectorSection title="Dithering Matrix" defaultOpen>
          <div className="grid grid-cols-3 gap-1">
            {ditherModes.map((mode) => {
              const active = params.ditherMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onChangeParam('ditherMode', mode.id)}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap truncate ${
                    active
                      ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                      : 'bg-[#161920] border-[#242833] text-[#9AA2B4] hover:text-[#E6E8EE]'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          <SliderRow
            label="Dither Strength"
            value={effectiveParams.ditherStrength}
            min={0}
            max={1}
            step={0.01}
            displayValue={`${Math.round(effectiveParams.ditherStrength * 100)}%`}
            onChange={(v) => onChangeParam('ditherStrength', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
            keyframeKey="ditherStrength"
            isKeyframed={isTrackActive('ditherStrength')}
            onToggleKeyframe={onToggleKeyframeTrack}
          />

          <SliderRow
            label="Matrix Scale"
            value={params.ditherScale}
            min={1}
            max={4}
            step={1}
            displayValue={`${params.ditherScale}×`}
            onChange={(v) => onChangeParam('ditherScale', Math.round(v))}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
          />

          {params.ditherMode === 'edge_sobel' && (
            <SliderRow
              label="Edge Sensitivity"
              value={params.edgeSensitivity}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(params.edgeSensitivity * 100)}%`}
              onChange={(v) => onChangeParam('edgeSensitivity', v)}
              onScrubStart={onScrubStart}
              onScrubEnd={onScrubEnd}
            />
          )}
        </InspectorSection>

        {/* 5. Frame Blending (Temporal Motion Smoothing) */}
        <InspectorSection title="Frame Blending & Motion" defaultOpen>
          <div className="grid grid-cols-2 gap-1">
            {blendModes.map((mode) => {
              const active = params.frameBlendMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onChangeParam('frameBlendMode', mode.id)}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                      : 'bg-[#161920] border-[#242833] text-[#9AA2B4] hover:text-[#E6E8EE]'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          <SliderRow
            label="Blend Persistence"
            value={effectiveParams.frameBlendAmount}
            min={0}
            max={0.95}
            step={0.01}
            displayValue={`${Math.round(effectiveParams.frameBlendAmount * 100)}%`}
            onChange={(v) => onChangeParam('frameBlendAmount', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
            keyframeKey="frameBlendAmount"
            isKeyframed={isTrackActive('frameBlendAmount')}
            onToggleKeyframe={onToggleKeyframeTrack}
          />

          <SliderRow
            label="Motion Smoothing"
            value={params.motionSmoothing}
            min={0}
            max={1}
            step={0.01}
            displayValue={`${Math.round(params.motionSmoothing * 100)}%`}
            onChange={(v) => onChangeParam('motionSmoothing', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
          />

          <button
            type="button"
            onClick={onFlushTemporalBuffer}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-[#181B22] hover:bg-[#212530] border border-[#2A2F3D] text-[#D5D9E2] rounded transition-colors"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            Flush Frame Buffer
          </button>
        </InspectorSection>

        {/* 6. Color & Compositing */}
        <InspectorSection title="Color & Compositing" defaultOpen={false}>
          <div className="grid grid-cols-2 gap-1">
            {colorModes.map((m) => {
              const active = params.colorMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeParam('colorMode', m.id)}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                      : 'bg-[#161920] border-[#242833] text-[#9AA2B4] hover:text-[#E6E8EE]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {params.colorMode === 'duotone' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1 text-[11px] text-[#9AA2B4]">
                <span>Shadow</span>
                <div className="flex items-center gap-2 bg-[#0B0D11] border border-[#2A2F3D] rounded px-2 py-1">
                  <input
                    type="color"
                    value={params.duotoneShadow}
                    onChange={(e) => onChangeParam('duotoneShadow', e.target.value)}
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                  <span className="font-mono-tabular text-[11px] text-[#D5D9E2]">
                    {params.duotoneShadow.toUpperCase()}
                  </span>
                </div>
              </label>
              <label className="space-y-1 text-[11px] text-[#9AA2B4]">
                <span>Highlight</span>
                <div className="flex items-center gap-2 bg-[#0B0D11] border border-[#2A2F3D] rounded px-2 py-1">
                  <input
                    type="color"
                    value={params.duotoneHighlight}
                    onChange={(e) => onChangeParam('duotoneHighlight', e.target.value)}
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                  <span className="font-mono-tabular text-[11px] text-[#D5D9E2]">
                    {params.duotoneHighlight.toUpperCase()}
                  </span>
                </div>
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1 text-[11px] text-[#9AA2B4]">
                <span>Glyph Ink</span>
                <div className="flex items-center gap-2 bg-[#0B0D11] border border-[#2A2F3D] rounded px-2 py-1">
                  <input
                    type="color"
                    value={params.fgColor}
                    onChange={(e) => onChangeParam('fgColor', e.target.value)}
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                  <span className="font-mono-tabular text-[11px] text-[#D5D9E2]">
                    {params.fgColor.toUpperCase()}
                  </span>
                </div>
              </label>
              <label className="space-y-1 text-[11px] text-[#9AA2B4]">
                <span>Canvas Bg</span>
                <div className="flex items-center gap-2 bg-[#0B0D11] border border-[#2A2F3D] rounded px-2 py-1">
                  <input
                    type="color"
                    value={params.bgColor}
                    onChange={(e) => onChangeParam('bgColor', e.target.value)}
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                  <span className="font-mono-tabular text-[11px] text-[#D5D9E2]">
                    {params.bgColor.toUpperCase()}
                  </span>
                </div>
              </label>
            </div>
          )}

          {/* Quick Palette Swatches */}
          <div className="flex items-center gap-1.5">
            {COLOR_SWATCHES.map((sw) => (
              <button
                key={sw.name}
                type="button"
                title={sw.name}
                onClick={() => {
                  onChangeParam('colorMode', 'monochrome');
                  onChangeParam('fgColor', sw.fg);
                  onChangeParam('bgColor', sw.bg);
                }}
                className="w-6 h-6 rounded border border-[#323848] overflow-hidden flex shrink-0 hover:scale-105 transition-transform"
              >
                <span className="w-1/2 h-full" style={{ backgroundColor: sw.bg }} />
                <span className="w-1/2 h-full" style={{ backgroundColor: sw.fg }} />
              </button>
            ))}
          </div>

          <SliderRow
            label="Original Source Mix"
            value={effectiveParams.sourceMix}
            min={0}
            max={1}
            step={0.01}
            displayValue={`${Math.round(effectiveParams.sourceMix * 100)}%`}
            onChange={(v) => onChangeParam('sourceMix', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
            keyframeKey="sourceMix"
            isKeyframed={isTrackActive('sourceMix')}
            onToggleKeyframe={onToggleKeyframeTrack}
          />

          <SliderRow
            label="Scanline Modulation"
            value={params.scanlines}
            min={0}
            max={0.45}
            step={0.01}
            displayValue={`${Math.round(params.scanlines * 100)}%`}
            onChange={(v) => onChangeParam('scanlines', v)}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
          />

          <label className="flex items-center justify-between pt-1 cursor-pointer">
            <span className="text-[12px] text-[#B4BAC8]">Transparent Background (Alpha)</span>
            <input
              type="checkbox"
              checked={params.transparentBg}
              onChange={(e) => onChangeParam('transparentBg', e.target.checked)}
              className="accent-[#3B82F6] rounded"
            />
          </label>
        </InspectorSection>
      </div>
    </aside>
  );
};
