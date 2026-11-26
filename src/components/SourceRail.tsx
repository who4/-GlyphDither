import React, { useRef, useState } from 'react';
import {
  Camera,
  Film,
  Image as ImageIcon,
  Layers,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { ShaderPreset, SourceKind } from '../types/shader';
import { SAMPLE_PLATES } from '../data/presets';

interface SourceRailProps {
  sourceKind: SourceKind;
  onSelectSource: (kind: SourceKind) => void;
  onUploadFile: (file: File) => void;
  uploadedFileName: string | null;
  webcamActive: boolean;
  webcamError: string | null;
  animatePlate: boolean;
  onToggleAnimatePlate: (val: boolean) => void;
  presets: ShaderPreset[];
  activePresetId: string | null;
  onApplyPreset: (preset: ShaderPreset) => void;
  onSavePreset: (name: string) => void;
  onResetDefaults: () => void;
}

const PROCEDURAL_SOURCES: { id: SourceKind; label: string; detail: string }[] = [
  { id: 'procedural_torus', label: 'Kinetic Torus', detail: '3D shaded rotation' },
  { id: 'procedural_plasma', label: 'Fluid Waves', detail: 'Tonal gradient field' },
  { id: 'procedural_tunnel', label: 'Light Corridor', detail: 'Fast motion trails' },
];

const PLATE_SOURCES: { id: SourceKind; label: string; thumb: string }[] = [
  { id: 'plate_sculpture', label: 'Marble Chiaroscuro', thumb: SAMPLE_PLATES.sculpture },
  { id: 'plate_atrium', label: 'Brutalist Atrium', thumb: SAMPLE_PLATES.atrium },
];

export const SourceRail: React.FC<SourceRailProps> = ({
  sourceKind,
  onSelectSource,
  onUploadFile,
  uploadedFileName,
  webcamActive,
  webcamError,
  animatePlate,
  onToggleAnimatePlate,
  presets,
  activePresetId,
  onApplyPreset,
  onSavePreset,
  onResetDefaults,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newPresetName, setNewPresetName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
      e.target.value = '';
    }
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setNewPresetName('');
    setShowSaveInput(false);
  };

  const isPlate =
    sourceKind === 'plate_sculpture' ||
    sourceKind === 'plate_atrium' ||
    sourceKind === 'upload_image';

  return (
    <aside className="w-[248px] shrink-0 bg-[#111318] border-r border-[#242833] flex flex-col min-h-0 select-none">
      <div className="flex-1 overflow-y-auto studio-scroll">
        {/* Source Media Section */}
        <section className="p-4 border-b border-[#242833]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[12px] font-semibold text-[#D5D9E2]">Footage Source</h2>
            <span className="text-[11px] text-[#7D8596]">Layer 01</span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="grid grid-cols-2 gap-2 mb-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-[12px] font-medium text-[#E6E8EE] bg-[#181B22] hover:bg-[#20242E] border border-[#2A2F3D] rounded transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#8E95A5]" aria-hidden="true" />
              Import Media
            </button>
            <button
              type="button"
              onClick={() => onSelectSource(webcamActive ? 'procedural_torus' : 'webcam')}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-[12px] font-medium border rounded transition-colors whitespace-nowrap ${
                sourceKind === 'webcam'
                  ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                  : 'bg-[#181B22] hover:bg-[#20242E] border-[#2A2F3D] text-[#E6E8EE]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              {sourceKind === 'webcam' ? 'Stop Cam' : 'Live Cam'}
            </button>
          </div>

          {uploadedFileName && (sourceKind === 'upload_video' || sourceKind === 'upload_image') && (
            <div className="mb-3 px-2.5 py-1.5 bg-[#181B22] border border-[#2A2F3D] rounded flex items-center gap-2 text-[11px] text-[#D5D9E2]">
              {sourceKind === 'upload_video' ? (
                <Film className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" aria-hidden="true" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{uploadedFileName}</span>
            </div>
          )}

          {webcamError && (
            <p className="mb-3 text-[11px] text-[#F87171] leading-snug">{webcamError}</p>
          )}

          {/* Procedural Generators */}
          <div className="space-y-1 mb-3">
            <p className="text-[11px] font-medium text-[#7D8596] mb-1.5">Motion Generators</p>
            {PROCEDURAL_SOURCES.map((src) => {
              const active = sourceKind === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onSelectSource(src.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? 'bg-[#1D2330] text-[#F3F4F6] ring-1 ring-[#3B82F6]/60'
                      : 'text-[#A0A7B8] hover:bg-[#171A21] hover:text-[#E6E8EE]'
                  }`}
                >
                  <span className="text-[12px] font-medium truncate">{src.label}</span>
                  <span className="text-[11px] text-[#6E7687] truncate">{src.detail}</span>
                </button>
              );
            })}
          </div>

          {/* High-Contrast Studio Plates */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-[#7D8596]">Studio Plates</p>
              {isPlate && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#A0A7B8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={animatePlate}
                    onChange={(e) => onToggleAnimatePlate(e.target.checked)}
                    className="accent-[#3B82F6] rounded"
                  />
                  Slow pan
                </label>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {PLATE_SOURCES.map((plate) => {
                const active = sourceKind === plate.id;
                return (
                  <button
                    key={plate.id}
                    type="button"
                    onClick={() => onSelectSource(plate.id)}
                    className={`group text-left rounded overflow-hidden border transition-colors ${
                      active
                        ? 'border-[#3B82F6] bg-[#1D2330]'
                        : 'border-[#242833] bg-[#161920] hover:border-[#394152]'
                    }`}
                  >
                    <div className="aspect-video w-full bg-[#0A0B0E] overflow-hidden">
                      <img
                        src={plate.thumb}
                        alt={plate.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                      />
                    </div>
                    <div className="px-2 py-1 text-[11px] font-medium text-[#D5D9E2] truncate">
                      {plate.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Quick Presets Section */}
        <section className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[12px] font-semibold text-[#D5D9E2]">Shader Presets</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowSaveInput((v) => !v)}
                title="Save current settings as preset"
                className="p-1 text-[#8E95A5] hover:text-[#F3F4F6] hover:bg-[#1B1F29] rounded transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onResetDefaults}
                title="Reset all effect parameters"
                className="p-1 text-[#8E95A5] hover:text-[#F3F4F6] hover:bg-[#1B1F29] rounded transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {showSaveInput && (
            <form onSubmit={handleSaveSubmit} className="mb-3 flex gap-1.5">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="Preset name..."
                autoFocus
                className="flex-1 min-w-0 px-2.5 py-1.5 text-[12px] bg-[#0B0D11] border border-[#2D3342] rounded text-[#E6E8EE] placeholder-[#656D7E] focus:outline-none focus:border-[#3B82F6]"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 text-[11px] font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded transition-colors whitespace-nowrap"
              >
                Save
              </button>
            </form>
          )}

          <div className="space-y-1">
            {presets.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className={`w-full text-left px-2.5 py-2 rounded transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-[#1D2330] text-[#F3F4F6] ring-1 ring-[#3B82F6]/60'
                      : 'text-[#A0A7B8] hover:bg-[#171A21] hover:text-[#E6E8EE]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium truncate">{preset.name}</div>
                    <div className="text-[11px] text-[#6E7687] truncate">
                      {preset.category} · {preset.params.ditherMode === 'edge_sobel' ? 'Sobel' : preset.params.ditherMode.toUpperCase()}
                    </div>
                  </div>
                  <Layers className="w-3.5 h-3.5 shrink-0 opacity-45" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
};
