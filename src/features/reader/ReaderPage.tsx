import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minus,
  Plus,
  Rows3,
  BookOpen,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { useSettingsStore } from '@/application/stores/settings-store';
import { toast } from '@/application/stores/toast-store';
import { markReadingPosition } from '@/application/services/reading-service';
import {
  listBookmarks,
  setBookmarkNote,
  toggleBookmark,
} from '@/infrastructure/db/repositories/bookmarks-repository';
import { AyahCard } from '@/components/quran/AyahCard';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/primitives';
import { Field, Textarea } from '@/components/ui/form';
import { Modal } from '@/components/ui/overlay';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';
import type { AyahRecord } from '@/domain/quran';
import type { AyahRef } from '@/domain/types';

interface ReaderUnit {
  title: string;
  subtitle: string;
  ayahs: readonly AyahRecord[];
  prev: { to: string; label: string } | null;
  next: { to: string; label: string } | null;
  anchor: AyahRef;
  kind: 'surah' | 'page' | 'juz' | 'hizb' | 'rub';
  key: string;
  surahId: number | null;
}

interface ReaderParams {
  surah?: string;
  page?: string;
  juz?: string;
  hizb?: string;
  rub?: string;
}

function unitFromParams(
  qi: ReturnType<typeof useQuran>,
  params: ReaderParams,
): ReaderUnit | { error: string } {
  const parse = (value: string | undefined) => {
    if (!value) return null;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : null;
  };

  if (params.surah) {
    const surahId = parse(params.surah);
    if (!surahId || surahId < 1 || surahId > 114) return { error: 'رقم السورة غير صالح.' };
    const meta = qi.requireSurah(surahId);
    const ayahs = qi.getSurahAyahs(surahId);
    return {
      title: `سورة ${meta.name}`,
      subtitle: `${meta.place === 'makkah' ? 'مكية' : 'مدنية'} · ${toArabicDigits(meta.ayahs)} آية · تبدأ في الصفحة ${toArabicDigits(meta.pageStart)}`,
      ayahs,
      prev:
        surahId > 1
          ? { to: `/read/surah/${surahId - 1}`, label: qi.getSurahName(surahId - 1) }
          : null,
      next:
        surahId < 114
          ? { to: `/read/surah/${surahId + 1}`, label: qi.getSurahName(surahId + 1) }
          : null,
      anchor: { surah: surahId, ayah: ayahs[0]?.a ?? 1 },
      kind: 'surah',
      key: `surah:${surahId}`,
      surahId,
    };
  }

  if (params.page) {
    const page = parse(params.page);
    if (!page || page < 1 || page > 604) return { error: 'رقم الصفحة غير صالح.' };
    const ayahs = qi.getPageAyahs(page);
    return {
      title: `صفحة ${toArabicDigits(page)}`,
      subtitle: `${toArabicDigits(ayahs.length)} آية`,
      ayahs,
      prev:
        page > 1
          ? { to: `/read/page/${page - 1}`, label: `صفحة ${toArabicDigits(page - 1)}` }
          : null,
      next:
        page < 604
          ? { to: `/read/page/${page + 1}`, label: `صفحة ${toArabicDigits(page + 1)}` }
          : null,
      anchor: { surah: ayahs[0]?.s ?? 1, ayah: ayahs[0]?.a ?? 1 },
      kind: 'page',
      key: `page:${page}`,
      surahId: null,
    };
  }

  if (params.juz) {
    const juz = parse(params.juz);
    if (!juz || juz < 1 || juz > 30) return { error: 'رقم الجزء غير صالح.' };
    const ayahs = qi.getJuzAyahs(juz);
    return {
      title: `الجزء ${toArabicDigits(juz)}`,
      subtitle: `${toArabicDigits(ayahs.length)} آية · تبدأ من ${qi.getSurahName(ayahs[0]?.s ?? 1)}`,
      ayahs,
      prev:
        juz > 1 ? { to: `/read/juz/${juz - 1}`, label: `الجزء ${toArabicDigits(juz - 1)}` } : null,
      next:
        juz < 30 ? { to: `/read/juz/${juz + 1}`, label: `الجزء ${toArabicDigits(juz + 1)}` } : null,
      anchor: { surah: ayahs[0]?.s ?? 1, ayah: ayahs[0]?.a ?? 1 },
      kind: 'juz',
      key: `juz:${juz}`,
      surahId: null,
    };
  }

  if (params.hizb) {
    const hizb = parse(params.hizb);
    if (!hizb || hizb < 1 || hizb > 60) return { error: 'رقم الحزب غير صالح.' };
    const ayahs = qi.getHizbAyahs(hizb);
    return {
      title: `الحزب ${toArabicDigits(hizb)}`,
      subtitle: `${toArabicDigits(ayahs.length)} آية · الجزء ${toArabicDigits(ayahs[0]?.j ?? 1)}`,
      ayahs,
      prev:
        hizb > 1
          ? { to: `/read/hizb/${hizb - 1}`, label: `الحزب ${toArabicDigits(hizb - 1)}` }
          : null,
      next:
        hizb < 60
          ? { to: `/read/hizb/${hizb + 1}`, label: `الحزب ${toArabicDigits(hizb + 1)}` }
          : null,
      anchor: { surah: ayahs[0]?.s ?? 1, ayah: ayahs[0]?.a ?? 1 },
      kind: 'hizb',
      key: `hizb:${hizb}`,
      surahId: null,
    };
  }

  if (params.rub) {
    const rub = parse(params.rub);
    if (!rub || rub < 1 || rub > 240) return { error: 'رقم الربع غير صالح.' };
    const ayahs = qi.getRubAyahs(rub);
    return {
      title: `الربع ${toArabicDigits(rub)}`,
      subtitle: `${toArabicDigits(ayahs.length)} آية`,
      ayahs,
      prev:
        rub > 1 ? { to: `/read/rub/${rub - 1}`, label: `الربع ${toArabicDigits(rub - 1)}` } : null,
      next:
        rub < 240
          ? { to: `/read/rub/${rub + 1}`, label: `الربع ${toArabicDigits(rub + 1)}` }
          : null,
      anchor: { surah: ayahs[0]?.s ?? 1, ayah: ayahs[0]?.a ?? 1 },
      kind: 'rub',
      key: `rub:${rub}`,
      surahId: null,
    };
  }

  return { error: 'لم يتم تحديد موضع القراءة.' };
}

