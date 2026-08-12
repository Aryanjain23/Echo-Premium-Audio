import React, { useState, useEffect } from 'react';
import { Track, Playlist, SpotifyUser } from '../../types';
import { spotifyService } from '../../services/spotifyService';

interface HomeViewProps {
  recentTracks?: Track[];
  playlists?: Playlist[];
  currentTrackId?: string;
  isPlaying: boolean;
  onPlayTrack: (track: Track) => void;
  onSelectPlaylist: (playlistId: string) => void;
  searchQuery?: string;
  setSearchQuery?: (query: string) => void;
  onNavigateToSearch?: () => void;
  spotifyAccessToken?: string | null;
  spotifyUser?: SpotifyUser | null;
  onConnectSpotify?: () => void;
  refreshTrigger?: number;
}

export const HomeView: React.FC<HomeViewProps> = ({
  recentTracks: initialRecentTracks,
  playlists: userPlaylists,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onSelectPlaylist,
  searchQuery = '',
  setSearchQuery,
  onNavigateToSearch,
  spotifyAccessToken,
  spotifyUser,
  onConnectSpotify,
  refreshTrigger,
}) => {
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [madeForYouPlaylists, setMadeForYouPlaylists] = useState<Playlist[]>([]);
  const [newReleases, setNewReleases] = useState<Track[]>([]);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    const forceRefresh = Boolean(refreshTrigger);

    spotifyService
      .getHomeData(spotifyAccessToken || undefined, forceRefresh)
      .then((data) => {
        if (!isMounted) return;
        setRecentTracks(data.recentlyPlayed || []);
        
        // Made For You: use personalized playlists from Spotify, falling back to user's own playlists
        const plList = data.madeForYou && data.madeForYou.length > 0
          ? data.madeForYou
          : (userPlaylists || []);
        setMadeForYouPlaylists(plList);

        setNewReleases(data.newReleases || []);
      })
      .catch((err) => {
        console.error('HomeView getHomeData error:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [spotifyAccessToken, userPlaylists, refreshTrigger]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <div className="px-4 md:px-8 pt-6 pb-32 space-y-10 max-w-7xl mx-auto relative z-10">
      {/* Hero Section */}
      <section>
        <h1 className="text-4xl md:text-5xl font-extrabold text-[#e5e2e1] tracking-tight">
          {getGreeting()}
        </h1>
        <p className="text-base md:text-lg text-[#bccbb9] mt-1">
          {spotifyUser?.display_name ? `Welcome back, ${spotifyUser.display_name}.` : 'Dive back into your rhythm.'}
        </p>
      </section>

      {/* Recently Played (Bento Grid) */}
      <section className="space-y-4">
        <h2 className="text-2xl font-bold text-[#e5e2e1] tracking-tight">
          Recently Played
        </h2>

        {isLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="bg-[#201f1f] rounded-lg flex items-center p-0 overflow-hidden animate-pulse">
                <div className="w-16 h-16 md:w-20 md:h-20 bg-[#2d2b2b] shrink-0" />
                <div className="px-3 md:px-4 space-y-2 flex-grow">
                  <div className="h-4 bg-[#2d2b2b] rounded w-3/4" />
                  <div className="h-3 bg-[#2d2b2b] rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : recentTracks.length === 0 ? (
          <div className="bg-[#201f1f] rounded-xl p-6 text-center border border-white/5 space-y-2">
            <p className="text-sm font-semibold text-[#e5e2e1]">No recently played tracks available</p>
            <p className="text-xs text-[#bccbb9]">
              {spotifyAccessToken
                ? 'Listen to tracks on Spotify or play music in Echo to build your history.'
                : 'Connect your Spotify account to sync your recently played tracks.'}
            </p>
            {!spotifyAccessToken && onConnectSpotify && (
              <button
                onClick={onConnectSpotify}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#1db954] text-black font-semibold rounded-full text-xs hover:scale-105 transition-all shadow-md mt-2"
              >
                <span className="material-symbols-outlined text-sm">login</span>
                Connect Spotify
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
            {recentTracks.slice(0, 6).map((track) => {
              const isCurrent = currentTrackId === track.id;
              return (
                <div
                  key={track.id}
                  onClick={() => onPlayTrack(track)}
                  className="bg-[#201f1f] hover:bg-[#2a2a2a] transition-all rounded-lg flex items-center group cursor-pointer overflow-hidden border border-transparent hover:border-[#353534] shadow-md relative"
                >
                  {/* Play hover button */}
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 bg-[#1db954] text-black rounded-full w-10 h-10 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-[0_0_15px_rgba(29,185,84,0.4)] z-10 hover:scale-105">
                    <span className="material-symbols-outlined text-black text-2xl" data-weight="fill">
                      {isCurrent && isPlaying ? 'pause' : 'play_arrow'}
                    </span>
                  </div>

                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    className="w-16 h-16 md:w-20 md:h-20 object-cover shrink-0"
                  />

                  <div className="px-3 md:px-4 truncate flex-grow">
                    <p className={`font-bold text-sm md:text-base truncate ${isCurrent ? 'text-[#53e076]' : 'text-[#e5e2e1]'}`}>
                      {track.title}
                    </p>
                    <p className="text-xs text-[#bccbb9] truncate mt-0.5">
                      {track.artist}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Made For You (Playlists Carousel) */}
      <section className="space-y-4">
        <div className="flex justify-between items-end">
          <h2 className="text-2xl font-bold text-[#e5e2e1] tracking-tight">
            Made For You
          </h2>
          <span className="text-xs font-mono text-[#bccbb9] uppercase tracking-wider">Curated Daily</span>
        </div>

        {isLoading ? (
          <div className="flex overflow-x-auto gap-4 no-scrollbar pb-2">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="w-[150px] md:w-[170px] flex-shrink-0 bg-[#201f1f] p-3 rounded-xl animate-pulse space-y-3">
                <div className="w-full aspect-square bg-[#2d2b2b] rounded-lg" />
                <div className="h-4 bg-[#2d2b2b] rounded w-3/4" />
                <div className="h-3 bg-[#2d2b2b] rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : madeForYouPlaylists.length === 0 ? (
          <div className="bg-[#201f1f] rounded-xl p-6 text-center border border-white/5 space-y-2">
            <p className="text-sm font-semibold text-[#e5e2e1]">No playlists available yet</p>
            <p className="text-xs text-[#bccbb9]">
              {spotifyAccessToken
                ? 'Create a playlist with Echo AI Curator or save playlists in Spotify to see them here.'
                : 'Connect your Spotify account to load your personalized playlists.'}
            </p>
          </div>
        ) : (
          <div className="flex overflow-x-auto gap-4 no-scrollbar pb-2">
            {madeForYouPlaylists.map((pl) => (
              <div
                key={pl.id}
                onClick={() => onSelectPlaylist(pl.id)}
                className="w-[150px] md:w-[170px] flex-shrink-0 bg-[#201f1f] hover:bg-[#2a2a2a] p-3 rounded-xl transition-all duration-300 cursor-pointer group shadow-lg border border-transparent hover:border-[#353534]"
              >
                <div className="relative w-full aspect-square rounded-lg overflow-hidden mb-3 bg-[#1c1b1b]">
                  <img
                    src={pl.coverUrl}
                    alt={pl.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-all duration-300 transform translate-y-2 group-hover:translate-y-0">
                    <button className="w-10 h-10 rounded-full bg-[#1db954] text-black flex items-center justify-center shadow-lg hover:scale-105">
                      <span className="material-symbols-outlined text-xl" data-weight="fill">
                        play_arrow
                      </span>
                    </button>
                  </div>
                </div>
                <h3 className="font-bold text-sm text-[#e5e2e1] truncate">{pl.name}</h3>
                <p className="text-xs text-[#bccbb9] line-clamp-2 mt-1 leading-relaxed">
                  {pl.description}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* New Releases Carousel */}
      <section className="space-y-4">
        <h2 className="text-2xl font-bold text-[#e5e2e1] tracking-tight">
          New Releases
        </h2>

        {isLoading ? (
          <div className="flex overflow-x-auto gap-4 no-scrollbar pb-2">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="w-[140px] md:w-[160px] flex-shrink-0 animate-pulse flex flex-col items-center space-y-3">
                <div className="w-full aspect-square rounded-full bg-[#201f1f]" />
                <div className="h-4 bg-[#2d2b2b] rounded w-3/4" />
                <div className="h-3 bg-[#2d2b2b] rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : newReleases.length === 0 ? (
          <div className="bg-[#201f1f] rounded-xl p-6 text-center border border-white/5 space-y-2">
            <p className="text-sm font-semibold text-[#e5e2e1]">No new releases available right now.</p>
          </div>
        ) : (
          <div className="flex overflow-x-auto gap-4 no-scrollbar pb-2">
            {newReleases.map((track) => (
              <div
                key={track.id}
                onClick={() => onPlayTrack(track)}
                className="w-[140px] md:w-[160px] flex-shrink-0 group cursor-pointer"
              >
                <div className="relative w-full aspect-square rounded-full overflow-hidden mb-3 bg-[#201f1f] shadow-lg border border-white/5">
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span className="material-symbols-outlined text-3xl text-[#53e076]" data-weight="fill">
                      play_circle
                    </span>
                  </div>
                </div>
                <h3 className="font-bold text-sm text-[#e5e2e1] text-center truncate">{track.title}</h3>
                <p className="text-xs text-[#bccbb9] text-center truncate mt-0.5">{track.artist}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
