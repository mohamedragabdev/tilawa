import { useNavigate, useParams } from 'react-router-dom';
import { BookOpen, LayoutList } from 'lucide-react';
import { useQuran } from '@/app/providers/quran-context';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/primitives';
import { MushafPageView } from './MushafPageView';
import { toArabicDigits } from '@/domain/quran/arabic';

export default function MushafRoute() {
  const qi = useQuran();
  const navigate = useNavigate();
  const params = useParams();
  const page = Number.parseInt(params.page ?? '', 10);

  if (!Number.isFinite(page) || page < 1 || page > 604) {
    return (
      <EmptyState
        icon={<BookOpen className="size-8" />}
        title="رقم الصفحة غير صالح"
        description="صفحات المصحف من ١ إلى ٦٠٤."
        action={<Button onClick={() => navigate('/read')}>عودة إلى المصحف</Button>}
      />
    );
  }

  const first = qi.getPageAyahs(page)[0];

  return (
    <div className="animate-rise">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[0.7rem] text-muted">صفحة المصحف · عرض ١٥ سطرًا</p>
          <h1 className="text-xl font-bold text-ink">
            صفحة {toArabicDigits(page)}
            {first ? ` · ${qi.getSurahName(first.s)}` : ''}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => navigate(`/read/page/${page}`)}>
            <LayoutList className="size-4" /> عرض الآيات
          </Button>
          {first ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate(`/read/surah/${first.s}?ayah=${first.a}`)}
            >
              <BookOpen className="size-4" /> افتح السورة
            </Button>
          ) : null}
        </div>
      </div>
      <MushafPageView key={page} page={page} />
    </div>
  );
}
