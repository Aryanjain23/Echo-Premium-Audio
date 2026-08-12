import React, { useState, useEffect } from 'react';
import { ActiveView, PlayerState, Track, Playlist, SpotifyUser } from './types';
import {
  INITIAL_TRACKS,
  INITIAL_PLAYLISTS,
  INITIAL_CATEGORIES,
  INITIAL_ARTISTS,
} from './data/initialData';
import { audioEngine } from './services/audioEngine';
import { spotifyService, SpotifyConfig } from './services/spotifyService';

import { SideNavBar } from './components/SideNavBar';
import { TopAppBar } from './components/TopAppBar';
import { BottomPlayer } from './components/BottomPlayer';
import { MobileNavBar } from './components/MobileNavBar';

import { HomeView } from './components/views/HomeView';
import { SearchView } from './components/views/SearchView';
import { LibraryView } from './components/views/LibraryView';
import { PlaylistView } from './components/views/PlaylistView';
import { SuccessToast } from './components/common/SuccessToast';
import { LikedSongsView } from './components/views/LikedSongsView';

import { NowPlayingModal } from './components/modals/NowPlayingModal';
import { CreatePlaylistModal } from './components/modals/CreatePlaylistModal';
import { NotificationsModal } from './components/modals/NotificationsModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { QueueModal } from './components/modals/QueueModal';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [tracks, setTracks] = useState<Track[]>(INITIAL_TRACKS);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoadingLibrary, setIsLoadingLibrary] = useState<boolean>(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  // Spotify state
  const [spotifyConfig, setSpotifyConfig] = useState<SpotifyConfig | null>(null);
  const [spotifyAccessToken, setSpotifyAccessToken] = useState<string | null>(() => localStorage.getItem('spotify_token'));
  const [spotifyUser, setSpotifyUser] = useState<SpotifyUser | null>(() => {
    const cached = localStorage.getItem('spotify_user');
    return cached ? JSON.parse(cached) : null;
  });

  // Modals state
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState<boolean>(false);
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState<boolean>(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isQueueOpen, setIsQueueOpen] = useState<boolean>(false);
  const [homeRefreshTrigger, setHomeRefreshTrigger] = useState<number>(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const triggerHomeRefresh = () => {
    spotifyService.clearHomeCache();
    setHomeRefreshTrigger((prev) => prev + 1);
  };

  // Player state
  const [playerState, setPlayerState] = useState<PlayerState>({
    currentTrack: INITIAL_TRACKS[1], // "Midnight Walk" default
    isPlaying: false,
    currentTime: 84, // 1:24
    duration: 222, // 3:42
    volume: 0.8,
    isMuted: false,
    isShuffle: false,
    isRepeat: false,
    activeDevice: 'Living Room Speaker',
    queue: INITIAL_TRACKS,
    queueIndex: 1,
  });

  // Fetch real Spotify library
  const loadUserLibrary = async (tokenOverride?: string) => {
    const token = tokenOverride || spotifyAccessToken || localStorage.getItem('spotify_token');
    if (!token) {
      setPlaylists([]);
      setLibraryError(null);
      return;
    }

    setIsLoadingLibrary(true);
    setLibraryError(null);
    const res = await spotifyService.getUserPlaylists(token);
    setIsLoadingLibrary(false);

    if (res.requiresAuth) {
      setLibraryError('REQUIRES_AUTH');
      setPlaylists([]);
    } else if (res.playlists) {
      setPlaylists((prevPlaylists) => {
        const fetchedMap = new Map(res.playlists.map((p) => [p.id, p]));
        
        const getPlCount = (pl: Playlist) => {
          if (pl.tracks && typeof pl.tracks === 'object' && !Array.isArray(pl.tracks)) {
            const obj = pl.tracks as { total?: number };
            if (typeof obj.total === 'number') return obj.total;
          }
          if (typeof pl.tracksCount === 'number') return pl.tracksCount;
          if (Array.isArray(pl.tracks)) return pl.tracks.length;
          return 0;
        };

        const merged = res.playlists.map((newPl) => {
          const existing = prevPlaylists.find((p) => p.id === newPl.id);
          if (!existing) return newPl;

          const existingCount = getPlCount(existing);
          const newCount = getPlCount(newPl);
          const bestCount = Math.max(existingCount, newCount);

          return {
            ...newPl,
            tracks: Array.isArray(existing.tracks) && existing.tracks.length > 0 ? existing.tracks : newPl.tracks,
            tracksCount: bestCount,
          };
        });

        // Retain recently created local/AI playlists not yet propagated to Spotify response
        const localOnly = prevPlaylists.filter((p) => !fetchedMap.has(p.id));
        triggerHomeRefresh();
        return [...merged, ...localOnly];
      });
    } else {
      setLibraryError(res.error || 'Failed to fetch playlists from Spotify');
    }
  };

  // Attach Web Audio engine listeners & Spotify config
  useEffect(() => {
    spotifyService.getConfig().then(setSpotifyConfig);

    audioEngine.setTimeUpdateListener((currentTime, duration) => {
      setPlayerState((prev) => ({
        ...prev,
        currentTime,
        duration,
      }));
    });

    audioEngine.setEndedListener(() => {
      handleNextTrack();
    });

    // Listen for OAuth popup message
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }

      if (event.data?.type === 'SPOTIFY_AUTH_SUCCESS') {
        const { accessToken, refreshToken, user } = event.data.data;
        if (accessToken) {
          setSpotifyAccessToken(accessToken);
          localStorage.setItem('spotify_token', accessToken);
        }
        if (refreshToken) {
          localStorage.setItem('spotify_refresh_token', refreshToken);
        }
        if (user) {
          setSpotifyUser(user);
          localStorage.setItem('spotify_user', JSON.stringify(user));
        }

        if (accessToken) {
          fetch('/api/spotify/run-debug-search', {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'X-Refresh-Token': refreshToken || localStorage.getItem('spotify_refresh_token') || '',
            },
          }).then(r => r.json()).then(res => console.log('[OAuth Debug Search Result]', res)).catch(() => {});
          
          loadUserLibrary(accessToken);
        }
      }
    };

    // Load user playlists on mount if token exists
    const savedToken = localStorage.getItem('spotify_token');
    const savedRefreshToken = localStorage.getItem('spotify_refresh_token');
    if (savedToken) {
      fetch('/api/spotify/run-debug-search', {
        headers: {
          'Authorization': `Bearer ${savedToken}`,
          'X-Refresh-Token': savedRefreshToken || '',
        },
      }).then(r => r.json()).then(res => console.log('[Mount Debug Search Result]', res)).catch(() => {});

      loadUserLibrary(savedToken);
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const handleConnectSpotify = async () => {
    try {
      const authUrl = await spotifyService.getAuthUrl();
      const popup = window.open(authUrl, 'spotify_oauth_popup', 'width=600,height=700');
      if (!popup) {
        window.location.href = authUrl || '/api/auth/spotify/login';
      }
    } catch (err: any) {
      window.location.href = '/api/auth/spotify/login';
    }
  };

  const handleDisconnectSpotify = () => {
    setSpotifyAccessToken(null);
    setSpotifyUser(null);
    localStorage.removeItem('spotify_token');
    localStorage.removeItem('spotify_user');
  };

  const handlePlayTrack = (track: Track) => {
    const isSpotifyTrack = Boolean(track.spotifyUrl);
    const hasPreview = Boolean(track.audioUrl);

    // Make sure track is added/positioned in queue
    setPlayerState((prev) => {
      let updatedQueue = [...prev.queue];
      let newIdx = updatedQueue.findIndex((t) => t.id === track.id);
      if (newIdx === -1) {
        updatedQueue = [...prev.queue, track];
        newIdx = updatedQueue.length - 1;
      }
      return {
        ...prev,
        currentTrack: track,
        isPlaying: hasPreview || !isSpotifyTrack,
        currentTime: 0,
        duration: track.durationSeconds || (hasPreview ? 30 : 180),
        queue: updatedQueue,
        queueIndex: newIdx,
      };
    });

    if (isSpotifyTrack && !hasPreview) {
      audioEngine.pause();
      if (track.spotifyUrl) {
        window.open(track.spotifyUrl, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    audioEngine.playTrack(
      track.synthGenre || '',
      0,
      track.durationSeconds || (hasPreview ? 30 : 180),
      track.audioUrl,
      isSpotifyTrack
    );
  };

  const handlePlayPause = () => {
    if (!playerState.currentTrack) return;

    const isSpotifyTrack = Boolean(playerState.currentTrack.spotifyUrl);
    const hasPreview = Boolean(playerState.currentTrack.audioUrl);

    if (isSpotifyTrack && !hasPreview) {
      if (playerState.currentTrack.spotifyUrl) {
        window.open(playerState.currentTrack.spotifyUrl, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    if (playerState.isPlaying) {
      audioEngine.pause();
      setPlayerState((prev) => ({ ...prev, isPlaying: false }));
    } else {
      audioEngine.resume();
      setPlayerState((prev) => ({ ...prev, isPlaying: true }));
    }
  };

  const handlePlayQueueIndex = (index: number) => {
    if (index >= 0 && index < playerState.queue.length) {
      const selectedTrack = playerState.queue[index];
      handlePlayTrack(selectedTrack);
    }
  };

  const handleRemoveFromQueue = (index: number) => {
    setPlayerState((prev) => {
      const newQueue = prev.queue.filter((_, i) => i !== index);
      let newIndex = prev.queueIndex;
      if (index < prev.queueIndex) {
        newIndex = Math.max(0, prev.queueIndex - 1);
      } else if (index === prev.queueIndex) {
        newIndex = Math.min(newIndex, Math.max(0, newQueue.length - 1));
      }
      return {
        ...prev,
        queue: newQueue,
        queueIndex: newIndex,
      };
    });
  };

  const handleClearQueue = () => {
    setPlayerState((prev) => ({
      ...prev,
      queue: prev.currentTrack ? [prev.currentTrack] : [],
      queueIndex: 0,
    }));
  };

  const handleNextTrack = () => {
    const queue = playerState.queue.length > 0 ? playerState.queue : tracks;
    const nextIdx = (playerState.queueIndex + 1) % queue.length;
    const nextTrack = queue[nextIdx];

    handlePlayTrack(nextTrack);
  };

  const handlePreviousTrack = () => {
    const queue = playerState.queue.length > 0 ? playerState.queue : tracks;
    const prevIdx = (playerState.queueIndex - 1 + queue.length) % queue.length;
    const prevTrack = queue[prevIdx];

    handlePlayTrack(prevTrack);
  };

  const handleToggleLikeTrack = (trackId: string) => {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, liked: !t.liked } : t))
    );

    // Also update playlists tracks if they contain this track
    setPlaylists((prev) =>
      prev.map((pl) => ({
        ...pl,
        tracks: pl.tracks.map((t) => (t.id === trackId ? { ...t, liked: !t.liked } : t)),
      }))
    );

    if (playerState.currentTrack && playerState.currentTrack.id === trackId) {
      setPlayerState((prev) => ({
        ...prev,
        currentTrack: prev.currentTrack
          ? { ...prev.currentTrack, liked: !prev.currentTrack.liked }
          : null,
      }));
    }
  };

  const handleSeek = (seconds: number) => {
    audioEngine.seek(seconds);
    setPlayerState((prev) => ({ ...prev, currentTime: seconds }));
  };

  const handleVolumeChange = (vol: number) => {
    audioEngine.setVolume(vol);
    setPlayerState((prev) => ({ ...prev, volume: vol, isMuted: vol === 0 }));
  };

  const handleToggleMute = () => {
    if (playerState.isMuted) {
      audioEngine.setVolume(playerState.volume || 0.8);
      setPlayerState((prev) => ({ ...prev, isMuted: false }));
    } else {
      audioEngine.setVolume(0);
      setPlayerState((prev) => ({ ...prev, isMuted: true }));
    }
  };

  const handlePlayPlaylist = (playlist: Playlist) => {
    const tracksList = Array.isArray(playlist.tracks) ? playlist.tracks : [];
    if (tracksList.length === 0) return;
    const firstTrack = tracksList[0];
    setPlayerState((prev) => ({
      ...prev,
      queue: tracksList,
      queueIndex: 0,
      currentTrack: firstTrack,
      isPlaying: true,
      currentTime: 0,
      duration: firstTrack.durationSeconds,
    }));
    audioEngine.playTrack(firstTrack.synthGenre || 'lofi', 0, firstTrack.durationSeconds || 180, firstTrack.audioUrl);
  };

  const handleSelectPlaylist = async (playlistId: string) => {
    setSelectedPlaylistId(playlistId);
    setActiveView('playlist');

    // Fetch full track details for this playlist if missing or empty
    const existing = playlists.find((p) => p.id === playlistId);
    const isTracksArray = Array.isArray(existing?.tracks);
    if (!existing || !isTracksArray || (existing.tracks as Track[]).length === 0) {
      const token = spotifyAccessToken || localStorage.getItem('spotify_token') || undefined;
      const fullPl = await spotifyService.getPlaylist(playlistId, token);
      if (fullPl) {
        setPlaylists((prev) => {
          const exists = prev.some((p) => p.id === fullPl.id);
          const fullTracksList = Array.isArray(fullPl.tracks) ? fullPl.tracks : [];
          if (exists) {
            return prev.map((p) => (p.id === fullPl.id ? { ...p, tracks: fullPl.tracks, tracksCount: fullPl.tracksCount || fullTracksList.length, spotifyUrl: fullPl.spotifyUrl || p.spotifyUrl } : p));
          }
          return [fullPl, ...prev];
        });
      }
    }
  };

  const handleCreatePlaylist = async (name: string, description: string) => {
    const token = spotifyAccessToken || localStorage.getItem('spotify_token');
    if (token) {
      const result = await spotifyService.createSpotifyPlaylist(
        name,
        token,
        name,
        [],
        [],
        [],
        description
      );
      if (result.success && result.playlist) {
        setPlaylists((prev) => [result.playlist!, ...prev]);
        setSelectedPlaylistId(result.playlist!.id);
        setActiveView('playlist');
        loadUserLibrary(token);
        return;
      }
    }

    // Fallback
    const newPl: Playlist = {
      id: `pl-${Date.now()}`,
      name,
      description: description || 'Custom user playlist',
      coverUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
      curator: spotifyUser?.display_name || 'Spotify User',
      tracks: [],
      tracksCount: 0,
      accentColor: '#53e076',
    };

    setPlaylists((prev) => [newPl, ...prev]);
    setSelectedPlaylistId(newPl.id);
    setActiveView('playlist');
  };

  const emptyFallbackPlaylist: Playlist = {
    id: 'empty',
    name: 'No Playlist Selected',
    description: 'Select a playlist from your library to view its songs.',
    coverUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
    curator: 'Echo',
    tracks: [],
    tracksCount: 0,
  };

  const currentPlaylist = playlists.find((p) => p.id === selectedPlaylistId) || playlists[0] || emptyFallbackPlaylist;
  const likedTracks = tracks.filter((t) => t.liked);

  return (
    <div className="min-h-screen bg-[#131313] text-[#e5e2e1] font-sans relative selection:bg-[#1db954] selection:text-black">
      {/* Desktop Fixed Side Bar */}
      <SideNavBar
        activeView={activeView}
        setActiveView={setActiveView}
        openCreatePlaylist={() => setIsCreatePlaylistOpen(true)}
        selectedPlaylistId={selectedPlaylistId}
        selectPlaylist={(id) => {
          setSelectedPlaylistId(id);
          setActiveView('playlist');
        }}
      />

      {/* Main Canvas Area */}
      <div className="md:ml-[280px] min-h-screen flex flex-col relative">
        {/* Sticky Top Bar */}
        <TopAppBar
          activeView={activeView}
          setActiveView={setActiveView}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          openNotifications={() => setIsNotificationsOpen(true)}
          openSettings={() => setIsSettingsOpen(true)}
          spotifyUser={spotifyUser}
          onConnectSpotify={handleConnectSpotify}
          onDisconnectSpotify={handleDisconnectSpotify}
        />

        {/* View Switcher */}
        <main className="flex-1">
          {activeView === 'home' && (
            <HomeView
              recentTracks={tracks}
              playlists={playlists}
              currentTrackId={playerState.currentTrack?.id}
              isPlaying={playerState.isPlaying}
              onPlayTrack={handlePlayTrack}
              onSelectPlaylist={handleSelectPlaylist}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              onNavigateToSearch={() => setActiveView('search')}
              spotifyAccessToken={spotifyAccessToken}
              spotifyUser={spotifyUser}
              onConnectSpotify={handleConnectSpotify}
              refreshTrigger={homeRefreshTrigger}
            />
          )}

          {activeView === 'search' && (
            <SearchView
              categories={INITIAL_CATEGORIES}
              tracks={tracks}
              playlists={playlists}
              artists={INITIAL_ARTISTS}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              onPlayTrack={handlePlayTrack}
              onSelectPlaylist={handleSelectPlaylist}
              onAddPlaylist={(newPl) => {
                setPlaylists((prev) => {
                  const exists = prev.some((p) => p.id === newPl.id);
                  return exists ? prev : [newPl, ...prev];
                });
                setToastMessage('Playlist saved to Spotify.');
                loadUserLibrary();
              }}
              spotifyUser={spotifyUser}
              spotifyAccessToken={spotifyAccessToken}
              onConnectSpotify={handleConnectSpotify}
            />
          )}

          {activeView === 'library' && (
            <LibraryView
              playlists={playlists}
              artists={INITIAL_ARTISTS}
              likedTracks={likedTracks}
              onSelectPlaylist={handleSelectPlaylist}
              onSelectLikedSongs={() => setActiveView('liked-songs')}
              spotifyAccessToken={spotifyAccessToken}
              isLoadingLibrary={isLoadingLibrary}
              libraryError={libraryError}
              onConnectSpotify={handleConnectSpotify}
              onRefreshLibrary={() => loadUserLibrary()}
            />
          )}

          {activeView === 'playlist' && (
            <PlaylistView
              playlist={currentPlaylist}
              currentTrackId={playerState.currentTrack?.id}
              isPlaying={playerState.isPlaying}
              onPlayTrack={handlePlayTrack}
              onPlayPlaylist={handlePlayPlaylist}
              onToggleLikeTrack={handleToggleLikeTrack}
            />
          )}

          {activeView === 'liked-songs' && (
            <LikedSongsView
              likedTracks={likedTracks}
              currentTrackId={playerState.currentTrack?.id}
              isPlaying={playerState.isPlaying}
              onPlayTrack={handlePlayTrack}
              onToggleLikeTrack={handleToggleLikeTrack}
            />
          )}
        </main>
      </div>

      {/* Persistent Bottom Player */}
      <BottomPlayer
        playerState={playerState}
        onPlayPause={handlePlayPause}
        onNext={handleNextTrack}
        onPrevious={handlePreviousTrack}
        onToggleShuffle={() =>
          setPlayerState((p) => ({ ...p, isShuffle: !p.isShuffle }))
        }
        onToggleRepeat={() =>
          setPlayerState((p) => ({ ...p, isRepeat: !p.isRepeat }))
        }
        onToggleLike={handleToggleLikeTrack}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
        onChangeDevice={(d) =>
          setPlayerState((p) => ({ ...p, activeDevice: d }))
        }
        onOpenNowPlaying={() => setIsNowPlayingOpen(true)}
        onOpenQueue={() => setIsQueueOpen(true)}
      />

      {/* Mobile Bottom Navigation Bar */}
      <MobileNavBar
        activeView={activeView}
        setActiveView={setActiveView}
        selectPlaylist={(id) => {
          setSelectedPlaylistId(id);
          setActiveView('playlist');
        }}
      />

      {/* Fullscreen Now Playing Overlay */}
      <NowPlayingModal
        isOpen={isNowPlayingOpen}
        onClose={() => setIsNowPlayingOpen(false)}
        playerState={playerState}
        onPlayPause={handlePlayPause}
        onNext={handleNextTrack}
        onPrevious={handlePreviousTrack}
        onToggleShuffle={() =>
          setPlayerState((p) => ({ ...p, isShuffle: !p.isShuffle }))
        }
        onToggleRepeat={() =>
          setPlayerState((p) => ({ ...p, isRepeat: !p.isRepeat }))
        }
        onToggleLike={handleToggleLikeTrack}
        onSeek={handleSeek}
        onChangeDevice={(d) =>
          setPlayerState((p) => ({ ...p, activeDevice: d }))
        }
      />

      {/* Modal Dialogs */}
      <CreatePlaylistModal
        isOpen={isCreatePlaylistOpen}
        onClose={() => setIsCreatePlaylistOpen(false)}
        onCreate={handleCreatePlaylist}
      />

      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        spotifyUser={spotifyUser}
        spotifyConfig={spotifyConfig}
        onConnectSpotify={handleConnectSpotify}
        onDisconnectSpotify={handleDisconnectSpotify}
      />

      <QueueModal
        isOpen={isQueueOpen}
        onClose={() => setIsQueueOpen(false)}
        playerState={playerState}
        onPlayQueueIndex={handlePlayQueueIndex}
        onRemoveFromQueue={handleRemoveFromQueue}
        onClearQueue={handleClearQueue}
      />

      <SuccessToast
        message={toastMessage || 'Playlist saved to Spotify.'}
        isVisible={Boolean(toastMessage)}
        onClose={() => setToastMessage(null)}
      />
    </div>
  );
}
