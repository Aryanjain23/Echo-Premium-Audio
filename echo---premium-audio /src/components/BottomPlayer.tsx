import React, { useState } from 'react';
import { PlayerState, Track } from '../types';

interface BottomPlayerProps {
  playerState: PlayerState;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: (trackId: string) => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onChangeDevice: (deviceName: string) => void;
  onOpenNowPlaying: () => void;
  onOpenQueue?: () => void;
}

const DEVICES = ['Living Room Speaker', 'Desktop Studio Speakers', 'AirPods Max', 'Echo Smart Display'];

export const BottomPlayer: React.FC<BottomPlayerProps> = ({
  playerState,
  onPlayPause,
  onNext,
  onPrevious,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onChangeDevice,
  onOpenNowPlaying,
  onOpenQueue,
}) => {
  const { currentTrack, isPlaying, currentTime, duration, volume, isMuted, isShuffle, isRepeat, activeDevice } = playerState;
  const [showDeviceMenu, setShowDeviceMenu] = useState(false);

  if (!currentTrack) return null;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  const isSpotifyNoPreview = Boolean(currentTrack?.spotifyUrl && !currentTrack?.audioUrl);

  return (
    <div className="fixed bottom-0 left-0 w-full z-40 bg-[#201f1f]/90 backdrop-blur-2xl border-t border-white/10 shadow-2xl h-24 px-4 md:px-8 flex items-center justify-between md:pl-[304px]">
      {/* Left: Track Details */}
      <div className="flex items-center gap-3 w-1/3 min-w-[160px] max-w-[280px]">
        <div 
          onClick={onOpenNowPlaying}
          className="w-14 h-14 rounded-md overflow-hidden bg-[#2a2a2a] relative cursor-pointer group shadow-lg flex-shrink-0"
        >
          <img
            src={currentTrack.coverUrl}
            alt={currentTrack.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
          />
          <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <span className="material-symbols-outlined text-white text-xl">open_in_full</span>
          </div>
        </div>

        <div className="flex flex-col truncate pr-2">
          <span 
            onClick={onOpenNowPlaying}
            className="font-semibold text-sm text-[#e5e2e1] truncate hover:underline cursor-pointer"
          >
            {currentTrack.title}
          </span>
          <div className="flex items-center gap-2 truncate">
            <span className="text-xs text-[#bccbb9] truncate hover:underline cursor-pointer">
              {currentTrack.artist}
            </span>
          </div>
          {isSpotifyNoPreview ? (
            <span className="text-[10px] text-amber-400 font-mono flex items-center gap-1 mt-0.5">
              <span>No 30s preview</span>
              {currentTrack.spotifyUrl && (
                <a
                  href={currentTrack.spotifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-[10px] text-[#53e076] hover:underline flex items-center shrink-0 ml-1 bg-[#131313] px-1.5 py-0.5 rounded border border-[#353534]"
                  title="Open track on Spotify"
                >
                  Open in Spotify <span className="material-symbols-outlined text-[9px] ml-0.5">open_in_new</span>
                </a>
              )}
            </span>
          ) : (
            currentTrack.spotifyUrl && (
              <a
                href={currentTrack.spotifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-[10px] text-[#53e076] hover:underline flex items-center shrink-0 mt-0.5"
                title="Open track in Spotify"
              >
                30s Preview • Open in Spotify <span className="material-symbols-outlined text-[10px] ml-0.5">open_in_new</span>
              </a>
            )
          )}
        </div>

        <button
          onClick={() => onToggleLike(currentTrack.id)}
          className={`ml-1 text-[#bccbb9] hover:text-[#53e076] transition-colors p-1 ${
            currentTrack.liked ? 'text-[#53e076]' : ''
          }`}
          title={currentTrack.liked ? 'Liked' : 'Like Track'}
        >
          <span
            className="material-symbols-outlined text-xl"
            data-weight={currentTrack.liked ? 'fill' : undefined}
          >
            favorite
          </span>
        </button>
      </div>

      {/* Center: Playback Controls & Progress Bar */}
      <div className="flex flex-col items-center justify-center flex-1 max-w-xl px-2">
        {/* Buttons Row */}
        <div className="flex items-center justify-center gap-5 mb-1.5">
          <button
            onClick={onToggleShuffle}
            className={`transition-all ${
              isShuffle ? 'text-[#53e076]' : 'text-[#bccbb9] hover:text-white'
            }`}
            title="Shuffle"
          >
            <span className="material-symbols-outlined text-xl">shuffle</span>
          </button>

          <button
            onClick={onPrevious}
            className="text-[#bccbb9] hover:text-white transition-colors"
            title="Previous"
          >
            <span className="material-symbols-outlined text-2xl" data-weight="fill">
              skip_previous
            </span>
          </button>

          <button
            onClick={onPlayPause}
            disabled={isSpotifyNoPreview}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform ${
              isSpotifyNoPreview
                ? 'bg-[#353534] text-[#bccbb9]/40 cursor-not-allowed opacity-60'
                : 'bg-[#53e076] hover:bg-[#1db954] text-black hover:scale-110 active:scale-95 play-btn-glow'
            }`}
            title={
              isSpotifyNoPreview
                ? 'No 30-second preview URL available on Spotify for this track'
                : isPlaying
                ? 'Pause'
                : 'Play'
            }
          >
            <span className="material-symbols-outlined text-2xl text-black" data-weight="fill">
              {isPlaying ? 'pause' : 'play_arrow'}
            </span>
          </button>

          <button
            onClick={onNext}
            className="text-[#bccbb9] hover:text-white transition-colors"
            title="Next"
          >
            <span className="material-symbols-outlined text-2xl" data-weight="fill">
              skip_next
            </span>
          </button>

          <button
            onClick={onToggleRepeat}
            className={`transition-all ${
              isRepeat ? 'text-[#53e076]' : 'text-[#bccbb9] hover:text-white'
            }`}
            title="Repeat"
          >
            <span className="material-symbols-outlined text-xl">repeat</span>
          </button>
        </div>

        {/* Progress Bar & Timestamps */}
        <div className="hidden sm:flex items-center gap-3 w-full">
          <span className="text-[11px] font-mono text-[#bccbb9] w-9 text-right">
            {formatTime(currentTime)}
          </span>

          <div
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const clickX = e.clientX - rect.left;
              const newTime = (clickX / rect.width) * duration;
              onSeek(newTime);
            }}
            className="flex-1 h-1 bg-[#353534] rounded-full relative group cursor-pointer"
          >
            <div
              style={{ width: `${progressPercent}%` }}
              className="h-full bg-[#e5e2e1] group-hover:bg-[#53e076] rounded-full transition-colors relative"
            >
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 bg-white rounded-full opacity-0 group-hover:opacity-100 shadow-md transition-opacity" />
            </div>
          </div>

          <span className="text-[11px] font-mono text-[#bccbb9] w-9">
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {/* Right: Output Device & Volume */}
      <div className="hidden md:flex items-center justify-end gap-3 w-1/3 min-w-[160px] text-[#bccbb9]">
        {onOpenQueue && (
          <button
            onClick={onOpenQueue}
            className="hover:text-white transition-colors p-1"
            title="Play Queue"
          >
            <span className="material-symbols-outlined text-xl">queue_music</span>
          </button>
        )}

        <button
          onClick={onOpenNowPlaying}
          className="hover:text-white transition-colors p-1"
          title="Lyrics & Visualizer"
        >
          <span className="material-symbols-outlined text-xl">mic</span>
        </button>

        {/* Device Picker Button */}
        <div className="relative">
          <button
            onClick={() => setShowDeviceMenu(!showDeviceMenu)}
            className={`hover:text-white transition-colors p-1 flex items-center gap-1 ${
              showDeviceMenu ? 'text-[#53e076]' : ''
            }`}
            title="Connect to Device"
          >
            <span className="material-symbols-outlined text-xl">devices</span>
          </button>

          {showDeviceMenu && (
            <div className="absolute right-0 bottom-12 w-60 bg-[#201f1f] border border-[#353534] rounded-xl shadow-2xl p-2 z-50 animate-in fade-in slide-in-from-bottom-2">
              <p className="px-3 py-1.5 text-xs font-mono text-[#bccbb9] uppercase tracking-wider">
                Select Output
              </p>
              {DEVICES.map((device) => (
                <button
                  key={device}
                  onClick={() => {
                    onChangeDevice(device);
                    setShowDeviceMenu(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs rounded-lg flex items-center justify-between ${
                    activeDevice === device
                      ? 'bg-[#2a2a2a] text-[#53e076] font-bold'
                      : 'text-[#e5e2e1] hover:bg-[#2a2a2a]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className="material-symbols-outlined text-base">speaker</span>
                    {device}
                  </span>
                  {activeDevice === device && (
                    <span className="material-symbols-outlined text-sm">check</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Volume Controls */}
        <div className="flex items-center gap-2 w-28 group">
          <button onClick={onToggleMute} className="hover:text-white">
            <span className="material-symbols-outlined text-xl">
              {isMuted || volume === 0 ? 'volume_off' : volume < 0.5 ? 'volume_down' : 'volume_up'}
            </span>
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={isMuted ? 0 : volume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
            className="w-full h-1 bg-[#353534] accent-[#53e076] rounded-full cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
};
