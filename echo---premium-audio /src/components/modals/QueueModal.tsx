import React from 'react';
import { Track, PlayerState } from '../../types';

interface QueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  playerState: PlayerState;
  onPlayQueueIndex: (index: number) => void;
  onRemoveFromQueue: (index: number) => void;
  onClearQueue: () => void;
}

export const QueueModal: React.FC<QueueModalProps> = ({
  isOpen,
  onClose,
  playerState,
  onPlayQueueIndex,
  onRemoveFromQueue,
  onClearQueue,
}) => {
  if (!isOpen) return null;

  const { currentTrack, queue, queueIndex, isPlaying } = playerState;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-[#201f1f] border border-[#353534] rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex justify-between items-center px-6 py-4 border-b border-[#353534] bg-[#1a1a1a]">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#53e076]">queue_music</span>
            <h2 className="text-xl font-bold text-[#e5e2e1]">Play Queue</h2>
            <span className="text-xs font-mono bg-[#353534] text-[#bccbb9] px-2 py-0.5 rounded-full">
              {queue.length} tracks
            </span>
          </div>

          <div className="flex items-center gap-3">
            {queue.length > 0 && (
              <button
                onClick={onClearQueue}
                className="text-xs font-mono text-rose-400 hover:text-rose-300 transition-colors"
                title="Clear queue"
              >
                Clear Queue
              </button>
            )}
            <button
              onClick={onClose}
              className="text-[#bccbb9] hover:text-white transition-colors"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Now Playing Section */}
          <div>
            <h3 className="text-xs font-mono text-[#bccbb9] uppercase tracking-wider mb-3">
              Now Playing
            </h3>
            {currentTrack ? (
              <div className="bg-[#131313] border border-[#353534] p-3.5 rounded-xl flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-12 h-12 shrink-0 rounded overflow-hidden">
                    <img
                      src={currentTrack.coverUrl}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover"
                    />
                    {isPlaying && (
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                        <span className="material-symbols-outlined text-[#53e076] text-xl animate-pulse">
                          graphic_eq
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#53e076] truncate">
                      {currentTrack.title}
                    </p>
                    <p className="text-xs text-[#bccbb9] truncate">{currentTrack.artist}</p>
                    {currentTrack.spotifyUrl && !currentTrack.audioUrl && (
                      <p className="text-[10px] text-amber-400 font-mono mt-0.5">
                        No 30s preview • Opened on Spotify
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {currentTrack.spotifyUrl && (
                    <a
                      href={currentTrack.spotifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[#53e076] hover:underline flex items-center gap-1 bg-[#201f1f] px-2.5 py-1 rounded-full border border-[#353534]"
                    >
                      Spotify <span className="material-symbols-outlined text-xs">open_in_new</span>
                    </a>
                  )}
                  <span className="text-xs font-mono text-[#bccbb9]">{currentTrack.duration}</span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#bccbb9]">No track currently playing.</p>
            )}
          </div>

          {/* Next in Queue Section */}
          <div>
            <h3 className="text-xs font-mono text-[#bccbb9] uppercase tracking-wider mb-3">
              Up Next
            </h3>

            {queue.length === 0 ? (
              <div className="text-center py-8 text-[#bccbb9] space-y-2">
                <span className="material-symbols-outlined text-3xl">playlist_play</span>
                <p className="text-sm">Your queue is empty.</p>
                <p className="text-xs text-[#bccbb9]/60">Search or play songs to build your queue.</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {queue.map((track, idx) => {
                  const isCurrent = idx === queueIndex;
                  const hasPreview = Boolean(track.audioUrl);

                  return (
                    <div
                      key={`${track.id}-${idx}`}
                      className={`flex items-center justify-between p-2.5 rounded-xl transition-colors group ${
                        isCurrent
                          ? 'bg-[#2a2a2a] border border-[#53e076]/30'
                          : 'bg-[#131313]/60 hover:bg-[#201f1f] border border-transparent'
                      }`}
                    >
                      <div
                        onClick={() => onPlayQueueIndex(idx)}
                        className="flex items-center gap-3 min-w-0 cursor-pointer flex-1"
                      >
                        <span className="text-xs font-mono text-[#bccbb9] w-5 text-center shrink-0">
                          {isCurrent ? '▶' : idx + 1}
                        </span>
                        <img
                          src={track.coverUrl}
                          alt={track.title}
                          className="w-10 h-10 rounded object-cover shrink-0"
                        />
                        <div className="min-w-0 pr-2">
                          <p
                            className={`font-semibold text-sm truncate ${
                              isCurrent ? 'text-[#53e076]' : 'text-[#e5e2e1] group-hover:text-white'
                            }`}
                          >
                            {track.title}
                          </p>
                          <p className="text-xs text-[#bccbb9] truncate">{track.artist}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {track.spotifyUrl && (
                          <a
                            href={track.spotifyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs text-[#bccbb9] hover:text-[#53e076] hidden sm:flex items-center gap-0.5"
                            title="Open in Spotify"
                          >
                            <span className="material-symbols-outlined text-xs">open_in_new</span>
                          </a>
                        )}
                        <span className="text-xs font-mono text-[#bccbb9]">{track.duration}</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveFromQueue(idx);
                          }}
                          className="text-[#bccbb9] hover:text-rose-400 p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Remove from Queue"
                        >
                          <span className="material-symbols-outlined text-sm">close</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
