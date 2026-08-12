import React, { useState } from 'react';
import { Playlist, Artist, Track } from '../../types';
import { ErrorStateCard } from '../common/ErrorStateCard';

interface LibraryViewProps {
  playlists: Playlist[];
  artists: Artist[];
  likedTracks: Track[];
  onSelectPlaylist: (playlistId: string) => void;
  onSelectLikedSongs: () => void;
  spotifyAccessToken?: string | null;
  isLoadingLibrary?: boolean;
  libraryError?: string | null;
  onConnectSpotify?: () => void;
  onRefreshLibrary?: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  playlists,
  artists,
  likedTracks,
  onSelectPlaylist,
  onSelectLikedSongs,
  spotifyAccessToken,
  isLoadingLibrary = false,
  libraryError,
  onConnectSpotify,
  onRefreshLibrary,
}) => {
  const [activeTab, setActiveViewTab] = useState<'playlists' | 'podcasts' | 'artists' | 'albums'>('playlists');
  const [libraryQuery, setLibraryQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recents' | 'alphabetical'>('recents');

  const isDisconnected = !spotifyAccessToken || libraryError === 'REQUIRES_AUTH';

  const sortedPlaylists = [...playlists].sort((a, b) => {
    if (sortBy === 'alphabetical') {
      return a.name.localeCompare(b.name);
    }
    return 0; // recents retains server order
  });

  const filteredPlaylists = sortedPlaylists.filter((p) =>
    p.name.toLowerCase().includes(libraryQuery.toLowerCase()) ||
    (p.description && p.description.toLowerCase().includes(libraryQuery.toLowerCase()))
  );

  const filteredArtists = artists.filter((a) =>
    a.name.toLowerCase().includes(libraryQuery.toLowerCase())
  );

  return (
    <div className="px-4 md:px-8 py-6 pb-32 space-y-8 max-w-7xl mx-auto">
      {/* Category Tabs & Filter Controls Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#353534] pb-4">
        {/* Tabs */}
        <div className="flex overflow-x-auto no-scrollbar gap-2">
          {(['playlists', 'podcasts', 'artists', 'albums'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveViewTab(tab)}
              className={`whitespace-nowrap px-4 py-2 rounded-full font-semibold text-sm capitalize transition-colors ${
                activeTab === tab
                  ? 'bg-[#353534] text-[#e5e2e1]'
                  : 'bg-transparent text-[#bccbb9] hover:bg-[#201f1f] hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Search & Sort & Refresh Controls */}
        <div className="flex items-center gap-3">
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#bccbb9] text-base">
              search
            </span>
            <input
              type="text"
              value={libraryQuery}
              onChange={(e) => setLibraryQuery(e.target.value)}
              placeholder="Find in Library"
              className="bg-[#201f1f]/80 border border-transparent focus:border-[#53e076] text-sm text-[#e5e2e1] rounded-full py-1.5 pl-9 pr-3 w-40 focus:w-56 transition-all outline-none placeholder-[#bccbb9]/50"
            />
          </div>

          <button
            onClick={() => setSortBy(sortBy === 'recents' ? 'alphabetical' : 'recents')}
            className="flex items-center gap-1 text-xs font-mono text-[#bccbb9] hover:text-white px-3 py-1.5 rounded-lg bg-[#201f1f]"
          >
            <span>{sortBy === 'recents' ? 'Recents' : 'A-Z'}</span>
            <span className="material-symbols-outlined text-sm">arrow_drop_down</span>
          </button>

          {onRefreshLibrary && !isDisconnected && (
            <button
              onClick={onRefreshLibrary}
              disabled={isLoadingLibrary}
              title="Refresh Spotify Library"
              className="p-2 rounded-lg bg-[#201f1f] text-[#bccbb9] hover:text-white hover:bg-[#2a2a2a] transition-all disabled:opacity-50"
            >
              <span className={`material-symbols-outlined text-sm ${isLoadingLibrary ? 'animate-spin' : ''}`}>
                refresh
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold text-[#e5e2e1]">Your Library</h1>
          {!isDisconnected && (
            <p className="text-xs font-mono text-[#bccbb9] mt-1">
              Synchronized with your real Spotify account
            </p>
          )}
        </div>

        {onConnectSpotify && !isDisconnected && (
          <button
            onClick={onConnectSpotify}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#201f1f] hover:bg-[#2a2a2a] text-[#53e076] font-semibold text-xs transition-colors border border-[#353534]"
          >
            <span className="material-symbols-outlined text-base">sync</span>
            <span>Reconnect Spotify</span>
          </button>
        )}
      </div>

      {/* Disconnected / Auth Expired Screen */}
      {isDisconnected ? (
        <div className="py-12">
          <ErrorStateCard
            preset="AUTH_EXPIRED"
            onAction={onConnectSpotify}
          />
        </div>
      ) : isLoadingLibrary ? (
        /* Loading Skeleton */
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {[...Array(10)].map((_, i) => (
            <div key={i} className="bg-[#201f1f] rounded-xl p-3 space-y-3 animate-pulse">
              <div className="w-full aspect-square bg-[#2a2a2a] rounded-lg" />
              <div className="h-4 bg-[#2a2a2a] rounded w-3/4" />
              <div className="h-3 bg-[#2a2a2a] rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : (
        /* Bento Grid Layout */
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {/* Liked Songs Spanning Card (Visible under Playlists tab) */}
          {(activeTab === 'playlists' || activeTab === 'albums') && (
            <div
              onClick={onSelectLikedSongs}
              className="col-span-2 row-span-2 group relative overflow-hidden rounded-xl bg-gradient-to-br from-indigo-900/50 via-[#201f1f] to-[#2a2a2a] transition-all duration-300 hover:scale-[1.01] cursor-pointer p-6 flex flex-col justify-end min-h-[220px] shadow-xl border border-white/5"
            >
              <div className="absolute top-4 right-4 text-[#53e076]">
                <span className="material-symbols-outlined text-4xl" data-weight="fill">
                  favorite
                </span>
              </div>

              <div className="relative z-10 space-y-1">
                <span className="text-xs font-mono text-[#bccbb9] uppercase tracking-wider">
                  Playlist • {likedTracks.length} {likedTracks.length === 1 ? 'song' : 'songs'}
                </span>
                <h2 className="text-2xl md:text-3xl font-extrabold text-[#e5e2e1]">Liked Songs</h2>
                <p className="text-xs md:text-sm text-[#bccbb9] truncate max-w-md">
                  {likedTracks.length > 0
                    ? likedTracks.slice(0, 4).map((t) => t.artist).join(', ')
                    : 'Your favorite tracks on Echo'}
                </p>
              </div>

              {/* Hover Play Button */}
              <div className="absolute bottom-4 right-4 z-20 opacity-0 group-hover:opacity-100 transition-all duration-300 transform translate-y-2 group-hover:translate-y-0">
                <button className="w-12 h-12 rounded-full bg-[#1db954] text-black flex items-center justify-center shadow-[0_0_15px_rgba(29,185,84,0.4)] hover:scale-105">
                  <span className="material-symbols-outlined text-2xl" data-weight="fill">
                    play_arrow
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Empty Playlists State */}
          {(activeTab === 'playlists' || activeTab === 'albums') && filteredPlaylists.length === 0 && (
            <div className="col-span-full py-12 text-center space-y-3 bg-[#201f1f]/40 rounded-2xl border border-white/5 p-6">
              <span className="material-symbols-outlined text-4xl text-[#bccbb9]">playlist_remove</span>
              <p className="font-bold text-lg text-white">
                {libraryQuery ? `No playlists matching "${libraryQuery}"` : 'No Spotify playlists found'}
              </p>
              <p className="text-sm text-[#bccbb9]">
                Playlists created on Spotify or via Echo will appear here automatically.
              </p>
            </div>
          )}

          {/* Real Spotify Playlist Cards */}
          {(activeTab === 'playlists' || activeTab === 'albums') &&
            filteredPlaylists.map((pl) => {
              // Console log playlist object during rendering to verify received fields
              console.log('[LibraryView] Playlist card render:', pl.name, pl);

              // Extract track count directly from Spotify's tracks.total field or tracksCount
              let trackCount: number | undefined;

              if (pl.tracks && typeof pl.tracks === 'object' && !Array.isArray(pl.tracks) && typeof (pl.tracks as { total?: number }).total === 'number') {
                trackCount = (pl.tracks as { total: number }).total;
              } else if (typeof pl.tracksCount === 'number') {
                trackCount = pl.tracksCount;
              } else if ((pl as any).total_tracks !== undefined) {
                trackCount = Number((pl as any).total_tracks);
              } else if ((pl as any).tracks_count !== undefined) {
                trackCount = Number((pl as any).tracks_count);
              }

              const displayCount = trackCount !== undefined ? trackCount : (Array.isArray(pl.tracks) ? pl.tracks.length : 0);

              return (
                <div
                  key={pl.id}
                  onClick={() => onSelectPlaylist(pl.id)}
                  className="group relative rounded-xl bg-[#201f1f] hover:bg-[#2a2a2a] transition-all duration-300 cursor-pointer p-3 flex flex-col justify-between shadow-lg border border-transparent hover:border-[#353534]"
                >
                  <div className="space-y-2">
                    <div className="relative w-full aspect-square rounded-lg overflow-hidden bg-[#1c1b1b]">
                      <img
                        src={pl.coverUrl}
                        alt={pl.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />

                      {/* Hover Play Button */}
                      <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-all duration-300 transform translate-y-2 group-hover:translate-y-0 z-10">
                        <button className="w-10 h-10 rounded-full bg-[#1db954] text-black flex items-center justify-center shadow-lg hover:scale-105">
                          <span className="material-symbols-outlined text-xl" data-weight="fill">
                            play_arrow
                          </span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <h3 className="font-bold text-sm text-[#e5e2e1] truncate">{pl.name}</h3>
                      <p className="text-xs text-[#bccbb9] truncate mt-0.5">
                        {pl.curator} • {displayCount} {displayCount === 1 ? 'song' : 'songs'}
                      </p>
                    </div>
                  </div>

                  {/* Open in Spotify Action Button */}
                  {pl.spotifyUrl && (
                    <div className="pt-2 mt-2 border-t border-[#353534]/50 flex items-center justify-between text-xs">
                      <a
                        href={pl.spotifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[#bccbb9] hover:text-[#53e076] transition-colors font-medium text-[11px]"
                      >
                        <span className="material-symbols-outlined text-sm">open_in_new</span>
                        <span>Open in Spotify</span>
                      </a>
                    </div>
                  )}
                </div>
              );
            })}

          {/* Artists Tab Cards */}
          {(activeTab === 'artists' || activeTab === 'playlists') &&
            filteredArtists.map((artist) => (
              <div
                key={artist.id}
                className="group relative rounded-xl bg-[#201f1f] hover:bg-[#2a2a2a] transition-all duration-300 cursor-pointer p-3 flex flex-col gap-2 text-center items-center shadow-lg"
              >
                <div className="relative w-3/4 aspect-square rounded-full overflow-hidden bg-[#1c1b1b] my-1">
                  <img
                    src={artist.imageUrl}
                    alt={artist.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="w-full">
                  <h3 className="font-bold text-sm text-[#e5e2e1] truncate">{artist.name}</h3>
                  <p className="text-xs text-[#bccbb9] truncate mt-0.5">{artist.type}</p>
                </div>
              </div>
            ))}

          {/* Podcasts Tab */}
          {activeTab === 'podcasts' && (
            <div className="col-span-full py-12 text-center space-y-2">
              <span className="material-symbols-outlined text-4xl text-[#bccbb9]">podcasts</span>
              <p className="font-bold text-lg text-white">Podcasts & Shows</p>
              <p className="text-sm text-[#bccbb9]">Follow your favorite creators on Spotify to view episodes here.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
