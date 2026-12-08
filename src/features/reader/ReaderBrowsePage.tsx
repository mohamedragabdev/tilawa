import { useDeferredValue, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  Clock3,
  Hash,
  Layers,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, EmptyState } from '@/components/ui/primitives';
import { Input } from '@/components/ui/form';
import { cn } from '@/lib/cn';
import { toArabicDigits } from '@/domain/quran/arabic';
import { formatDate } from '@/lib/date';
import { listBookmarks } from '@/infrastructure/db/repositories/bookmarks-repository';
import {
  getLastReading,
  listReadingHistory,
} from '@/infrastructure/db/repositories/reading-repository';

type BrowseTab = 'surahs' | 'juz' | 'hizb' | 'pages' | 'bookmarks' | 'history';

const TABS: Array<{ id: BrowseTab; label: string; icon: typeof BookOpen }> = [
  { id: 'surahs', label: 'السور', icon: BookOpen },
  { id: 'juz', label: 'الأجزاء', icon: Layers },
  { id: 'hizb', label: 'الأحزاب', icon: Hash },
  { id: 'pages', label: 'الصفحات', icon: BookOpen },
  { id: 'bookmarks', label: 'العلامات', icon: Bookmark },
  { id: 'history', label: 'السجل', icon: Clock3 },
];

function ContinueReading() {
  const qi = useQuran();
  const last = useLiveQuery(() => getLastReading(), []);
  if (last === undefined) return null;
  if (last === null) {
    return (
      <Card className="mb-5 overflow-hidden border-brand/30 bg-brand-soft/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-brand-ink">ابدأ رحلتك مع المصحف</p>
            <p className="mt-1 text-sm text-ink-soft">
              افتح سورة الفاتحة أو تابع من حيث توقفت. تُحفظ مواضع القراءة على جهازك فقط.
            </p>
          </div>
          <Link
            to="/read/surah/1"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-medium text-white"
          >
            ابدأ بالفاتحة
            <ChevronLeft className="size-4" />
          </Link>
        </div>
      </Card>
    );
  }
  const surah = qi.requireSurah(last.surah);
  return (
    <Card className="mb-5 overflow-hidden border-brand/30 bg-brand-soft/60 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-brand-ink">متابعة القراءة</p>
          <p className="mt-1 truncate text-lg font-bold text-ink">
            سورة {surah.name}{' '}
            <span className="text-sm font-normal text-muted">
              · الآية {toArabicDigits(last.ayah)}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-muted">
            صفحة {toArabicDigits(last.page)} · {formatDate(last.updatedAt)}
          </p>
        </div>
        <Link
          to={`/read/surah/${last.surah}?ayah=${last.ayah}`}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-medium text-white"
        >
          متابعة
          <ChevronLeft className="size-4" />
        </Link>
      </div>
    </Card>
  );
}

function SurahGrid({ onSearch }: { onSearch: (term: string) => void }) {
  const qi = useQuran();
  const [term, setTerm] = useState('');
  const filtered = useMemo(() => {
    const query = term.trim();
    if (!query) return qi.surahs;
    return qi.surahs.filter(
      (surah) =>
        surah.name.includes(query) ||
        surah.en.toLowerCase().includes(query.toLowerCase()) ||
        String(surah.id) === query,
    );
  }, [qi.surahs, term]);

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            value={term}
            onChange={(event) => {
              setTerm(event.target.value);
              onSearch(event.target.value);
            }}
            placeholder="ابحث باسم السورة أو رقمها"
            className="pr-9"
            aria-label="بحث في السور"
          />
        </div>
        <Link
          to="/read/surah/1"
          className="inline-flex h-11 shrink-0 items-center rounded-xl border border-line-strong px-4 text-sm font-medium text-ink"
        >
          الفاتحة
        </Link>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((surah) => (
          <Link
            key={surah.id}
            to={`/read/surah/${surah.id}`}
            className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-brand/50"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-sm font-bold text-brand-ink">
              {toArabicDigits(surah.id)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">سورة {surah.name}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {surah.place === 'makkah' ? 'مكية' : 'مدنية'} · {toArabicDigits(surah.ayahs)} آية ·{' '}
                ص {toArabicDigits(surah.pageStart)}
              </span>
            </span>
            <ChevronLeft className="size-4 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5" />
          </Link>
        ))}
      </div>
      {filtered.length === 0 ? (
        <EmptyState title="لا نتائج" description="جرّب اسمًا آخر أو رقم سورة." />
      ) : null}
    </div>
  );
}

