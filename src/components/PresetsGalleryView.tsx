import React, { useRef, useState } from 'react';
import { Check, Download, Trash2, Upload } from 'lucide-react';
import { ShaderPreset } from '../types/shader';

interface PresetsGalleryViewProps {
  presets: ShaderPreset[];
  activePresetId: string | null;
  onApplyPreset: (preset: ShaderPreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  onImportPresetJson: (preset: ShaderPreset) => void;
}

export const PresetsGalleryView: React.FC<PresetsGalleryViewProps> = ({
  presets,
  activePresetId,
  onApplyPreset,
  onDeleteCustomPreset,
  onImportPresetJson,
}) => {
  const [category, setCategory] = useState<string>('All');
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const categories = ['All', 'Editorial', 'Retro', 'Technical', 'Print', 'Motion', 'Custom'];

  const filtered = presets.filter((p) => {
    if (category === 'All') return true;
    if (category === 'Custom') return Boolean(p.isCustom);
    return p.category === category;
  });

  const handleExportPreset = (preset: ShaderPreset) => {
    const blob = new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.glyphdither.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !parsed.params) {
        throw new Error('Invalid preset JSON: missing params block.');
      }
      const imported: ShaderPreset = {
        id: `custom-${Date.now()}`,
        name: typeof parsed.name === 'string' ? parsed.name : file.name.replace(/\.json$/i, ''),
        category: 'Custom',
        description:
          typeof parsed.description === 'string'
            ? parsed.description
            : 'Imported custom shader preset.',
        isCustom: true,
        params: parsed.params,
      };
      onImportPresetJson(imported);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to parse preset file.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex-1 min-h-0 bg-[#0A0B0E] flex flex-col overflow-hidden">
      {/* Header & Filters */}
      <div className="px-6 py-5 border-b border-[#242833] bg-[#111318] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[18px] font-semibold text-[#F3F4F6] tracking-tight">
            Shader Preset Library
          </h1>
          <p className="text-[13px] text-[#8E95A5] mt-1">
            Curated After Effects ASCII dithering looks and your saved custom character maps.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium bg-[#181B22] hover:bg-[#232836] border border-[#2A2F3D] text-[#E6E8EE] rounded transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Import Preset JSON
          </button>
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="px-6 py-3 border-b border-[#242833] bg-[#0E1015] flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 bg-[#14171F] p-1 rounded border border-[#242833]">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1 text-[12px] font-medium rounded transition-colors whitespace-nowrap ${
                category === cat
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#8E95A5] hover:text-[#E6E8EE]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        {importError && <span className="text-[12px] text-[#F87171]">{importError}</span>}
      </div>

      {/* Preset Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-6">
        {filtered.length === 0 ? (
          <div className="max-w-md mx-auto mt-16 text-center p-6 border border-[#242833] bg-[#111318] rounded">
            <p className="text-[14px] font-medium text-[#E6E8EE]">No presets in this category</p>
            <p className="text-[12px] text-[#8E95A5] mt-1">
              Save your current shader settings from the Workspace panel or import a preset JSON file.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 max-w-[1320px]">
            {filtered.map((preset) => {
              const isActive = activePresetId === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`p-4 rounded border bg-[#111318] flex flex-col justify-between gap-4 transition-colors ${
                    isActive ? 'border-[#3B82F6]' : 'border-[#242833] hover:border-[#343B4D]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-[14px] font-semibold text-[#F3F4F6]">{preset.name}</h3>
                        <div className="text-[11px] text-[#7D8596] mt-0.5 flex items-center gap-1.5">
                          <span>{preset.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{preset.params.density} cols</span>
                          <span aria-hidden="true">·</span>
                          <span>{preset.params.ditherMode}</span>
                        </div>
                      </div>

                      {/* Palette swatch preview */}
                      <div className="w-7 h-7 rounded border border-[#2D3342] overflow-hidden flex shrink-0">
                        <span className="w-1/2 h-full" style={{ backgroundColor: preset.params.bgColor }} />
                        <span
                          className="w-1/2 h-full"
                          style={{
                            backgroundColor:
                              preset.params.colorMode === 'duotone'
                                ? preset.params.duotoneHighlight
                                : preset.params.fgColor,
                          }}
                        />
                      </div>
                    </div>

                    <p className="text-[12px] text-[#9AA2B4] mt-2.5 leading-relaxed">
                      {preset.description}
                    </p>

                    <div
                      className="mt-3 px-2.5 py-1.5 bg-[#0A0B0E] border border-[#1E222C] rounded font-mono-tabular text-[12px] tracking-widest truncate"
                      style={{ color: preset.params.fgColor }}
                    >
                      {preset.params.charset}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1E222C]">
                    <button
                      type="button"
                      onClick={() => onApplyPreset(preset)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold rounded transition-colors ${
                        isActive
                          ? 'bg-[#2563EB]/20 text-[#93C5FD] border border-[#3B82F6]/50'
                          : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                      }`}
                    >
                      {isActive && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      {isActive ? 'Active in Workspace' : 'Apply Preset'}
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleExportPreset(preset)}
                        title="Export preset JSON"
                        className="p-1.5 text-[#8E95A5] hover:text-white hover:bg-[#1B1F29] rounded transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      {preset.isCustom && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomPreset(preset.id)}
                          title="Delete custom preset"
                          className="p-1.5 text-[#8E95A5] hover:text-[#F87171] hover:bg-[#1B1F29] rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
