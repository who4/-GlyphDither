import React from 'react';
import { Download } from 'lucide-react';

export type WorkspaceTab = 'workspace' | 'presets' | 'package';

interface HeaderBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onOpenExport: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenExport,
}) => {
  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'workspace', label: 'Workspace' },
    { id: 'presets', label: 'Presets' },
    { id: 'package', label: 'AE Plugin Package' },
  ];

  return (
    <header className="h-12 shrink-0 bg-[#111318] border-b border-[#242833] px-5 flex items-center justify-between gap-8 select-none">
      {/* Zone 1: Single-line Brand Wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('workspace')}
        className="text-[15px] font-semibold tracking-tight text-[#F3F4F6] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-sm"
      >
        GlyphDither
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav aria-label="Primary sections" className="flex items-center gap-6 h-full">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative h-full flex items-center text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                isActive ? 'text-[#F3F4F6]' : 'text-[#8E95A5] hover:text-[#D5D9E2]'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#3B82F6]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single Primary Action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 text-[12px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Export Video
        </button>
      </div>
    </header>
  );
};
