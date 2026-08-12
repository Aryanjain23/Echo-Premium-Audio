import React, { useState, useEffect, useRef } from 'react';

interface GenerationProgressViewProps {
  prompt: string;
  isComplete?: boolean;
  onCompleteAnimationDone?: () => void;
  onCancel?: () => void;
}

interface Stage {
  id: number;
  name: string;
  icon: string;
  minPct: number;
  maxPct: number;
}

const STAGES: Stage[] = [
  { id: 1, name: 'Analyzing your prompt', icon: 'psychology', minPct: 0, maxPct: 20 },
  { id: 2, name: 'Understanding mood and activity', icon: 'tune', minPct: 20, maxPct: 40 },
  { id: 3, name: 'Finding matching songs', icon: 'search', minPct: 40, maxPct: 65 },
  { id: 4, name: 'Balancing artists and genres', icon: 'equalizer', minPct: 65, maxPct: 85 },
  { id: 5, name: 'Preparing your playlist preview', icon: 'queue_music', minPct: 85, maxPct: 100 },
];

export const GenerationProgressView: React.FC<GenerationProgressViewProps> = ({
  prompt,
  isComplete = false,
  onCompleteAnimationDone,
  onCancel,
}) => {
  const [progress, setProgress] = useState<number>(5);

  const onCompleteRef = useRef(onCompleteAnimationDone);
  useEffect(() => {
    onCompleteRef.current = onCompleteAnimationDone;
  }, [onCompleteAnimationDone]);

  // Smoothly advance progress percentage over time
  useEffect(() => {
    if (isComplete) {
      setProgress(100);
      const timer = setTimeout(() => {
        if (onCompleteRef.current) {
          onCompleteRef.current();
        }
      }, 400);
      return () => clearTimeout(timer);
    }

    setProgress((prev) => (prev >= 100 ? 5 : Math.max(5, prev)));

    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 95) return 95; // Cap at 95% until backend resolves

        let increment = 1.0;
        if (prev < 20) {
          increment = 2.0; // Quick start on prompt analysis
        } else if (prev < 40) {
          increment = 1.2;
        } else if (prev < 65) {
          increment = 0.8;
        } else if (prev < 85) {
          increment = 0.5;
        } else {
          increment = 0.2; // Slow down gently near 95%
        }

        return Math.min(95, prev + increment);
      });
    }, 50);

    return () => clearInterval(timer);
  }, [prompt, isComplete, onCompleteAnimationDone]);

  // Determine current active stage
  const currentStageIndex = STAGES.findIndex(
    (s) => progress >= s.minPct && progress < s.maxPct
  );
  const activeStage = STAGES[currentStageIndex !== -1 ? currentStageIndex : STAGES.length - 1];

  return (
    <div className="space-y-8 animate-in fade-in duration-300 max-w-6xl mx-auto">
      {/* Top Header Card with Stage Progress Bar */}
      <div className="bg-[#1c1b1b] border border-[#353534] rounded-2xl p-6 shadow-2xl relative overflow-hidden backdrop-blur-md">
        {/* Ambient background glow */}
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-[#1db954]/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 space-y-6">
          {/* Badge & Cancel Button Header */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 bg-[#1db954]/15 border border-[#1db954]/40 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#53e076]">
              <span className="flex items-center gap-1 h-3">
                <span className="w-1 h-3 bg-[#53e076] rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                <span className="w-1 h-3 bg-[#53e076] rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                <span className="w-1 h-3 bg-[#53e076] rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
              </span>
              <span>AI Playlist Curator Active</span>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xl font-mono font-extrabold text-[#53e076]">
                {Math.floor(progress)}%
              </span>
              {onCancel && (
                <button
                  onClick={onCancel}
                  className="text-xs text-[#bccbb9] hover:text-white bg-[#2a2a2a] hover:bg-[#353534] px-3 py-1.5 rounded-full transition-colors"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>

          {/* Prompt Display */}
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-[#bccbb9]">Generating playlist for</p>
            <h2 className="text-lg md:text-xl font-bold text-white mt-0.5 truncate flex items-center gap-2">
              <span className="material-symbols-outlined text-[#53e076]">auto_awesome</span>
              "{prompt}"
            </h2>
          </div>

          {/* Progress Bar Track */}
          <div className="space-y-2">
            <div className="w-full bg-[#2a2a2a] h-3.5 rounded-full overflow-hidden border border-white/10 relative shadow-inner">
              <div
                className="bg-gradient-to-r from-[#1db954] via-[#53e076] to-[#1db954] h-full rounded-full transition-all duration-150 ease-out shadow-[0_0_16px_rgba(29,185,84,0.6)] relative"
                style={{ width: `${Math.max(3, progress)}%` }}
              >
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-shimmer pointer-events-none"></div>
              </div>
            </div>

            {/* Active Stage Live Toast */}
            <div className="flex items-center justify-between text-xs text-[#bccbb9] pt-1 font-medium">
              <span className="flex items-center gap-2 text-[#53e076] font-semibold">
                <span className="material-symbols-outlined text-sm animate-pulse" data-weight="fill">
                  graphic_eq
                </span>
                Stage {activeStage.id} of 5: {activeStage.name}...
              </span>
              <span className="font-mono text-xs text-[#bccbb9]/70">Gemini 3.6 + Spotify API</span>
            </div>
          </div>

          {/* 5 Progress Stages Stepper */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-2 border-t border-white/5">
            {STAGES.map((stage) => {
              const isCompleted = progress >= stage.maxPct;
              const isActive = progress >= stage.minPct && progress < stage.maxPct;
              const isUpcoming = progress < stage.minPct;

              return (
                <div
                  key={stage.id}
                  className={`p-2.5 rounded-xl border text-xs transition-all flex flex-row sm:flex-col items-center sm:items-start gap-2 ${
                    isActive
                      ? 'bg-[#1db954]/15 border-[#1db954]/60 text-white shadow-[0_0_15px_rgba(29,185,84,0.15)]'
                      : isCompleted
                      ? 'bg-[#201f1f]/80 border-white/10 text-[#bccbb9]'
                      : 'bg-[#181818]/50 border-transparent text-[#bccbb9]/30'
                  }`}
                >
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isCompleted ? (
                      <span className="material-symbols-outlined text-sm text-[#1db954]" data-weight="fill">
                        check_circle
                      </span>
                    ) : isActive ? (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#53e076] animate-ping shrink-0"></span>
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-[#bccbb9]/20 flex items-center justify-center text-[10px] font-mono shrink-0">
                        {stage.id}
                      </span>
                    )}
                    <span className="font-mono text-[10px] uppercase opacity-75">Step {stage.id}</span>
                  </div>

                  <span
                    className={`font-medium truncate text-xs ${
                      isActive ? 'text-white font-bold' : isCompleted ? 'text-[#e5e2e1]' : 'text-[#bccbb9]/40'
                    }`}
                  >
                    {stage.name}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Spotify-Style Skeleton Placeholder UI */}
      <div className="space-y-8 bg-[#181818]/60 p-6 md:p-8 rounded-3xl border border-white/5 shadow-2xl relative">
        {/* Playlist Hero Header Skeleton */}
        <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6 md:gap-8">
          {/* Artwork Skeleton */}
          <div className="w-44 h-44 sm:w-52 sm:h-52 bg-[#2a2a2a] rounded-2xl border border-white/10 flex items-center justify-center relative overflow-hidden shrink-0 shadow-2xl">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-shimmer pointer-events-none"></div>
            <div className="w-20 h-20 rounded-full border-4 border-white/10 flex items-center justify-center text-[#53e076]/40 animate-pulse">
              <span className="material-symbols-outlined text-4xl">graphic_eq</span>
            </div>
          </div>

          {/* Info Details Skeleton */}
          <div className="space-y-3 w-full text-center sm:text-left flex-1">
            <div className="w-28 h-6 bg-[#2a2a2a] rounded-full animate-pulse mx-auto sm:mx-0 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-shimmer"></div>
            </div>

            {/* Title Bar Skeleton */}
            <div className="w-3/4 sm:w-80 h-9 sm:h-11 bg-[#2a2a2a] rounded-xl animate-pulse mx-auto sm:mx-0 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-shimmer"></div>
            </div>

            {/* Description Skeleton */}
            <div className="space-y-2 pt-1">
              <div className="w-full max-w-md h-4 bg-[#2a2a2a] rounded animate-pulse mx-auto sm:mx-0 relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-shimmer"></div>
              </div>
              <div className="w-2/3 h-4 bg-[#2a2a2a] rounded animate-pulse mx-auto sm:mx-0 relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-shimmer"></div>
              </div>
            </div>

            {/* Curator & Stats Skeleton */}
            <div className="w-56 h-4 bg-[#2a2a2a] rounded animate-pulse mx-auto sm:mx-0 pt-2 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-shimmer"></div>
            </div>
          </div>
        </div>

        {/* Action Controls Skeleton */}
        <div className="flex items-center gap-4 border-t border-b border-white/5 py-4">
          <div className="w-14 h-14 rounded-full bg-[#1db954]/20 border border-[#1db954]/40 flex items-center justify-center animate-pulse text-[#1db954]">
            <span className="material-symbols-outlined text-3xl" data-weight="fill">play_arrow</span>
          </div>

          <div className="w-40 h-10 rounded-full bg-[#2a2a2a] animate-pulse relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-shimmer"></div>
          </div>

          <div className="w-10 h-10 rounded-full bg-[#2a2a2a] animate-pulse relative overflow-hidden ml-auto">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-shimmer"></div>
          </div>
        </div>

        {/* Track Table Header Skeleton */}
        <div className="space-y-2">
          <div className="grid grid-cols-[24px_1fr_auto] sm:grid-cols-[24px_1fr_1fr_auto] gap-4 px-4 py-2 text-xs font-mono text-[#bccbb9]/40 border-b border-white/5">
            <span>#</span>
            <span>TITLE</span>
            <span className="hidden sm:block">ALBUM</span>
            <span className="material-symbols-outlined text-sm">schedule</span>
          </div>

          {/* 7 Track Row Skeletons */}
          {Array.from({ length: 7 }).map((_, idx) => (
            <div
              key={idx}
              className="grid grid-cols-[24px_1fr_auto] sm:grid-cols-[24px_1fr_1fr_auto] gap-4 px-4 py-3 rounded-lg bg-[#201f1f]/40 items-center relative overflow-hidden border border-transparent"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-shimmer pointer-events-none"></div>

              <span className="text-xs font-mono text-[#bccbb9]/40">{idx + 1}</span>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded bg-[#2a2a2a] shrink-0 animate-pulse"></div>
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="w-36 sm:w-52 h-4 bg-[#2a2a2a] rounded animate-pulse"></div>
                  <div className="w-24 sm:w-36 h-3 bg-[#2a2a2a] rounded animate-pulse"></div>
                </div>
              </div>

              <div className="hidden sm:block">
                <div className="w-28 sm:w-40 h-3 bg-[#2a2a2a] rounded animate-pulse"></div>
              </div>

              <div className="w-10 h-3 bg-[#2a2a2a] rounded animate-pulse ml-auto"></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
