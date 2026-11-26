import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Diamond,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipBack,
  Trash2,
} from 'lucide-react';
import {
  Keyframe,
  KeyframeTracks,
  KeyframeableParam,
  ShaderParams,
  TimelineState,
} from '../types/shader';
import { KEYFRAME_PARAM_META } from '../data/presets';
import { formatTimecode, snapToFrame } from '../engine/timelineUtils';

interface TimelinePanelProps {
  timeline: TimelineState;
  keyframes: KeyframeTracks;
  effectiveParams: ShaderParams;
  sourceLabel: string;
  onUpdateTimeline: (patch: Partial<TimelineState>) => void;
  onSeek: (timeSec: number) => void;
  onStepFrame: (deltaFrames: number) => void;
  onAddOrUpdateKeyframe: (param: KeyframeableParam, time: number, value: number) => void;
  onMoveKeyframe: (param: KeyframeableParam, id: string, newTime: number) => void;
  onDeleteKeyframe: (param: KeyframeableParam, id: string) => void;
  onRemoveTrack: (param: KeyframeableParam) => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
}

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  timeline,
  keyframes,
  effectiveParams,
  sourceLabel,
  onUpdateTimeline,
  onSeek,
  onStepFrame,
  onAddOrUpdateKeyframe,
  onMoveKeyframe,
  onDeleteKeyframe,
  onRemoveTrack,
  onScrubStart,
  onScrubEnd,
}) => {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const [dragMode, setDragMode] = useState<
    | null
    | { type: 'playhead' }
    | { type: 'workStart' }
    | { type: 'workEnd' }
    | { type: 'keyframe'; param: KeyframeableParam; id: string }
  >(null);
  const [addTrackParam, setAddTrackParam] = useState<KeyframeableParam>('density');

  const activeTracks = KEYFRAME_PARAM_META.filter(
    (meta) => (keyframes[meta.key]?.length ?? 0) > 0
  );

  const clientXToTime = (clientX: number): number => {
    const rect = rulerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return snapToFrame(ratio * timeline.duration, timeline.fps);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragMode) return;
    const t = clientXToTime(e.clientX);

    if (dragMode.type === 'playhead') {
      onSeek(t);
    } else if (dragMode.type === 'workStart') {
      onUpdateTimeline({
        workAreaStart: Math.min(t, timeline.workAreaEnd - 0.2),
      });
    } else if (dragMode.type === 'workEnd') {
      onUpdateTimeline({
        workAreaEnd: Math.max(t, timeline.workAreaStart + 0.2),
      });
    } else if (dragMode.type === 'keyframe') {
      onMoveKeyframe(dragMode.param, dragMode.id, t);
    }
  };

  const handlePointerUp = () => {
    if (dragMode) {
      setDragMode(null);
      onScrubEnd();
    }
  };

  const timeToPercent = (t: number) => `${(Math.min(timeline.duration, Math.max(0, t)) / Math.max(0.1, timeline.duration)) * 100}%`;

  const hasKeyframeAtCurrentTime = (param: KeyframeableParam): Keyframe | undefined => {
    const tol = 0.6 / timeline.fps;
    return keyframes[param]?.find((kf) => Math.abs(kf.time - timeline.currentTime) <= tol);
  };

  // Compute clean ruler ticks (every 1s or 2s depending on duration)
  const tickStep = timeline.duration <= 12 ? 1 : timeline.duration <= 30 ? 2 : 5;
  const ticks: number[] = [];
  for (let s = 0; s <= timeline.duration; s += tickStep) {
    ticks.push(s);
  }

  return (
    <section
      aria-label="Composition timeline"
      className="h-[208px] shrink-0 bg-[#111318] border-t border-[#242833] flex flex-col select-none"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      {/* Transport Bar */}
      <div className="h-10 shrink-0 px-4 border-b border-[#242833] flex items-center justify-between gap-4 bg-[#14171E]">
        <div className="flex items-center gap-3">
          {/* Timecode Readout */}
          <div className="font-mono-tabular text-[14px] font-semibold tracking-wider text-[#E5A93C] min-w-[104px]">
            {formatTimecode(timeline.currentTime, timeline.fps)}
          </div>

          <span className="h-4 w-px bg-[#272B36]" aria-hidden="true" />

          {/* Transport Buttons */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSeek(timeline.workAreaStart)}
              title="Jump to Work Area Start (Home)"
              className="p-1.5 text-[#9AA2B4] hover:text-white hover:bg-[#1F2430] rounded transition-colors"
            >
              <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onStepFrame(-1)}
              title="Previous Frame (Left Arrow)"
              className="p-1.5 text-[#9AA2B4] hover:text-white hover:bg-[#1F2430] rounded transition-colors"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateTimeline({ isPlaying: !timeline.isPlaying })}
              title="Play / Pause (Space)"
              className={`px-2.5 py-1.5 rounded flex items-center gap-1.5 text-[12px] font-semibold transition-colors ${
                timeline.isPlaying
                  ? 'bg-[#E5A93C] text-[#0A0B0E] hover:bg-[#F0B94D]'
                  : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
              }`}
            >
              {timeline.isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              )}
              <span>{timeline.isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => onStepFrame(1)}
              title="Next Frame (Right Arrow)"
              className="p-1.5 text-[#9AA2B4] hover:text-white hover:bg-[#1F2430] rounded transition-colors"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateTimeline({ loop: !timeline.loop })}
              title="Loop Work Area"
              className={`p-1.5 rounded transition-colors ${
                timeline.loop
                  ? 'text-[#3B82F6] bg-[#2563EB]/15'
                  : 'text-[#6E7687] hover:text-[#D5D9E2]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Right Timeline Controls: FPS, Speed, Duration, Add Keyframe Track */}
        <div className="flex items-center gap-3 text-[11px] text-[#9AA2B4]">
          <div className="flex items-center gap-1.5">
            <span>FPS</span>
            <select
              aria-label="Composition frame rate"
              value={timeline.fps}
              onChange={(e) =>
                onUpdateTimeline({ fps: Number(e.target.value) as TimelineState['fps'] })
              }
              className="px-1.5 py-1 font-mono-tabular bg-[#0B0D11] border border-[#242833] rounded text-[#E6E8EE] focus:outline-none focus:border-[#3B82F6]"
            >
              <option value={24}>24</option>
              <option value={25}>25</option>
              <option value={30}>30</option>
              <option value={60}>60</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span>Rate</span>
            <select
              aria-label="Playback speed"
              value={timeline.playbackRate}
              onChange={(e) =>
                onUpdateTimeline({
                  playbackRate: Number(e.target.value) as TimelineState['playbackRate'],
                })
              }
              className="px-1.5 py-1 font-mono-tabular bg-[#0B0D11] border border-[#242833] rounded text-[#E6E8EE] focus:outline-none focus:border-[#3B82F6]"
            >
              <option value={0.25}>0.25×</option>
              <option value={0.5}>0.5×</option>
              <option value={1}>1.0×</option>
              <option value={2}>2.0×</option>
            </select>
          </div>

          <span className="h-4 w-px bg-[#272B36]" aria-hidden="true" />

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Select parameter to keyframe"
              value={addTrackParam}
              onChange={(e) => setAddTrackParam(e.target.value as KeyframeableParam)}
              className="px-2 py-1 bg-[#0B0D11] border border-[#242833] rounded text-[#D5D9E2] focus:outline-none focus:border-[#3B82F6]"
            >
              {KEYFRAME_PARAM_META.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                onAddOrUpdateKeyframe(
                  addTrackParam,
                  timeline.currentTime,
                  Number(effectiveParams[addTrackParam])
                )
              }
              className="inline-flex items-center gap-1 px-2 py-1 bg-[#181B22] hover:bg-[#232836] border border-[#2A2F3D] text-[#E6E8EE] rounded transition-colors whitespace-nowrap"
            >
              <Plus className="w-3 h-3 text-[#E5A93C]" aria-hidden="true" />
              Keyframe
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Timeline Body */}
      <div className="flex-1 min-h-0 flex">
        {/* Left Track Names Column */}
        <div className="w-[248px] shrink-0 border-r border-[#242833] bg-[#111318] flex flex-col overflow-y-auto studio-scroll">
          {/* Ruler alignment header */}
          <div className="h-9 shrink-0 px-3 border-b border-[#242833] flex items-center justify-between text-[11px] text-[#7D8596]">
            <span>Layer / Property</span>
            <span className="font-mono-tabular">
              Work {(timeline.workAreaEnd - timeline.workAreaStart).toFixed(1)}s
            </span>
          </div>

          {/* Primary Footage Layer Row */}
          <div className="h-8 shrink-0 px-3 border-b border-[#1E222C] flex items-center justify-between text-[12px] text-[#E6E8EE] bg-[#141720]">
            <span className="truncate font-medium">01. {sourceLabel}</span>
            <span className="text-[10px] font-mono-tabular text-[#7D8596]">FX</span>
          </div>

          {/* Active Keyframe Track Headers */}
          {activeTracks.length === 0 ? (
            <div className="px-3 py-3 text-[11px] text-[#6E7687] leading-snug">
              Click any stopwatch icon in Effect Controls or add a Keyframe above to animate shader parameters over time.
            </div>
          ) : (
            activeTracks.map((meta) => {
              const kfNow = hasKeyframeAtCurrentTime(meta.key);
              const val = Number(effectiveParams[meta.key]);
              return (
                <div
                  key={meta.key}
                  className="h-8 shrink-0 px-3 border-b border-[#1D202A] flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (kfNow) {
                          onDeleteKeyframe(meta.key, kfNow.id);
                        } else {
                          onAddOrUpdateKeyframe(meta.key, timeline.currentTime, val);
                        }
                      }}
                      title={kfNow ? 'Remove keyframe at playhead' : 'Insert keyframe at playhead'}
                      className={`p-0.5 transition-colors ${
                        kfNow ? 'text-[#E5A93C]' : 'text-[#5C6477] hover:text-[#E5A93C]'
                      }`}
                    >
                      <Diamond className="w-3 h-3 fill-current" aria-hidden="true" />
                    </button>
                    <span className="text-[#C5CBD8] truncate">{meta.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-tabular text-[#8E95A5]">
                      {meta.key === 'density' ? Math.round(val) : val.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveTrack(meta.key)}
                      title="Clear all keyframes for this track"
                      className="text-[#5C6477] hover:text-[#F87171] transition-colors"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Scrubbable Ruler + Clip & Keyframe Lanes */}
        <div
          ref={rulerRef}
          className="flex-1 min-w-0 relative bg-[#0C0E13] overflow-y-auto studio-scroll"
        >
          {/* Ruler + Work Area Header */}
          <div
            className="h-9 shrink-0 border-b border-[#242833] relative bg-[#12151C] cursor-ew-resize"
            onPointerDown={(e) => {
              onScrubStart();
              setDragMode({ type: 'playhead' });
              onSeek(clientXToTime(e.clientX));
            }}
          >
            {/* Tick labels */}
            {ticks.map((sec) => (
              <div
                key={sec}
                style={{ left: timeToPercent(sec) }}
                className="absolute top-0 bottom-3 border-l border-[#2B303E] pl-1 text-[10px] font-mono-tabular text-[#7D8596] pointer-events-none"
              >
                {sec}s
              </div>
            ))}

            {/* Work Area Trim Bar */}
            <div
              style={{
                left: timeToPercent(timeline.workAreaStart),
                width: `calc(${timeToPercent(timeline.workAreaEnd)} - ${timeToPercent(
                  timeline.workAreaStart
                )})`,
              }}
              className="absolute bottom-0 h-2.5 bg-[#2563EB]/35 border-t border-[#3B82F6]"
            >
              <div
                title="Drag Work Area Start"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onScrubStart();
                  setDragMode({ type: 'workStart' });
                }}
                className="absolute left-0 top-0 bottom-0 w-2.5 bg-[#3B82F6] hover:bg-[#60A5FA] cursor-ew-resize"
              />
              <div
                title="Drag Work Area End"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onScrubStart();
                  setDragMode({ type: 'workEnd' });
                }}
                className="absolute right-0 top-0 bottom-0 w-2.5 bg-[#3B82F6] hover:bg-[#60A5FA] cursor-ew-resize"
              />
            </div>
          </div>

          {/* Primary Footage Clip Lane */}
          <div className="h-8 border-b border-[#1E222C] relative flex items-center px-0.5">
            <div className="w-full h-5 rounded-sm bg-[#1E3A5F]/55 border border-[#3B82F6]/45 px-2 flex items-center justify-between text-[10px] text-[#BFDBFE] font-mono-tabular">
              <span className="truncate">{sourceLabel} · WebGL2 ASCII Pass</span>
              <span>{timeline.duration.toFixed(1)}s</span>
            </div>
          </div>

          {/* Keyframe Track Lanes */}
          {activeTracks.map((meta) => {
            const list = keyframes[meta.key] ?? [];
            return (
              <div
                key={meta.key}
                className="h-8 border-b border-[#1D202A] relative"
                onDoubleClick={(e) => {
                  const t = clientXToTime(e.clientX);
                  onAddOrUpdateKeyframe(meta.key, t, Number(effectiveParams[meta.key]));
                }}
              >
                {/* Connecting span line between first and last keyframe */}
                {list.length >= 2 && (
                  <div
                    style={{
                      left: timeToPercent(Math.min(...list.map((k) => k.time))),
                      width: `calc(${timeToPercent(
                        Math.max(...list.map((k) => k.time))
                      )} - ${timeToPercent(Math.min(...list.map((k) => k.time)))})`,
                    }}
                    className="absolute top-1/2 -translate-y-1/2 h-[2px] bg-[#E5A93C]/45 pointer-events-none"
                  />
                )}

                {list.map((kf) => (
                  <button
                    key={kf.id}
                    type="button"
                    title={`${meta.label}: ${kf.value.toFixed(2)} @ ${formatTimecode(
                      kf.time,
                      timeline.fps
                    )} (Drag to move, double-click to remove)`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onScrubStart();
                      onSeek(kf.time);
                      setDragMode({ type: 'keyframe', param: meta.key, id: kf.id });
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onDeleteKeyframe(meta.key, kf.id);
                    }}
                    style={{ left: timeToPercent(kf.time) }}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 p-1 text-[#E5A93C] hover:text-[#FDE68A] cursor-grab active:cursor-grabbing z-10"
                  >
                    <Diamond className="w-3 h-3 fill-current" aria-hidden="true" />
                  </button>
                ))}
              </div>
            );
          })}

          {/* Vertical CTI Playhead Needle spanning entire timeline */}
          <div
            style={{ left: timeToPercent(timeline.currentTime) }}
            className="absolute top-0 bottom-0 w-px bg-[#E5A93C] pointer-events-none z-20"
          >
            <div className="w-3 h-2.5 -ml-[5.5px] bg-[#E5A93C] [clip-path:polygon(0_0,100%_0,100%_55%,50%_100%,0_55%)]" />
          </div>
        </div>
      </div>
    </section>
  );
};