function groupBySurah(qi: ReturnType<typeof useQuran>, ayahs: readonly AyahRecord[]) {
  const groups: Array<{ surah: number; name: string; ayahs: AyahRecord[] }> = [];
  for (const ayah of ayahs) {
    const last = groups.at(-1);
    if (last && last.surah === ayah.s) last.ayahs.push(ayah);
    else groups.push({ surah: ayah.s, name: qi.getSurahName(ayah.s), ayahs: [ayah] });
  }
  return groups;
}

export default function ReaderPage() {
  const qi = useQuran();
  const params = useParams() as ReaderParams;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.update);
  const [mode, setMode] = useState<'ayah' | 'mushaf'>('ayah');
  const [noteEditor, setNoteEditor] = useState<{ ayah: AyahRecord; value: string } | null>(null);

  const unit = useMemo(() => unitFromParams(qi, params), [qi, params]);
  const bookmarks = useLiveQuery(() => listBookmarks(), []);
  const bookmarkedKeys = useMemo(
    () => new Set((bookmarks ?? []).map((bookmark) => `${bookmark.surah}:${bookmark.ayah}`)),
    [bookmarks],
  );
  const bookmarkByKey = useMemo(
    () =>
      new Map(
        (bookmarks ?? []).map((bookmark) => [`${bookmark.surah}:${bookmark.ayah}`, bookmark]),
      ),
    [bookmarks],
  );

  const targetAyah = Number.parseInt(searchParams.get('ayah') ?? '', 10);
  const recordedKey = useRef<string>('');

  const error = 'error' in unit ? unit.error : null;
  const validUnit = 'error' in unit ? null : unit;

  useEffect(() => {
    if (!validUnit) return;
    const anchor =
      Number.isFinite(targetAyah) && targetAyah > 0
        ? { surah: validUnit.anchor.surah, ayah: targetAyah }
        : validUnit.anchor;
    const key = `${validUnit.key}:${anchor.surah}:${anchor.ayah}`;
    if (recordedKey.current === key) return;
    recordedKey.current = key;
    const ayahRecord = qi.getAyah(anchor.surah, anchor.ayah);
    if (!ayahRecord) return;
    void markReadingPosition(qi, anchor, mode === 'mushaf' ? 'mushaf' : 'reader').catch(
      () => undefined,
    );
  }, [qi, validUnit, targetAyah, mode]);

  useEffect(() => {
    if (!Number.isFinite(targetAyah) || targetAyah <= 0 || !validUnit) return;
    const element = document.getElementById(`ayah-${validUnit.anchor.surah}-${targetAyah}`);
    if (element) {
      window.setTimeout(() => element.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
    }
  }, [targetAyah, validUnit]);

  if (error || !validUnit) {
    return (
      <EmptyState
        icon={<BookOpen className="size-8" />}
        title="تعذّر فتح هذا الموضع"
        description={error ?? ''}
        action={
          <Button onClick={() => navigate('/read')} variant="secondary">
            عودة إلى المصحف
          </Button>
        }
      />
    );
  }

  const groups = groupBySurah(qi, validUnit.ayahs);

  const handleEditNote = (ayah: AyahRecord) => {
    const existing = bookmarkByKey.get(`${ayah.s}:${ayah.a}`);
    setNoteEditor({ ayah, value: existing?.note ?? '' });
  };

  const saveNote = async () => {
    if (!noteEditor) return;
    try {
      await setBookmarkNote({
        surah: noteEditor.ayah.s,
        ayah: noteEditor.ayah.a,
        note: noteEditor.value,
      });
      toast('حُفظت الملاحظة على الجهاز', 'success');
      setNoteEditor(null);
    } catch {
      toast('تعذّر حفظ الملاحظة', 'error');
    }
  };

  const handleToggleBookmark = async (ayah: AyahRecord) => {
    try {
      const added = await toggleBookmark({ surah: ayah.s, ayah: ayah.a, page: ayah.p });
      toast(added ? 'أُضيفت العلامة' : 'أُزيلت العلامة', 'success');
    } catch {
      toast('تعذّر تحديث العلامة', 'error');
    }
  };

  const jumpAyah = (value: string) => {
    const ayah = Number.parseInt(value, 10);
    if (!validUnit.surahId || !Number.isFinite(ayah)) return;
    const meta = qi.requireSurah(validUnit.surahId);
    if (ayah < 1 || ayah > meta.ayahs) return;
    void navigate(`/read/surah/${validUnit.surahId}?ayah=${ayah}`);
  };

  return (
    <div className="animate-rise">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/read"
          className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
        >
          <ChevronRight className="size-4" />
          المصحف
        </Link>
        <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
          <button
            type="button"
            onClick={() =>
              updateSettings({ quranFontSize: Math.max(20, settings.quranFontSize - 2) })
            }
            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
            aria-label="تصغير خط المصحف"
          >
            <Minus className="size-4" />
          </button>
          <span className="min-w-10 text-center text-xs tabular-nums text-muted">
            {toArabicDigits(settings.quranFontSize)}
          </span>
          <button
            type="button"
            onClick={() =>
              updateSettings({ quranFontSize: Math.min(48, settings.quranFontSize + 2) })
            }
            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
            aria-label="تكبير خط المصحف"
          >
            <Plus className="size-4" />
          </button>
          <span className="mx-1 h-5 w-px bg-line" aria-hidden />
          <button
            type="button"
            onClick={() => {
              const anchor =
                Number.isFinite(targetAyah) && targetAyah > 0 ? targetAyah : validUnit.anchor.ayah;
              const ayah = qi.getAyah(validUnit.anchor.surah, anchor);
              const page = params.page ? Number(params.page) : (ayah?.p ?? 1);
              void navigate(`/read/mushaf/${page}${targetAyah ? `?ayah=${targetAyah}` : ''}`);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted hover:bg-canvas hover:text-ink"
          >
            <BookOpen className="size-3.5" />
            صفحة المصحف
          </button>
          <span className="mx-1 h-5 w-px bg-line" aria-hidden />
          <button
            type="button"
            onClick={() => setMode(mode === 'ayah' ? 'mushaf' : 'ayah')}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium',
              mode === 'mushaf' ? 'bg-brand-soft text-brand-ink' : 'text-muted hover:text-ink',
            )}
            aria-pressed={mode === 'mushaf'}
          >
            {mode === 'mushaf' ? <Rows3 className="size-3.5" /> : <BookOpen className="size-3.5" />}
            {mode === 'mushaf' ? 'عرض الصفحة' : 'عرض الآيات'}
          </button>
        </div>
      </div>

      <header className="mb-4 rounded-card border border-line bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-ink">{validUnit.title}</h1>
            <p className="mt-1 text-sm text-muted">{validUnit.subtitle}</p>
          </div>
          {validUnit.kind === 'surah' && validUnit.surahId ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const value = data.get('ayah');
                jumpAyah(typeof value === 'string' ? value : '');
              }}
            >
              <input
                name="ayah"
                inputMode="numeric"
                placeholder="الآية"
                aria-label="انتقل إلى آية"
                className="h-9 w-20 rounded-lg border border-line-strong bg-elevated px-2 text-center text-sm"
              />
              <button
                type="submit"
                className="h-9 rounded-lg border border-line-strong px-3 text-xs font-medium text-ink"
              >
                انتقال
              </button>
            </form>
          ) : null}
        </div>
      </header>

      {validUnit.kind === 'surah' && validUnit.surahId ? (
        <div className="mb-3 flex justify-end">
          <select
            value={validUnit.surahId}
            onChange={(event) => navigate(`/read/surah/${event.target.value}`)}
            aria-label="اختيار السورة"
            className="h-10 max-w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
          >
            {qi.surahs.map((surah) => (
              <option key={surah.id} value={surah.id}>
                {surah.id}. {surah.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {bookmarks === undefined ? (
        <div className="flex justify-center py-10">
          <Loader2 className="size-6 animate-spin text-muted" />
        </div>
      ) : (
        <div
          className={cn(
            'rounded-card border border-line bg-surface px-2 py-4 sm:px-5',
            mode === 'mushaf' && 'pattern-surface',
          )}
        >
          {groups.map((group) => (
            <section key={group.surah} aria-label={`سورة ${group.name}`}>
              {validUnit.kind !== 'surah' || groups.length > 1 ? (
                <div className="mb-2 mt-4 flex items-center gap-3 first:mt-0">
                  <h2 className="text-base font-bold text-brand-ink">سورة {group.name}</h2>
                  <span className="h-px flex-1 bg-line" aria-hidden />
                  <span className="text-xs text-muted">
                    {toArabicDigits(group.ayahs[0]?.p ?? 1)}
                  </span>
                </div>
              ) : null}
              {mode === 'mushaf' ? (
                <p className="quran-text quran-text--mushaf" dir="rtl" lang="ar">
                  {group.ayahs.map((ayah) => (
                    <span
                      key={`${ayah.s}:${ayah.a}`}
                      id={`ayah-${ayah.s}-${ayah.a}`}
                      className="scroll-mt-24"
                    >
                      {ayah.w.join(' ')}{' '}
                      <span className="ayah-marker" aria-label={`الآية ${ayah.a}`}>
                        {toArabicDigits(ayah.a)}
                      </span>{' '}
                    </span>
                  ))}
                </p>
              ) : (
                group.ayahs.map((ayah) => (
                  <AyahCard
                    key={`${ayah.s}:${ayah.a}`}
                    ayah={ayah}
                    surahName={group.name}
                    bookmarked={bookmarkedKeys.has(`${ayah.s}:${ayah.a}`)}
                    bookmarkNote={bookmarkByKey.get(`${ayah.s}:${ayah.a}`)?.note ?? null}
                    onToggleBookmark={handleToggleBookmark}
                    onEditNote={handleEditNote}
                  />
                ))
              )}
            </section>
          ))}
        </div>
      )}

      <nav className="mt-4 grid grid-cols-2 gap-3" aria-label="التنقل بين المواضع">
        {validUnit.prev ? (
          <Link
            to={validUnit.prev.to}
            className="flex items-center gap-2 rounded-card border border-line bg-surface p-3 text-sm hover:border-brand/50"
          >
            <ChevronRight className="size-4 shrink-0 text-muted" />
            <span className="min-w-0">
              <span className="block text-[0.65rem] text-muted">السابق</span>
              <span className="block truncate font-medium text-ink">{validUnit.prev.label}</span>
            </span>
          </Link>
        ) : (
          <span />
        )}
        {validUnit.next ? (
          <Link
            to={validUnit.next.to}
            className="flex items-center justify-end gap-2 rounded-card border border-line bg-surface p-3 text-right text-sm hover:border-brand/50"
          >
            <span className="min-w-0">
              <span className="block text-[0.65rem] text-muted">التالي</span>
              <span className="block truncate font-medium text-ink">{validUnit.next.label}</span>
            </span>
            <ChevronLeft className="size-4 shrink-0 text-muted" />
          </Link>
        ) : (
          <span />
        )}
      </nav>

      <Modal
        open={noteEditor !== null}
        onClose={() => setNoteEditor(null)}
        title="ملاحظة على العلامة"
        description={
          noteEditor
            ? `${qi.getSurahName(noteEditor.ayah.s)} · الآية ${toArabicDigits(noteEditor.ayah.a)}`
            : 'علامة محفوظة'
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNoteEditor(null)}>
              إلغاء
            </Button>
            <Button onClick={() => void saveNote()}>حفظ الملاحظة</Button>
          </div>
        }
      >
        <Field label="ملاحظتك" htmlFor="bookmark-note">
          <Textarea
            id="bookmark-note"
            rows={4}
            maxLength={500}
            value={noteEditor?.value ?? ''}
            onChange={(event) =>
              setNoteEditor((current) =>
                current ? { ...current, value: event.target.value } : current,
              )
            }
            placeholder="ملاحظة شخصية تُحفظ على جهازك فقط…"
          />
        </Field>
        <p className="mt-2 text-[0.7rem] leading-5 text-muted">
          تُحفظ الملاحظة مع العلامة في IndexedDB على جهازك، ولا تُرسل إلى أي خادم.
        </p>
      </Modal>

      <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
        {bookmarkedKeys.size > 0 ? (
          <>
            <BookmarkCheck className="size-3.5 text-gold" />
            {toArabicDigits(bookmarkedKeys.size)} علامة محفوظة
          </>
        ) : (
          <>
            <Bookmark className="size-3.5" />
            تُحفظ العلامات ومواضع القراءة على جهازك فقط
          </>
        )}
      </p>
    </div>
  );
}
