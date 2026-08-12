import React from 'react';
import { ActiveView } from '../types';

interface MobileNavBarProps {
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  selectPlaylist: (id: string) => void;
}

export const MobileNavBar: React.FC<MobileNavBarProps> = ({
  activeView,
  setActiveView,
  selectPlaylist,
}) => {
  return (
    <nav className="md:hidden fixed bottom-0 left-0 w-full z-50 bg-[#131313]/95 backdrop-blur-xl border-t border-[#353534] h-[72px] flex justify-around items-center px-2">
      {/* Home */}
      <button
        onClick={() => setActiveView('home')}
        className={`flex flex-col items-center gap-1 transition-colors ${
          activeView === 'home' ? 'text-[#53e076] font-bold' : 'text-[#bccbb9] hover:text-white'
        }`}
      >
        <span className="material-symbols-outlined text-2xl" data-weight={activeView === 'home' ? 'fill' : undefined}>
          home
        </span>
        <span className="text-[11px] font-mono">Home</span>
      </button>

      {/* Search */}
      <button
        onClick={() => setActiveView('search')}
        className={`flex flex-col items-center gap-1 transition-colors ${
          activeView === 'search' ? 'text-[#53e076] font-bold' : 'text-[#bccbb9] hover:text-white'
        }`}
      >
        <span className="material-symbols-outlined text-2xl" data-weight={activeView === 'search' ? 'fill' : undefined}>
          search
        </span>
        <span className="text-[11px] font-mono">Search</span>
      </button>

      {/* Library */}
      <button
        onClick={() => setActiveView('library')}
        className={`flex flex-col items-center gap-1 transition-colors ${
          activeView === 'library' ? 'text-[#53e076] font-bold' : 'text-[#bccbb9] hover:text-white'
        }`}
      >
        <span className="material-symbols-outlined text-2xl" data-weight={activeView === 'library' ? 'fill' : undefined}>
          library_music
        </span>
        <span className="text-[11px] font-mono">Library</span>
      </button>

      {/* Playlists */}
      <button
        onClick={() => {
          setActiveView('playlist');
          selectPlaylist('pl-lofi');
        }}
        className={`flex flex-col items-center gap-1 transition-colors ${
          activeView === 'playlist' ? 'text-[#53e076] font-bold' : 'text-[#bccbb9] hover:text-white'
        }`}
      >
        <span className="material-symbols-outlined text-2xl" data-weight={activeView === 'playlist' ? 'fill' : undefined}>
          playlist_play
        </span>
        <span className="text-[11px] font-mono">Playlists</span>
      </button>
    </nav>
  );
};
