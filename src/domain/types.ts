/** Shared domain primitives. */

export interface AyahRef {
  surah: number;
  ayah: number;
}

export interface Passage {
  surah: number;
  fromAyah: number;
  toAyah: number;
}

export type MemorizationClass = 'wrong_word' | 'omitted_word' | 'added_word' | 'skipped_passage';

export type PronunciationClass =
  | 'short_vowel'
  | 'consonant_h_ha'
  | 'consonant_ain_hamza'
  | 'consonant_sad_sin'
  | 'consonant_dad_dal'
  | 'consonant_ta_ta'
  | 'consonant_qaf_kaf'
  | 'consonant_dhal_zay'
  | 'consonant_tha_sin'
  | 'missing_shadda'
  | 'madd_natural';

export type MistakeClass = MemorizationClass | PronunciationClass;

export type MistakeState = 'suspected' | 'confirmed' | 'resolved' | 'uncertain';

export type TrackerState = 'acquiring' | 'locked' | 'ambiguous' | 'lost';

export interface WordLocation extends AyahRef {
  word: number;
}

export const SURAH_COUNT = 114;
export const AYAH_COUNT = 6236;
export const PAGE_COUNT = 604;
export const JUZ_COUNT = 30;
export const HIZB_COUNT = 60;
export const RUB_COUNT = 240;

export function ayahKey(ref: AyahRef): string {
  return `${ref.surah}:${ref.ayah}`;
}

export function parseAyahKey(key: string): AyahRef | null {
  const [surahText, ayahText] = key.split(':');
  const surah = Number(surahText);
  const ayah = Number(ayahText);
  if (!Number.isInteger(surah) || !Number.isInteger(ayah)) return null;
  if (surah < 1 || surah > SURAH_COUNT || ayah < 1) return null;
  return { surah, ayah };
}

export function passageId(passage: Passage): string {
  return `${passage.surah}:${passage.fromAyah}-${passage.toAyah}`;
}

export function isPassage(value: unknown): value is Passage {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.surah === 'number' &&
    typeof candidate.fromAyah === 'number' &&
    typeof candidate.toAyah === 'number' &&
    candidate.fromAyah >= 1 &&
    candidate.toAyah >= candidate.fromAyah
  );
}
