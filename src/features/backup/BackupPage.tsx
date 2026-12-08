import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, DatabaseBackup, Download, FileJson, HardDrive, Upload } from 'lucide-react';
import { useSettingsStore } from '@/application/stores/settings-store';
import { toast } from '@/application/stores/toast-store';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge, Card, Progress } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/form';
import {
  clearDatabase,
  createBackup,
  downloadBackup,
  parseBackup,
  restoreBackup,
  type BackupFile,
  type BackupSummary,
  type RestoreMode,
} from '@/application/services/backup-service';
import { BACKUP_TABLES, type BackupTableName } from '@/infrastructure/db/records';
import { db } from '@/infrastructure/db';
import { formatDateTime, formatRelative } from '@/lib/date';
import { toArabicDigits } from '@/domain/quran/arabic';

const TABLE_LABELS: Record<BackupTableName, string> = {
  settings: 'الإعدادات',
  bookmarks: 'العلامات',
  readingProgress: 'مواضع القراءة',
  readingHistory: 'سجل القراءة',
  recitationSessions: 'جلسات التلاوة',
  memorizationTests: 'اختبارات الحفظ',
  hifzTracks: 'أهداف الحفظ',
  memorizedAyahs: 'الآيات المحفوظة',
  plans: 'الخطط',
  planTasks: 'مهام الخطط',
  revisionCards: 'بطاقات المراجعة',
  revisionLogs: 'سجل المراجعة',
  dailyActivity: 'النشاط اليومي',
};

