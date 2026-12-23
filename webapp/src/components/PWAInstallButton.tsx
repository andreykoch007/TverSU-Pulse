import React, { useState } from 'react';
import { Download, MonitorSmartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex items-center gap-2 rounded-lg border app-border bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 min-h-[40px]'
            : 'w-full inline-flex items-center justify-center gap-2 rounded-lg border app-border bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0 min-h-[42px]'
        }
      >
        {isInstallable ? (
          <Download className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
        ) : (
          <MonitorSmartphone className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
        )}
        <span>{isInstallable ? 'Установить приложение' : 'На рабочий стол / телефон'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white dark:bg-[#111827] border app-border p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <h3 id="pwa-guide-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isIOS ? 'Установка на iPhone и iPad' : 'Установка на ПК и телефон'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Закрыть"
                className="p-1.5 -m-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>Нажмите кнопку «Поделиться» в нижней панели Safari.</li>
                <li>Прокрутите список и выберите «На экран “Домой”».</li>
                <li>Подтвердите добавление — иконка «ТвГУ Пульс» появится рядом с обычными приложениями.</li>
              </ol>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <p>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">Windows / macOS (Chrome, Edge):</strong>{' '}
                  откройте меню браузера (три точки) и выберите «Установить ТвГУ Пульс» или значок монитора в адресной строке. Приложение откроется в отдельном окне без вкладок.
                </p>
                <p>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">Android (Chrome):</strong>{' '}
                  нажмите меню браузера и выберите «Добавить на главный экран» / «Установить приложение».
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-blue-700 hover:bg-blue-800 text-white py-2.5 text-sm font-medium transition-colors"
            >
              Понятно
            </button>
          </div>
        </div>
      )}
    </>
  );
};
