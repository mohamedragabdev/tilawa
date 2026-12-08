import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  Pause,
  Play,
  Search,
  Trash2,
  UserRound,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { useSettingsStore } from '@/application/stores/settings-store';
import { useAudioPlayerStore } from '@/application/stores/audio-player-store';
import { toast } from '@/application/stores/toast-store';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, EmptyState, Progress, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/form';
import {
  AUDIO_QUALITY_LABELS,
  type AudioQuality,
  type RecitationSummary,
  type ReciterSummary,
} from '@/domain/audio';
import { getMp3QuranClient, type Mp3QuranClient } from '@/infrastructure/audio/mp3quran-client';
import {
  AudioDownloadError,
  downloadAudio,
  estimateAudioStorage,
  removeAudioDownload,
  type AudioProgress,
} from '@/infrastructure/audio/audio-download-service';
import { audioDownloadId } from '@/infrastructure/audio/audio-db';
import {
  listAudioDownloads,
  totalAudioDownloadBytes,
} from '@/infrastructure/db/repositories/audio-downloads-repository';
import { formatDateTime } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';
import { cn } from '@/lib/cn';

const client: Mp3QuranClient = getMp3QuranClient();

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${toArabicDigits(bytes)} بايت`;
  if (bytes < 1024 * 1024) return `${toArabicDigits(Math.round(bytes / 1024))} ك.ب`;
  return `${toArabicDigits(Math.round((bytes / 1024 / 1024) * 10) / 10)} م.ب`;
}

function pickFile(
  files: Partial<
    Record<AudioQuality, { url: string; bytes: number | null; sha256: string | null }>
  >,
  preferred: AudioQuality,
): {
  quality: AudioQuality;
  file: { url: string; bytes: number | null; sha256: string | null };
} | null {
  const order: AudioQuality[] = [preferred, 'original', 'mp3_64', 'opus_48'];
  for (const quality of order) {
    const file = files[quality];
    if (file?.url) return { quality, file };
  }
  return null;
}

export default function ListenPage() {
  const qi = useQuran();
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.update);
  const player = useAudioPlayerStore();

  const [reciters, setReciters] = useState<ReciterSummary[] | null>(null);
  const [recitersError, setRecitersError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [reciterCode, setReciterCode] = useState<string>(() => {
    const [code] = settings.reciterCode.split('/');
    return code || 'mahmoud-husary';
  });
  const [recitationsFor, setRecitationsFor] = useState<{
    code: string;
    items: RecitationSummary[];
  } | null>(null);
  const [recitationsErrorFor, setRecitationsErrorFor] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [recitationCode, setRecitationCode] = useState(settings.reciterCode);
  const [surah, setSurah] = useState(1);
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  const [download, setDownload] = useState<{ progress: AudioProgress; surah: number } | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const [storage, setStorage] = useState<{ usage: number | null; quota: number | null } | null>(
    null,
  );

  const downloads = useLiveQuery(() => listAudioDownloads(), []);
  const totalBytes = useLiveQuery(() => totalAudioDownloadBytes(), []);

  useEffect(() => {
    let active = true;
    client
      .listReciters()
      .then((list) => {
        if (active) setReciters(list);
      })
      .catch(() => {
        if (active) setRecitersError('تعذّر جلب قائمة القرّاء من MP3Quran.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    void estimateAudioStorage().then(setStorage);
  }, [downloads?.length]);

  useEffect(() => {
    if (!reciterCode) return;
    let active = true;
    client
      .listRecitations(reciterCode)
      .then((list) => {
        if (!active) return;
        setRecitationsFor({ code: reciterCode, items: list });
        const preferred = list.find((entry) => entry.code === settings.reciterCode);
        const fallback = list[0];
        setRecitationCode(preferred?.code ?? fallback?.code ?? '');
      })
      .catch(() => {
        if (active) {
          setRecitationsErrorFor({
            code: reciterCode,
            message: 'تعذّر جلب تلاوات هذا القارئ.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [reciterCode, settings.reciterCode]);

  const filteredReciters = useMemo(() => {
    const list = reciters ?? [];
    const term = query.trim().toLowerCase();
    if (!term) return list.slice(0, 40);
    return list
      .filter(
        (reciter) =>
          reciter.name.includes(term) ||
          reciter.nameLatin.toLowerCase().includes(term) ||
          reciter.code.includes(term),
      )
      .slice(0, 40);
  }, [reciters, query]);

  const recitations = recitationsFor?.code === reciterCode ? recitationsFor.items : null;
  const recitationsError =
    recitationsErrorFor?.code === reciterCode ? recitationsErrorFor.message : null;
  const selectedRecitation = recitations?.find((entry) => entry.code === recitationCode) ?? null;
  const selectedSurahName = qi.getSurahName(surah);
  const surahAudioDownloaded = useMemo(() => {
    return (downloads ?? []).filter((entry) => entry.surah === surah);
  }, [downloads, surah]);

  const startDownload = useCallback(async () => {
    if (!selectedRecitation) return;
    if (download) return;
    if (!online) {
      toast('التنزيل يتطلب اتصالًا بالإنترنت.', 'error');
      return;
    }
    try {
      const info = await client.getSurahAudio(selectedRecitation.code, surah);
      const picked = pickFile(info.files, settings.audioQuality);
      if (!picked) {
        toast('لا يوجد ملف صوتي منشور لهذه السورة.', 'error');
        return;
      }
      const controller = new AbortController();
      controllerRef.current = controller;
      setDownload({
        surah,
        progress: { loaded: 0, total: picked.file.bytes, fraction: 0 },
      });
      const timings = await client.getAyahTimings(selectedRecitation.code, surah).catch(() => null);
      await downloadAudio({
        recitationCode: selectedRecitation.code,
        reciterName: selectedRecitation.reciterName,
        surah,
        quality: picked.quality,
        url: picked.file.url,
        expectedBytes: picked.file.bytes,
        expectedSha256: picked.file.sha256,
        timings: timings?.ayahs ?? [],
        signal: controller.signal,
        onProgress: (progress) => setDownload({ surah, progress }),
      });
      toast(`حُمّلت سورة ${selectedSurahName}`, 'success');
    } catch (cause) {
      if (cause instanceof AudioDownloadError && cause.code === 'aborted') {
        toast('أُلغي التنزيل', 'info');
      } else {
        toast(cause instanceof Error ? cause.message : 'تعذّر تنزيل التلاوة', 'error');
      }
    } finally {
      controllerRef.current = null;
      setDownload(null);
      void estimateAudioStorage().then(setStorage);
    }
  }, [download, online, selectedRecitation, selectedSurahName, settings.audioQuality, surah]);

  const cancelDownload = () => {
    controllerRef.current?.abort();
  };

  const deleteDownload = async (id: string, name: string) => {
    if (!window.confirm(`حذف ملف ${name} من الجهاز؟`)) return;
    try {
      await removeAudioDownload(id);
      toast('حُذف الملف الصوتي', 'success');
    } catch {
      toast('تعذّر حذف الملف', 'error');
    }
  };

  const downloadedForSurah = (downloads ?? []).find(
    (entry) =>
      entry.surah === surah &&
      (entry.recitationCode === settings.reciterCode ||
        entry.recitationCode === selectedRecitation?.code),
  );
  const canPlaySurah = Boolean(selectedRecitation) || Boolean(downloadedForSurah);

  const playSurah = () => {
    if (selectedRecitation) {
      void updateSettings({
        reciterCode: selectedRecitation.code,
        reciterName: selectedRecitation.reciterName,
      });
      void player.playSurah({
        surah,
        surahName: selectedSurahName,
        recitationCode: selectedRecitation.code,
        reciterName: selectedRecitation.reciterName,
        quality: settings.audioQuality,
      });
      return;
    }
    // Offline: the on-device copy is enough even if the catalogue could not load.
    if (downloadedForSurah) {
      void player.playSurah({
        surah,
        surahName: selectedSurahName,
        recitationCode: downloadedForSurah.recitationCode,
        reciterName: downloadedForSurah.reciterName,
        quality: downloadedForSurah.quality,
      });
    }
  };

  const isPlayingSurah =
    player.track?.mode === 'surah' &&
    player.track.surah === surah &&
    player.track.recitationCode === recitationCode;

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="الاستماع"
        title="استمع إلى تلاوات مرتّلة"
        description="التلاوات مستضافة على MP3Quran.net وتُشغَّل من مصدرها. التنزيل اختياري للاستخدام الشخصي على جهازك، ولا يُعاد نشر الملفات. حقوق كل تلاوة لأصحابها."
        actions={
          <Badge tone={online ? 'success' : 'danger'}>
            {online ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5" />}
            {online ? 'متصل' : 'دون اتصال'}
          </Badge>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <Card>
            <div className="border-b border-line p-4">
              <h2 className="text-sm font-semibold text-ink">القرّاء</h2>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="ابحث باسم القارئ"
                  aria-label="بحث القرّاء"
                  className="pe-9"
                />
              </div>
            </div>
            <div className="max-h-[26rem] overflow-y-auto p-2">
              {recitersError ? (
                <p className="p-3 text-xs leading-6 text-danger">{recitersError}</p>
              ) : reciters === null ? (
                <div className="space-y-2 p-2">
                  {Array.from({ length: 6 }, (_, index) => (
                    <Skeleton key={index} className="h-11" />
                  ))}
                </div>
              ) : filteredReciters.length === 0 ? (
                <p className="p-3 text-xs text-muted">لا نتائج.</p>
              ) : (
                <ul className="space-y-1">
                  {filteredReciters.map((reciter) => (
                    <li key={reciter.code}>
                      <button
                        type="button"
                        onClick={() => setReciterCode(reciter.code)}
                        aria-pressed={reciter.code === reciterCode}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-sm transition-colors',
                          reciter.code === reciterCode
                            ? 'bg-brand-soft text-brand-ink'
                            : 'text-ink hover:bg-canvas',
                        )}
                      >
                        <UserRound className="size-4 shrink-0 text-muted" />
                        <span className="min-w-0 flex-1 truncate">{reciter.name}</span>
                        <span className="text-[0.65rem] text-muted">
                          {toArabicDigits(reciter.recitationCount)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">التلاوات المتاحة</h2>
              {selectedRecitation ? (
                <Badge tone="brand">{selectedRecitation.reciterName}</Badge>
              ) : null}
            </div>
            {recitationsError ? (
              <p className="mt-3 text-xs leading-6 text-danger">{recitationsError}</p>
            ) : recitations === null ? (
              <div className="mt-3 space-y-2">
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </div>
            ) : recitations.length === 0 ? (
              <EmptyState title="لا تلاوات لهذا القارئ" description="اختر قارئًا آخر من القائمة." />
            ) : (
              <ul className="mt-3 space-y-2">
                {recitations.map((recitation) => (
                  <li key={recitation.code}>
                    <button
                      type="button"
                      onClick={() => setRecitationCode(recitation.code)}
                      aria-pressed={recitation.code === recitationCode}
                      className={cn(
                        'w-full rounded-xl border p-3 text-right transition-colors',
                        recitation.code === recitationCode
                          ? 'border-brand/50 bg-brand-soft/40'
                          : 'border-line hover:border-brand/30',
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-medium text-ink">
                          {recitation.title ?? 'تلاوة مرتّلة'}
                        </span>
                        {recitation.riwayahCodes.length > 0 ? (
                          <Badge tone="neutral">
                            {recitation.riwayahCodes[0] === 'hafs_an_asim'
                              ? 'حفص عن عاصم'
                              : recitation.riwayahCodes.join('، ')}
                          </Badge>
                        ) : null}
                        {recitation.hasAyahTimings ? (
                          <Badge tone="success">توقيتات آيات</Badge>
                        ) : null}
                        {recitation.complete ? (
                          <Badge tone="brand">كاملة</Badge>
                        ) : (
                          <Badge tone="gold">جزئية</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {toArabicDigits(recitation.surahs.length)} سورة ·{' '}
                        {recitation.style === 'murattal' ? 'مرتّل' : recitation.style}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="السورة" htmlFor="listen-surah">
                <Select
                  id="listen-surah"
                  value={surah}
                  onChange={(event) => setSurah(Number(event.target.value))}
                >
                  {qi.surahs.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.id}. {item.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="جودة التنزيل" htmlFor="listen-quality">
                <Select
                  id="listen-quality"
                  value={settings.audioQuality}
                  onChange={(event) =>
                    void updateSettings({ audioQuality: event.target.value as AudioQuality })
                  }
                >
                  {(Object.keys(AUDIO_QUALITY_LABELS) as AudioQuality[]).map((quality) => (
                    <option key={quality} value={quality}>
                      {AUDIO_QUALITY_LABELS[quality]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                onClick={playSurah}
                disabled={!canPlaySurah || (!online && !downloadedForSurah)}
              >
                {isPlayingSurah && player.status === 'playing' ? (
                  <>
                    <Pause className="size-4" /> يُشغَّل الآن
                  </>
                ) : (
                  <>
                    <Play className="size-4" /> استمع للسورة
                  </>
                )}
              </Button>
              {surahAudioDownloaded.length > 0 ? (
                <Badge tone="success">
                  <CheckCircle2 className="size-3.5" /> محمّلة على الجهاز
                </Badge>
              ) : (
                <Badge tone="neutral">تُبثّ من المصدر</Badge>
              )}
              <span className="ms-auto text-[0.68rem] text-muted">
                {online ? 'المصدر متاح' : 'التشغيل يتطلب اتصالًا ما لم تكن السورة محمّلة'}
              </span>
            </div>

            {download ? (
              <div className="mt-4 rounded-xl border border-line bg-canvas p-3">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>
                    تنزيل {qi.getSurahName(download.surah)} ·{' '}
                    {formatBytes(download.progress.loaded)} / {formatBytes(download.progress.total)}
                  </span>
                  <button
                    type="button"
                    onClick={cancelDownload}
                    className="inline-flex items-center gap-1 text-danger"
                  >
                    <X className="size-3.5" /> إلغاء
                  </button>
                </div>
                <Progress className="mt-2" value={download.progress.fraction * 100} />
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => void startDownload()}
                  disabled={!selectedRecitation || !online}
                >
                  <Download className="size-4" /> تنزيل السورة
                </Button>
                <p className="text-[0.68rem] leading-5 text-muted">
                  يُحمَّل الملف كاملًا إلى IndexedDB منفصلة، ولا يدخل في النسخة الاحتياطية.
                </p>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-canvas px-3 py-2 text-[0.68rem] text-muted">
              <HardDrive className="size-3.5" />
              <span>
                مساحة الصوت: {formatBytes(totalBytes ?? 0)}
                {storage?.quota
                  ? ` · المتاح للمتصفح ${formatBytes(storage.quota)}`
                  : storage && !storage.quota
                    ? ' · تقدير المساحة غير مدعوم'
                    : ''}
              </span>
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold text-ink">التحميلات على الجهاز</h2>
              <Download className="size-4 text-muted" />
            </div>
            <div className="p-4">
              {downloads === undefined ? (
                <div className="space-y-2">
                  <Skeleton className="h-12" />
                  <Skeleton className="h-12" />
                </div>
              ) : downloads.length === 0 ? (
                <EmptyState
                  title="لا تحميلات بعد"
                  description="نزّل سورة للاستماع إليها دون اتصال."
                />
              ) : (
                <ul className="space-y-2">
                  {downloads.map((entry) => {
                    const playingThis =
                      player.track?.mode === 'surah' &&
                      player.track.surah === entry.surah &&
                      player.track.recitationCode === entry.recitationCode;
                    return (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">
                            {qi.getSurahName(entry.surah)} · {entry.reciterName}
                          </p>
                          <p className="text-[0.68rem] text-muted">
                            {AUDIO_QUALITY_LABELS[entry.quality]} · {formatBytes(entry.bytes)} ·{' '}
                            {formatDateTime(entry.createdAt)}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            void player.playSurah({
                              surah: entry.surah,
                              surahName: qi.getSurahName(entry.surah),
                              recitationCode: entry.recitationCode,
                              reciterName: entry.reciterName,
                              quality: entry.quality,
                            });
                          }}
                          disabled={playingThis && player.status === 'loading'}
                        >
                          {playingThis && player.status === 'playing' ? (
                            <Pause className="size-3.5" />
                          ) : (
                            <Play className="size-3.5" />
                          )}
                          {playingThis && player.status === 'playing' ? 'إيقاف مؤقت' : 'تشغيل'}
                        </Button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteDownload(
                              audioDownloadId(entry.recitationCode, entry.surah, entry.quality),
                              `${qi.getSurahName(entry.surah)} — ${entry.reciterName}`,
                            )
                          }
                          className="grid size-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
                          aria-label="حذف التحميل"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
              <AlertTriangle className="size-4 text-gold" /> الإسناد والحدود
            </h2>
            <p className="text-[0.7rem] leading-6 text-muted">
              مصدر التلاوات: MP3Quran.net (API v4). تُشغَّل الملفات من خوادم المصدر، والتحميل نسخ شخصي
              على جهازك فقط. لا يُعاد استضافة أي ملف ولا يُضمَّن في النسخ الاحتياطي. توقيتات الآيات
              مُنتَجة من المصدر وقد تحتمل خطأً محدودًا؛ عند التحميل لا نقصّ الصوت بالتخمين، وإن غاب توقيت
              الآية نطلب منك استخدام نسخة البث بدل تقديم قصّ غير موثّق.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
