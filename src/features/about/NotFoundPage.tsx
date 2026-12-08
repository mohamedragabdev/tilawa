import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';

export default function NotFoundPage() {
  return (
    <div className="grid min-h-[60dvh] place-content-center gap-4 text-center">
      <div className="flex justify-center">
        <Logo withText={false} />
      </div>
      <Compass className="mx-auto size-8 text-gold" />
      <div>
        <h1 className="text-2xl font-bold text-ink">هذه الصفحة غير موجودة</h1>
        <p className="mt-1 text-sm text-muted">ربما تغيّر الرابط أو حُذف القسم.</p>
      </div>
      <div className="flex justify-center gap-2">
        <Link
          to="/"
          className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-sm font-medium text-white"
        >
          الرئيسية
        </Link>
        <Link
          to="/read"
          className="inline-flex h-10 items-center rounded-xl border border-line-strong px-4 text-sm font-medium text-ink"
        >
          المصحف
        </Link>
      </div>
    </div>
  );
}
