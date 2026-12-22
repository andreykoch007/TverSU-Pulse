import React, { useMemo } from 'react';

interface SnowOverlayProps {
  active: boolean;
}

const SnowflakeCrystal: React.FC<{ variant: number }> = ({ variant }) => {
  if (variant === 0) {
    // Classic dendritic 6-pointed snowflake
    return (
      <svg viewBox="0 0 32 32" fill="none" className="snowflake-svg" aria-hidden="true">
        <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 2v28M3.9 9l24.2 14M28.1 9L3.9 23" />
          <path d="M16 6l-3-2.5M16 6l3-2.5M16 10l-3.2-2.2M16 10l3.2-2.2" />
          <path d="M16 26l-3 2.5M16 26l3 2.5M16 22l-3.2 2.2M16 22l3.2 2.2" />
          <path d="M7.3 11l-0.7-3.8M7.3 11l-3.7 1.2M24.7 21l0.7 3.8M24.7 21l3.7-1.2" />
          <path d="M24.7 11l0.7-3.8M24.7 11l3.7 1.2M7.3 21l-0.7 3.8M7.3 21l-3.7-1.2" />
        </g>
        <circle cx="16" cy="16" r="2" fill="currentColor" />
      </svg>
    );
  }
  if (variant === 1) {
    // Delicate star-crystal snowflake
    return (
      <svg viewBox="0 0 32 32" fill="none" className="snowflake-svg" aria-hidden="true">
        <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 3v26M4.7 9.5l22.6 13M27.3 9.5l-22.6 13" />
          <polygon points="16,10.5 20.8,13.2 20.8,18.8 16,21.5 11.2,18.8 11.2,13.2" fill="currentColor" fillOpacity="0.18" />
          <path d="M16 7.5l-2.4-2M16 7.5l2.4-2M16 24.5l-2.4 2M16 24.5l2.4 2" />
        </g>
      </svg>
    );
  }
  // Fine lacy fern snowflake
  return (
    <svg viewBox="0 0 32 32" fill="none" className="snowflake-svg" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
        <path d="M16 3.5v25M5.2 9.7l21.6 12.6M26.8 9.7L5.2 22.3" />
        <path d="M16 7.5l-2.8-1.8M16 7.5l2.8-1.8M16 24.5l-2.8 1.8M16 24.5l2.8 1.8" />
        <path d="M9.6 12.2l-0.4-3M9.6 12.2l-2.9 0.9M22.4 19.8l0.4 3M22.4 19.8l2.9-0.9" />
        <path d="M22.4 12.2l0.4-3M22.4 12.2l2.9 0.9M9.6 19.8l-0.4 3M9.6 19.8l-2.9-0.9" />
      </g>
    </svg>
  );
};

export const SnowOverlay: React.FC<SnowOverlayProps> = ({ active }) => {
  const flakes = useMemo(() => {
    return Array.from({ length: 20 }, (_, i) => {
      const seed = (i * 41) % 100;
      const size = 13 + (i % 4) * 5;
      const left = `${(i * 5.1 + (seed % 7)) % 98}%`;
      const duration = `${12 + (i % 6) * 2.6}s`;
      const delay = `${-((i * 1.9) % 14)}s`;
      const variant = i % 3;
      const opacity = 0.65 + (i % 4) * 0.08;
      return { id: i, size, left, duration, delay, variant, opacity };
    });
  }, []);

  if (!active) return null;

  return (
    <div aria-hidden="true" className="snow-layer">
      {flakes.map((f) => (
        <span
          key={f.id}
          className="snowflake"
          style={{
            width: `${f.size}px`,
            height: `${f.size}px`,
            left: f.left,
            opacity: f.opacity,
            animationDuration: f.duration,
            animationDelay: f.delay,
          }}
        >
          <SnowflakeCrystal variant={f.variant} />
        </span>
      ))}
    </div>
  );
};
