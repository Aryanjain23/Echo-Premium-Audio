import { Track, Playlist, Artist, SpotifyUser } from '../types';

export interface SpotifyConfig {
  configured: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  redirectUri: string;
  appUrl: string;
}

export interface SpotifySearchResults {
  tracks: Track[];
  playlists: Playlist[];
  artists: Artist[];
  albums: {
    id: string;
    name: string;
    artist: string;
    coverUrl: string;
    releaseDate: string;
    totalTracks: number;
    spotifyUrl: string;
  }[];
  explanation?: string;
  mood?: string;
  title?: string;
  description?: string;
  playlistTitle?: string;
  playlistDescription?: string;
  searchQueries?: string[];
  requestedCount?: number;
  detectedArtists?: string[];
  tracksAddedPerArtist?: Record<string, number>;
  finalTrackCount?: number;
  error?: string;
}

export interface HomeData {
  recentlyPlayed: Track[];
  madeForYou: Playlist[];
  newReleases: Track[];
}

let homeDataCache: {
  data: HomeData;
  timestamp: number;
  token: string | null;
} | null = null;

export const spotifyService = {
  clearHomeCache() {
    homeDataCache = null;
  },

  async getHomeData(userToken?: string, forceRefresh?: boolean): Promise<HomeData> {
    const now = Date.now();
    const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minute cache

    if (!forceRefresh && homeDataCache && (now - homeDataCache.timestamp < CACHE_TTL_MS) && homeDataCache.token === (userToken || null)) {
      return homeDataCache.data;
    }

    const headers: Record<string, string> = {};
    if (userToken) {
      headers['Authorization'] = `Bearer ${userToken}`;
    }
    const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('spotify_refresh_token') : null;
    if (refreshToken) {
      headers['X-Refresh-Token'] = refreshToken;
    }

    try {
      const [recentRes, madeForYouRes, newReleasesRes] = await Promise.all([
        fetch('/api/spotify/recently-played', { headers }),
        fetch('/api/spotify/made-for-you', { headers }),
        fetch('/api/spotify/new-releases', { headers }),
      ]);

      const [recentData, madeForYouData, newReleasesData] = await Promise.all([
        recentRes.ok ? recentRes.json() : { tracks: [] },
        madeForYouRes.ok ? madeForYouRes.json() : { playlists: [] },
        newReleasesRes.ok ? newReleasesRes.json() : { tracks: [] },
      ]);

      const data: HomeData = {
        recentlyPlayed: recentData.tracks || [],
        madeForYou: madeForYouData.playlists || [],
        newReleases: newReleasesData.tracks || [],
      };

      homeDataCache = {
        data,
        timestamp: now,
        token: userToken || null,
      };

      return data;
    } catch (err) {
      console.error('Error fetching home data:', err);
      return {
        recentlyPlayed: [],
        madeForYou: [],
        newReleases: [],
      };
    }
  },
  async getConfig(): Promise<SpotifyConfig> {
    try {
      const res = await fetch('/api/spotify/config');
      if (!res.ok) throw new Error('Failed to load Spotify config');
      return await res.json();
    } catch (err) {
      console.error('Error fetching Spotify config:', err);
      return {
        configured: false,
        hasClientId: false,
        hasClientSecret: false,
        redirectUri: '',
        appUrl: window.location.origin,
      };
    }
  },

  async getAuthUrl(): Promise<string> {
    try {
      const res = await fetch('/api/auth/spotify/login', {
        headers: { 'Accept': 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.url) return data.url;
      }
    } catch {
      // Fallback
    }

    const fallbackRes = await fetch('/api/spotify/auth-url');
    if (!fallbackRes.ok) {
      const err = await fallbackRes.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to generate Spotify login URL');
    }
    const fallbackData = await fallbackRes.json();
    return fallbackData.url || '/api/auth/spotify/login';
  },

  async aiSearch(prompt: string, userToken?: string, targetLength?: number): Promise<SpotifySearchResults> {
    if (!prompt || !prompt.trim()) {
      return { tracks: [], playlists: [], artists: [], albums: [] };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 13500);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (userToken) {
        headers['Authorization'] = `Bearer ${userToken}`;
      }
      const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('spotify_refresh_token') : null;
      if (refreshToken) {
        headers['X-Refresh-Token'] = refreshToken;
      }

      const res = await fetch('/api/spotify/ai-search', {
        method: 'POST',
        headers,
        body: JSON.stringify({ prompt, targetLength }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (errData.error === 'NO_SPOTIFY_CREDENTIALS') {
          return {
            tracks: [],
            playlists: [],
            artists: [],
            albums: [],
            explanation: errData.explanation,
            mood: errData.mood,
            error: 'NO_CREDENTIALS',
          };
        }
        throw new Error(errData.error || 'AI music search failed');
      }

      return await res.json();
    } catch (err: any) {
      clearTimeout(timeoutId);
      console.error('AI Spotify search error:', err);
      if (err.name === 'AbortError') {
        return {
          tracks: [],
          playlists: [],
          artists: [],
          albums: [],
          error: 'SEARCH_TIMEOUT',
        };
      }
      // Fallback to traditional search if AI search fails
      return this.search(prompt, userToken);
    }
  },

  async search(query: string, userToken?: string): Promise<SpotifySearchResults> {
    if (!query || query.trim() === '') {
      return { tracks: [], playlists: [], artists: [], albums: [] };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      const headers: Record<string, string> = {};
      if (userToken) {
        headers['Authorization'] = `Bearer ${userToken}`;
      }
      const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('spotify_refresh_token') : null;
      if (refreshToken) {
        headers['X-Refresh-Token'] = refreshToken;
      }

      const res = await fetch(`/api/spotify/search?q=${encodeURIComponent(query)}`, { headers, signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (errData.error === 'NO_SPOTIFY_CREDENTIALS') {
          return {
            tracks: [],
            playlists: [],
            artists: [],
            albums: [],
            error: 'NO_CREDENTIALS',
          };
        }
        throw new Error(errData.error || 'Spotify search failed');
      }

      return await res.json();
    } catch (err: any) {
      clearTimeout(timeoutId);
      console.error('Spotify search error:', err);
      return {
        tracks: [],
        playlists: [],
        artists: [],
        albums: [],
        error: err.name === 'AbortError' ? 'SEARCH_TIMEOUT' : (err.message || 'Error executing search query'),
      };
    }
  },

  async getUserPlaylists(userToken?: string): Promise<{
    playlists: Playlist[];
    requiresAuth?: boolean;
    error?: string;
  }> {
    try {
      const headers: Record<string, string> = {};
      if (userToken) {
        headers['Authorization'] = `Bearer ${userToken}`;
      }
      const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('spotify_refresh_token') : null;
      if (refreshToken) {
        headers['X-Refresh-Token'] = refreshToken;
      }

      const res = await fetch('/api/spotify/user-playlists', { headers });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return {
          playlists: [],
          requiresAuth: res.status === 401 || res.status === 403 || errData.requiresAuth,
          error: errData.message || 'Failed to fetch user playlists from Spotify',
        };
      }

      const data = await res.json();
      return {
        playlists: data.playlists || [],
      };
    } catch (err: any) {
      console.error('getUserPlaylists error:', err);
      return {
        playlists: [],
        error: err.message || 'Network error fetching playlists',
      };
    }
  },

  async getPlaylist(playlistId: string, userToken?: string): Promise<Playlist | null> {
    try {
      const headers: Record<string, string> = {};
      if (userToken) {
        headers['Authorization'] = `Bearer ${userToken}`;
      }

      const res = await fetch(`/api/spotify/playlist/${playlistId}`, { headers });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      console.error('Spotify getPlaylist error:', err);
      return null;
    }
  },

  async replaceTrack(
    artist: string,
    mood?: string,
    excludeTrackIds: string[] = [],
    userToken?: string
  ): Promise<Track | null> {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (userToken) {
        headers['Authorization'] = `Bearer ${userToken}`;
      }
      const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('spotify_refresh_token') : null;
      if (refreshToken) {
        headers['X-Refresh-Token'] = refreshToken;
      }

      const res = await fetch('/api/spotify/replace-track', {
        method: 'POST',
        headers,
        body: JSON.stringify({ artist, mood, excludeTrackIds }),
      });

      if (!res.ok) return null;
      const data = await res.json();
      return data.track || null;
    } catch (err) {
      console.error('replaceTrack service error:', err);
      return null;
    }
  },

  async createSpotifyPlaylist(
    prompt: string,
    userToken?: string,
    customTitle?: string,
    searchQueries?: string[],
    tracks?: Track[],
    trackUris?: string[],
    customDescription?: string,
    detectedArtists?: string[],
    tracksAddedPerArtist?: Record<string, number>
  ): Promise<{
    success: boolean;
    partialSuccess?: boolean;
    playlist?: Playlist;
    playlistUrl?: string;
    trackCount?: number;
    message?: string;
    error?: string;
    details?: string;
    addTracksStatus?: number;
    addTracksResponse?: any;
    createPlaylistStatus?: number;
    createPlaylistResponse?: any;
  }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (userToken) {
        headers['Authorization'] = `Bearer ${userToken}`;
      }
      const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('spotify_refresh_token') : null;
      if (refreshToken) {
        headers['X-Refresh-Token'] = refreshToken;
      }

      const res = await fetch('/api/spotify/create-playlist', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          prompt,
          searchQueries: searchQueries || [],
          title: customTitle,
          description: customDescription,
          tracks: tracks || [],
          trackUris: trackUris || [],
          detectedArtists: detectedArtists || [],
          tracksAddedPerArtist: tracksAddedPerArtist || {},
        }),
      });

      clearTimeout(timeout);

      const text = await res.text();
      let data: any = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch (parseErr) {
        console.error('Failed to parse JSON response from /api/spotify/create-playlist:', text);
        return {
          success: false,
          error: 'INVALID_RESPONSE',
          message: res.status >= 500 
            ? 'Server error occurred while creating playlist on Spotify.' 
            : `Received HTTP ${res.status} invalid response from server: ${text}`,
          details: text,
        };
      }

      if (!res.ok) {
        return {
          success: false,
          partialSuccess: data.partialSuccess || false,
          playlist: data.playlist,
          playlistUrl: data.playlistUrl,
          error: data.error || 'FAILED_TO_CREATE_PLAYLIST',
          message: data.message || `Failed to create playlist on Spotify (HTTP ${res.status})`,
          details: data.details || JSON.stringify(data),
          addTracksStatus: data.addTracksStatus,
          addTracksResponse: data.addTracksResponse,
          createPlaylistStatus: data.createPlaylistStatus,
          createPlaylistResponse: data.createPlaylistResponse,
        };
      }

      return {
        success: data.success === true,
        partialSuccess: data.partialSuccess || false,
        playlist: data.playlist,
        playlistUrl: data.playlistUrl || data.playlist?.spotifyUrl,
        trackCount: data.trackCount || data.playlist?.tracks?.length,
        message: data.message,
        addTracksStatus: data.addTracksStatus,
        addTracksResponse: data.addTracksResponse,
        createPlaylistStatus: data.createPlaylistStatus,
        createPlaylistResponse: data.createPlaylistResponse,
      };
    } catch (err: any) {
      clearTimeout(timeout);
      console.error('createSpotifyPlaylist client error:', err);
      const isAbort = err.name === 'AbortError';
      return {
        success: false,
        error: isAbort ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? 'Spotify playlist creation timed out after 20 seconds. Please try again.'
          : (err.message || 'Network error while creating playlist'),
        details: err?.stack || String(err),
      };
    }
  },
};
