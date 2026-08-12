import React from 'react';
import { Playlist, Track } from '../../types';

interface PlaylistViewProps {
  playlist: Playlist;
  currentTrackId?: string;
  isPlaying: boolean;
  onPlayTrack: (track: Track) => void;
  onPlayPlaylist: (playlist: Playlist) => void;
  onToggleLikeTrack: (trackId: string) => void;
}

export const PlaylistView: React.FC<PlaylistViewProps> = ({
  playlist,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onPlayPlaylist,
  onToggleLikeTrack,
}) => {
  const tracksList: Track[] = Array.isArray(playlist.tracks) ? playlist.tracks : [];
  let trackCount = 0;
  if (playlist.tracks && typeof playlist.tracks === 'object' && !Array.isArray(playlist.tracks)) {
    const spotifyTracksObj = playlist.tracks as { total?: number };
    if (typeof spotifyTracksObj.total === 'number') {
      trackCount = spotifyTracksObj.total;
    }
  }
  if (trackCount === 0 && typeof playlist.tracksCount === 'number') {
    trackCount = playlist.tracksCount;
  }
  if (trackCount === 0) {
    trackCount = tracksList.length;
  }

  const calculateTotalDuration = () => {
    const totalSecs = tracksList.reduce((acc, t) => acc + t.durationSeconds, 0);
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    if (hrs > 0) {
      return `${hrs}h ${mins}m`;
    }
    return `${mins}m`;
  };

  return (
    <div className="pb-32 min-h-screen">
      {/* Playlist Header Section with Gradient */}
      <div className="playlist-gradient pt-8 md:pt-12 px-4 md:px-8 pb-8 relative">
        <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-start md:items-end max-w-7xl mx-auto">
          {/* Cover Art */}
          <div className="w-48 h-48 md:w-60 md:h-64 rounded-xl shadow-2xl flex-shrink-0 overflow-hidden relative group bg-[#201f1f] border border-white/10">
            <img
              src={playlist.coverUrl}
              alt={playlist.name}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          </div>

          {/* Details */}
          <div className="flex flex-col gap-2 flex-1 z-10 w-full">
            <span className="text-xs font-mono text-[#e5e2e1] uppercase tracking-wider font-semibold">
              Playlist
            </span>
            <h1 className="text-4xl md:text-6xl font-extrabold text-[#e5e2e1] drop-shadow-md truncate">
              {playlist.name}
            </h1>
            <p className="text-sm md:text-base text-[#bccbb9] max-w-2xl leading-relaxed line-clamp-2">
              {playlist.description}
            </p>

            <div className="flex items-center gap-3 mt-3 text-xs md:text-sm font-medium text-[#e5e2e1]">
              <div className="flex items-center gap-2">
                {playlist.curatorAvatar && (
                  <img
                    src={playlist.curatorAvatar}
                    alt={playlist.curator}
                    className="w-6 h-6 rounded-full object-cover"
                  />
                )}
                <span className="font-bold">{playlist.curator}</span>
              </div>
              <span className="text-[#bccbb9]">•</span>
              <span className="text-[#bccbb9] font-mono">
                {trackCount} {trackCount === 1 ? 'song' : 'songs'}, {calculateTotalDuration()}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content & Table */}
      <div className="px-4 md:px-8 pt-6 max-w-7xl mx-auto space-y-6">
        {/* Action Bar */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => onPlayPlaylist(playlist)}
              disabled={tracksList.length === 0}
              className="w-14 h-14 rounded-full bg-[#1db954] hover:bg-[#53e076] text-black flex items-center justify-center transition-all shadow-[0_0_20px_rgba(29,185,84,0.35)] hover:scale-105 active:scale-95 disabled:opacity-40 disabled:hover:scale-100"
              title={tracksList.length === 0 ? 'Playlist is empty' : 'Play All'}
            >
              <span className="material-symbols-outlined text-3xl text-black" data-weight="fill">
                {isPlaying && tracksList.some((t) => t.id === currentTrackId) ? 'pause' : 'play_arrow'}
              </span>
            </button>

            <button className="text-[#bccbb9] hover:text-white transition-colors p-2">
              <span className="material-symbols-outlined text-3xl">favorite_border</span>
            </button>

            <button className="text-[#bccbb9] hover:text-white transition-colors p-2">
              <span className="material-symbols-outlined text-3xl">more_horiz</span>
            </button>
          </div>

          {playlist.spotifyUrl && (
            <a
              href={playlist.spotifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#201f1f] hover:bg-[#2a2a2a] text-[#53e076] border border-[#353534] text-xs md:text-sm font-bold transition-all shadow-md"
            >
              <span className="material-symbols-outlined text-base">open_in_new</span>
              <span>Open in Spotify</span>
            </a>
          )}
        </div>

        {/* Tracks Table or Empty State */}
        {tracksList.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-4 bg-[#201f1f]/40 rounded-2xl border border-white/5 p-8 max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-full bg-[#353534]/50 flex items-center justify-center mx-auto text-[#bccbb9]">
              <span className="material-symbols-outlined text-3xl">queue_music</span>
            </div>
            <h3 className="text-xl font-bold text-white">This playlist is empty</h3>
            <p className="text-sm text-[#bccbb9]">
              There are no tracks currently inside this playlist. Add tracks on Spotify to listen to them here.
            </p>
            {playlist.spotifyUrl && (
              <a
                href={playlist.spotifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#1db954] hover:bg-[#53e076] text-black font-bold text-sm transition-all shadow-lg"
              >
                <span className="material-symbols-outlined text-base">open_in_new</span>
                <span>Open in Spotify</span>
              </a>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
          {/* Table Header */}
          <div className="grid grid-cols-[40px_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.5fr)_70px] gap-4 px-4 py-2 border-b border-[#353534] text-xs font-mono text-[#bccbb9] uppercase tracking-wider">
            <div className="text-center font-bold">#</div>
            <div className="font-bold">Title</div>
            <div className="hidden sm:block font-bold">Album</div>
            <div className="hidden md:block font-bold">Date Added</div>
            <div className="text-right font-bold">
              <span className="material-symbols-outlined text-base">schedule</span>
            </div>
          </div>

          {/* Track Rows */}
          <div className="flex flex-col gap-1 mt-2">
            {tracksList.map((track, idx) => {
              const isCurrent = track.id === currentTrackId;
              return (
                <div
                  key={track.id}
                  onClick={() => onPlayTrack(track)}
                  className={`grid grid-cols-[40px_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.5fr)_70px] gap-4 px-4 py-2.5 items-center rounded-lg transition-colors group cursor-pointer ${
                    isCurrent ? 'bg-[#2a2a2a]' : 'hover:bg-[#201f1f]'
                  }`}
                >
                  {/* # or Equalizer or Play Icon */}
                  <div className="text-center text-sm font-mono text-[#bccbb9]">
                    {isCurrent && isPlaying ? (
                      <div className="flex gap-0.5 justify-center items-end h-4">
                        <span className="w-1 bg-[#53e076] rounded-t animate-pulse h-full" />
                        <span className="w-1 bg-[#53e076] rounded-t animate-pulse h-2/3" />
                        <span className="w-1 bg-[#53e076] rounded-t animate-pulse h-3/4" />
                      </div>
                    ) : (
                      <>
                        <span className="group-hover:hidden">{idx + 1}</span>
                        <span className="hidden group-hover:block material-symbols-outlined text-lg text-white" data-weight="fill">
                          play_arrow
                        </span>
                      </>
                    )}
                  </div>

                  {/* Title & Artist */}
                  <div className="flex items-center gap-3 overflow-hidden">
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      className="w-10 h-10 rounded bg-[#2a2a2a] object-cover flex-shrink-0"
                    />
                    <div className="flex flex-col truncate">
                      <span className={`font-semibold text-sm truncate ${isCurrent ? 'text-[#53e076]' : 'text-[#e5e2e1]'}`}>
                        {track.title}
                      </span>
                      <span className="text-xs text-[#bccbb9] truncate hover:underline">
                        {track.artist}
                      </span>
                    </div>
                  </div>

                  {/* Album */}
                  <div className="hidden sm:block text-sm text-[#bccbb9] truncate hover:underline">
                    {track.album}
                  </div>

                  {/* Date Added */}
                  <div className="hidden md:block text-xs font-mono text-[#bccbb9] truncate">
                    {track.dateAdded || 'Recently'}
                  </div>

                  {/* Like Button & Duration */}
                  <div className="text-right text-xs font-mono text-[#bccbb9] flex items-center justify-end gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLikeTrack(track.id);
                      }}
                      className={`text-[#bccbb9] hover:text-[#53e076] transition-colors p-1 ${
                        track.liked ? 'text-[#53e076] opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <span className="material-symbols-outlined text-base" data-weight={track.liked ? 'fill' : undefined}>
                        favorite
                      </span>
                    </button>
                    <span>{track.duration}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  </div>
);
};
