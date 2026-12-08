import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { QuranIndex } from '@/domain/quran';
import { QuranProvider } from '@/app/providers/QuranProvider';
import { AppShell } from '@/app/AppShell';
import { Toaster } from '@/components/ui/overlay';
import { Logo } from '@/components/brand/Logo';
import { AudioPlayerBar } from '@/features/listen/AudioPlayerBar';

const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const ReaderPage = lazy(() => import('@/features/reader/ReaderPage'));
const MushafPage = lazy(() => import('@/features/reader/MushafRoute'));
const ReaderBrowsePage = lazy(() => import('@/features/reader/ReaderBrowsePage'));
const LivePage = lazy(() => import('@/features/live/LivePage'));
const TestPage = lazy(() => import('@/features/test/TestPage'));
const ListenPage = lazy(() => import('@/features/listen/ListenPage'));
const HifzPage = lazy(() => import('@/features/hifz/HifzPage'));
const PlansPage = lazy(() => import('@/features/plans/PlansPage'));
const RevisionPage = lazy(() => import('@/features/revision/RevisionPage'));
const AnalyticsPage = lazy(() => import('@/features/analytics/AnalyticsPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const BackupPage = lazy(() => import('@/features/backup/BackupPage'));
const AboutPage = lazy(() => import('@/features/about/AboutPage'));
const NotFoundPage = lazy(() => import('@/features/about/NotFoundPage'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function RouteFallback() {
  return (
    <div className="grid min-h-[50dvh] place-content-center gap-3 text-center">
      <div className="flex justify-center">
        <Logo withText={false} />
      </div>
      <p className="text-sm text-muted">جارٍ تحميل القسم…</p>
    </div>
  );
}

export function App({ quran }: { quran: QuranIndex }) {
  return (
    <QuranProvider index={quran}>
      <BrowserRouter>
        <ScrollToTop />
        <AppShell>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/read" element={<ReaderBrowsePage />} />
              <Route path="/read/surah/:surah" element={<ReaderPage />} />
              <Route path="/read/page/:page" element={<ReaderPage />} />
              <Route path="/read/mushaf/:page" element={<MushafPage />} />
              <Route path="/read/juz/:juz" element={<ReaderPage />} />
              <Route path="/read/hizb/:hizb" element={<ReaderPage />} />
              <Route path="/read/rub/:rub" element={<ReaderPage />} />
              <Route path="/live" element={<LivePage />} />
              <Route path="/test" element={<TestPage />} />
              <Route path="/listen" element={<ListenPage />} />
              <Route path="/hifz" element={<HifzPage />} />
              <Route path="/plans" element={<PlansPage />} />
              <Route path="/revision" element={<RevisionPage />} />
              <Route path="/progress" element={<AnalyticsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/backup" element={<BackupPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/read/surah" element={<Navigate to="/read" replace />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </AppShell>
        <AudioPlayerBar />
        <Toaster />
      </BrowserRouter>
    </QuranProvider>
  );
}
