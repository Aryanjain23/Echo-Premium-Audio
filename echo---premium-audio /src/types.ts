export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: string; // e.g. "3:42"
  durationSeconds: number; // e.g. 222
  coverUrl: string;
  audioUrl?: string; // HTML5 audio link or synthesized tone frequency
  spotifyUrl?: string; // Link to open track in Spotify App/Web
  explicit?: boolean;
  synthGenre?: 'synthwave' | 'lofi' | 'jazz' | 'pop' | 'electronic' | 'rock';
  dateAdded?: string;
  liked?: boolean;
}

export interface SpotifyUser {
  id: string;
  display_name: string;
  email?: string;
  images?: { url: string }[];
  product?: string; // "premium", "free", etc.
  external_urls?: { spotify: string };
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  coverUrl: string;
  curator: string;
  curatorAvatar?: string;
  tracks: Track[] | { total: number };
  tracksCount?: number;
  spotifyUrl?: string;
  accentColor?: string;
  isLocalOnly?: boolean;
}

export interface Category {
  id: string;
  name: string;
  bgClass: string;
  bgColor: string;
  imageUrl: string;
  altText: string;
}

export interface Artist {
  id: string;
  name: string;
  type: string;
  imageUrl: string;
  bio?: string;
}

export type ActiveView = 'home' | 'search' | 'library' | 'playlist' | 'liked-songs' | 'artist';

export interface PlayerState {
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number; // in seconds
  duration: number; // in seconds
  volume: number; // 0 to 1
  isMuted: boolean;
  isShuffle: boolean;
  isRepeat: boolean;
  activeDevice: string;
  queue: Track[];
  queueIndex: number;
}
