import React, { useState } from 'react';
import { Plus, RotateCcw, Tag, Trash2 } from 'lucide-react';
import {
  PIN_COLOR_PRESETS,
  PIN_DISPLAY_OPTIONS,
  PIN_TARGET_OPTIONS,
  type PinConfig,
  type PinDisplayMode,
  type PinTarget,
} from '../lib/pinsStore';
import { CustomSelect } from './CustomSelect';

interface PinsManagerSectionProps {
  pins: PinConfig[];
  subjects: string[];
  ignoredTasksCount: number;
  onChangePins: (next: PinConfig[]) => void;
  onResetPins: () => void;
  onRestoreIgnoredTasks: () => void;
}

export const PinsManagerSection: React.FC<PinsManagerSectionProps> = ({
  pins,
  subjects,
  ignoredTasksCount,
  onChangePins,
  onResetPins,
  onRestoreIgnoredTasks,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const updatePin = (id: string, patch: Partial<PinConfig>) => {
    onChangePins(pins.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removePin = (id: string) => {
    onChangePins(pins.filter((p) => p.id !== id));
    if (expandedId === id) setExpandedId(null);
  };

  const addPin = () => {
    const newId = `pin-custom-${Date.now()}`;
    const color = PIN_COLOR_PRESETS[pins.length % PIN_COLOR_PRESETS.length];
    const nextPin: PinConfig = {
      id: newId,
      label: 'Новый пин',
      color,
      display: 'both',
      target: 'custom',
      subjectMatch: '',
      builtIn: false,
    };
    onChangePins([...pins, nextPin]);
    setExpandedId(newId);
  };

  return (
    <section className="app-surface border rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Tag className="w-5 h-5 app-accent-text shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Пины и цветовые метки</h2>
            <p className="mt-1 text-xs app-text-muted leading-relaxed">
              Настройте цвет, название и отображение меток «Лекция, Практика, Лаб., Экзамен, Дедлайн» или добавьте свои — их можно привязать к конкретному предмету.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onResetPins}
            className="inline-flex items-center gap-1.5 rounded-xl border app-border px-3 py-1.5 text-xs font-medium app-text-muted hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Сбросить
          </button>
          <button
            type="button"
            onClick={addPin}
            className="inline-flex items-center gap-1.5 rounded-xl app-btn-primary px-3 py-1.5 text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить пин
          </button>
        </div>
      </div>

      <datalist id="pin-subjects-datalist">
        {subjects.map((sub) => (
          <option key={sub} value={sub} />
        ))}
      </datalist>

      {pins.length === 0 ? (
        <div className="rounded-xl border app-border app-surface-muted p-4 text-center text-xs app-text-muted">
          Все пины удалены. Добавьте новый или нажмите «Сбросить», чтобы вернуть стандартные.
        </div>
      ) : (
        <div className="divide-y app-border rounded-xl border app-border overflow-visible">
          {pins.map((pin) => {
            const isOpen = expandedId === pin.id;
            const displayLabel =
              PIN_DISPLAY_OPTIONS.find((o) => o.value === pin.display)?.label ?? 'Точка и название';

            return (
              <div key={pin.id} className="p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : pin.id)}
                    className="flex-1 min-w-0 flex flex-wrap items-center gap-2 text-left"
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-medium border app-border ${
                        pin.display === 'hidden' ? 'opacity-45 line-through' : ''
                      }`}
                    >
                      {pin.display !== 'badge' && (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: pin.color }}
                        />
                      )}
                      {pin.display !== 'dot' && (
                        <span style={{ color: pin.display === 'hidden' ? undefined : pin.color }}>
                          {pin.label || 'Без названия'}
                        </span>
                      )}
                      {pin.display === 'dot' && (
                        <span className="app-text-muted">{pin.label || 'Без названия'}</span>
                      )}
                    </span>

                    <span className="text-[11px] app-text-muted truncate">
                      {displayLabel}
                      {pin.subjectMatch ? ` · ${pin.subjectMatch}` : ' · все предметы'}
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : pin.id)}
                      className="rounded-lg border app-border px-2.5 py-1 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      {isOpen ? 'Готово' : 'Изменить'}
                    </button>
                    <button
                      type="button"
                      onClick={() => removePin(pin.id)}
                      aria-label={`Удалить пин ${pin.label}`}
                      title="Удалить пин"
                      className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg app-text-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="pt-3 border-t app-border grid grid-cols-1 sm:grid-cols-2 gap-3 anim-fade-slide">
                    <div>
                      <label className="block text-[11px] font-medium app-text-muted mb-1">
                        Название
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={pin.label}
                        onChange={(e) => updatePin(pin.id, { label: e.target.value })}
                        placeholder="Например: Семинар"
                        className="w-full rounded-xl border app-border app-surface-muted px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                      />
                    </div>

                    <CustomSelect
                      label="Отображение"
                      value={pin.display}
                      options={PIN_DISPLAY_OPTIONS}
                      onChange={(v) => updatePin(pin.id, { display: v as PinDisplayMode })}
                    />

                    <CustomSelect
                      label="К чему относится"
                      value={pin.target}
                      options={PIN_TARGET_OPTIONS}
                      onChange={(v) => updatePin(pin.id, { target: v as PinTarget })}
                    />

                    <div>
                      <label className="block text-[11px] font-medium app-text-muted mb-1">
                        Привязка к предмету (необязательно)
                      </label>
                      <input
                        type="text"
                        list="pin-subjects-datalist"
                        maxLength={120}
                        value={pin.subjectMatch}
                        onChange={(e) => updatePin(pin.id, { subjectMatch: e.target.value })}
                        placeholder="Пусто — для всех предметов"
                        className="w-full rounded-xl border app-border app-surface-muted px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <span className="block text-[11px] font-medium app-text-muted mb-1.5">
                        Цвет метки
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="color"
                          value={pin.color}
                          onChange={(e) => updatePin(pin.id, { color: e.target.value })}
                          aria-label="Выбрать произвольный цвет"
                          className="w-8 h-8 rounded-lg border app-border cursor-pointer bg-transparent p-0.5 shrink-0"
                        />
                        {PIN_COLOR_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => updatePin(pin.id, { color: preset })}
                            aria-label={`Цвет ${preset}`}
                            className={`w-6 h-6 rounded-full transition-transform ${
                              pin.color.toLowerCase() === preset.toLowerCase()
                                ? 'scale-110 ring-2 ring-offset-2 ring-[var(--app-accent)]'
                                : 'hover:scale-105'
                            }`}
                            style={{ backgroundColor: preset }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {ignoredTasksCount > 0 && (
        <div className="pt-3 border-t app-border flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="app-text-muted">
            Скрытых заданий из ЛМС (удалены как «не для меня»): <strong className="font-mono tabular-nums text-[var(--app-text)]">{ignoredTasksCount}</strong>
          </span>
          <button
            type="button"
            onClick={onRestoreIgnoredTasks}
            className="font-medium app-accent-text hover:underline whitespace-nowrap"
          >
            Вернуть при следующей синхронизации
          </button>
        </div>
      )}
    </section>
  );
};
