import React from 'react';

interface FestiveProps {
  active: boolean;
}

/**
 * Volumetric static snow blanket lying flat across the top edge of the mobile
 * bottom navigation bar and drooping softly only over the left and right edges.
 */
export const BottomSnowCap: React.FC<FestiveProps> = ({ active }) => {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-[8px] left-0 right-0 h-[22px] flex items-start overflow-visible z-40"
      style={{ filter: 'drop-shadow(0 2px 3px rgba(32, 86, 128, 0.18))' }}
    >
      {/* Left edge droop */}
      <svg
        viewBox="0 0 42 22"
        className="w-[42px] h-[22px] shrink-0 block"
      >
        <defs>
          <linearGradient id="nySnowEdgeL" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="62%" stopColor="#EDF7FD" />
            <stop offset="100%" stopColor="#C4E3F6" />
          </linearGradient>
        </defs>
        <path
          d="M0,4 C10,1.6 24,1.2 42,1.2 L42,11.6 C34,11.6 27,11.7 22,12.5 C16,13.6 12,17.8 8.5,19.4 C5.2,20.9 2.2,18.2 0,14.5 Z"
          fill="url(#nySnowEdgeL)"
        />
        <path
          d="M3,4.2 C12,2.8 25,2.5 42,2.5"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.92"
          fill="none"
        />
      </svg>

      {/* Straight, flat center snow blanket */}
      <svg
        viewBox="0 0 100 22"
        preserveAspectRatio="none"
        className="flex-1 h-[22px] -mx-[0.5px] block"
      >
        <defs>
          <linearGradient id="nySnowFlat" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="64%" stopColor="#EDF7FD" />
            <stop offset="100%" stopColor="#C5E4F6" />
          </linearGradient>
        </defs>
        <rect x="0" y="1.2" width="100" height="10.4" fill="url(#nySnowFlat)" />
        <line
          x1="0"
          y1="2.5"
          x2="100"
          y2="2.5"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          opacity="0.92"
        />
      </svg>

      {/* Right edge droop */}
      <svg
        viewBox="0 0 42 22"
        className="w-[42px] h-[22px] shrink-0 block"
      >
        <defs>
          <linearGradient id="nySnowEdgeR" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="62%" stopColor="#EDF7FD" />
            <stop offset="100%" stopColor="#C4E3F6" />
          </linearGradient>
        </defs>
        <path
          d="M42,4 C32,1.6 18,1.2 0,1.2 L0,11.6 C8,11.6 15,11.7 20,12.5 C26,13.6 30,17.8 33.5,19.4 C36.8,20.9 39.8,18.2 42,14.5 Z"
          fill="url(#nySnowEdgeR)"
        />
        <path
          d="M0,2.5 C17,2.5 30,2.8 39,4.2"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.92"
          fill="none"
        />
      </svg>
    </div>
  );
};

/**
 * Festive red & soft sky-blue garland with glowing bulbs, tiny glossy baubles,
 * and a subtle spruce branch tucked along the top bar.
 */
