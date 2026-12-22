import React from 'react';

interface TverSULogoProps {
  variant?: 'full' | 'mark';
  className?: string;
}

export const TverSULogo: React.FC<TverSULogoProps> = ({
  variant = 'full',
  className = '',
}) => {
  const mark = (
    <svg
      viewBox="0 0 64 68"
      fill="none"
      aria-hidden="true"
      className={variant === 'mark' ? 'w-7 h-7 shrink-0' : 'w-8 h-9 shrink-0'}
    >
      {/* Top open-book chevron */}
      <path
        d="M8 10H22L32 17.5L42 10H56"
        className="stroke-[#E30647] dark:stroke-[#FB4F78]"
        strokeWidth="5.2"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      {/* Inner T arms and stems */}
      <path
        d="M8 23H26.5V50"
        className="stroke-[#2B3E98] dark:stroke-[#6D8EFF]"
        strokeWidth="5"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M56 23H37.5V50"
        className="stroke-[#2B3E98] dark:stroke-[#6D8EFF]"
        strokeWidth="5"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      {/* Outer shield base */}
      <path
        d="M8 33.5V52.5L32 63L56 52.5V33.5"
        className="stroke-[#2B3E98] dark:stroke-[#6D8EFF]"
        strokeWidth="5"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );

  if (variant === 'mark') {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`} role="img" aria-label="ТвГУ">
        {mark}
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      {mark}
      <span className="flex flex-col text-[11.5px] leading-[1.16] font-semibold tracking-[-0.01em] text-slate-900 dark:text-slate-100 whitespace-nowrap">
        <span>Тверской</span>
        <span>государственный</span>
        <span>университет</span>
      </span>
    </span>
  );
};
