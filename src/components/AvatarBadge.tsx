import { useState } from 'react';
import type { AvatarId } from '../shared/types.ts';
import { getAvatarOption } from '../lib/avatars.ts';

interface AvatarBadgeProps {
  avatar: AvatarId;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarBadgeProps['size']>, string> = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-sm',
  md: 'w-11 h-11 text-base',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
};

export function AvatarBadge({
  avatar,
  name,
  size = 'md',
  className = '',
}: AvatarBadgeProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const opt = getAvatarOption(avatar);
  const initial = (name?.trim()[0] || opt.symbol || opt.label[0] || 'T').toUpperCase();

  return (
    <div
      className={`relative shrink-0 rounded-full overflow-hidden flex items-center justify-center select-none ${SIZE_CLASSES[size]} ${className}`}
      style={{ backgroundColor: opt.bg, color: opt.accent }}
      aria-label={name ? `Avatar de ${name}` : opt.label}
    >
      {opt.image && !imgFailed ? (
        <img
          src={opt.image}
          alt={name ? `Avatar de ${name}` : opt.label}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover scale-[1.15]"
        />
      ) : (
        <span className="font-display font-bold tracking-tight">{initial}</span>
      )}
    </div>
  );
}
