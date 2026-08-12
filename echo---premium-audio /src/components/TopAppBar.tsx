import React, { useState } from 'react';
import { ActiveView, SpotifyUser } from '../types';
import { USER_PROFILE } from '../data/initialData';

interface TopAppBarProps {
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  openNotifications: () => void;
  openSettings: () => void;
  spotifyUser: SpotifyUser | null;
  onConnectSpotify: () => void;
  onDisconnectSpotify: () => void;
}

export const TopAppBar: React.FC<TopAppBarProps> = ({
  activeView,
  setActiveView,
  searchQuery,
  setSearchQuery,
  openNotifications,
  openSettings,
  spotifyUser,
  onConnectSpotify,
  onDisconnectSpotify,
}) => {
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-[#131313]/85 backdrop-blur-xl border-b border-white/5 flex justify-between items-center px-4 md:px-8 py-3 w-full">
      <div className="flex items-center gap-3">
        {/* Navigation arrows */}
        <div className="hidden sm:flex items-center gap-2">
          <button 
            onClick={() => {
              if (activeView === 'playlist' || activeView === 'liked-songs' || activeView === 'search') {
                setActiveView('home');
              }
            }}
            className="w-8 h-8 rounded-full bg-[#201f1f] flex items-center justify-center text-[#bccbb9] hover:text-white hover:bg-[#2a2a2a] transition-colors"
            title="Go Back"
          >
            <span className="material-symbols-outlined text-xl">chevron_left</span>
          </button>
          <button 
            className="w-8 h-8 rounded-full bg-[#201f1f] flex items-center justify-center text-[#bccbb9] opacity-50 cursor-not-allowed"
            title="Go Forward"
          >
            <span className="material-symbols-outlined text-xl">chevron_right</span>
          </button>
        </div>

        {/* Mobile Title */}
        <div 
          onClick={() => setActiveView('home')}
          className="md:hidden flex items-center gap-2 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[#53e076] text-2xl" data-weight="fill">
            graphic_eq
          </span>
          <span className="font-extrabold text-xl text-white">Echo</span>
        </div>

        {/* Top Global Search Input (Spotify style) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeView !== 'search') {
              setActiveView('search');
            }
          }}
          className="flex relative flex-1 max-w-xs sm:max-w-md lg:max-w-lg ml-2"
        >
          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[#bccbb9] text-xl pointer-events-none">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (activeView !== 'search') {
                setActiveView('search');
              }
            }}
            onFocus={() => {
              if (activeView !== 'search') {
                setActiveView('search');
              }
            }}
            placeholder="Ask AI: 'songs for driving at night', 'sad indie', 'warm-up tracks'..."
            className="w-full bg-[#201f1f]/90 border border-[#353534] rounded-full py-2 pl-10 pr-8 text-sm text-[#e5e2e1] placeholder-[#bccbb9]/60 focus:outline-none focus:border-[#53e076] focus:ring-1 focus:ring-[#53e076] transition-all shadow-md"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#bccbb9] hover:text-white"
            >
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          )}
        </form>
      </div>

      {/* Right Action Icons & Spotify Connect */}
      <div className="flex items-center gap-3">
        {/* Spotify Account Pill Button */}
        {spotifyUser ? (
          <div className="hidden sm:flex items-center gap-2 bg-[#1db954]/15 border border-[#1db954]/40 px-3 py-1 rounded-full text-xs text-[#53e076] font-medium">
            <span className="w-2 h-2 rounded-full bg-[#1db954]"></span>
            <span>Spotify: {spotifyUser.display_name}</span>
          </div>
        ) : (
          <button
            onClick={onConnectSpotify}
            className="flex items-center gap-1.5 bg-[#1db954] hover:bg-[#53e076] text-black font-bold px-3.5 py-1.5 rounded-full text-xs transition-all shadow-md"
            title="Connect Spotify Account"
          >
            <span className="material-symbols-outlined text-base">login</span>
            <span className="hidden sm:inline">Connect</span> Spotify
          </button>
        )}

        <button
          onClick={openNotifications}
          className="p-2 rounded-full text-[#bccbb9] hover:text-white hover:bg-[#201f1f] transition-all"
          title="Notifications"
        >
          <span className="material-symbols-outlined text-xl">notifications</span>
        </button>

        <button
          onClick={openSettings}
          className="p-2 rounded-full text-[#bccbb9] hover:text-white hover:bg-[#201f1f] transition-all"
          title="Settings"
        >
          <span className="material-symbols-outlined text-xl">settings</span>
        </button>

        {/* User Profile Avatar */}
        <div className="relative">
          <button
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            className="w-9 h-9 rounded-full overflow-hidden border border-[#353534] hover:border-[#53e076] transition-colors focus:outline-none"
            title={spotifyUser?.display_name || USER_PROFILE.name}
          >
            <img
              src={spotifyUser?.images?.[0]?.url || USER_PROFILE.avatarUrl}
              alt={spotifyUser?.display_name || USER_PROFILE.name}
              className="w-full h-full object-cover"
            />
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-64 bg-[#201f1f] border border-[#353534] rounded-xl shadow-2xl p-2 z-50 animate-in fade-in slide-in-from-top-2">
              <div className="p-3 border-b border-[#353534] mb-1">
                <p className="font-bold text-sm text-[#e5e2e1] truncate">{spotifyUser?.display_name || USER_PROFILE.name}</p>
                <p className="text-xs text-[#bccbb9] truncate">{spotifyUser?.email || USER_PROFILE.email}</p>
                {spotifyUser ? (
                  <span className="inline-block mt-1 text-[10px] font-mono px-2 py-0.5 rounded bg-[#1db954]/20 text-[#53e076]">
                    SPOTIFY {spotifyUser.product?.toUpperCase() || 'CONNECTED'}
                  </span>
                ) : (
                  <span className="inline-block mt-1 text-[10px] font-mono px-2 py-0.5 rounded bg-[#1db954]/20 text-[#53e076]">
                    PRO MEMBER
                  </span>
                )}
              </div>

              {spotifyUser ? (
                <button
                  onClick={() => {
                    setShowProfileMenu(false);
                    onDisconnectSpotify();
                  }}
                  className="w-full text-left px-3 py-2 text-sm text-red-400 hover:bg-red-500/10 rounded-lg transition-colors flex items-center gap-2"
                >
                  <span className="material-symbols-outlined text-lg">logout</span>
                  Disconnect Spotify
                </button>
              ) : (
                <button
                  onClick={() => {
                    setShowProfileMenu(false);
                    onConnectSpotify();
                  }}
                  className="w-full text-left px-3 py-2 text-sm text-[#53e076] hover:bg-[#1db954]/10 rounded-lg transition-colors flex items-center gap-2"
                >
                  <span className="material-symbols-outlined text-lg">login</span>
                  Connect Spotify OAuth
                </button>
              )}

              <button
                onClick={() => {
                  setShowProfileMenu(false);
                  setActiveView('liked-songs');
                }}
                className="w-full text-left px-3 py-2 text-sm text-[#e5e2e1] hover:bg-[#2a2a2a] rounded-lg transition-colors flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-lg text-[#53e076]">favorite</span>
                Liked Songs
              </button>
              <button
                onClick={() => {
                  setShowProfileMenu(false);
                  openSettings();
                }}
                className="w-full text-left px-3 py-2 text-sm text-[#e5e2e1] hover:bg-[#2a2a2a] rounded-lg transition-colors flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-lg">settings</span>
                Spotify & App Settings
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
