import React from 'react';
import type { ThemePalette } from '../lib/themeEngine';

interface ThemeAutoIconProps {
  palette: ThemePalette;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

export const ThemeAutoIcon: React.FC<ThemeAutoIconProps> = ({
  palette,
  name,
  size = 'md',
}) => {
  const initial = (name.trim().charAt(0) || 'Т').toUpperCase();
  const dims =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl'
      : size === 'lg'
        ? 'w-12 h-12 rounded-2xl'
        : 'w-11 h-11 rounded-xl';
  const badgeText =
    size === 'sm' ? 'text-[10px]' : size === 'lg' ? 'text-xs' : 'text-[11px]';

  return (
    <div
      aria-hidden="true"
      className={`${dims} relative shrink-0 overflow-hidden border shadow-xs flex items-end justify-end p-1`}
      style={{
        background: `linear-gradient(145deg, ${palette.bg} 0%, ${palette.accentSoft} 55%, ${palette.accent} 100%)`,
        borderColor: 'rgba(15, 23, 42, 0.08)',
      }}
    >
      {/* Miniature UI surface card inside the auto icon */}
      <span
        className="absolute left-1.5 top-1.5 right-2.5 bottom-2.5 rounded-[5px] border flex flex-col justify-between p-1"
        style={{
          backgroundColor: palette.surface,
          borderColor: 'rgba(15, 23, 42, 0.08)',
        }}
      >
        <span
          className="h-1 w-2/3 rounded-full"
          style={{ backgroundColor: palette.accent }}
        />
        <span
          className="h-0.5 w-full rounded-full opacity-35"
          style={{ backgroundColor: palette.text }}
        />
      </span>

      {/* Accent badge corner with theme initial */}
      <span
        className={`relative z-10 w-4.5 h-4.5 rounded-full flex items-center justify-center font-bold leading-none shadow-xs ${badgeText}`}
        style={{
          backgroundColor: palette.accent,
          color: '#ffffff',
        }}
      >
        {initial}
      </span>
    </div>
  );
};
