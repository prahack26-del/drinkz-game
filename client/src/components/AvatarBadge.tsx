import React from 'react';
import { Crown, Flame, Ghost, Skull, Sparkles, Star, User, Zap } from 'lucide-react';

export const AVATAR_OPTIONS = [
  { id: 'user', label: 'Clássico' },
  { id: 'zap', label: 'Raio' },
  { id: 'crown', label: 'Coroa' },
  { id: 'flame', label: 'Fogo' },
  { id: 'ghost', label: 'Fantasma' },
  { id: 'skull', label: 'Caveira' },
  { id: 'sparkles', label: 'Brilho' },
  { id: 'star', label: 'Estrela' }
] as const;

interface AvatarBadgeProps {
  avatar?: string;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
}

export const AvatarBadge: React.FC<AvatarBadgeProps> = ({
  avatar = 'user',
  size = 'md',
  active = false
}) => {
  const dims =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const iconSize =
    size === 'sm' ? 'w-3.5 h-3.5' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';

  const renderIcon = () => {
    switch (avatar) {
      case 'zap':
        return <Zap className={iconSize} />;
      case 'crown':
        return <Crown className={iconSize} />;
      case 'flame':
        return <Flame className={iconSize} />;
      case 'ghost':
        return <Ghost className={iconSize} />;
      case 'skull':
        return <Skull className={iconSize} />;
      case 'sparkles':
        return <Sparkles className={iconSize} />;
      case 'star':
        return <Star className={iconSize} />;
      default:
        return <User className={iconSize} />;
    }
  };

  return (
    <div
      className={`${dims} rounded-full flex items-center justify-center shrink-0 border transition-colors ${
        active
          ? 'bg-white text-black border-white'
          : 'bg-neutral-900 text-neutral-200 border-white/15'
      }`}
    >
      {renderIcon()}
    </div>
  );
};
