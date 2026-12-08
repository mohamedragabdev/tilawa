import { cn } from '@/lib/cn';

/**
 * Non-colour legend for word feedback. It intentionally does not list
 * `diacritic_error` as available: the current engine cannot verify diacritics,
 * and the legend must not imply otherwise.
 */
export function FeedbackLegend({ className }: { className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="feedback-legend" aria-label="وسيلة إيضاح حالات الكلمات">
        <span className="legend-correct">صحيحة</span>
        <span className="legend-word-error">خطأ في الكلمة</span>
        <span className="legend-missing">كلمة مفقودة</span>
        <span className="legend-uncertain">غير مؤكدة</span>
      </div>
      <p className="text-[0.65rem] leading-5 text-muted">
        التمييز لا يعتمد على اللون وحده: لكل حالة نمط خط مختلف، ووصف نصي لقارئ الشاشة. أخطاء التشكيل
        والتجويد غير مدعومة في محرّك تلاوة الحالي، ولا تُعرض كخطأ مؤكد.
      </p>
    </div>
  );
}