export const HeaderGarland: React.FC<FestiveProps> = ({ active }) => {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute left-0 right-0 top-0 h-[34px] overflow-hidden z-10"
    >
      <svg
        viewBox="0 0 900 38"
        preserveAspectRatio="xMidYMin slice"
        className="w-full h-full block"
      >
        {/* Subtle spruce branch accent tucked left-of-center */}
        <g transform="translate(8, 2)" opacity="0.88">
          <path d="M0,4 C18,6 34,9 52,14" stroke="#2c6f5d" strokeWidth="2" strokeLinecap="round" />
          <path d="M6,5 L14,0 M12,6 L22,1 M20,8 L30,3 M28,10 L38,5 M36,12 L46,7 M10,6 L14,13 M18,8 L23,15 M27,10 L33,17 M36,12 L42,19" stroke="#3c8a74" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="19" cy="7" r="2.2" fill="#d9324b" />
          <circle cx="24" cy="9" r="1.9" fill="#f05a70" />
          <circle cx="34" cy="11" r="2" fill="#7ec8f2" />
        </g>

        {/* Draped garland wire */}
        <path
          d="M0,4 Q90,26 180,6 T360,7 T540,6 T720,7 T900,4"
          stroke="rgba(78, 128, 162, 0.45)"
          strokeWidth="1.4"
          fill="none"
        />

        {/* Right spruce sprig */}
        <g transform="translate(840, 1)" opacity="0.86">
          <path d="M52,4 C34,6 18,9 0,14" stroke="#2c6f5d" strokeWidth="2" strokeLinecap="round" />
          <path d="M46,5 L38,0 M39,6 L29,1 M31,8 L21,3 M22,10 L12,5 M42,6 L38,13 M34,8 L29,15 M25,10 L19,17" stroke="#3c8a74" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="32" cy="8" r="2.2" fill="#d9324b" />
          <circle cx="27" cy="10" r="1.8" fill="#9bd6f5" />
        </g>

        {/* Hanging glowing bulbs & tiny baubles (alternating berry red & pale sky-blue) */}
        <g>
          {/* Left arch */}
          <circle cx="62" cy="14" r="3.4" fill="#e0455c" className="garland-bulb-a" />
          <circle cx="61" cy="13" r="1.1" fill="#ffd9df" />
          <line x1="94" y1="15" x2="94" y2="21" stroke="rgba(120,160,185,0.6)" strokeWidth="0.9" />
          <circle cx="94" cy="25" r="5" fill="#7ec8f2" />
          <circle cx="92.3" cy="23.3" r="1.5" fill="#e8f7ff" />
          <rect x="92" y="19" width="4" height="2" rx="0.6" fill="#d9324b" />
          <circle cx="132" cy="13" r="3.2" fill="#8fd0f5" className="garland-bulb-b" />

          {/* Center-left arch */}
          <circle cx="232" cy="11" r="3.2" fill="#e0455c" className="garland-bulb-b" />
          <line x1="274" y1="12" x2="274" y2="18" stroke="rgba(120,160,185,0.6)" strokeWidth="0.9" />
          <circle cx="274" cy="22" r="4.6" fill="#d9324b" />
          <circle cx="272.5" cy="20.4" r="1.4" fill="#ffc9d2" />
          <rect x="272" y="16" width="4" height="2" rx="0.6" fill="#bfe3f7" />
          <circle cx="318" cy="10" r="3.2" fill="#7ec8f2" className="garland-bulb-a" />

          {/* Center arch */}
          <circle cx="412" cy="10" r="3.2" fill="#8fd0f5" className="garland-bulb-a" />
          <line x1="452" y1="11" x2="452" y2="17" stroke="rgba(120,160,185,0.6)" strokeWidth="0.9" />
          <circle cx="452" cy="21" r="4.8" fill="#7ec8f2" />
          <circle cx="450.4" cy="19.4" r="1.5" fill="#ffffff" />
          <rect x="450" y="15" width="4" height="2" rx="0.6" fill="#d9324b" />
          <circle cx="496" cy="10" r="3.2" fill="#e0455c" className="garland-bulb-b" />

          {/* Center-right arch */}
          <circle cx="592" cy="11" r="3.2" fill="#7ec8f2" className="garland-bulb-b" />
          <line x1="636" y1="12" x2="636" y2="18" stroke="rgba(120,160,185,0.6)" strokeWidth="0.9" />
          <circle cx="636" cy="22" r="4.8" fill="#d9324b" />
          <circle cx="634.4" cy="20.4" r="1.4" fill="#ffd2da" />
          <rect x="634" y="16" width="4" height="2" rx="0.6" fill="#bfe3f7" />
          <circle cx="678" cy="10" r="3.2" fill="#e0455c" className="garland-bulb-a" />

          {/* Right arch */}
          <circle cx="770" cy="13" r="3.2" fill="#8fd0f5" className="garland-bulb-a" />
          <line x1="810" y1="14" x2="810" y2="20" stroke="rgba(120,160,185,0.6)" strokeWidth="0.9" />
          <circle cx="810" cy="24" r="4.6" fill="#7ec8f2" />
          <circle cx="808.5" cy="22.4" r="1.4" fill="#ffffff" />
          <rect x="808" y="18" width="4" height="2" rx="0.6" fill="#d9324b" />
        </g>
      </svg>
    </div>
  );
};

/**
 * Miniature pine branch with red berries and a tiny ice-blue bauble tucked on
 * the TverSU logo when New Year theme is enabled.
 */
export const LogoPineSprig: React.FC<FestiveProps> = ({ active }) => {
  if (!active) return null;

  return (
    <svg
      viewBox="0 0 36 22"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none absolute -top-2 -right-2.5 w-7 h-5 z-10"
    >
      <path d="M2,14 C10,11 20,9 32,10" stroke="#2c6f5d" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M7,12 L10,5 M13,11 L17,4 M20,10 L24,3 M26,10 L30,4 M10,12 L13,18 M18,11 L22,17 M25,11 L28,16"
        stroke="#3f9179"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="15" cy="11" r="2.2" fill="#d9324b" />
      <circle cx="20" cy="9.5" r="1.8" fill="#ef536b" />
      <circle cx="26" cy="15.5" r="3" fill="#7ec8f2" />
      <circle cx="25" cy="14.5" r="0.9" fill="#ffffff" />
    </svg>
  );
};
