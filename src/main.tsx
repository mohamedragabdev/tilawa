import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource/amiri-quran/400.css';
import './styles/index.css';
import { App } from './app/App';
import { boot } from './app/boot';
import { registerSW } from 'virtual:pwa-register';

if (import.meta.env.PROD) {
  registerSW({ immediate: true });
}

const container = document.getElementById('root');
if (!container) throw new Error('Root container #root was not found.');

const root = createRoot(container);

void boot()
  .then(({ quran }) => {
    root.render(
      <StrictMode>
        <App quran={quran} />
      </StrictMode>,
    );
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'خطأ غير معروف';
    root.render(
      <StrictMode>
        <div className="grid min-h-dvh place-content-center gap-4 bg-canvas p-6 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-danger-soft text-danger">
            <span className="text-2xl">!</span>
          </div>
          <h1 className="text-xl font-bold text-ink">تعذّر تشغيل تلاوة</h1>
          <p className="mx-auto max-w-md text-sm leading-7 text-muted">{message}</p>
          <p className="text-xs text-muted">تأكّد من أن ملفات التطبيق مكتملة ثم أعد تحميل الصفحة.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mx-auto h-11 rounded-xl bg-brand px-5 font-medium text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      </StrictMode>,
    );
  });