export default function BackupPage() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.update);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ file: BackupFile; summary: BackupSummary } | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [confirmText, setConfirmText] = useState('');

  const counts = useLiveQuery(async () => {
    const entries = await Promise.all(
      (Object.keys(BACKUP_TABLES) as BackupTableName[]).map(async (name) => {
        const count = await db.table(name).count();
        return [name, count] as const;
      }),
    );
    return Object.fromEntries(entries) as Record<BackupTableName, number>;
  }, []);

  const totalRows = counts ? Object.values(counts).reduce((sum, value) => sum + value, 0) : 0;

  const exportBackup = async () => {
    setBusy(true);
    try {
      const { file, summary } = await createBackup();
      downloadBackup(file, summary.fileName);
      await updateSettings({ lastBackupAt: summary.exportedAt });
      toast('نُزّلت النسخة الاحتياطية', 'success');
    } catch {
      toast('تعذّر إنشاء النسخة الاحتياطية', 'error');
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackup(text);
      const summaryCounts = {} as Record<BackupTableName, number>;
      for (const name of Object.keys(BACKUP_TABLES) as BackupTableName[]) {
        summaryCounts[name] = parsed.data[name]?.length ?? 0;
      }
      setPending({
        file: parsed,
        summary: {
          fileName: file.name,
          exportedAt: parsed.exportedAt,
          schemaVersion: parsed.schemaVersion,
          counts: summaryCounts,
        },
      });
      setMode('merge');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'ملف غير صالح', 'error');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const runRestore = async () => {
    if (!pending) return;
    if (mode === 'replace' && !window.confirm('سيُستبدل كل المحتوى الحالي بمحتوى النسخة. متابعة؟')) {
      return;
    }
    setBusy(true);
    try {
      const result = await restoreBackup(pending.file, mode);
      await useSettingsStore.getState().hydrate();
      setPending(null);
      toast(
        `اكتملت الاستعادة (${toArabicDigits(Object.values(result.counts).reduce((sum, value) => sum + value, 0))} سجل)`,
        'success',
      );
      if (result.skipped.length > 0) {
        toast(`تُخطّي ${toArabicDigits(result.skipped.length)} سجل غير صالح`, 'error');
      }
    } catch {
      toast('تعذّرت الاستعادة', 'error');
    } finally {
      setBusy(false);
    }
  };

  const runClear = async () => {
    if (confirmText.trim() !== 'حذف') {
      toast('اكتب «حذف» لتأكيد المسح', 'error');
      return;
    }
    setBusy(true);
    try {
      await clearDatabase();
      await useSettingsStore.getState().hydrate();
      setConfirmText('');
      toast('حُذفت كل البيانات المحلية', 'success');
    } catch {
      toast('تعذّر حذف البيانات', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="النسخ الاحتياطي"
        title="بياناتك ملكك، احتفظ بها"
        description="صدّر كل بياناتك في ملف JSON واحد، واستعدها على أي جهاز. لا يُرسل أي شيء إلى خادم."
        actions={
          <Badge tone={settings.lastBackupAt ? 'success' : 'gold'}>
            {settings.lastBackupAt
              ? `آخر نسخة ${formatRelative(settings.lastBackupAt)}`
              : 'لا نسخة بعد'}
          </Badge>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-ink">
              <Download className="size-5" />
            </span>
            <div>
              <h2 className="font-semibold text-ink">تصدير نسخة</h2>
              <p className="mt-0.5 text-xs leading-6 text-muted">
                يضم الملف العلامات، مواضع القراءة، الجلسات، الاختبارات، الخطط، المراجعات والنشاط.
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {counts
              ? (Object.keys(TABLE_LABELS) as BackupTableName[]).map((name) => (
                  <div
                    key={name}
                    className="flex items-center justify-between rounded-lg bg-canvas px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate text-muted">{TABLE_LABELS[name]}</span>
                    <span className="font-semibold tabular-nums text-ink">
                      {toArabicDigits(counts[name])}
                    </span>
                  </div>
                ))
              : null}
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-muted">
            <span>إجمالي السجلات</span>
            <span className="font-semibold text-ink">{toArabicDigits(totalRows)}</span>
          </div>
          <Button className="mt-4 w-full" onClick={() => void exportBackup()} loading={busy}>
            <DatabaseBackup className="size-4" /> إنشاء وتنزيل النسخة
          </Button>
          {settings.lastBackupAt ? (
            <p className="mt-2 text-center text-[0.65rem] text-muted">
              آخر تصدير: {formatDateTime(settings.lastBackupAt)}
            </p>
          ) : null}
        </Card>

        <Card className="p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-gold-soft text-gold">
              <Upload className="size-5" />
            </span>
            <div>
              <h2 className="font-semibold text-ink">استعادة نسخة</h2>
              <p className="mt-0.5 text-xs leading-6 text-muted">
                اختر ملف JSON صادرًا من تلاوة. سنتحقق من كل سجل قبل الاستعادة.
              </p>
            </div>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(event) => void pickFile(event.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="mt-4 flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-canvas/60 px-4 py-8 text-center hover:border-brand/60"
          >
            <FileJson className="size-7 text-muted" />
            <span className="text-sm font-medium text-ink">اختر ملف النسخة</span>
            <span className="text-[0.68rem] text-muted">JSON · يُقرأ محليًا فقط</span>
          </button>

          {pending ? (
            <div className="mt-4 rounded-xl border border-line p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    {pending.summary.fileName}
                  </p>
                  <p className="text-[0.68rem] text-muted">
                    {formatDateTime(pending.summary.exportedAt)} · مخطط v
                    {toArabicDigits(pending.summary.schemaVersion)}
                  </p>
                </div>
                <Badge tone="info">
                  {toArabicDigits(
                    Object.values(pending.summary.counts).reduce((sum, value) => sum + value, 0),
                  )}{' '}
                  سجل
                </Badge>
              </div>
              <div className="mt-3">
                <p className="mb-1.5 text-xs font-medium text-muted">طريقة الاستعادة</p>
                <SegmentedControl
                  label="طريقة الاستعادة"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'merge', label: 'دمج مع الحالي' },
                    { value: 'replace', label: 'استبدال كامل' },
                  ]}
                />
                <p className="mt-1 text-[0.65rem] leading-5 text-muted">
                  {mode === 'merge'
                    ? 'يُضاف الجديد ويُستبدل فقط ما له نفس المعرّف.'
                    : 'يُحذف كل المحتوى الحالي أولًا ثم تُستعاد النسخة.'}
                </p>
              </div>
              <div className="mt-3 flex gap-2">
                <Button className="flex-1" onClick={() => void runRestore()} loading={busy}>
                  استعادة الآن
                </Button>
                <Button variant="ghost" onClick={() => setPending(null)}>
                  إلغاء
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      </div>

      <Card className="mt-4 p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <HardDrive className="size-4 text-muted" /> أين تُحفظ بياناتي؟
        </h2>
        <div className="mt-3 grid gap-3 text-xs leading-6 text-muted sm:grid-cols-3">
          <p>
            <strong className="text-ink-soft">IndexedDB</strong> على جهازك فقط. لا يوجد حساب ولا
            خادم، ولا تُرسل أي بيانات.
          </p>
          <p>
            <strong className="text-ink-soft">الصوت</strong> يُعالج داخل المتصفح ولا يُخزَّن. لا تُحفظ
            تسجيلات الميكروفون إطلاقًا.
          </p>
          <p>
            <strong className="text-ink-soft">المسح التلقائي</strong> قد يحذف بيانات المتصفح عند
            نفاد المساحة؛ صدّر نسخة دورية.
          </p>
        </div>
        <Progress
          value={totalRows > 0 ? 100 : 0}
          className="mt-4 opacity-40"
          label="لا مؤشر مساحة"
        />
      </Card>

      <Card className="mt-4 border-danger/30 p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-danger">
          <AlertTriangle className="size-4" /> منطقة خطر
        </h2>
        <p className="mt-1 text-xs leading-6 text-muted">
          يحذف هذا كل السجلات من هذا الجهاز نهائيًا. لا يمكن التراجع إلا من نسخة احتياطية.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            value={confirmText}
            onChange={(event) => setConfirmText(event.target.value)}
            placeholder="اكتب: حذف"
            aria-label="تأكيد حذف البيانات"
            className="h-10 w-40 rounded-xl border border-line-strong bg-elevated px-3 text-sm"
          />
          <Button variant="danger" onClick={() => void runClear()} loading={busy}>
            <AlertTriangle className="size-4" /> حذف كل البيانات
          </Button>
        </div>
      </Card>
    </div>
  );
}
