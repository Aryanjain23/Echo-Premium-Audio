import React, { useState, useEffect, useRef } from 'react';
import { Category, Track, Playlist, Artist, SpotifyUser } from '../../types';
import { spotifyService, SpotifySearchResults } from '../../services/spotifyService';
import { PlaylistPreviewView } from './PlaylistPreviewView';
import { GenerationProgressView } from '../common/GenerationProgressView';
import { ErrorStateCard } from '../common/ErrorStateCard';

interface SearchViewProps {
  categories: Category[];
  tracks: Track[];
  playlists: Playlist[];
  artists: Artist[];
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onPlayTrack: (track: Track) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onAddPlaylist?: (playlist: Playlist) => void;
  spotifyUser: SpotifyUser | null;
  spotifyAccessToken: string | null;
  onConnectSpotify: () => void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  categories,
  tracks,
  playlists,
  artists,
  searchQuery,
  setSearchQuery,
  onPlayTrack,
  onSelectPlaylist,
  onAddPlaylist,
  spotifyUser,
  spotifyAccessToken,
  onConnectSpotify,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedLength, setSelectedLength] = useState<number>(12);
  const [spotifyResults, setSpotifyResults] = useState<SpotifySearchResults | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isCreatingPlaylist, setIsCreatingPlaylist] = useState<boolean>(false);
  const [createdPlaylistResult, setCreatedPlaylistResult] = useState<Playlist | null>(null);
  const [playlistCreationError, setPlaylistCreationError] = useState<string | null>(null);

  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const cached = localStorage.getItem('echo_recent_searches');
      return cached ? JSON.parse(cached) : ['songs that feel like driving alone at night', 'a playlist for a late-night coding session', 'rainy day coffee shop vibes', 'focus music without lyrics'];
    } catch {
      return ['songs that feel like driving alone at night', 'a playlist for a late-night coding session', 'rainy day coffee shop vibes', 'focus music without lyrics'];
    }
  });

  const saveRecentSearch = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setRecentSearches((prev) => {
      const filtered = prev.filter((item) => item.toLowerCase() !== trimmed.toLowerCase());
      const updated = [trimmed, ...filtered].slice(0, 8);
      try {
        localStorage.setItem('echo_recent_searches', JSON.stringify(updated));
      } catch (e) {
        // Ignore
      }
      return updated;
    });
  };

  const removeRecentSearch = (queryToRemove: string) => {
    setRecentSearches((prev) => {
      const updated = prev.filter((item) => item.toLowerCase() !== queryToRemove.toLowerCase());
      try {
        localStorage.setItem('echo_recent_searches', JSON.stringify(updated));
      } catch (e) {
        // Ignore
      }
      return updated;
    });
  };

  const clearRecentSearches = () => {
    setRecentSearches([]);
    localStorage.removeItem('echo_recent_searches');
  };

  const handleCreateSpotifyPlaylist = async () => {
    if (!searchQuery.trim()) return;

    if (!spotifyAccessToken) {
      onConnectSpotify();
      return;
    }

    setIsCreatingPlaylist(true);
    setPlaylistCreationError(null);

    const extractedTerms = spotifyResults?.searchQueries || [];
    const generatedPlaylistTitle = spotifyResults?.mood
      ? `${spotifyResults.mood} Vibes`
      : searchQuery.trim()
      ? `${searchQuery.trim().charAt(0).toUpperCase() + searchQuery.trim().slice(1)} Collection`
      : 'Echo AI Curator Playlist';

    try {
      const res = await spotifyService.createSpotifyPlaylist(
        searchQuery,
        spotifyAccessToken,
        generatedPlaylistTitle,
        extractedTerms
      );

      if (res.success && res.playlist) {
        setCreatedPlaylistResult(res.playlist);
        if (onAddPlaylist) {
          onAddPlaylist(res.playlist);
        }
      } else {
        setPlaylistCreationError(res.message || 'Failed to create playlist on Spotify.');
      }
    } catch (err: any) {
      setPlaylistCreationError(err.message || 'An error occurred while creating the playlist.');
    } finally {
      setIsCreatingPlaylist(false);
    }
  };

  const activeRequestSeq = useRef<number>(0);
  const activeQueryRef = useRef<string>('');
  const pendingResultsRef = useRef<SpotifySearchResults | null>(null);
  const [isComplete, setIsComplete] = useState<boolean>(false);

  // Direct manual search trigger function with request deduplication
  const triggerSearch = async (query: string, lengthOverride?: number) => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSpotifyResults(null);
      setIsSearching(false);
      setIsComplete(false);
      activeQueryRef.current = '';
      return;
    }

    const lengthToUse = lengthOverride ?? selectedLength;

    activeRequestSeq.current += 1;
    const currentSeq = activeRequestSeq.current;
    activeQueryRef.current = `${trimmed}__${lengthToUse}`;

    setCreatedPlaylistResult(null);
    setPlaylistCreationError(null);
    saveRecentSearch(trimmed);
    setIsSearching(true);
    setIsComplete(false);
    setSpotifyResults(null);
    pendingResultsRef.current = null;

    // Client safety timeout net at 14.5 seconds
    const requestTimeoutTimer = setTimeout(() => {
      if (currentSeq === activeRequestSeq.current) {
        pendingResultsRef.current = {
          tracks: [],
          playlists: [],
          artists: [],
          albums: [],
          error: 'SEARCH_TIMEOUT',
        };
        setIsComplete(true);
      }
    }, 14500);

    try {
      const results = await spotifyService.aiSearch(trimmed, spotifyAccessToken || undefined, lengthToUse);
      clearTimeout(requestTimeoutTimer);

      // Ensure we only update state if this is still the latest active request
      if (currentSeq === activeRequestSeq.current) {
        pendingResultsRef.current = results;
        setIsComplete(true);
      }
    } catch (err: any) {
      clearTimeout(requestTimeoutTimer);
      if (currentSeq === activeRequestSeq.current) {
        pendingResultsRef.current = {
          tracks: [],
          playlists: [],
          artists: [],
          albums: [],
          error: err.message || 'SEARCH_TIMEOUT',
        };
        setIsComplete(true);
      }
    }
  };

  const handleProgressComplete = () => {
    if (pendingResultsRef.current) {
      setSpotifyResults(pendingResultsRef.current);
      pendingResultsRef.current = null;
    }
    setIsSearching(false);
    setIsComplete(false);
  };

  const handleCancelGeneration = () => {
    activeRequestSeq.current += 1;
    setIsSearching(false);
    setIsComplete(false);
    setSpotifyResults(null);
    pendingResultsRef.current = null;
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      triggerSearch(searchQuery, selectedLength);
    }
  };

  const hasSpotifyResults = spotifyResults && (
    spotifyResults.tracks.length > 0 ||
    spotifyResults.playlists.length > 0 ||
    spotifyResults.artists.length > 0 ||
    spotifyResults.albums.length > 0
  );

  // Local fallback filtering when Spotify API credentials are not set
  const queryLower = searchQuery.toLowerCase().trim();
  const filteredLocalTracks = tracks.filter(
    (t) => t.title.toLowerCase().includes(queryLower) || t.artist.toLowerCase().includes(queryLower) || t.album?.toLowerCase().includes(queryLower)
  );
  const filteredLocalPlaylists = playlists.filter(
    (p) => p.name.toLowerCase().includes(queryLower) || p.description.toLowerCase().includes(queryLower)
  );
  const filteredLocalArtists = artists.filter((a) => a.name.toLowerCase().includes(queryLower));

  return (
    <div className="px-4 md:px-8 py-6 pb-32 space-y-8 max-w-7xl mx-auto">
      {/* Header & AI Badge */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#e5e2e1] flex items-center gap-2">
            <span className="material-symbols-outlined text-[#53e076]">auto_awesome</span>
            {searchQuery.trim() ? `AI Search: "${searchQuery}"` : 'AI Natural Language Search'}
          </h1>
          <p className="text-xs text-[#bccbb9] mt-1">
            Type feelings, moods, activities, or artist vibes — powered by Gemini & Spotify Web API
          </p>
        </div>

        {/* Live Indicator */}
        <div className="flex items-center gap-2 bg-[#53e076]/10 border border-[#53e076]/30 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#53e076]">
          <span className="w-2 h-2 rounded-full bg-[#53e076] animate-pulse"></span>
          Gemini 3.6 Flash + Spotify API
        </div>
      </div>

      {/* Playlist Length Selector & Prompt Input */}
      <div className="bg-[#181818] border border-[#353534] p-5 rounded-2xl space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#bccbb9] uppercase tracking-wider">
            <span className="material-symbols-outlined text-base text-[#53e076]">queue_music</span>
            <span>Playlist Length</span>
          </div>
          <div className="bg-[#131313] p-1 rounded-full border border-[#353534] flex items-center justify-between sm:justify-start gap-1 overflow-x-auto no-scrollbar">
            {[8, 12, 20, 30, 50].map((lengthOpt) => (
              <button
                key={lengthOpt}
                type="button"
                onClick={() => {
                  setSelectedLength(lengthOpt);
                  if (spotifyResults?.tracks && spotifyResults.tracks.length > 0 && searchQuery.trim()) {
                    triggerSearch(searchQuery, lengthOpt);
                  }
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all duration-200 whitespace-nowrap cursor-pointer ${
                  selectedLength === lengthOpt
                    ? 'bg-[#1db954] text-black shadow-[0_0_12px_rgba(29,185,84,0.4)] scale-[1.02]'
                    : 'text-[#bccbb9] hover:text-white hover:bg-white/5 font-semibold'
                }`}
              >
                {lengthOpt} songs
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="relative flex items-center">
          <span className="material-symbols-outlined absolute left-4 text-[#53e076] text-xl pointer-events-none z-10">
            auto_awesome
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Describe a vibe, mood, genre, or activity (e.g., 'driving alone at night')..."
            className="w-full bg-[#131313] border border-[#353534] rounded-full py-3.5 pl-11 pr-32 sm:pr-36 text-sm text-[#e5e2e1] placeholder-[#bccbb9]/60 focus:outline-none focus:border-[#53e076] focus:ring-1 focus:ring-[#53e076] transition-all shadow-inner relative z-0"
          />
          <button
            type="submit"
            disabled={isSearching || !searchQuery.trim()}
            className="absolute right-2 z-10 bg-[#1db954] hover:bg-[#1ed760] text-black font-extrabold text-xs px-5 py-2 rounded-full flex items-center gap-1.5 transition-all shadow-[0_0_12px_rgba(29,185,84,0.4)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer hover:scale-105 active:scale-95"
          >
            <span className="material-symbols-outlined text-base">auto_awesome</span>
            <span>Generate</span>
          </button>
        </form>
      </div>

      {/* Suggested Natural Language Prompts */}
      <div className="space-y-2">
        <p className="text-xs font-mono text-[#bccbb9] uppercase tracking-wider flex items-center gap-1.5">
          <span className="material-symbols-outlined text-sm text-[#53e076]">lightbulb</span>
          Try natural language prompts
        </p>
        <div className="flex flex-wrap gap-2">
          {[
            'songs that feel like driving alone at night',
            'a playlist for a late-night coding session',
            'music for a basketball warm-up',
            'rainy day coffee shop vibes',
            'high-energy workout playlist',
            'indie songs that feel nostalgic',
            'sunset beach evening playlist',
            'focus music without lyrics',
          ].map((promptText) => (
            <button
              key={promptText}
              onClick={() => {
                setSearchQuery(promptText);
                triggerSearch(promptText, selectedLength);
              }}
              className={`text-xs px-3.5 py-2 rounded-full border transition-all cursor-pointer flex items-center gap-1.5 ${
                searchQuery.toLowerCase() === promptText.toLowerCase()
                  ? 'bg-[#53e076] text-black font-bold border-[#53e076]'
                  : 'bg-[#201f1f] hover:bg-[#2a2a2a] text-[#e5e2e1] border-[#353534] hover:border-[#53e076]/40'
              }`}
            >
              <span>"{promptText}"</span>
            </button>
          ))}
        </div>
      </div>

      {/* Selected Category Banner filter if active */}
      {selectedCategory && (
        <div className="flex items-center gap-3 bg-[#201f1f] p-3 rounded-xl border border-[#353534]">
          <span className="text-sm text-[#bccbb9]">Category:</span>
          <span className="font-bold text-[#53e076]">{selectedCategory}</span>
          <button
            onClick={() => {
              setSelectedCategory(null);
              setSearchQuery('');
            }}
            className="ml-auto text-xs bg-[#2a2a2a] hover:bg-[#353534] px-3 py-1 rounded-full text-white"
          >
            Clear
          </button>
        </div>
      )}

      {/* Live Search Results view */}
      {(searchQuery || isSearching || spotifyResults) ? (
        <div className="space-y-8 animate-in fade-in duration-200">
          {/* Spotify-style progress experience & skeleton UI while playlist is being generated */}
          {isSearching && (
            <GenerationProgressView
              prompt={searchQuery}
              isComplete={isComplete}
              onCompleteAnimationDone={handleProgressComplete}
              onCancel={handleCancelGeneration}
            />
          )}

          {/* Render Playlist Preview Screen when search results are loaded */}
          {!isSearching && spotifyResults?.tracks && spotifyResults.tracks.length > 0 && (
            <PlaylistPreviewView
              prompt={searchQuery}
              results={spotifyResults}
              spotifyAccessToken={spotifyAccessToken}
              spotifyUser={spotifyUser}
              onConnectSpotify={onConnectSpotify}
              onRegenerate={() => triggerSearch(searchQuery, selectedLength)}
              onReset={() => {
                setSpotifyResults(null);
                setSearchQuery('');
              }}
              onPlayTrack={onPlayTrack}
              onAddPlaylist={onAddPlaylist}
            />
          )}

          {/* Error Banner when credentials missing or session expired */}
          {!isSearching && (spotifyResults?.error === 'NO_CREDENTIALS' || spotifyResults?.error === 'REQUIRES_AUTH') && (
            <div className="py-6">
              <ErrorStateCard
                preset="AUTH_EXPIRED"
                onAction={onConnectSpotify}
              />
            </div>
          )}

          {/* Other Search Error Banner */}
          {!isSearching && spotifyResults?.error && spotifyResults.error !== 'NO_CREDENTIALS' && spotifyResults.error !== 'REQUIRES_AUTH' && (
            <div className="py-6">
              <ErrorStateCard
                preset={typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'SEARCH_TIMEOUT'}
                onAction={() => triggerSearch(searchQuery, selectedLength)}
              />
            </div>
          )}

          {!isSearching && spotifyResults && !spotifyResults.error && (
            <>
              {/* Songs Section */}
              {spotifyResults.tracks.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-[#e5e2e1] flex items-center gap-2">
                      <span className="material-symbols-outlined text-[#53e076]">music_note</span>
                      Songs
                    </h2>
                    <span className="text-xs text-[#bccbb9]">{spotifyResults.tracks.length} tracks found</span>
                  </div>

                  <div className="space-y-1">
                    {spotifyResults.tracks.map((track) => {
                      const hasPreview = Boolean(track.audioUrl);
                      return (
                        <div
                          key={track.id}
                          className="flex items-center justify-between p-2.5 rounded-lg hover:bg-[#2a2a2a] transition-colors group"
                        >
                          <div 
                            onClick={() => onPlayTrack(track)}
                            className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
                          >
                            <div className="relative w-12 h-12 shrink-0">
                              <img
                                src={track.coverUrl}
                                alt={track.title}
                                className="w-12 h-12 rounded object-cover"
                              />
                              {hasPreview ? (
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded">
                                  <span className="material-symbols-outlined text-[#53e076] text-2xl">play_circle</span>
                                </div>
                              ) : (
                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded">
                                  <span className="material-symbols-outlined text-amber-400 text-lg" title="No 30s preview available">block</span>
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 pr-2">
                              <div className="flex items-center gap-1.5">
                                <p className="font-semibold text-sm text-[#e5e2e1] group-hover:text-[#53e076] transition-colors truncate">
                                  {track.title}
                                </p>
                                {track.explicit && (
                                  <span className="bg-[#353534] text-[10px] text-[#bccbb9] px-1 rounded font-bold shrink-0">E</span>
                                )}
                              </div>
                              <p className="text-xs text-[#bccbb9] truncate">{track.artist} • {track.album}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {hasPreview ? (
                              <span className="text-[10px] font-mono bg-[#1db954]/20 text-[#53e076] px-2 py-0.5 rounded-full border border-[#1db954]/30 hidden sm:inline">
                                30s Preview
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded-full border border-amber-500/20 hidden sm:inline">
                                No Preview
                              </span>
                            )}

                            {/* Open directly in Spotify button */}
                            {track.spotifyUrl && (
                              <a
                                href={track.spotifyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-xs text-[#bccbb9] hover:text-[#53e076] flex items-center gap-1 bg-[#131313] hover:bg-[#201f1f] px-2.5 py-1 rounded-full border border-[#353534] transition-all"
                                title="Open in Spotify App/Web"
                              >
                                <span className="hidden sm:inline">Open in</span> Spotify
                                <span className="material-symbols-outlined text-xs">open_in_new</span>
                              </a>
                            )}
                            <span className="text-xs font-mono text-[#bccbb9] w-12 text-right">{track.duration}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Playlists Section */}
              {spotifyResults.playlists.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-xl font-bold text-[#e5e2e1] flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#53e076]">queue_music</span>
                    Playlists
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {spotifyResults.playlists.map((pl) => (
                      <div
                        key={pl.id}
                        onClick={() => onSelectPlaylist(pl.id)}
                        className="bg-[#201f1f] hover:bg-[#2a2a2a] p-3 rounded-xl cursor-pointer transition-colors group relative"
                      >
                        <img src={pl.coverUrl} alt={pl.name} className="w-full aspect-square object-cover rounded-lg mb-2" />
                        <p className="font-bold text-sm text-white truncate group-hover:text-[#53e076] transition-colors">{pl.name}</p>
                        <p className="text-xs text-[#bccbb9] truncate">{pl.curator}</p>
                        {pl.spotifyUrl && (
                          <a
                            href={pl.spotifyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="mt-2 inline-flex items-center gap-1 text-[11px] text-[#53e076] hover:underline"
                          >
                            Open on Spotify <span className="material-symbols-outlined text-[10px]">open_in_new</span>
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Artists Section */}
              {spotifyResults.artists.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-xl font-bold text-[#e5e2e1] flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#53e076]">artist</span>
                    Artists
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {spotifyResults.artists.map((artist) => (
                      <div
                        key={artist.id}
                        onClick={() => {
                          setSearchQuery(artist.name);
                          triggerSearch(artist.name);
                        }}
                        className="bg-[#201f1f] hover:bg-[#2a2a2a] p-4 rounded-xl cursor-pointer text-center group transition-colors"
                      >
                        <img src={artist.imageUrl} alt={artist.name} className="w-24 h-24 rounded-full object-cover mx-auto mb-2 shadow-lg group-hover:scale-105 transition-transform" />
                        <p className="font-bold text-sm text-white truncate group-hover:text-[#53e076] transition-colors">{artist.name}</p>
                        <p className="text-xs text-[#bccbb9]">Artist</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Albums Section */}
              {spotifyResults.albums.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-xl font-bold text-[#e5e2e1] flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#53e076]">album</span>
                    Albums
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {spotifyResults.albums.map((album) => (
                      <div
                        key={album.id}
                        onClick={() => {
                          const query = `${album.artist} ${album.name}`;
                          setSearchQuery(query);
                          triggerSearch(query);
                        }}
                        className="bg-[#201f1f] hover:bg-[#2a2a2a] p-3 rounded-xl cursor-pointer transition-colors group"
                      >
                        <img src={album.coverUrl} alt={album.name} className="w-full aspect-square object-cover rounded-lg mb-2" />
                        <p className="font-bold text-sm text-white truncate group-hover:text-[#53e076] transition-colors">{album.name}</p>
                        <p className="text-xs text-[#bccbb9] truncate">{album.artist}</p>
                        {album.spotifyUrl && (
                          <a
                            href={album.spotifyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#53e076] hover:underline"
                          >
                            Spotify <span className="material-symbols-outlined text-[10px]">open_in_new</span>
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {!hasSpotifyResults && (
                <div className="py-8">
                  <ErrorStateCard
                    preset="NO_MATCHING_SONGS"
                    onAction={() => setSearchQuery('')}
                  />
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {/* Recent Searches Section */}
          {recentSearches.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-[#e5e2e1] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#53e076]">history</span>
                  Recent Searches
                </h2>
                <button
                  onClick={clearRecentSearches}
                  className="text-xs text-[#bccbb9] hover:text-white transition-colors"
                >
                  Clear history
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {recentSearches.map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-2 bg-[#201f1f] hover:bg-[#2a2a2a] text-[#e5e2e1] hover:text-white px-3.5 py-2 rounded-full border border-[#353534] transition-all cursor-pointer group"
                    onClick={() => {
                      setSearchQuery(item);
                      triggerSearch(item);
                    }}
                  >
                    <span className="material-symbols-outlined text-sm text-[#bccbb9] group-hover:text-[#53e076]">
                      search
                    </span>
                    <span className="text-xs font-medium">{item}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeRecentSearch(item);
                      }}
                      className="text-[#bccbb9] hover:text-rose-400 p-0.5 rounded-full ml-1"
                      title="Remove from history"
                    >
                      <span className="material-symbols-outlined text-xs">close</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Browse All Categories Grid */}
          <section className="space-y-4">
            <h2 className="text-2xl font-bold text-[#e5e2e1]">Browse All Categories</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  onClick={() => {
                    setSelectedCategory(cat.name);
                    setSearchQuery(cat.name);
                  }}
                  className={`group relative aspect-square rounded-xl overflow-hidden cursor-pointer transition-transform duration-300 hover:scale-105 shadow-lg ${cat.bgClass}`}
                  style={{ backgroundColor: cat.bgColor }}
                >
                  <h3 className="absolute top-3 left-3 text-xl font-bold text-white drop-shadow-md z-10">
                    {cat.name}
                  </h3>
                  <img
                    src={cat.imageUrl}
                    alt={cat.altText}
                    className="absolute -right-4 -bottom-2 w-28 h-28 object-cover rotate-[25deg] rounded-lg shadow-2xl group-hover:rotate-[18deg] transition-transform duration-300 border border-white/10"
                  />
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
