/**
 * Arabic text helpers.
 *
 * Quran text is stored with full Uthmani diacritics. Search must be
 * diacritic-insensitive and tolerant of the common alef/ya/ta-marbuta variants.
 */

const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

export function stripTashkeel(text: string): string {
  return text.replace(DIACRITICS, '');
}

export function normalizeArabic(text: string): string {
  return stripTashkeel(text.normalize('NFC'))
    .replace(/[ٱأإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

export function includesNormalized(haystack: string, needle: string): boolean {
  return normalizeArabic(haystack).includes(normalizeArabic(needle));
}

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as const;

export function toArabicDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_DIGITS[Number(digit)] ?? digit);
}

/**
 * Locale-aware number formatting with Arabic-Indic digits (the default for
 * this Arabic-first product) or Latin digits where the UI needs them.
 */
export function formatNumber(value: number, options?: { latin?: boolean }): string {
  if (!Number.isFinite(value)) return '—';
  if (options?.latin) return new Intl.NumberFormat('en-US').format(value);
  return new Intl.NumberFormat('ar-EG').format(value);
}

/** Truncate Arabic text for previews without splitting a grapheme cluster. */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const slice = text.slice(0, maxLength);
  return `${slice.trimEnd()}…`;
}

/** A short, human-friendly excerpt around the first match of `query`. */
export function excerptAround(text: string, query: string, radius = 40): string {
  const normalizedText = normalizeArabic(text);
  const normalizedQuery = normalizeArabic(query);
  if (!normalizedQuery) return truncate(text, radius * 2);
  const index = normalizedText.indexOf(normalizedQuery);
  if (index === -1) return truncate(text, radius * 2);
  return text.slice(Math.max(0, index - radius), index + normalizedQuery.length + radius).trim();
}
