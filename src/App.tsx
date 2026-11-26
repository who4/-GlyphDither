import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyframeTracks,
  KeyframeableParam,
  PreviewScale,
  ShaderParams,
  ShaderPreset,
  SourceKind,
  TimelineState,
} from './types/shader';
import { BUILTIN_PRESETS, DEFAULT_SHADER_PARAMS, SAMPLE_PLATES } from './data/presets';
import { buildGlyphAtlas } from './engine/glyphAtlas';
import { renderProceduralOrPlateFrame } from './engine/proceduralSources';
import { evaluateParamsAtTime, snapToFrame } from './engine/timelineUtils';
import { WebGLAsciiEngine, computeLuminanceHistogram } from './engine/webglAsciiEngine';
import { HeaderBar, WorkspaceTab } from './components/HeaderBar';
import { SourceRail } from './components/SourceRail';
import { ViewportCanvas } from './components/ViewportCanvas';
import { EffectInspector } from './components/EffectInspector';
import { TimelinePanel } from './components/TimelinePanel';
import { ExportModal } from './components/ExportModal';
import { PluginPackageView } from './components/PluginPackageView';
import { PresetsGalleryView } from './components/PresetsGalleryView';

const COMP_WIDTH = 1280;
const COMP_HEIGHT = 720;
const CUSTOM_PRESETS_STORAGE_KEY = 'glyphdither_custom_presets_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workspace');
  const [exportOpen, setExportOpen] = useState(false);

  // Core shader state
  const [params, setParams] = useState<ShaderParams>(DEFAULT_SHADER_PARAMS);
  const [activePresetId, setActivePresetId] = useState<string | null>(BUILTIN_PRESETS[0].id);
  const [customPresets, setCustomPresets] = useState<ShaderPreset[]>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Source media state
  const [sourceKind, setSourceKind] = useState<SourceKind>('procedural_torus');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [animatePlate, setAnimatePlate] = useState<boolean>(true);
  const [webcamActive, setWebcamActive] = useState<boolean>(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);

  // Viewport & preview performance state
  const [previewScale, setPreviewScale] = useState<PreviewScale>(1);
  const [adaptiveDraft, setAdaptiveDraft] = useState<boolean>(true);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [splitEnabled, setSplitEnabled] = useState<boolean>(false);
  const [splitPos, setSplitPos] = useState<number>(0.42);
  const [showAlphaGrid, setShowAlphaGrid] = useState<boolean>(false);
  const [renderMs, setRenderMs] = useState<number>(1.2);
  const [gpuInfo, setGpuInfo] = useState<string>('Initializing WebGL2...');
  const [webglError, setWebglError] = useState<string | null>(null);
  const [histogram, setHistogram] = useState<number[]>(() => new Array(32).fill(0.15));

  // Composition timeline & keyframes state
  const [timeline, setTimeline] = useState<TimelineState>({
    currentTime: 0,
    duration: 10,
    fps: 30,
    isPlaying: true,
    loop: true,
    playbackRate: 1,
    workAreaStart: 0,
    workAreaEnd: 10,
  });

  const [keyframes, setKeyframes] = useState<KeyframeTracks>({});

  // Refs for GPU engine & media sources
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WebGLAsciiEngine | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const plateImgRef = useRef<HTMLImageElement | null>(null);
  const uploadedVideoRef = useRef<HTMLVideoElement | null>(null);
  const uploadedUrlRef = useRef<string | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);

  // Live mutable refs for zero-recreation RAF loop
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const keyframesRef = useRef(keyframes);
  keyframesRef.current = keyframes;
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const sourceKindRef = useRef(sourceKind);
  sourceKindRef.current = sourceKind;
  const animatePlateRef = useRef(animatePlate);
  animatePlateRef.current = animatePlate;
  const previewScaleRef = useRef(previewScale);
  previewScaleRef.current = previewScale;
  const isDraftActiveRef = useRef(false);
  isDraftActiveRef.current = adaptiveDraft && isScrubbing;
  const splitRef = useRef({ enabled: splitEnabled, pos: splitPos });
  splitRef.current = { enabled: splitEnabled, pos: splitPos };
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const allPresets = useMemo(
    () => [...customPresets, ...BUILTIN_PRESETS],
    [customPresets]
  );

  // Save custom presets to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(customPresets));
    } catch {
      // Ignore quota errors
    }
  }, [customPresets]);

  // Evaluate active keyframed parameters for inspector readouts
  const effectiveParams = useMemo(
    () => evaluateParamsAtTime(params, keyframes, timeline.currentTime),
    [params, keyframes, timeline.currentTime]
  );

  // Initialize offscreen source canvas + WebGL2 engine
  useEffect(() => {
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = COMP_WIDTH;
    srcCanvas.height = COMP_HEIGHT;
    sourceCanvasRef.current = srcCanvas;

    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      const engine = new WebGLAsciiEngine(canvas);
      engineRef.current = engine;
      setGpuInfo(engine.getGpuInfo());
      setWebglError(null);
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'Unable to create hardware WebGL2 context.'
      );
    }

    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  // Rebuild GPU Glyph Atlas whenever typography or character map changes (and once Google Fonts finish loading)
  const effectiveFontString =
    params.fontFamily === 'monospace'
      ? `"${params.customFontFamily || 'Consolas'}", monospace`
      : params.fontFamily;

  useEffect(() => {
    let cancelled = false;

    const uploadAtlas = () => {
      if (cancelled || !engineRef.current) return;
      const atlas = buildGlyphAtlas(
        params.charset,
        effectiveFontString,
        params.fontWeight,
        params.invertRamp
      );
      engineRef.current.updateGlyphAtlas(atlas, params.fontCrisp);
    };

    uploadAtlas();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(uploadAtlas);
    }

    return () => {
      cancelled = true;
    };
  }, [
    params.charset,
    effectiveFontString,
    params.fontWeight,
    params.invertRamp,
    params.fontCrisp,
  ]);

  // Load built-in studio plates when selected
  useEffect(() => {
    if (sourceKind === 'plate_sculpture' || sourceKind === 'plate_atrium') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src =
        sourceKind === 'plate_sculpture' ? SAMPLE_PLATES.sculpture : SAMPLE_PLATES.atrium;
      img.onload = () => {
        plateImgRef.current = img;
        engineRef.current?.resetTemporalBuffer();
      };
    }
  }, [sourceKind]);

  // Stop webcam helper
  const stopWebcam = useCallback(() => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      webcamStreamRef.current = null;
    }
    if (webcamVideoRef.current) {
      webcamVideoRef.current.srcObject = null;
      webcamVideoRef.current = null;
    }
    setWebcamActive(false);
  }, []);

  // Cleanup webcam & object URLs on unmount
  useEffect(() => {
    return () => {
      stopWebcam();
      if (uploadedUrlRef.current) URL.revokeObjectURL(uploadedUrlRef.current);
    };
  }, [stopWebcam]);

  // Source selector handler
  const handleSelectSource = useCallback(
    async (kind: SourceKind) => {
      setWebcamError(null);
      if (kind !== 'webcam' && webcamActive) {
        stopWebcam();
      }
      if (kind !== 'upload_video' && uploadedVideoRef.current) {
        uploadedVideoRef.current.pause();
      }

      if (kind === 'webcam') {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
          const vid = document.createElement('video');
          vid.srcObject = stream;
          vid.muted = true;
          vid.playsInline = true;
          await vid.play();
          webcamStreamRef.current = stream;
          webcamVideoRef.current = vid;
          setWebcamActive(true);
          setSourceKind('webcam');
          engineRef.current?.resetTemporalBuffer();
        } catch {
          setWebcamError('Camera permission denied or no webcam detected.');
        }
        return;
      }

      setSourceKind(kind);
      engineRef.current?.resetTemporalBuffer();
    },
    [webcamActive, stopWebcam]
  );

  // Local media upload handler (Video or Image)
  const handleUploadFile = useCallback(
    (file: File) => {
      setWebcamError(null);
      if (webcamActive) stopWebcam();
      if (uploadedUrlRef.current) URL.revokeObjectURL(uploadedUrlRef.current);

      const url = URL.createObjectURL(file);
      uploadedUrlRef.current = url;
      setUploadedFileName(file.name);

      if (file.type.startsWith('video/')) {
        const vid = document.createElement('video');
        vid.src = url;
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        vid.onloadedmetadata = () => {
          const dur = Math.min(60, Math.max(2, Number.isFinite(vid.duration) ? vid.duration : 10));
          setTimeline((prev) => ({
            ...prev,
            currentTime: 0,
            duration: dur,
            workAreaStart: 0,
            workAreaEnd: dur,
            isPlaying: true,
          }));
          vid.play().catch(() => {});
        };
        uploadedVideoRef.current = vid;
        setSourceKind('upload_video');
        engineRef.current?.resetTemporalBuffer();
      } else if (file.type.startsWith('image/')) {
        const img = new Image();
        img.src = url;
        img.onload = () => {
          plateImgRef.current = img;
          setSourceKind('upload_image');
          engineRef.current?.resetTemporalBuffer();
        };
      }
    },
    [webcamActive, stopWebcam]
  );

  // Sync uploaded video playback state with timeline
  useEffect(() => {
    const vid = uploadedVideoRef.current;
    if (!vid || sourceKind !== 'upload_video') return;
    vid.playbackRate = timeline.playbackRate;
    if (timeline.isPlaying) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [timeline.isPlaying, timeline.playbackRate, sourceKind]);

  // Main hardware-accelerated requestAnimationFrame render & timeline loop
  useEffect(() => {
    let rafId = 0;
    let lastWallMs = performance.now();
    let lastUiSyncMs = 0;
    let lastHistMs = 0;
    let internalTime = timelineRef.current.currentTime;

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);

      const dtSec = Math.min(0.1, Math.max(0, (nowMs - lastWallMs) / 1000));
      lastWallMs = nowMs;

      const tl = timelineRef.current;

      // Keep internalTime synced if external seek occurred
      if (Math.abs(internalTime - tl.currentTime) > 0.08 && !tl.isPlaying) {
        internalTime = tl.currentTime;
      }

      let advancedFrame = false;
      if (tl.isPlaying) {
        internalTime += dtSec * tl.playbackRate;
        if (internalTime >= tl.workAreaEnd) {
          if (tl.loop) {
            internalTime = tl.workAreaStart;
            engineRef.current?.resetTemporalBuffer();
          } else {
            internalTime = tl.workAreaEnd;
            setTimeline((prev) => ({ ...prev, isPlaying: false, currentTime: tl.workAreaEnd }));
          }
        } else if (internalTime < tl.workAreaStart) {
          internalTime = tl.workAreaStart;
        }
        advancedFrame = true;

        // Throttle React state sync to ~30Hz while WebGL renders at full 60fps
        if (nowMs - lastUiSyncMs > 33) {
          lastUiSyncMs = nowMs;
          const syncedTime = internalTime;
          setTimeline((prev) =>
            prev.isPlaying ? { ...prev, currentTime: syncedTime } : prev
          );
        }
      } else {
        internalTime = tl.currentTime;
      }

      // Skip GPU drawing when user is browsing Presets or Plugin Package tabs
      if (activeTabRef.current !== 'workspace') return;

      const engine = engineRef.current;
      const srcCanvas = sourceCanvasRef.current;
      if (!engine || !srcCanvas) return;

      const srcCtx = srcCanvas.getContext('2d');
      if (!srcCtx) return;

      const tRenderStart = performance.now();

      const scale = isDraftActiveRef.current
        ? Math.min(previewScaleRef.current, 0.333)
        : previewScaleRef.current;
      const outW = Math.max(160, Math.round(COMP_WIDTH * scale));
      const outH = Math.max(90, Math.round(COMP_HEIGHT * scale));

      const sKind = sourceKindRef.current;

      // Render active source onto sourceCanvas
      if (sKind === 'upload_video' && uploadedVideoRef.current && uploadedVideoRef.current.readyState >= 2) {
        srcCtx.drawImage(uploadedVideoRef.current, 0, 0, COMP_WIDTH, COMP_HEIGHT);
      } else if (sKind === 'webcam' && webcamVideoRef.current && webcamVideoRef.current.readyState >= 2) {
        srcCtx.drawImage(webcamVideoRef.current, 0, 0, COMP_WIDTH, COMP_HEIGHT);
        advancedFrame = true;
      } else {
        renderProceduralOrPlateFrame(
          srcCtx,
          COMP_WIDTH,
          COMP_HEIGHT,
          sKind,
          internalTime,
          plateImgRef.current,
          animatePlateRef.current
        );
      }

      // Evaluate keyframed parameters at current frame time
      const frameParams = evaluateParamsAtTime(
        paramsRef.current,
        keyframesRef.current,
        internalTime
      );

      engine.render(
        srcCanvas,
        outW,
        outH,
        frameParams,
        internalTime,
        splitRef.current.enabled ? splitRef.current.pos : -1,
        advancedFrame
      );

      const elapsedMs = performance.now() - tRenderStart;

      // Periodically refresh histogram & render time display (~5Hz for low CPU overhead)
      if (nowMs - lastHistMs > 200) {
        lastHistMs = nowMs;
        setRenderMs((prev) => prev * 0.7 + elapsedMs * 0.3);
        setHistogram(computeLuminanceHistogram(srcCanvas));
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Keyboard shortcuts for intuitive After Effects timeline control
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setTimeline((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setTimeline((prev) => {
          const next = Math.max(0, snapToFrame(prev.currentTime - 1 / prev.fps, prev.fps));
          if (uploadedVideoRef.current && sourceKindRef.current === 'upload_video') {
            uploadedVideoRef.current.currentTime = next;
          }
          return { ...prev, isPlaying: false, currentTime: next };
        });
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setTimeline((prev) => {
          const next = Math.min(
            prev.duration,
            snapToFrame(prev.currentTime + 1 / prev.fps, prev.fps)
          );
          if (uploadedVideoRef.current && sourceKindRef.current === 'upload_video') {
            uploadedVideoRef.current.currentTime = next;
          }
          return { ...prev, isPlaying: false, currentTime: next };
        });
      } else if (e.code === 'Home') {
        e.preventDefault();
        setTimeline((prev) => ({ ...prev, currentTime: prev.workAreaStart }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Parameter change handler (also automatically updates/inserts keyframe if track is active!)
  const handleChangeParam = useCallback(
    <K extends keyof ShaderParams>(key: K, value: ShaderParams[K]) => {
      setActivePresetId(null);
      setParams((prev) => ({ ...prev, [key]: value }));

      // If this parameter has active keyframes, update/insert keyframe at current playhead
      const kfKey = key as KeyframeableParam;
      if (keyframesRef.current[kfKey] && keyframesRef.current[kfKey]!.length > 0) {
        const nowTime = snapToFrame(timelineRef.current.currentTime, timelineRef.current.fps);
        const tol = 0.6 / timelineRef.current.fps;
        const numVal = Number(value);

        setKeyframes((prev) => {
          const existing = prev[kfKey] ?? [];
          const idx = existing.findIndex((k) => Math.abs(k.time - nowTime) <= tol);
          let nextList;
          if (idx >= 0) {
            nextList = existing.map((k, i) => (i === idx ? { ...k, value: numVal } : k));
          } else {
            nextList = [
              ...existing,
              { id: `${kfKey}-${Date.now()}`, time: nowTime, value: numVal, easing: 'easeInOut' as const },
            ].sort((a, b) => a.time - b.time);
          }
          return { ...prev, [kfKey]: nextList };
        });
      }
    },
    []
  );

  // Keyframe management callbacks
  const handleAddOrUpdateKeyframe = useCallback(
    (param: KeyframeableParam, time: number, value: number) => {
      const snapped = snapToFrame(time, timelineRef.current.fps);
      const tol = 0.6 / timelineRef.current.fps;

      setKeyframes((prev) => {
        const list = prev[param] ?? [];
        const idx = list.findIndex((k) => Math.abs(k.time - snapped) <= tol);
        const updated =
          idx >= 0
            ? list.map((k, i) => (i === idx ? { ...k, value } : k))
            : [
                ...list,
                {
                  id: `${param}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  time: snapped,
                  value,
                  easing: 'easeInOut' as const,
                },
              ].sort((a, b) => a.time - b.time);

        return { ...prev, [param]: updated };
      });
    },
    []
  );

  const handleToggleKeyframeTrack = useCallback(
    (param: KeyframeableParam) => {
      setKeyframes((prev) => {
        if ((prev[param]?.length ?? 0) > 0) {
          const next = { ...prev };
          delete next[param];
          return next;
        }
        const nowTime = snapToFrame(timelineRef.current.currentTime, timelineRef.current.fps);
        return {
          ...prev,
          [param]: [
            {
              id: `${param}-${Date.now()}`,
              time: nowTime,
              value: Number(paramsRef.current[param]),
              easing: 'easeInOut',
            },
          ],
        };
      });
    },
    []
  );

  const handleMoveKeyframe = useCallback(
    (param: KeyframeableParam, id: string, newTime: number) => {
      setKeyframes((prev) => {
        const list = prev[param];
        if (!list) return prev;
        return {
          ...prev,
          [param]: list
            .map((k) => (k.id === id ? { ...k, time: newTime } : k))
            .sort((a, b) => a.time - b.time),
        };
      });
    },
    []
  );

  const handleDeleteKeyframe = useCallback((param: KeyframeableParam, id: string) => {
    setKeyframes((prev) => {
      const list = prev[param];
      if (!list) return prev;
      const filtered = list.filter((k) => k.id !== id);
      const next = { ...prev };
      if (filtered.length === 0) {
        delete next[param];
      } else {
        next[param] = filtered;
      }
      return next;
    });
  }, []);

  const handleRemoveTrack = useCallback((param: KeyframeableParam) => {
    setKeyframes((prev) => {
      const next = { ...prev };
      delete next[param];
      return next;
    });
  }, []);

  // Seek & step handlers
  const handleSeek = useCallback((timeSec: number) => {
    const clamped = Math.min(timelineRef.current.duration, Math.max(0, timeSec));
    if (uploadedVideoRef.current && sourceKindRef.current === 'upload_video') {
      uploadedVideoRef.current.currentTime = clamped;
    }
    engineRef.current?.resetTemporalBuffer();
    setTimeline((prev) => ({ ...prev, currentTime: clamped }));
  }, []);

  const handleStepFrame = useCallback((deltaFrames: number) => {
    setTimeline((prev) => {
      const next = Math.min(
        prev.duration,
        Math.max(0, snapToFrame(prev.currentTime + deltaFrames / prev.fps, prev.fps))
      );
      if (uploadedVideoRef.current && sourceKindRef.current === 'upload_video') {
        uploadedVideoRef.current.currentTime = next;
      }
      return { ...prev, isPlaying: false, currentTime: next };
    });
  }, []);

  // Preset handlers
  const handleApplyPreset = useCallback((preset: ShaderPreset) => {
    setParams({ ...preset.params });
    setActivePresetId(preset.id);
    setActiveTab('workspace');
  }, []);

  const handleSavePreset = useCallback((name: string) => {
    const created: ShaderPreset = {
      id: `custom-${Date.now()}`,
      name,
      category: 'Custom',
      description: `Custom ${paramsRef.current.ditherMode} shader preset (${paramsRef.current.density} cols).`,
      isCustom: true,
      params: { ...paramsRef.current },
    };
    setCustomPresets((prev) => [created, ...prev]);
    setActivePresetId(created.id);
  }, []);

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
    setActivePresetId((curr) => (curr === id ? null : curr));
  }, []);

  const handleImportPresetJson = useCallback((preset: ShaderPreset) => {
    setCustomPresets((prev) => [preset, ...prev]);
    setParams({ ...DEFAULT_SHADER_PARAMS, ...preset.params });
    setActivePresetId(preset.id);
  }, []);

  const sourceLabel = useMemo(() => {
    switch (sourceKind) {
      case 'procedural_torus': return 'Kinetic Torus (Procedural)';
      case 'procedural_plasma': return 'Fluid Waves (Procedural)';
      case 'procedural_tunnel': return 'Light Corridor (Procedural)';
      case 'plate_sculpture': return 'Marble Chiaroscuro Plate';
      case 'plate_atrium': return 'Brutalist Atrium Plate';
      case 'upload_video': return uploadedFileName || 'Imported Video';
      case 'upload_image': return uploadedFileName || 'Imported Image';
      case 'webcam': return 'Live Webcam Input';
    }
  }, [sourceKind, uploadedFileName]);

  return (
    <div className="h-screen w-screen bg-[#0A0B0E] text-[#E6E8EE] flex flex-col overflow-hidden">
      <HeaderBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenExport={() => setExportOpen(true)}
      />

      {/* Keep Workspace mounted while switching tabs so WebGL context & FBO state stay instant */}
      <div
        className={`flex-1 min-h-0 flex flex-col ${activeTab === 'workspace' ? 'flex' : 'hidden'}`}
      >
        <div className="flex-1 min-h-0 flex">
          <SourceRail
            sourceKind={sourceKind}
            onSelectSource={handleSelectSource}
            onUploadFile={handleUploadFile}
            uploadedFileName={uploadedFileName}
            webcamActive={webcamActive}
            webcamError={webcamError}
            animatePlate={animatePlate}
            onToggleAnimatePlate={setAnimatePlate}
            presets={allPresets}
            activePresetId={activePresetId}
            onApplyPreset={handleApplyPreset}
            onSavePreset={handleSavePreset}
            onResetDefaults={() => {
              setParams({ ...DEFAULT_SHADER_PARAMS });
              setKeyframes({});
              setActivePresetId(BUILTIN_PRESETS[0].id);
              engineRef.current?.resetTemporalBuffer();
            }}
          />

          <ViewportCanvas
            canvasRef={canvasRef}
            previewScale={previewScale}
            onChangePreviewScale={setPreviewScale}
            adaptiveDraft={adaptiveDraft}
            onToggleAdaptiveDraft={setAdaptiveDraft}
            isDraftActive={adaptiveDraft && isScrubbing}
            splitEnabled={splitEnabled}
            onToggleSplit={() => setSplitEnabled((v) => !v)}
            splitPos={splitPos}
            onChangeSplitPos={setSplitPos}
            showAlphaGrid={showAlphaGrid}
            onToggleAlphaGrid={() => setShowAlphaGrid((v) => !v)}
            compWidth={COMP_WIDTH}
            compHeight={COMP_HEIGHT}
            renderMs={renderMs}
            gpuInfo={gpuInfo}
            onDropMediaFile={handleUploadFile}
            webglError={webglError}
          />

          <EffectInspector
            params={params}
            effectiveParams={effectiveParams}
            keyframes={keyframes}
            histogram={histogram}
            onChangeParam={handleChangeParam}
            onToggleKeyframeTrack={handleToggleKeyframeTrack}
            onFlushTemporalBuffer={() => engineRef.current?.resetTemporalBuffer()}
            onScrubStart={() => setIsScrubbing(true)}
            onScrubEnd={() => setIsScrubbing(false)}
          />
        </div>

        <TimelinePanel
          timeline={timeline}
          keyframes={keyframes}
          effectiveParams={effectiveParams}
          sourceLabel={sourceLabel}
          onUpdateTimeline={(patch) => setTimeline((prev) => ({ ...prev, ...patch }))}
          onSeek={handleSeek}
          onStepFrame={handleStepFrame}
          onAddOrUpdateKeyframe={handleAddOrUpdateKeyframe}
          onMoveKeyframe={handleMoveKeyframe}
          onDeleteKeyframe={handleDeleteKeyframe}
          onRemoveTrack={handleRemoveTrack}
          onScrubStart={() => setIsScrubbing(true)}
          onScrubEnd={() => setIsScrubbing(false)}
        />
      </div>

      {activeTab === 'presets' && (
        <PresetsGalleryView
          presets={allPresets}
          activePresetId={activePresetId}
          onApplyPreset={handleApplyPreset}
          onDeleteCustomPreset={handleDeleteCustomPreset}
          onImportPresetJson={handleImportPresetJson}
        />
      )}

      {activeTab === 'package' && (
        <PluginPackageView params={params} keyframes={keyframes} timeline={timeline} />
      )}

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        params={params}
        keyframes={keyframes}
        timeline={timeline}
        sourceKind={sourceKind}
        plateImage={plateImgRef.current}
        animatePlate={animatePlate}
        uploadedVideoEl={uploadedVideoRef.current}
        webcamVideoEl={webcamVideoRef.current}
      />
    </div>
  );
}
