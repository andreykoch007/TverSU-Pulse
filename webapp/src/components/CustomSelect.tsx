import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface CustomSelectOption {
  value: string;
  label: string;
  meta?: string;
  dotColor?: string;
}

interface CustomSelectProps {
  value: string;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  searchable?: boolean;
  className?: string;
  disabled?: boolean;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  options,
  onChange,
  label,
  placeholder = 'Выберите…',
  searchable = false,
  className = '',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || (o.meta && o.meta.toLowerCase().includes(q)),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    if (searchable) {
      window.setTimeout(() => searchRef.current?.focus(), 40);
    }
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, searchable]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <span className="block text-xs font-medium app-text-muted mb-1.5">{label}</span>
      )}
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[40px] flex items-center justify-between gap-2 rounded-xl border app-surface px-3.5 py-2 text-left text-sm transition-all hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:opacity-55"
      >
        <span className="flex items-center gap-2 min-w-0">
          {selected?.dotColor && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: selected.dotColor }}
            />
          )}
          <span className="truncate font-medium">
            {selected ? selected.label : placeholder}
          </span>
          {selected?.meta && (
            <span className="text-xs font-mono tabular-nums app-text-muted shrink-0">
              {selected.meta}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 app-text-muted shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-40 rounded-xl border app-surface shadow-xl overflow-hidden anim-dropdown-in min-w-[200px]"
        >
          {searchable && options.length > 5 && (
            <div className="p-2 border-b app-border relative">
              <Search className="w-3.5 h-3.5 app-text-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Найти…"
                className="w-full rounded-lg border app-border app-surface-muted pl-8 pr-7 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Очистить"
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 app-text-muted"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          <ul className="max-h-64 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3.5 py-3 text-xs app-text-muted text-center">
                Ничего не найдено
              </li>
            ) : (
              filtered.map((opt) => {
                const active = opt.value === value;
                return (
                  <li key={opt.value}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm transition-colors ${
                        active
                          ? 'app-accent-soft font-medium'
                          : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {opt.dotColor && (
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: opt.dotColor }}
                          />
                        )}
                        <span className="truncate">{opt.label}</span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        {opt.meta && (
                          <span className="text-xs font-mono tabular-nums app-text-muted">
                            {opt.meta}
                          </span>
                        )}
                        {active && <Check className="w-4 h-4 shrink-0" />}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
};
