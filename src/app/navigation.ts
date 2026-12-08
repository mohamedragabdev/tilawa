import {
  BookOpen,
  CalendarRange,
  ChartNoAxesColumn,
  DatabaseBackup,
  GraduationCap,
  Headphones,
  LayoutDashboard,
  LibraryBig,
  Mic,
  Repeat2,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  short: string;
  icon: LucideIcon;
  description: string;
  primary: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    to: '/',
    label: 'الرئيسية',
    short: 'الرئيسية',
    icon: LayoutDashboard,
    description: 'ملخّص يومك ومهام الحفظ والمراجعة',
    primary: true,
  },
  {
    to: '/read',
    label: 'المصحف',
    short: 'المصحف',
    icon: BookOpen,
    description: 'قراءة السور والتنقّل بين الأجزاء والأحزاب',
    primary: true,
  },
  {
    to: '/live',
    label: 'تلاوة مباشرة',
    short: 'مباشر',
    icon: Mic,
    description: 'تتبّع التلاوة آية بكلمة مع كشف الأخطاء',
    primary: true,
  },
  {
    to: '/test',
    label: 'اختبار الحفظ',
    short: 'اختبار',
    icon: GraduationCap,
    description: 'اختبر حفظك لمقطع وتلقَّ تقريرًا مفصّلًا',
    primary: true,
  },
  {
    to: '/listen',
    label: 'الاستماع',
    short: 'استماع',
    icon: Headphones,
    description: 'استمع لتلاوات القرّاء ونزّلها للاستماع دون اتصال',
    primary: true,
  },
  {
    to: '/hifz',
    label: 'خطة الحفظ',
    short: 'حفظ',
    icon: LibraryBig,
    description: 'أهداف حفظ شخصية مع متابعة التقدّم',
    primary: true,
  },
  {
    to: '/plans',
    label: 'الخطط',
    short: 'خطط',
    icon: CalendarRange,
    description: 'خطط مراجعة يومية مبنية على الجدول',
    primary: false,
  },
  {
    to: '/revision',
    label: 'المراجعة الذكية',
    short: 'مراجعة',
    icon: Repeat2,
    description: 'مراجعة متباعدة للمقاطع المستحقة',
    primary: false,
  },
  {
    to: '/progress',
    label: 'الإحصاءات',
    short: 'تقدمي',
    icon: ChartNoAxesColumn,
    description: 'نشاطك اليومي ودقّة حفظك',
    primary: false,
  },
  {
    to: '/settings',
    label: 'الإعدادات',
    short: 'إعدادات',
    icon: Settings,
    description: 'المظهر والخط والقراءة والتلاوة',
    primary: false,
  },
  {
    to: '/backup',
    label: 'النسخ الاحتياطي',
    short: 'نسخ',
    icon: DatabaseBackup,
    description: 'تصدير واستعادة بياناتك المحلية',
    primary: false,
  },
];

export const PRIMARY_NAV = NAV_ITEMS.filter((item) => item.primary);
export const SECONDARY_NAV = NAV_ITEMS.filter((item) => !item.primary);

/** Bottom navigation shows four tabs plus a "more" sheet. */
export const BOTTOM_NAV = PRIMARY_NAV.slice(0, 4);
