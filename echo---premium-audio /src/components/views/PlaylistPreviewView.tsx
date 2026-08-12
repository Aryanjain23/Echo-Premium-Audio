import React, { useState, useMemo } from 'react';
import { Track, Playlist, SpotifyUser } from '../../types';
import { spotifyService, SpotifySearchResults } from '../../services/spotifyService';
import { ErrorStateCard, resolveErrorProps } from '../common/ErrorStateCard';
import { SuccessToast } from '../common/SuccessToast';

interface PlaylistPreviewViewProps {
  prompt: string;
  results: SpotifySearchResults;
  spotifyAccessToken: string | null;
  spotifyUser: SpotifyUser | null;
  onConnectSpotify: () => void;
  onRegenerate: () => void;
  onReset: () => void;
  onPlayTrack: (track: Track) => void;
  onAddPlaylist?: (playlist: Playlist) => void;
}

export const PlaylistPreviewView: React.FC<PlaylistPreviewViewProps> = ({
  prompt,
  results,
  spotifyAccessToken,
  spotifyUser,
  onConnectSpotify,
  onRegenerate,
  onReset,
  onPlayTrack,
  onAddPlaylist,
}) => {
  const [tracks, setTracks] = useState<Track[]>(results.tracks);

  const defaultTitle =
    results.title ||
    results.playlistTitle ||
    (results.mood && !results.mood.toLowerCase().includes('curated') ? results.mood : '') ||
    (results.detectedArtists && results.detectedArtists.length > 0
      ? `${results.detectedArtists.slice(0, 3).join(', ')} Sessions`
      : 'Neon Afterglow');

  const defaultDescription =
    results.description ||
    results.playlistDescription ||
    results.explanation ||
    `An atmospheric AI-curated playlist tailored for "${prompt}".`;

  const [title, setTitle] = useState<string>(defaultTitle);
  const [description, setDescription] = useState<string>(defaultDescription);

  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [showSuccessToast, setShowSuccessToast] = useState<boolean>(false);
  const [createdPlaylist, setCreatedPlaylist] = useState<Playlist | null>(null);
  const [creationError, setCreationError] = useState<string | null>(null);
  const [replacingTrackId, setReplacingTrackId] = useState<string | null>(null);

  // Dynamic artist breakdown from current track array
  const artistBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    const detected = results.detectedArtists || [];

    tracks.forEach((t) => {
      const matched =
        (t as any).matchedArtist ||
        detected.find((da) => t.artist.toLowerCase().includes(da.toLowerCase())) ||
        t.artist;
      counts[matched] = (counts[matched] || 0) + 1;
    });
    return counts;
  }, [tracks, results.detectedArtists]);

  // Total duration calculation
  const totalDurationSeconds = useMemo(() => {
    return tracks.reduce((acc, t) => acc + (t.durationSeconds || 180), 0);
  }, [tracks]);

  const formatTotalDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hrs > 0) {
      return `${hrs} hr ${remMins} min`;
    }
    return `${mins} min`;
  };

  // Remove track handler
  const handleRemoveTrack = (trackId: string) => {
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
  };

  // Replace track handler
  const handleReplaceTrack = async (targetTrack: Track) => {
    setReplacingTrackId(targetTrack.id);
    const matchedArtist = (targetTrack as any).matchedArtist || targetTrack.artist;
    const excludeIds = tracks.map((t) => t.id);

    try {
      const replacement = await spotifyService.replaceTrack(
        matchedArtist,
        results.mood,
        excludeIds,
        spotifyAccessToken || undefined
      );

      if (replacement) {
        setTracks((prev) => prev.map((t) => (t.id === targetTrack.id ? replacement : t)));
      } else {
        alert(`Could not find an alternative replacement track for "${matchedArtist}".`);
      }
    } catch (err: any) {
      console.error('Failed to replace track:', err);
    } finally {
      setReplacingTrackId(null);
    }
  };

  // Create on Spotify handler
  const handleCreateOnSpotify = async () => {
    if (!spotifyAccessToken) {
      onConnectSpotify();
      return;
    }

    if (tracks.length === 0) {
      setCreationError('Cannot create an empty playlist. Please add or regenerate tracks.');
      return;
    }

    setIsCreating(true);
    setCreationError(null);

    const trackUris = tracks
      .map((t) => (t as any).uri || `spotify:track:${t.id}`)
      .filter((uri) => uri && uri.startsWith('spotify:track:'));

    try {
      const res = await spotifyService.createSpotifyPlaylist(
        prompt,
        spotifyAccessToken,
        title,
        results.searchQueries || [],
        tracks,
        trackUris,
        description,
        results.detectedArtists || [],
        artistBreakdown
      );

      // If playlist was created (or partially created), show playlist screen with Open in Spotify button
      if (res.playlist) {
        setCreatedPlaylist(res.playlist);
        setShowSuccessToast(true);
        if (onAddPlaylist) {
          onAddPlaylist(res.playlist);
        }
      }

      if (!res.success) {
        let errDetails = res.message || 'Failed to create playlist on Spotify.';
        if (res.addTracksStatus || res.addTracksResponse) {
          errDetails += `\n[Spotify Add Tracks HTTP Status: ${res.addTracksStatus || 'Unknown'}] ${typeof res.addTracksResponse === 'object' ? JSON.stringify(res.addTracksResponse) : res.addTracksResponse || ''}`;
        }
        if (res.createPlaylistStatus || res.createPlaylistResponse) {
          errDetails += `\n[Spotify Create Playlist HTTP Status: ${res.createPlaylistStatus || 'Unknown'}] ${typeof res.createPlaylistResponse === 'object' ? JSON.stringify(res.createPlaylistResponse) : res.createPlaylistResponse || ''}`;
        }
        if (res.details && typeof res.details === 'string') {
          errDetails += `\nDetails: ${res.details}`;
        }
        setCreationError(errDetails);
      }
    } catch (err: any) {
      setCreationError(err.message || 'An error occurred while creating the playlist on Spotify.');
    } finally {
      setIsCreating(false);
    }
  };

  const coverUrl =
    tracks[0]?.coverUrl ||
    'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=400&h=400&fit=crop';

  // Render Success Screen after Spotify playlist creation or local save fallback
  if (createdPlaylist) {
    const isExportedToSpotify = Boolean(createdPlaylist.spotifyUrl);
    const trackCount = createdPlaylist.tracks?.length || tracks.length;

    return (
      <div className="max-w-4xl mx-auto py-10 px-4 space-y-8 animate-in fade-in zoom-in-95 duration-300">
        <div className={`${
          isExportedToSpotify 
            ? 'bg-[#14261b] border-2 border-[#1db954]' 
            : 'bg-[#1a1813] border-2 border-[#e5a93c]'
        } p-6 md:p-8 rounded-3xl text-center space-y-6 shadow-2xl relative overflow-hidden`}>
          <div className={`absolute -right-12 -top-12 w-48 h-48 ${
            isExportedToSpotify ? 'bg-[#1db954]/10' : 'bg-[#e5a93c]/10'
          } rounded-full blur-3xl pointer-events-none`} />

          <div className={`w-16 h-16 ${
            isExportedToSpotify ? 'bg-[#1db954] text-black shadow-[#1db954]/30' : 'bg-[#e5a93c] text-black shadow-[#e5a93c]/30'
          } rounded-full flex items-center justify-center mx-auto shadow-lg animate-bounce`}>
            <span className="material-symbols-outlined text-3xl font-black">
              {isExportedToSpotify ? 'check' : 'bookmark_added'}
            </span>
          </div>

          <div>
            <span className={`text-xs font-mono font-bold uppercase tracking-widest ${
              isExportedToSpotify ? 'text-[#53e076]' : 'text-[#e5a93c]'
            }`}>
              {isExportedToSpotify ? 'Spotify Export Success' : 'Saved to Echo Library • Rate Limit Active'}
            </span>
            <h2 className="text-2xl md:text-3xl font-extrabold text-white mt-1">
              {isExportedToSpotify ? 'Playlist Created on Spotify!' : 'Saved to Echo App Library!'}
            </h2>
            <p className="text-sm text-[#bccbb9] mt-2 max-w-lg mx-auto">
              {isExportedToSpotify
                ? `"${createdPlaylist.name}" with ${trackCount} tracks has been saved to your Spotify library.`
                : `Spotify API is temporarily rate limited (429). All ${trackCount} curated tracks were safely saved to your Echo Library!`}
            </p>
          </div>

          <div className="bg-[#1c1b1b] border border-[#353534] p-4 rounded-2xl flex flex-col sm:flex-row items-center gap-5 max-w-xl mx-auto text-left">
            <img
              src={createdPlaylist.coverUrl || coverUrl}
              alt={createdPlaylist.name}
              className="w-24 h-24 rounded-xl object-cover shadow-md shrink-0"
            />
            <div className="space-y-1 min-w-0 flex-1 text-center sm:text-left">
              <span className={`text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                isExportedToSpotify
                  ? 'text-[#53e076] bg-[#53e076]/10 border-[#53e076]/20'
                  : 'text-[#e5a93c] bg-[#e5a93c]/10 border-[#e5a93c]/20'
              }`}>
                {isExportedToSpotify ? 'Spotify Library' : 'Echo App Library'}
              </span>
              <h3 className="text-lg font-bold text-white truncate">{createdPlaylist.name}</h3>
              <p className="text-xs text-[#bccbb9] line-clamp-2">{createdPlaylist.description}</p>
              <p className={`text-xs font-mono font-semibold pt-1 ${
                isExportedToSpotify ? 'text-[#53e076]' : 'text-[#e5a93c]'
              }`}>
                {trackCount} tracks • {formatTotalDuration(totalDurationSeconds)}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            {isExportedToSpotify ? (
              <a
                href={createdPlaylist.spotifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto bg-[#1db954] hover:bg-[#1ed760] text-black font-extrabold text-sm px-8 py-3.5 rounded-full flex items-center justify-center gap-2.5 transition-all shadow-xl hover:scale-105 active:scale-95 cursor-pointer"
              >
                <span>Open in Spotify</span>
                <span className="material-symbols-outlined text-lg">open_in_new</span>
              </a>
            ) : (
              <button
                onClick={() => {
                  setCreatedPlaylist(null);
                  handleCreateOnSpotify();
                }}
                disabled={isCreating}
                className="w-full sm:w-auto bg-[#e5a93c] hover:bg-[#f0b850] text-black font-extrabold text-sm px-8 py-3.5 rounded-full flex items-center justify-center gap-2.5 transition-all shadow-xl hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50"
              >
                {isCreating ? (
                  <>
                    <span className="material-symbols-outlined text-lg animate-spin">sync</span>
                    <span>Retrying Export...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-lg">sync</span>
                    <span>Retry Syncing to Spotify</span>
                  </>
                )}
              </button>
            )}

            <button
              onClick={onReset}
              className="w-full sm:w-auto bg-[#2a2a2a] hover:bg-[#353534] text-white font-bold text-sm px-6 py-3.5 rounded-full flex items-center justify-center gap-2 border border-[#353534] transition-all hover:border-[#53e076]/40 cursor-pointer"
            >
              <span className="material-symbols-outlined text-lg">add_circle</span>
              <span>Create Another Playlist</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Render Playlist Preview Screen
  return (
    <div className="max-w-6xl mx-auto py-6 px-4 md:px-8 space-y-8 pb-32 animate-in fade-in duration-300">
      <div className="flex items-center justify-between border-b border-white/5 pb-4">
        <button
          onClick={onReset}
          className="text-xs font-mono text-[#bccbb9] hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-sm">arrow_back</span>
          Back to Prompt Input
        </button>

        <div className="flex items-center gap-2 bg-[#53e076]/10 border border-[#53e076]/30 px-3 py-1 rounded-full text-xs font-mono font-semibold text-[#53e076]">
          <span className="material-symbols-outlined text-sm">preview</span>
          Playlist Preview
        </div>
      </div>

      <div className="bg-gradient-to-br from-[#201f1f] via-[#242323] to-[#18261d] border border-[#53e076]/30 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6">
        <div className="flex flex-col md:flex-row items-center md:items-start gap-6">
          <div className="relative group shrink-0">
            <img
              src={coverUrl}
              alt={title}
              className="w-40 h-40 md:w-48 md:h-48 rounded-2xl object-cover shadow-2xl border border-white/10"
            />
            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl text-white">music_note</span>
            </div>
          </div>

          <div className="flex-1 space-y-3 text-center md:text-left min-w-0 w-full">
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
              <span className="text-[11px] font-mono font-bold bg-[#53e076]/15 text-[#53e076] px-3 py-1 rounded-full border border-[#53e076]/30 uppercase tracking-wider">
                Local Preview
              </span>
              {results.mood && (
                <span className="text-[11px] font-mono bg-white/10 text-white px-3 py-1 rounded-full border border-white/10">
                  Mood: {results.mood}
                </span>
              )}
            </div>

            <div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Playlist Title"
                className="w-full bg-transparent text-2xl md:text-3xl font-extrabold text-white border-b border-transparent hover:border-white/20 focus:border-[#53e076] focus:outline-none transition-all py-1"
              />
            </div>

            <div>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                className="w-full bg-transparent text-xs md:text-sm text-[#bccbb9] leading-relaxed border border-transparent hover:border-white/10 focus:border-[#53e076] focus:bg-[#131313]/50 rounded-xl p-2 focus:outline-none transition-all resize-none"
              />
            </div>

            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-center md:justify-start gap-2">
              <span className="text-[11px] font-mono text-[#bccbb9]">Artist Breakdown:</span>
              {Object.entries(artistBreakdown).map(([artist, count]) => (
                <span
                  key={artist}
                  className="text-[11px] font-mono bg-[#1db954]/20 text-[#53e076] px-3 py-1 rounded-full border border-[#53e076]/30 font-bold"
                >
                  {artist}: {count}
                </span>
              ))}
              <span className="text-[11px] font-mono text-white/80 font-bold ml-auto">
                Total: {tracks.length} tracks • {formatTotalDuration(totalDurationSeconds)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-white/10">
          <div className="flex items-center gap-2 text-xs text-[#bccbb9]">
            <span className="material-symbols-outlined text-base text-[#53e076]">info</span>
            <span>Review, remove, or replace tracks before saving to Spotify.</span>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              onClick={onRegenerate}
              className="flex-1 sm:flex-none bg-[#2a2a2a] hover:bg-[#353534] text-white font-bold text-xs px-5 py-3 rounded-full flex items-center justify-center gap-2 border border-[#353534] transition-all hover:border-[#53e076]/40 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">rotate_right</span>
              <span>Regenerate Playlist</span>
            </button>

            <button
              onClick={handleCreateOnSpotify}
              disabled={isCreating}
              className="flex-1 sm:flex-none bg-[#1db954] hover:bg-[#1ed760] text-black font-extrabold text-xs px-6 py-3 rounded-full flex items-center justify-center gap-2.5 transition-all shadow-xl hover:scale-105 active:scale-95 disabled:opacity-60 cursor-pointer"
            >
              {isCreating ? (
                <>
                  <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  <span>Creating on Spotify...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-base">playlist_add_check</span>
                  <span>Create on Spotify</span>
                </>
              )}
            </button>
          </div>
        </div>

        {creationError && (() => {
          const errProps = resolveErrorProps(
            !spotifyAccessToken ? 'AUTH_EXPIRED' : undefined,
            creationError
          );
          return (
            <div className="pt-2">
              <ErrorStateCard
                title={errProps.title}
                message={errProps.message}
                details={creationError}
                buttonText={errProps.buttonText || 'Try Again'}
                icon={errProps.icon}
                onAction={
                  errProps.title === 'Reconnect Spotify'
                    ? onConnectSpotify
                    : handleCreateOnSpotify
                }
              />
            </div>
          );
        })()}
      </div>

      <div className="bg-[#1a1919] border border-[#353534] rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-[#353534]">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <span className="material-symbols-outlined text-[#53e076]">queue_music</span>
            Track List ({tracks.length} Songs)
          </h3>
          <span className="text-xs font-mono text-[#bccbb9]">
            Click <span className="text-[#53e076]">Replace</span> to swap a song
          </span>
        </div>

        {tracks.length === 0 ? (
          <div className="py-12 text-center text-[#bccbb9] space-y-3">
            <p className="text-sm">No tracks in playlist preview.</p>
            <button
              onClick={onRegenerate}
              className="text-xs bg-[#53e076] text-black font-bold px-4 py-2 rounded-full cursor-pointer"
            >
              Regenerate Playlist
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {tracks.map((track, idx) => {
              const isReplacingThis = replacingTrackId === track.id;

              return (
                <div
                  key={track.id || idx}
                  className="py-3 px-2 md:px-4 rounded-xl hover:bg-white/5 transition-colors flex items-center gap-3 md:gap-4 group"
                >
                  <span className="w-6 text-center text-xs font-mono text-[#bccbb9] shrink-0 font-bold">
                    {idx + 1}
                  </span>

                  <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-[#201f1f] shrink-0 border border-white/10">
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      className="w-full h-full object-cover"
                    />
                    <button
                      onClick={() => onPlayTrack(track)}
                      className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white cursor-pointer"
                      title="Play Preview"
                    >
                      <span className="material-symbols-outlined text-xl">play_arrow</span>
                    </button>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-white truncate">{track.title}</h4>
                      {track.explicit && (
                        <span className="text-[9px] font-mono font-bold bg-white/20 text-white px-1.5 py-0.5 rounded uppercase">
                          E
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#bccbb9] truncate mt-0.5">
                      {track.artist}
                    </p>
                  </div>

                  <div className="hidden lg:block w-48 text-xs text-[#bccbb9]/80 truncate">
                    {track.album || 'Single'}
                  </div>

                  <div className="text-xs font-mono text-[#bccbb9] shrink-0 w-12 text-right">
                    {track.duration}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleReplaceTrack(track)}
                      disabled={isReplacingThis || replacingTrackId !== null}
                      className="bg-[#2a2a2a] hover:bg-[#353534] hover:text-[#53e076] text-[#bccbb9] px-3 py-1.5 rounded-full transition-all border border-[#353534] hover:border-[#53e076]/40 flex items-center gap-1 text-xs cursor-pointer disabled:opacity-40"
                      title={`Replace track by ${track.artist}`}
                    >
                      {isReplacingThis ? (
                        <span className="w-3.5 h-3.5 border-2 border-[#53e076] border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-sm">published_with_changes</span>
                          <span className="hidden sm:inline">Replace</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => handleRemoveTrack(track.id)}
                      className="bg-[#2a2a2a] hover:bg-rose-950/60 hover:text-rose-400 text-[#bccbb9] px-2.5 py-1.5 rounded-full transition-all border border-[#353534] hover:border-rose-500/40 flex items-center gap-1 text-xs cursor-pointer"
                      title="Remove track"
                    >
                      <span className="material-symbols-outlined text-sm">delete</span>
                      <span className="hidden sm:inline">Remove</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <SuccessToast
        message="Playlist saved to Spotify."
        isVisible={showSuccessToast}
        onClose={() => setShowSuccessToast(false)}
      />
    </div>
  );
};
