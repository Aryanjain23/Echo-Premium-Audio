import React, { useEffect } from 'react';

interface SuccessToastProps {
  message: string;
  isVisible: boolean;
  onClose: () => void;
  duration?: number;
}

export const SuccessToast: React.FC<SuccessToastProps> = ({
  message,
  isVisible,
  onClose,
  duration = 3500,
}) => {
  useEffect(() => {
    if (isVisible) {
      const timer = setTimeout(() => {
        onClose();
      }, duration);
      return () => clearTimeout(timer);
    }
  }, [isVisible, duration, onClose]);

  if (!isVisible) return null;

  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 animate-in fade-in slide-in-from-bottom-5 duration-300">
      <div className="bg-[#181818] border border-[#1db954]/60 text-white px-5 py-3 rounded-full shadow-[0_10px_30px_rgba(0,0,0,0.8)] flex items-center gap-3 backdrop-blur-md">
        <div className="w-6 h-6 bg-[#1db954] text-black rounded-full flex items-center justify-center font-black text-xs shrink-0 shadow-sm">
          ✓
        </div>
        <span className="text-sm font-bold tracking-wide text-white">{message}</span>
      </div>
    </div>
  );
};
