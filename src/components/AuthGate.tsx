import React, { useState } from 'react';
import { BellRing, CalendarDays, Laptop, RefreshCw, ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { PWAInstallButton } from './PWAInstallButton';
import { TverSULogo } from './TverSULogo';

export const AuthGate: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось выполнить вход.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Окно входа было закрыто до завершения авторизации.');
      } else if (msg.includes('popup-blocked')) {
        setError('Браузер заблокировал всплывающее окно входа. Разрешите всплывающие окна для этого сайта.');
      } else {
        setError('Ошибка входа через Google. Попробуйте ещё раз.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full border-b app-border bg-white dark:bg-[#111827]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center whitespace-nowrap shrink-0">
            <TverSULogo variant="full" />
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-7">
            <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
              Тверской государственный университет
            </p>
            <h1 className="mt-3 text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight leading-[1.15] text-balance">
              Задания ЛМС ТвГУ и расписание в одном рабочем окне
            </h1>
            <p className="mt-4 text-base text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
              Подключите ссылку экспорта календаря из ЛМС ТвГУ и расписание университета. Дедлайны, пары и прямые ссылки на задания синхронизируются в реальном времени между компьютером и телефоном.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 border-t app-border pt-7">
              <div className="flex items-start gap-3">
                <RefreshCw className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold">Синхронизация в реальном времени</h2>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    Отметили сдачу на телефоне — на ПК статус обновился мгновенно.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <BellRing className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold">Уведомления о дедлайнах</h2>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    Напоминания за 24 часа, 3 часа, 1 час и при просрочке сдачи.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <CalendarDays className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold">Университетское расписание</h2>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    Импорт календаря с сайта по ссылке .ics или файлом, вид недели и дня.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Laptop className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold">Отдельное окно на ПК и iOS/Android</h2>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    Устанавливается как приложение и поддерживает компактное окно поверх окон.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-white dark:bg-[#111827] border app-border rounded-xl p-7">
              <h2 className="text-xl font-semibold tracking-tight">Вход в личный кабинет</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Используйте свой аккаунт Google, чтобы сохранять задания, настройки календарей и синхронизировать их между устройствами.
              </p>

              <button
                type="button"
                onClick={handleSignIn}
                disabled={loading}
                className="mt-6 w-full inline-flex items-center justify-center gap-3 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white px-4 py-3 text-sm font-medium transition-colors min-h-[46px]"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.805 10.023H12v3.955h5.617c-.242 1.275-.967 2.355-2.063 3.078v2.56h3.337c1.953-1.797 3.078-4.445 3.078-7.593 0-.664-.06-1.305-.164-2Z"
                  />
                  <path
                    fill="currentColor"
                    d="M12 22c2.789 0 5.125-.922 6.832-2.496l-3.337-2.56c-.922.621-2.105.984-3.495.984-2.688 0-4.965-1.812-5.777-4.25H2.773v2.64C4.473 19.699 7.965 22 12 22Z"
                  />
                  <path
                    fill="currentColor"
                    d="M6.223 13.678A5.996 5.996 0 0 1 5.906 12c0-.582.102-1.148.317-1.678v-2.64H2.773A9.994 9.994 0 0 0 2 12c0 1.613.387 3.14 1.073 4.318l3.15-2.64Z"
                  />
                  <path
                    fill="currentColor"
                    d="M12 6.072c1.516 0 2.875.52 3.949 1.543l2.96-2.96C17.121 2.988 14.785 2 12 2 7.965 2 4.473 4.301 2.773 7.682l3.45 2.64C7.035 7.884 9.312 6.072 12 6.072Z"
                  />
                </svg>
                <span>{loading ? 'Выполняется вход…' : 'Войти через Google'}</span>
              </button>

              {error && (
                <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}

              <div className="mt-6 pt-5 border-t app-border flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                <span>
                  Ваши ссылки на календари и список заданий привязаны только к вашему аккаунту. Маркер доступа Canvas ЛМС ТвГУ не сохраняется на сервере.
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
