import { useState } from 'react';
import { getAuthenticatedMediaUrl } from '../lib/apiClient';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  accentColor?: string;
  statusRing?: 'unseen' | 'seen' | 'none';
  isOnline?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getFallbackBg(name: string, accent?: string): string {
  if (accent) return accent;
  const palette = ['#0A7E5A', '#1E40AF', '#0F766E', '#B45309', '#4338CA', '#9F1239'];
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return palette[sum % palette.length];
}

export function Avatar({
  name,
  src,
  size = 'md',
  accentColor,
  statusRing = 'none',
  isOnline = false,
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const resolvedUrl = getAuthenticatedMediaUrl(src);

  const ringClass =
    statusRing === 'unseen'
      ? 'ring-2 ring-emerald-600 dark:ring-emerald-400 ring-offset-2 ring-offset-white dark:ring-offset-[#111B21]'
      : statusRing === 'seen'
        ? 'ring-2 ring-slate-300 dark:ring-slate-600 ring-offset-2 ring-offset-white dark:ring-offset-[#111B21]'
        : '';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} ${ringClass} rounded-full overflow-hidden flex items-center justify-center font-display font-semibold text-white select-none`}
        style={{
          backgroundColor:
            resolvedUrl && !failed ? undefined : getFallbackBg(name, accentColor),
        }}
      >
        {resolvedUrl && !failed ? (
          <img
            src={resolvedUrl}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{getInitials(name)}</span>
        )}
      </div>
      {isOnline && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-[#111B21]"
        />
      )}
    </div>
  );
}
