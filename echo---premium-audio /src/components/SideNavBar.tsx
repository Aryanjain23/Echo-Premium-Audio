import React from 'react';
import { ActiveView } from '../types';

interface SideNavBarProps {
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  openCreatePlaylist: () => void;
  selectedPlaylistId?: string;
  selectPlaylist: (id: string) => void;
}

export const SideNavBar: React.FC<SideNavBarProps> = ({
  activeView,
  setActiveView,
  openCreatePlaylist,
  selectPlaylist,
}) => {
  return (
    <nav className="hidden md:flex w-[280px] h-full fixed left-0 top-0 bg-[#131313] border-r border-[#1c1b1b] flex-col p-6 z-40">
      {/* Brand Logo */}
      <div 
        onClick={() => setActiveView('home')}
        className="flex items-center gap-3 mb-8 cursor-pointer group"
      >
        <span className="material-symbols-outlined text-[#53e076] text-3xl group-hover:scale-110 transition-transform" data-weight="fill">
          graphic_eq
        </span>
        <div>
          <h1 className="font-bold text-2xl text-[#53e076] tracking-tight">Echo</h1>
          <p className="text-xs text-[#bccbb9] font-mono tracking-wider uppercase">Premium Audio</p>
        </div>
      </div>

      {/* Main Navigation Links */}
      <ul className="flex flex-col gap-2 flex-grow">
        <li>
          <button
            onClick={() => setActiveView('home')}
            className={`w-full flex items-center gap-4 px-3 py-2.5 rounded-lg font-medium transition-all ${
              activeView === 'home'
                ? 'bg-[#353534] text-[#e5e2e1] font-bold shadow-sm'
                : 'text-[#bccbb9] hover:bg-[#2a2a2a] hover:text-[#e5e2e1]'
            }`}
          >
            <span className="material-symbols-outlined text-2xl" data-weight={activeView === 'home' ? 'fill' : undefined}>
              home
            </span>
            <span className="text-base">Home</span>
          </button>
        </li>
        <li>
          <button
            onClick={() => setActiveView('search')}
            className={`w-full flex items-center gap-4 px-3 py-2.5 rounded-lg font-medium transition-all ${
              activeView === 'search'
                ? 'bg-[#353534] text-[#e5e2e1] font-bold shadow-sm'
                : 'text-[#bccbb9] hover:bg-[#2a2a2a] hover:text-[#e5e2e1]'
            }`}
          >
            <span className="material-symbols-outlined text-2xl" data-weight={activeView === 'search' ? 'fill' : undefined}>
              search
            </span>
            <span className="text-base">Search</span>
          </button>
        </li>
        <li>
          <button
            onClick={() => setActiveView('library')}
            className={`w-full flex items-center gap-4 px-3 py-2.5 rounded-lg font-medium transition-all ${
              activeView === 'library'
                ? 'bg-[#353534] text-[#e5e2e1] font-bold shadow-sm'
                : 'text-[#bccbb9] hover:bg-[#2a2a2a] hover:text-[#e5e2e1]'
            }`}
          >
            <span className="material-symbols-outlined text-2xl" data-weight={activeView === 'library' ? 'fill' : undefined}>
              library_music
            </span>
            <span className="text-base">Library</span>
          </button>
        </li>

        <li className="pt-4 mt-2 border-t border-[#1c1b1b]">
          <button
            onClick={() => setActiveView('liked-songs')}
            className={`w-full flex items-center gap-4 px-3 py-2.5 rounded-lg font-medium transition-all ${
              activeView === 'liked-songs'
                ? 'bg-[#353534] text-[#e5e2e1] font-bold shadow-sm'
                : 'text-[#bccbb9] hover:bg-[#2a2a2a] hover:text-[#e5e2e1]'
            }`}
          >
            <span className="material-symbols-outlined text-2xl text-[#53e076]" data-weight={activeView === 'liked-songs' ? 'fill' : undefined}>
              favorite
            </span>
            <span className="text-base">Liked Songs</span>
          </button>
        </li>
        <li>
          <button
            onClick={() => {
              setActiveView('library');
            }}
            className={`w-full flex items-center gap-4 px-3 py-2.5 rounded-lg font-medium transition-all ${
              activeView === 'library'
                ? 'bg-[#353534] text-[#e5e2e1] font-bold shadow-sm'
                : 'text-[#bccbb9] hover:bg-[#2a2a2a] hover:text-[#e5e2e1]'
            }`}
          >
            <span className="material-symbols-outlined text-2xl" data-weight={activeView === 'playlist' ? 'fill' : undefined}>
              playlist_play
            </span>
            <span className="text-base">Playlists</span>
          </button>
        </li>
      </ul>

      {/* Create Playlist Action */}
      <div className="mt-auto pt-4">
        <button
          onClick={openCreatePlaylist}
          className="w-full bg-[#1db954] hover:bg-[#53e076] text-black font-bold py-3 px-4 rounded-full transition-all flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(29,185,84,0.25)] hover:scale-[1.02] active:scale-95"
        >
          <span className="material-symbols-outlined text-xl">add</span>
          <span>Create Playlist</span>
        </button>
      </div>
    </nav>
  );
};
