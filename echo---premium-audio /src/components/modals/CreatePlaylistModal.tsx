import React, { useState } from 'react';

interface CreatePlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (name: string, description: string) => void;
}

export const CreatePlaylistModal: React.FC<CreatePlaylistModalProps> = ({
  isOpen,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreate(name.trim(), description.trim());
    setName('');
    setDescription('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-[#201f1f] border border-[#353534] rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-6">
        <div className="flex justify-between items-center border-b border-[#353534] pb-3">
          <h2 className="text-xl font-bold text-[#e5e2e1] flex items-center gap-2">
            <span className="material-symbols-outlined text-[#53e076]">playlist_add</span>
            Create New Playlist
          </h2>
          <button
            onClick={onClose}
            className="text-[#bccbb9] hover:text-white transition-colors"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-mono text-[#bccbb9] uppercase mb-1">
              Playlist Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Chill Hits"
              className="w-full bg-[#131313] border border-[#353534] focus:border-[#53e076] rounded-xl py-2.5 px-4 text-sm text-[#e5e2e1] placeholder-[#bccbb9]/50 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-mono text-[#bccbb9] uppercase mb-1">
              Description (Optional)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="A collection of my favorite late night tracks..."
              className="w-full bg-[#131313] border border-[#353534] focus:border-[#53e076] rounded-xl py-2.5 px-4 text-sm text-[#e5e2e1] placeholder-[#bccbb9]/50 focus:outline-none resize-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-[#bccbb9] hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2 bg-[#1db954] hover:bg-[#53e076] text-black font-bold text-sm rounded-full transition-all shadow-[0_0_15px_rgba(29,185,84,0.3)]"
            >
              Create
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
