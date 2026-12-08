export interface TafsirSource {
  name: string;
  edition: keyof typeof TAFSIR_EDITIONS;
  url: string;
  license: string;
}

/**
 * Verified editions only. The QuranEnc terms allow downloading and republishing
 * the text when it is not modified, the publisher and source are named, and the
 * edition version is stated. See `docs/ADR/0006-external-content-licensing.md`.
 */
export const TAFSIR_EDITIONS = {
  arabic_moyassar: {
    name: 'التفسير الميسر',
    publisher: 'مجمع الملك فهد لطباعة المصحف الشريف بالمدينة المنورة',
    host: 'موسوعة القرآن الكريم (QuranEnc)',
    version: '1.0.1',
    language: 'ar',
    attribution:
      'التفسير الميسر — مجمع الملك فهد لطباعة المصحف الشريف بالمدينة المنورة — موسوعة القرآن الكريم (QuranEnc) — الإصدار 1.0.1',
  },
} as const;

export type TafsirEdition = keyof typeof TAFSIR_EDITIONS;

export interface TafsirEntry {
  surah: number;
  ayah: number;
  text: string;
  edition: TafsirEdition;
  sourceName: string;
  sourceUrl: string;
  attribution: string;
  version: string;
  fetchedAt: string;
  fromCache: boolean;
}

export interface TafsirRepository {
  get(surah: number, ayah: number): Promise<TafsirEntry>;
  peek(surah: number, ayah: number): TafsirEntry | null;
  clear(): Promise<void>;
}

export class TafsirUnavailableError extends Error {
  readonly code: 'offline' | 'not-found' | 'invalid-response';

  constructor(code: 'offline' | 'not-found' | 'invalid-response', message: string) {
    super(message);
    this.code = code;
    this.name = 'TafsirUnavailableError';
  }
}
