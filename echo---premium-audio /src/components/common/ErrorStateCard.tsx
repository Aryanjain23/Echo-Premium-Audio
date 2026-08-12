import React from 'react';

export type ErrorPreset =
  | 'AUTH_EXPIRED'
  | 'PLAYLIST_CREATION_FAILED'
  | 'RATE_LIMITED'
  | 'SEARCH_TIMEOUT'
  | 'NO_MATCHING_SONGS'
  | 'OFFLINE';

interface ErrorStateCardProps {
  preset?: ErrorPreset;
  title?: string;
  message?: string;
  details?: string;
  buttonText?: string;
  onAction?: () => void;
  icon?: string;
  className?: string;
}

export const ERROR_PRESETS: Record<ErrorPreset, { title: string; message: string; buttonText: string; icon: string }> = {
  AUTH_EXPIRED: {
    title: 'Reconnect Spotify',
    message: 'Your Spotify session expired. Reconnect to keep creating and saving playlists.',
    buttonText: 'Reconnect Spotify',
    icon: 'lock_reset',
  },
  PLAYLIST_CREATION_FAILED: {
    title: 'Couldn’t create playlist',
    message: 'Spotify didn’t save this playlist. Try again in a few seconds.',
    buttonText: 'Try Again',
    icon: 'playlist_add_check_circle',
  },
  RATE_LIMITED: {
    title: 'Spotify Rate Limit Reached',
    message: 'Spotify is temporarily rate-limiting API requests. Please wait a moment and try again.',
    buttonText: 'Try Again in a Few Seconds',
    icon: 'hourglass_bottom',
  },
  SEARCH_TIMEOUT: {
    title: 'Search is taking longer than usual',
    message: 'We’re still finding the best tracks for your playlist.',
    buttonText: 'Retry Search',
    icon: 'hourglass_empty',
  },
  NO_MATCHING_SONGS: {
    title: 'No songs matched that vibe',
    message: 'Try a different mood, activity, or artist combination.',
    buttonText: 'Try Another Prompt',
    icon: 'search_off',
  },
  OFFLINE: {
    title: 'You’re offline',
    message: 'Reconnect to continue searching and creating playlists.',
    buttonText: 'Retry',
    icon: 'wifi_off',
  },
};

export function resolveErrorProps(
  preset?: ErrorPreset,
  rawError?: any,
  overrideTitle?: string,
  overrideMessage?: string,
  overrideButtonText?: string
) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return ERROR_PRESETS.OFFLINE;
  }

  if (preset) {
    return ERROR_PRESETS[preset];
  }

  const errStr = typeof rawError === 'string' ? rawError : (rawError?.message || rawError?.error || '');
  const lower = errStr.toLowerCase();

  if (lower.includes('offline') || lower.includes('network') || lower.includes('failed to fetch')) {
    return ERROR_PRESETS.OFFLINE;
  }
  if (
    lower.includes('429') ||
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('quota_exceeded') ||
    lower.includes('quota exceeded') ||
    lower.includes('too many requests')
  ) {
    return ERROR_PRESETS.RATE_LIMITED;
  }
  if (
    lower.includes('expired') ||
    lower.includes('requires_auth') ||
    lower.includes('no_credentials') ||
    lower.includes('unauthorized') ||
    lower.includes('401')
  ) {
    return ERROR_PRESETS.AUTH_EXPIRED;
  }
  if (
    lower.includes('create') ||
    lower.includes('creation') ||
    lower.includes('save') ||
    lower.includes('invalid_response')
  ) {
    return ERROR_PRESETS.PLAYLIST_CREATION_FAILED;
  }
  if (
    lower.includes('no_results') ||
    lower.includes('no songs') ||
    lower.includes('no matching') ||
    lower.includes('vibe')
  ) {
    return ERROR_PRESETS.NO_MATCHING_SONGS;
  }
  if (
    lower.includes('timeout') ||
    lower.includes('longer') ||
    lower.includes('search') ||
    lower.includes('500') ||
    lower.includes('504')
  ) {
    return ERROR_PRESETS.SEARCH_TIMEOUT;
  }

  return {
    title: overrideTitle || ERROR_PRESETS.PLAYLIST_CREATION_FAILED.title,
    message: overrideMessage || ERROR_PRESETS.PLAYLIST_CREATION_FAILED.message,
    buttonText: overrideButtonText || ERROR_PRESETS.PLAYLIST_CREATION_FAILED.buttonText,
    icon: 'error_outline',
  };
}

export const ErrorStateCard: React.FC<ErrorStateCardProps> = ({
  preset,
  title: customTitle,
  message: customMessage,
  details: customDetails,
  buttonText: customButtonText,
  onAction,
  icon: customIcon,
  className = '',
}) => {
  const resolved = resolveErrorProps(preset, customDetails || customMessage, customTitle, customMessage, customButtonText);
  const displayTitle = customTitle || resolved.title;
  const displayMessage = customMessage || resolved.message;
  const displayButtonText = customButtonText || resolved.buttonText;
  const displayIcon = customIcon || resolved.icon;

  return (
    <div
      className={`bg-[#181818] border border-[#282828] rounded-3xl p-8 text-center max-w-md mx-auto shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-200 ${className}`}
    >
      <div className="w-16 h-16 rounded-full bg-[#1db954]/10 border border-[#1db954]/20 flex items-center justify-center mx-auto text-[#1db954]">
        <span className="material-symbols-outlined text-3xl font-light">{displayIcon}</span>
      </div>

      <div className="space-y-2">
        <h3 className="text-xl font-extrabold text-white tracking-tight">{displayTitle}</h3>
        <p className="text-sm text-[#b3b3b3] leading-relaxed max-w-sm mx-auto">{displayMessage}</p>
      </div>

      {customDetails && (
        <details className="text-left bg-[#121212] border border-white/5 rounded-2xl p-3 text-xs text-[#888] space-y-1 group">
          <summary className="cursor-pointer text-[#aaa] hover:text-white transition-colors font-medium select-none flex items-center justify-between">
            <span>Technical Details</span>
            <span className="material-symbols-outlined text-sm group-open:rotate-180 transition-transform">expand_more</span>
          </summary>
          <pre className="mt-2 p-2 bg-black/40 rounded-lg text-[10px] text-[#ff8888] overflow-x-auto whitespace-pre-wrap font-mono break-all leading-normal">
            {customDetails}
          </pre>
        </details>
      )}

      {onAction && (
        <div className="pt-2">
          <button
            onClick={onAction}
            className="w-full sm:w-auto px-8 py-3 bg-[#1db954] hover:bg-[#1ed760] text-black font-extrabold text-sm rounded-full transition-all shadow-lg hover:scale-105 active:scale-95 cursor-pointer"
          >
            {displayButtonText}
          </button>
        </div>
      )}
    </div>
  );
};
