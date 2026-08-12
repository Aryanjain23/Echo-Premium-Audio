import React, { useState } from 'react';
import { SpotifyUser } from '../../types';
import { SpotifyConfig } from '../../services/spotifyService';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  spotifyUser: SpotifyUser | null;
  spotifyConfig: SpotifyConfig | null;
  onConnectSpotify: () => void;
  onDisconnectSpotify: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  spotifyUser,
  spotifyConfig,
  onConnectSpotify,
  onDisconnectSpotify,
}) => {
  const [audioQuality, setAudioQuality] = useState('flac');
  const [spatialAudio, setSpatialAudio] = useState(true);
  const [crossfade, setCrossfade] = useState('3s');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-[#201f1f] border border-[#353534] rounded-2xl p-6 w-full max-w-lg shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-[#353534] pb-3">
          <h2 className="text-xl font-bold text-[#e5e2e1] flex items-center gap-2">
            <span className="material-symbols-outlined text-[#53e076]">settings</span>
            Audio & Spotify Integration
          </h2>
          <button
            onClick={onClose}
            className="text-[#bccbb9] hover:text-white transition-colors"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Spotify Developer Setup Instructions */}
        <div className="bg-[#131313] border border-[#1db954]/30 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-sm text-[#53e076]">
              <span className="material-symbols-outlined text-lg">podcasts</span>
              Spotify Developer Connection
            </div>
            {spotifyUser ? (
              <span className="text-[10px] bg-[#1db954]/20 text-[#53e076] font-mono px-2 py-0.5 rounded">CONNECTED</span>
            ) : spotifyConfig?.configured ? (
              <span className="text-[10px] bg-[#1db954]/20 text-[#53e076] font-mono px-2 py-0.5 rounded">CREDENTIALS SET</span>
            ) : (
              <span className="text-[10px] bg-yellow-500/20 text-yellow-400 font-mono px-2 py-0.5 rounded">SETUP NEEDED</span>
            )}
          </div>

          <p className="text-xs text-[#bccbb9] leading-relaxed">
            To enable real live search for tracks, playlists, artists, and albums, paste your Spotify Developer credentials (<code className="text-[#53e076]">SPOTIFY_CLIENT_ID</code> and <code className="text-[#53e076]">SPOTIFY_CLIENT_SECRET</code>) into AI Studio Settings &gt; Secrets or Environment Variables.
          </p>

          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] font-mono text-[#bccbb9] uppercase">Redirect URIs for Spotify Dashboard:</p>
            <div className="bg-[#201f1f] p-2 rounded text-[11px] font-mono text-[#53e076] break-all border border-[#353534]">
              {spotifyConfig?.redirectUri || `${window.location.origin}/auth/callback`}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between">
            {spotifyUser ? (
              <div className="flex items-center justify-between w-full">
                <span className="text-xs text-[#e5e2e1]">Logged in as <b>{spotifyUser.display_name}</b></span>
                <button
                  onClick={onDisconnectSpotify}
                  className="text-xs text-red-400 hover:text-red-300 underline font-semibold"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                onClick={onConnectSpotify}
                className="w-full py-2 bg-[#1db954] hover:bg-[#53e076] text-black font-bold text-xs rounded-full transition-all flex items-center justify-center gap-2 shadow-md"
              >
                <span className="material-symbols-outlined text-base">login</span>
                Connect with Spotify OAuth
              </button>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-mono text-[#bccbb9] uppercase mb-1">
              Audio Streaming Quality
            </label>
            <select
              value={audioQuality}
              onChange={(e) => setAudioQuality(e.target.value)}
              className="w-full bg-[#131313] border border-[#353534] focus:border-[#53e076] rounded-xl py-2 px-3 text-sm text-[#e5e2e1] focus:outline-none"
            >
              <option value="flac">Lossless FLAC (24-bit/96kHz)</option>
              <option value="320">High (320 kbps AAC)</option>
              <option value="160">Normal (160 kbps)</option>
            </select>
          </div>

          <div className="flex items-center justify-between p-3 bg-[#131313] rounded-xl border border-[#353534]">
            <div>
              <p className="font-bold text-sm text-white">Spatial Audio & Dolby Atmos</p>
              <p className="text-xs text-[#bccbb9]">Immersive 3D audio positioning</p>
            </div>
            <input
              type="checkbox"
              checked={spatialAudio}
              onChange={(e) => setSpatialAudio(e.target.checked)}
              className="w-5 h-5 accent-[#53e076] rounded cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-xs font-mono text-[#bccbb9] uppercase mb-1">
              Playback Crossfade
            </label>
            <select
              value={crossfade}
              onChange={(e) => setCrossfade(e.target.value)}
              className="w-full bg-[#131313] border border-[#353534] focus:border-[#53e076] rounded-xl py-2 px-3 text-sm text-[#e5e2e1] focus:outline-none"
            >
              <option value="off">Off</option>
              <option value="2s">2 Seconds</option>
              <option value="3s">3 Seconds</option>
              <option value="5s">5 Seconds</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            onClick={onClose}
            className="px-6 py-2 bg-[#1db954] hover:bg-[#53e076] text-black font-bold text-xs rounded-full transition-all"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