function JuzGrid() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {Array.from({ length: 30 }, (_, index) => index + 1).map((juz) => (
        <Link
          key={juz}
          to={`/read/juz/${juz}`}
          className="rounded-xl border border-line bg-surface p-3 text-center transition-colors hover:border-brand/50"
        >
          <span className="block text-xs text-muted">الجزء</span>
          <span className="block text-xl font-bold text-ink">{toArabicDigits(juz)}</span>
        </Link>
      ))}
    </div>
  );
}

function HizbGrid() {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      {Array.from({ length: 60 }, (_, index) => index + 1).map((hizb) => (
        <Link
          key={hizb}
          to={`/read/hizb/${hizb}`}
          className="rounded-xl border border-line bg-surface p-2.5 text-center transition-colors hover:border-brand/50"
        >
          <span className="block text-[0.65rem] text-muted">حزب</span>
          <span className="block text-lg font-bold text-ink">{toArabicDigits(hizb)}</span>
        </Link>
      ))}
    </div>
  );
}

function PageGrid() {
  const navigate = useNavigate();
  const [page, setPage] = useState('');
  const target = Number.parseInt(page, 10);
  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (target >= 1 && target <= 604) {
            void navigate(`/read/page/${target}`);
          }
        }}
      >
        <Input
          value={page}
          onChange={(event) => setPage(event.target.value.replace(/[^\d]/g, ''))}
          placeholder="رقم الصفحة (١–٦٠٤)"
          inputMode="numeric"
          aria-label="رقم الصفحة"
        />
        <button
          type="submit"
          className="inline-flex h-11 shrink-0 items-center rounded-xl bg-brand px-4 text-sm font-medium text-white"
        >
          انتقل
        </button>
      </form>
      <div className="max-h-[55vh] overflow-y-auto rounded-xl border border-line bg-surface p-3">
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10">
          {Array.from({ length: 604 }, (_, index) => index + 1).map((value) => (
            <Link
              key={value}
              to={`/read/page/${value}`}
              className="grid h-9 place-items-center rounded-lg text-xs font-medium tabular-nums text-ink-soft hover:bg-brand-soft hover:text-brand-ink"
            >
              {toArabicDigits(value)}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

function BookmarksTab() {
  const qi = useQuran();
  const bookmarks = useLiveQuery(() => listBookmarks(), []);
  if (!bookmarks) return <Loader2 className="mx-auto size-6 animate-spin text-muted" />;
  if (bookmarks.length === 0) {
    return (
      <EmptyState
        icon={<Bookmark className="size-7" />}
        title="لا توجد علامات بعد"
        description="اضغط زر «علامة» تحت أي آية أثناء القراءة لتعود إليها لاحقًا."
      />
    );
  }
  return (
    <div className="space-y-2">
      {bookmarks.map((bookmark) => {
        const surah = qi.requireSurah(bookmark.surah);
        return (
          <Card key={bookmark.id} className="flex items-center gap-3 p-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gold-soft text-gold">
              <Bookmark className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">
                سورة {surah.name} · الآية {toArabicDigits(bookmark.ayah)}
              </p>
              <p className="text-xs text-muted">
                صفحة {toArabicDigits(bookmark.page)} · {formatDate(bookmark.createdAt)}
              </p>
              {bookmark.note ? (
                <p className="mt-1 line-clamp-2 text-xs leading-5 text-ink-soft">{bookmark.note}</p>
              ) : null}
            </div>
            <Link
              to={`/read/surah/${bookmark.surah}?ayah=${bookmark.ayah}`}
              className="text-sm font-medium text-brand"
            >
              فتح
            </Link>
          </Card>
        );
      })}
    </div>
  );
}

function HistoryTab() {
  const qi = useQuran();
  const history = useLiveQuery(() => listReadingHistory(50), []);
  if (!history) return <Loader2 className="mx-auto size-6 animate-spin text-muted" />;
  if (history.length === 0) {
    return (
      <EmptyState
        icon={<Clock3 className="size-7" />}
        title="سجل القراءة فارغ"
        description="سيظهر هنا كل موضع قراءة تفتحه، مع تاريخه."
      />
    );
  }
  return (
    <div className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
      {history.map((entry) => {
        const surah = qi.requireSurah(entry.surah);
        return (
          <Link
            key={entry.id}
            to={`/read/surah/${entry.surah}?ayah=${entry.ayah}`}
            className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-canvas"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">
                {surah.name} · الآية {toArabicDigits(entry.ayah)}
              </p>
              <p className="text-xs text-muted">
                صفحة {toArabicDigits(entry.page)} · {formatDate(entry.at)}
              </p>
            </div>
            <ChevronLeft className="size-4 text-muted" />
          </Link>
        );
      })}
    </div>
  );
}

export default function ReaderBrowsePage() {
  const qi = useQuran();
  const [tab, setTab] = useState<BrowseTab>('surahs');
  const [term, setTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const deferred = useDeferredValue(term);
  const hits = useMemo(() => {
    if (deferred.trim().length < 2) return [];
    return qi.search(deferred, 30);
  }, [deferred, qi]);

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="المصحف"
        title="اقرأ وتنقّل في المصحف"
        description="نصّ مصحف حفص عن عاصم مع فهرس الصفحات والأجزاء والأحزاب، ومتابعة موضع القراءة على جهازك."
        actions={
          <div className="flex gap-2">
            <Link
              to="/live"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong px-3 text-sm font-medium text-ink"
            >
              <Sparkles className="size-4 text-gold" />
              تلاوة مباشرة
            </Link>
          </div>
        }
      />
      <ContinueReading />

      <Card className="mb-5 p-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input
              value={term}
              onChange={(event) => {
                setTerm(event.target.value);
                setSearching(event.target.value.trim().length >= 2);
              }}
              placeholder="ابحث في نص المصحف (بدون تشكيل)"
              className="pr-9"
              aria-label="بحث في نص المصحف"
            />
          </div>
          {term ? (
            <button
              type="button"
              onClick={() => {
                setTerm('');
                setSearching(false);
              }}
              className="h-11 shrink-0 rounded-xl border border-line px-3 text-sm text-muted"
            >
              مسح
            </button>
          ) : null}
        </div>

        {searching && deferred.trim().length >= 2 ? (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-muted">
              {hits.length > 0 ? `${toArabicDigits(hits.length)} نتيجة` : 'لا نتائج مطابقة'}
            </p>
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {hits.map((hit) => (
                <Link
                  key={`${hit.ayah.s}:${hit.ayah.a}`}
                  to={`/read/surah/${hit.ayah.s}?ayah=${hit.ayah.a}`}
                  className="block rounded-xl border border-line bg-surface px-3 py-2 hover:border-brand/50"
                >
                  <span className="flex items-center justify-between text-xs text-muted">
                    <span>
                      سورة {qi.getSurahName(hit.ayah.s)} · الآية {toArabicDigits(hit.ayah.a)}
                    </span>
                    <span>ص {toArabicDigits(hit.ayah.p)}</span>
                  </span>
                  <span className="quran-text mt-1 block text-[1.05rem] leading-8 text-ink">
                    {hit.excerpt}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </Card>

      <div className="no-scrollbar mb-4 flex gap-1 overflow-x-auto">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                tab === item.id
                  ? 'bg-brand text-white'
                  : 'text-ink-soft hover:bg-brand-soft hover:text-brand-ink',
              )}
              aria-pressed={tab === item.id}
            >
              <Icon className="size-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'surahs' ? <SurahGrid onSearch={setTerm} /> : null}
      {tab === 'juz' ? <JuzGrid /> : null}
      {tab === 'hizb' ? <HizbGrid /> : null}
      {tab === 'pages' ? <PageGrid /> : null}
      {tab === 'bookmarks' ? <BookmarksTab /> : null}
      {tab === 'history' ? <HistoryTab /> : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 text-xs text-muted">
        <span>
          {toArabicDigits(qi.surahs.length)} سورة · {toArabicDigits(qi.totalAyahs)} آية ·{' '}
          {toArabicDigits(qi.meta.pageCount)} صفحة
        </span>
        <span className="flex items-center gap-2">
          <Badge tone="success">حفص عن عاصم</Badge>
          <Badge tone="gold">نصّ متحقَّق</Badge>
        </span>
      </div>
    </div>
  );
}
