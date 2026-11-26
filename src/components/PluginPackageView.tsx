import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderArchive } from 'lucide-react';
import { KeyframeTracks, ShaderParams, TimelineState } from '../types/shader';
import {
  downloadWindowsPluginZip,
  generatePluginBundleFiles,
} from '../engine/pluginPackager';

interface PluginPackageViewProps {
  params: ShaderParams;
  keyframes: KeyframeTracks;
  timeline: TimelineState;
}

export const PluginPackageView: React.FC<PluginPackageViewProps> = ({
  params,
  keyframes,
  timeline,
}) => {
  const files = useMemo(
    () => generatePluginBundleFiles(params, keyframes, timeline),
    [params, keyframes, timeline]
  );

  const [selectedPath, setSelectedPath] = useState<string>(files[0].path);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API fallback ignored if restricted
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      await downloadWindowsPluginZip(params, keyframes, timeline);
    } finally {
      setDownloading(false);
    }
  };

  const keyframeCount = Object.values(keyframes).reduce(
    (sum, list) => sum + (list?.length ?? 0),
    0
  );

  return (
    <div className="flex-1 min-h-0 bg-[#0A0B0E] flex flex-col overflow-hidden">
      {/* Top Action Header */}
      <div className="px-6 py-5 border-b border-[#242833] bg-[#111318] flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-[18px] font-semibold text-[#F3F4F6] tracking-tight">
            Windows Electron & After Effects Plugin Bundle
          </h1>
          <p className="text-[13px] text-[#8E95A5] mt-1">
            Dynamically generated from your active shader parameters, custom character map, and{' '}
            <span className="font-mono-tabular text-[#D5D9E2]">{keyframeCount}</span> timeline
            keyframes. Configured for Windows x64 Direct3D11 hardware acceleration and Adobe CEP 11.
          </p>
        </div>

        <button
          type="button"
          disabled={downloading}
          onClick={handleDownloadZip}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-[13px] font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <FolderArchive className="w-4 h-4" aria-hidden="true" />
          {downloading ? 'Packaging ZIP...' : 'Download Windows Bundle (.zip)'}
        </button>
      </div>

      {/* File Browser + Live Source Preview */}
      <div className="flex-1 min-h-0 flex">
        {/* Left File Tree */}
        <aside className="w-[300px] shrink-0 bg-[#111318] border-r border-[#242833] overflow-y-auto studio-scroll p-4 space-y-1.5">
          <div className="text-[11px] font-medium text-[#7D8596] px-2 pb-1">
            Package Manifest ({files.length} files)
          </div>
          {files.map((file) => {
            const active = file.path === activeFile.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`w-full text-left px-3 py-2.5 rounded transition-colors ${
                  active
                    ? 'bg-[#1D2330] text-[#F3F4F6] ring-1 ring-[#3B82F6]/60'
                    : 'text-[#A0A7B8] hover:bg-[#171A21] hover:text-[#E6E8EE]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[#8E95A5]" aria-hidden="true" />
                  <span className="text-[12px] font-semibold truncate">{file.label}</span>
                </div>
                <div className="text-[11px] font-mono-tabular text-[#6E7687] truncate mt-0.5 pl-5">
                  {file.path}
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right Code Inspector */}
        <main className="flex-1 min-w-0 flex flex-col bg-[#0A0B0E]">
          <div className="px-5 py-3 border-b border-[#242833] bg-[#0F1117] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[13px] font-semibold font-mono-tabular text-[#E6E8EE] truncate">
                {activeFile.path}
              </div>
              <p className="text-[12px] text-[#8E95A5] truncate mt-0.5">
                {activeFile.description}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium bg-[#181B22] hover:bg-[#232836] border border-[#2A2F3D] text-[#E6E8EE] rounded transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#4ADE80]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy File
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([activeFile.content], { type: 'text/plain' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = activeFile.path.split('/').pop() || 'file.txt';
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium bg-[#181B22] hover:bg-[#232836] border border-[#2A2F3D] text-[#E6E8EE] rounded transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Save Single
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-auto studio-scroll p-5">
            <pre className="text-[12px] leading-relaxed font-mono-tabular text-[#D1D7E4] whitespace-pre">
              {activeFile.content}
            </pre>
          </div>
        </main>
      </div>
    </div>
  );
};
