import React from 'react';
import { Track } from '../../types';

interface LikedSongsViewProps {
  likedTracks: Track[];
  currentTrackId?: string;
  isPlaying: boolean;
  onPlayTrack: (track: Track) => void;
  onToggleLikeTrack: (trackId: string) => void;
}

export const LikedSongsView: React.FC<LikedSongsViewProps> = ({
  likedTracks,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onToggleLikeTrack,
}) => {
  return (
    <div className="pb-32 min-h-screen">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-indigo-900/60 via-[#201f1f] to-[#131313] pt-8 md:pt-12 px-4 md:px-8 pb-8">
        <div className="flex flex-col md:flex-row gap-6 items-start md:items-end max-w-7xl mx-auto">
          <div className="w-48 h-48 md:w-56 md:h-56 rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-900 flex items-center justify-center text-[#53e076] shadow-2xl flex-shrink-0 border border-white/10">
            <span className="material-symbols-outlined text-7xl" data-weight="fill">
              favorite
            </span>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-mono text-[#bccbb9] uppercase tracking-wider">
              Playlist
            </span>
            <h1 className="text-4xl md:text-6xl font-extrabold text-[#e5e2e1]">Liked Songs</h1>
            <p className="text-sm font-mono text-[#bccbb9]">{likedTracks.length} saved tracks</p>
          </div>
        </div>
      </div>

      {/* Main Track List */}
      <div className="px-4 md:px-8 pt-6 max-w-7xl mx-auto space-y-4">
        {likedTracks.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <span className="material-symbols-outlined text-5xl text-[#bccbb9]">favorite_border</span>
            <p className="text-xl font-bold text-white">Songs you like will appear here</p>
            <p className="text-sm text-[#bccbb9]">Click the heart icon on any track to save it to your collection.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {likedTracks.map((track, idx) => {
              const isCurrent = track.id === currentTrackId;
              return (
                <div
                  key={track.id}
                  onClick={() => onPlayTrack(track)}
                  className={`grid grid-cols-[40px_minmax(0,1fr)_minmax(0,0.8fr)_70px] gap-4 px-4 py-2.5 items-center rounded-lg transition-colors group cursor-pointer ${
                    isCurrent ? 'bg-[#2a2a2a]' : 'hover:bg-[#201f1f]'
                  }`}
                >
                  <div className="text-center text-sm font-mono text-[#bccbb9]">
                    {isCurrent && isPlaying ? (
                      <span className="material-symbols-outlined text-lg text-[#53e076]" data-weight="fill">
                        graphic_eq
                      </span>
                    ) : (
                      <>
                        <span className="group-hover:hidden">{idx + 1}</span>
                        <span className="hidden group-hover:block material-symbols-outlined text-lg text-white" data-weight="fill">
                          play_arrow
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-3 overflow-hidden">
                    <img src={track.coverUrl} alt={track.title} className="w-10 h-10 rounded object-cover flex-shrink-0" />
                    <div className="truncate">
                      <p className={`font-semibold text-sm truncate ${isCurrent ? 'text-[#53e076]' : 'text-[#e5e2e1]'}`}>
                        {track.title}
                      </p>
                      <p className="text-xs text-[#bccbb9] truncate">{track.artist}</p>
                    </div>
                  </div>

                  <div className="hidden sm:block text-sm text-[#bccbb9] truncate">{track.album}</div>

                  <div className="text-right text-xs font-mono text-[#bccbb9] flex items-center justify-end gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLikeTrack(track.id);
                      }}
                      className="text-[#53e076] hover:scale-110 transition-transform"
                      title="Remove from Liked"
                    >
                      <span className="material-symbols-outlined text-base" data-weight="fill">
                        favorite
                      </span>
                    </button>
                    <span>{track.duration}</span>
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
