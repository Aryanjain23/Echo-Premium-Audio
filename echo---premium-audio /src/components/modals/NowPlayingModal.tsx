import React, { useState } from 'react';
import { PlayerState } from '../../types';

interface NowPlayingModalProps {
  isOpen: boolean;
  onClose: () => void;
  playerState: PlayerState;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: (trackId: string) => void;
  onSeek: (seconds: number) => void;
  onChangeDevice: (deviceName: string) => void;
}

const DEVICES = ['Living Room Speaker', 'Desktop Studio Speakers', 'AirPods Max', 'Echo Smart Display'];

export const NowPlayingModal: React.FC<NowPlayingModalProps> = ({
  isOpen,
  onClose,
  playerState,
  onPlayPause,
  onNext,
  onPrevious,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onSeek,
  onChangeDevice,
}) => {
  const [showLyrics, setShowLyrics] = useState(false);
  const [showDeviceMenu, setShowDeviceMenu] = useState(false);

  if (!isOpen || !playerState.currentTrack) return null;

  const { currentTrack, isPlaying, currentTime, duration, isShuffle, isRepeat, activeDevice } = playerState;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const remainingTime = duration > currentTime ? duration - currentTime : 0;
  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  const isSpotifyNoPreview = Boolean(currentTrack?.spotifyUrl && !currentTrack?.audioUrl);

  return (
    <div className="fixed inset-0 z-50 player-bg text-[#e5e2e1] flex flex-col justify-between p-6 md:p-10 animate-in fade-in zoom-in-95 duration-200">
      {/* Top Header */}
      <header className="flex justify-between items-center w-full max-w-md mx-auto">
        <button
          onClick={onClose}
          className="p-2 rounded-full hover:bg-[#201f1f] text-[#e5e2e1] transition-colors"
          title="Minimize"
        >
          <span className="material-symbols-outlined text-2xl">keyboard_arrow_down</span>
        </button>

        <span className="text-xs font-mono tracking-widest text-[#bccbb9] uppercase font-bold">
          {currentTrack.spotifyUrl ? 'Spotify Player' : 'Playing Track'}
        </span>

        <button className="p-2 rounded-full hover:bg-[#201f1f] text-[#e5e2e1] transition-colors">
          <span className="material-symbols-outlined text-2xl">more_vert</span>
        </button>
      </header>

      {/* Center Artwork / Visualizer / Lyrics */}
      <main className="flex-1 flex flex-col items-center justify-center my-6 max-w-md mx-auto w-full space-y-6">
        {showLyrics ? (
          <div className="w-full h-72 md:h-80 bg-[#201f1f]/80 backdrop-blur-md rounded-2xl p-6 overflow-y-auto space-y-4 border border-white/10 text-center">
            <p className="text-xs font-mono text-[#53e076] uppercase tracking-wider">Synchronized Lyrics</p>
            <p className="text-base text-[#bccbb9]">Neon lights flashing through the rain...</p>
            <p className="text-lg font-bold text-[#53e076]">Riding the waves of electric pulse</p>
            <p className="text-base text-[#bccbb9]">Lost in the echoing frequency</p>
            <p className="text-base text-[#bccbb9]">Tonight we dance in the dark void</p>
          </div>
        ) : (
          <div className="w-full max-w-[320px] md:max-w-[360px] aspect-square rounded-2xl overflow-hidden shadow-2xl relative border border-white/10 group">
            <img
              src={currentTrack.coverUrl}
              alt={currentTrack.title}
              className={`w-full h-full object-cover transition-transform duration-700 ${
                isPlaying ? 'scale-105' : 'scale-100'
              }`}
            />
            {isPlaying && (
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex items-end justify-center pb-4">
                <div className="flex gap-1 items-end h-6">
                  <span className="w-1.5 bg-[#53e076] rounded-t animate-bounce h-full" style={{ animationDelay: '0.1s' }} />
                  <span className="w-1.5 bg-[#53e076] rounded-t animate-bounce h-3/4" style={{ animationDelay: '0.2s' }} />
                  <span className="w-1.5 bg-[#53e076] rounded-t animate-bounce h-full" style={{ animationDelay: '0.3s' }} />
                  <span className="w-1.5 bg-[#53e076] rounded-t animate-bounce h-1/2" style={{ animationDelay: '0.4s' }} />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Title & Artist Info */}
        <div className="flex justify-between items-center w-full">
          <div className="truncate pr-4">
            <h1 className="text-2xl md:text-3xl font-extrabold text-[#e5e2e1] truncate">
              {currentTrack.title}
            </h1>
            <p className="text-base text-[#bccbb9] truncate mt-0.5">{currentTrack.artist}</p>
            {isSpotifyNoPreview ? (
              <p className="text-xs text-amber-400 font-mono mt-1 flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">info</span>
                No 30s audio preview provided by Spotify API for this track.
              </p>
            ) : currentTrack.spotifyUrl ? (
              <p className="text-xs text-[#53e076] font-mono mt-1">30-Second Spotify Audio Preview</p>
            ) : null}
          </div>

          <button
            onClick={() => onToggleLike(currentTrack.id)}
            className={`p-2 transition-transform hover:scale-110 ${
              currentTrack.liked ? 'text-[#53e076]' : 'text-[#bccbb9] hover:text-white'
            }`}
          >
            <span className="material-symbols-outlined text-3xl" data-weight={currentTrack.liked ? 'fill' : undefined}>
              favorite
            </span>
          </button>
        </div>

        {/* Open in Spotify Button if available */}
        {currentTrack.spotifyUrl && (
          <a
            href={currentTrack.spotifyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2.5 px-4 bg-[#1db954] hover:bg-[#53e076] text-black font-bold rounded-full transition-all flex items-center justify-center gap-2 shadow-lg"
          >
            Open in Spotify <span className="material-symbols-outlined text-lg">open_in_new</span>
          </a>
        )}

        {/* Scrub Bar */}
        <div className="w-full space-y-2">
          <div
            onClick={(e) => {
              if (isSpotifyNoPreview) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const clickX = e.clientX - rect.left;
              const newTime = (clickX / rect.width) * duration;
              onSeek(newTime);
            }}
            className={`w-full h-1.5 bg-[#353534] rounded-full overflow-hidden relative ${
              isSpotifyNoPreview ? 'cursor-not-allowed opacity-50' : 'cursor-pointer group'
            }`}
          >
            <div
              style={{ width: `${progressPercent}%` }}
              className="h-full bg-[#53e076] rounded-full relative"
            />
          </div>

          <div className="flex justify-between items-center text-xs font-mono text-[#bccbb9]">
            <span>{formatTime(currentTime)}</span>
            <span>-{formatTime(remainingTime)}</span>
          </div>
        </div>

        {/* Primary Controls */}
        <div className="flex items-center justify-between w-full pt-2">
          <button
            onClick={onToggleShuffle}
            className={`p-2 transition-colors ${
              isShuffle ? 'text-[#53e076]' : 'text-[#bccbb9] hover:text-white'
            }`}
          >
            <span className="material-symbols-outlined text-2xl">shuffle</span>
          </button>

          <button
            onClick={onPrevious}
            className="p-2 text-[#e5e2e1] hover:text-[#53e076] transition-colors"
          >
            <span className="material-symbols-outlined text-3xl" data-weight="fill">
              skip_previous
            </span>
          </button>

          <button
            onClick={onPlayPause}
            disabled={isSpotifyNoPreview}
            className={`w-16 h-16 rounded-full flex items-center justify-center transition-transform ${
              isSpotifyNoPreview
                ? 'bg-[#353534] text-[#bccbb9]/40 cursor-not-allowed opacity-60'
                : 'bg-[#53e076] hover:scale-105 active:scale-95 text-black shadow-[0_0_25px_rgba(83,224,118,0.4)]'
            }`}
            title={isSpotifyNoPreview ? 'No 30s preview available' : isPlaying ? 'Pause' : 'Play'}
          >
            <span className="material-symbols-outlined text-4xl text-black" data-weight="fill">
              {isPlaying ? 'pause' : 'play_arrow'}
            </span>
          </button>

          <button
            onClick={onNext}
            className="p-2 text-[#e5e2e1] hover:text-[#53e076] transition-colors"
          >
            <span className="material-symbols-outlined text-3xl" data-weight="fill">
              skip_next
            </span>
          </button>

          <button
            onClick={onToggleRepeat}
            className={`p-2 transition-colors ${
              isRepeat ? 'text-[#53e076]' : 'text-[#bccbb9] hover:text-white'
            }`}
          >
            <span className="material-symbols-outlined text-2xl">repeat</span>
          </button>
        </div>
      </main>

      {/* Bottom Footer Actions */}
      <footer className="flex justify-between items-center w-full max-w-md mx-auto pt-4 border-t border-white/5 relative">
        <div className="relative">
          <button
            onClick={() => setShowDeviceMenu(!showDeviceMenu)}
            className="text-xs font-mono text-[#bccbb9] hover:text-[#53e076] flex items-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined text-base">devices</span>
            <span>{activeDevice}</span>
          </button>

          {showDeviceMenu && (
            <div className="absolute left-0 bottom-8 w-56 bg-[#201f1f] border border-[#353534] rounded-xl shadow-2xl p-2 z-50">
              {DEVICES.map((d) => (
                <button
                  key={d}
                  onClick={() => {
                    onChangeDevice(d);
                    setShowDeviceMenu(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs rounded-lg ${
                    activeDevice === d ? 'text-[#53e076] font-bold bg-[#2a2a2a]' : 'text-white hover:bg-[#2a2a2a]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          onClick={() => setShowLyrics(!showLyrics)}
          className={`p-2 rounded-full transition-colors ${
            showLyrics ? 'text-[#53e076] bg-[#2a2a2a]' : 'text-[#bccbb9] hover:text-white'
          }`}
          title="Toggle Lyrics"
        >
          <span className="material-symbols-outlined text-xl">queue_music</span>
        </button>
      </footer>
    </div>
  );
};
