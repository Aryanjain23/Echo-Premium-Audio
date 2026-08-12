import React from 'react';

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  const notifications = [
    {
      id: 'n1',
      title: 'New Release from Kavinsky',
      time: '2 hours ago',
      desc: 'OutRun Era (Deluxe Spatial Edition) is now available in FLAC High-Res.',
      icon: 'music_note',
    },
    {
      id: 'n2',
      title: 'Weekly Recommendation Ready',
      time: '1 day ago',
      desc: 'Discover Weekly has been updated with 30 fresh synthetic tracks tailored for you.',
      icon: 'auto_awesome',
    },
    {
      id: 'n3',
      title: 'Device Sync Active',
      time: '3 days ago',
      desc: 'Living Room Speaker connected via Echo High-Fidelity Streaming.',
      icon: 'speaker',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-[#201f1f] border border-[#353534] rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-6">
        <div className="flex justify-between items-center border-b border-[#353534] pb-3">
          <h2 className="text-xl font-bold text-[#e5e2e1] flex items-center gap-2">
            <span className="material-symbols-outlined text-[#53e076]">notifications</span>
            Notifications
          </h2>
          <button
            onClick={onClose}
            className="text-[#bccbb9] hover:text-white transition-colors"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className="p-3 bg-[#131313] rounded-xl border border-[#353534] flex gap-3 items-start"
            >
              <div className="p-2 bg-[#2a2a2a] text-[#53e076] rounded-lg">
                <span className="material-symbols-outlined text-xl">{n.icon}</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-baseline">
                  <p className="font-bold text-sm text-white truncate">{n.title}</p>
                  <span className="text-[10px] font-mono text-[#bccbb9]">{n.time}</span>
                </div>
                <p className="text-xs text-[#bccbb9] mt-1 leading-relaxed">{n.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-2">
          <button
            onClick={onClose}
            className="px-6 py-2 bg-[#2a2a2a] hover:bg-[#353534] text-white font-bold text-xs rounded-full transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
