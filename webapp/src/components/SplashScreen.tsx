import React, { useEffect, useState } from 'react';
import { getFirstName } from '../lib/dateUtils';
import { TverSULogo } from './TverSULogo';

interface SplashScreenProps {
  name?: string | null;
  visible: boolean;
  onFinish: () => void;
}

const SPLASH_SLOT_STORAGE_PREFIX = 'tversu_pulse_splash_slot_';

export function getTimeOfDayGreeting(now: Date = new Date()): { slotKey: string; greeting: string } {
  const hour = now.getHours();
  let slot: 'morning' | 'afternoon' | 'evening' | 'night';
  let greeting: string;

  if (hour >= 5 && hour < 12) {
    slot = 'morning';
    greeting = 'Доброе утро';
  } else if (hour >= 12 && hour < 18) {
    slot = 'afternoon';
    greeting = 'Добрый день';
  } else if (hour >= 18 && hour < 23) {
    slot = 'evening';
    greeting = 'Добрый вечер';
  } else {
    slot = 'night';
    greeting = 'Доброй ночи';
  }

  // Shift date back by 5h so 23:00-04:59 counts as a single night period
  const logical = new Date(now.getTime() - 5 * 60 * 60 * 1000);
  const yyyy = logical.getFullYear();
  const mm = String(logical.getMonth() + 1).padStart(2, '0');
  const dd = String(logical.getDate()).padStart(2, '0');

  return {
    slotKey: `${yyyy}-${mm}-${dd}:${slot}`,
    greeting,
  };
}

export function shouldShowSplashForSlot(uid: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const { slotKey } = getTimeOfDayGreeting();
    const last = window.localStorage.getItem(`${SPLASH_SLOT_STORAGE_PREFIX}${uid}`);
    return last !== slotKey;
  } catch {
    return true;
  }
}

export function markSplashShownForSlot(uid: string): void {
  if (typeof window === 'undefined') return;
  try {
    const { slotKey } = getTimeOfDayGreeting();
    window.localStorage.setItem(`${SPLASH_SLOT_STORAGE_PREFIX}${uid}`, slotKey);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ name, visible, onFinish }) => {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setExiting(false);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onFinish();
      return;
    }
    const exitTimer = window.setTimeout(() => setExiting(true), 1250);
    const doneTimer = window.setTimeout(() => onFinish(), 1700);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [visible, onFinish]);

  if (!visible) return null;

  const firstName = getFirstName(name);
  const { greeting } = getTimeOfDayGreeting();

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={() => {
        setExiting(true);
        window.setTimeout(onFinish, 180);
      }}
      style={{
        background: 'linear-gradient(145deg, var(--splash-bg-start), var(--splash-bg-end))',
      }}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 select-none cursor-pointer transition-opacity duration-400 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Ambient Sber-style radial glow */}
      <div
        aria-hidden="true"
        style={{ background: 'radial-gradient(circle, var(--splash-glow) 0%, transparent 70%)' }}
        className="w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full absolute pointer-events-none anim-splash-glow"
      />

      <div className="relative flex flex-col items-center text-center anim-splash-greeting">
        <div className="w-16 h-16 rounded-2xl bg-white/12 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-xl">
          <TverSULogo variant="mark" className="w-10 h-10 brightness-150" />
        </div>

        <h1
          className="mt-7 text-3xl sm:text-4xl font-bold tracking-tight text-white"
          style={{ textWrap: 'balance' }}
        >
          {greeting}, {firstName}
        </h1>
        <p className="mt-2.5 text-sm sm:text-base text-white/75">
          ТвГУ Пульс загружает ваше расписание и задания
        </p>
      </div>
    </div>
  );
};
