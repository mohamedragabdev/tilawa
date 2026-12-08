import { toArabicDigits } from '@/domain/quran/arabic';

/** Local calendar date key (not UTC — a day ends at local midnight). */
export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayKey(now = new Date()): string {
  return toDateKey(now);
}

/** Parse a YYYY-MM-DD key at local noon to avoid DST edge cases. */
export function parseDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12, 0, 0, 0);
}

export function addDaysToKey(key: string, days: number): string {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function daysBetweenKeys(from: string, to: string): number {
  const ms = parseDateKey(to).getTime() - parseDateKey(from).getTime();
  return Math.round(ms / 86_400_000);
}

export function isSameDateKey(a: string, b: string): boolean {
  return a === b;
}

export function startOfLocalDay(date = new Date()): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function endOfLocalDay(date = new Date()): Date {
  const copy = new Date(date);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

const AR_DATE = new Intl.DateTimeFormat('ar', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const AR_DATE_SHORT = new Intl.DateTimeFormat('ar', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const AR_DATE_TIME = new Intl.DateTimeFormat('ar', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const AR_TIME = new Intl.DateTimeFormat('ar', { hour: '2-digit', minute: '2-digit' });

export function formatDate(iso: string | Date, style: 'long' | 'short' = 'long'): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return (style === 'long' ? AR_DATE : AR_DATE_SHORT).format(date);
}

export function formatDateKey(key: string, style: 'long' | 'short' = 'long'): string {
  return formatDate(parseDateKey(key), style);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return AR_DATE_TIME.format(date);
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return AR_TIME.format(date);
}

export function formatHijri(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

/** e.g. ٤ د ١٢ ث */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '٠ ث';
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${toArabicDigits(seconds)} ث`;
  if (seconds === 0) return `${toArabicDigits(minutes)} د`;
  return `${toArabicDigits(minutes)} د ${toArabicDigits(seconds)} ث`;
}

export function formatMinutesFromSeconds(seconds: number): string {
  if (seconds < 60) return `${toArabicDigits(Math.round(seconds))} ث`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${toArabicDigits(minutes)} د`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0
    ? `${toArabicDigits(hours)} س`
    : `${toArabicDigits(hours)} س ${toArabicDigits(rest)} د`;
}

export function formatRelative(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = date.getTime() - now.getTime();
  const diffMinutes = Math.round(diffMs / 60_000);
  const formatter = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });
  if (Math.abs(diffMinutes) < 60) return formatter.format(diffMinutes, 'minute');
  const diffHours = Math.round(diffMinutes / 60);
  if (Math.abs(diffHours) < 24) return formatter.format(diffHours, 'hour');
  const diffDays = Math.round(diffHours / 24);
  if (Math.abs(diffDays) < 30) return formatter.format(diffDays, 'day');
  const diffMonths = Math.round(diffDays / 30);
  if (Math.abs(diffMonths) < 12) return formatter.format(diffMonths, 'month');
  return formatter.format(Math.round(diffMonths / 12), 'year');
}

export const WEEKDAY_NAMES = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
] as const;

export const WEEKDAY_SHORT = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'] as const;

export function weekdayOf(key: string): number {
  return parseDateKey(key).getDay();
}

export function percent(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / total) * 100)));
}
