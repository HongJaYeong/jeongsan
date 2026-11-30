import React from 'react';
import type { Member } from '../types';

interface MemberAvatarProps {
  member: Pick<Member, 'name' | 'color' | 'emoji'>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

export const MemberAvatar: React.FC<MemberAvatarProps> = ({ member, size = 'md' }) => {
  const sizeClass =
    size === 'xs'
      ? 'h-6 w-6 text-xs'
      : size === 'sm'
        ? 'h-8 w-8 text-sm'
        : size === 'lg'
          ? 'h-12 w-12 text-lg'
          : 'h-10 w-10 text-base';

  const display = member.emoji?.trim() || member.name.slice(0, 1) || '?';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-[#1B2A3D] select-none ${sizeClass}`}
      style={{ backgroundColor: member.color || '#DCF0FF' }}
      aria-hidden="true"
    >
      {display}
    </span>
  );
};
