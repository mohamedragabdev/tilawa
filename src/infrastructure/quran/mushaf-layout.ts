export interface MushafSpecial {
  kind: 'surah' | 'basmalah';
  surah: number;
}

/** One contiguous run of words: [surah, ayah, fromWord, toWord] (1-based, inclusive). */
export type MushafLineEntry = [number, number, number, number];

export interface MushafPageLayout {
  page: number;
  lines: MushafLineEntry[][];
  specials: Record<string, MushafSpecial>;
}

interface MushafLayoutDocument {
  meta: {
    dataset: string;
    version: string;
    mushaf: string;
    mushafId: number;
    linesPerPage: number;
    pages: number;
    wordCount: number;
    source: { name: string; url: string; license: string };
    verification: {
      totalWords: number;
      mappedWords: number;
      uncoveredWords: number;
      duplicatedWords: number;
      mismatchCount: number;
    };
  };
  pages: MushafPageLayout[];
}

let layoutPromise: Promise<MushafLayoutDocument> | null = null;

export function loadMushafLayout(): Promise<MushafLayoutDocument> {
  if (!layoutPromise) {
    const url = `${import.meta.env.BASE_URL}data/mushaf-layout.json`;
    layoutPromise = fetch(url, { headers: { Accept: 'application/json' } })
      .then((response) => {
        if (!response.ok) throw new Error(`Mushaf layout: HTTP ${response.status}`);
        return response.json() as Promise<MushafLayoutDocument>;
      })
      .then((document) => {
        const verification = document.meta?.verification;
        if (!verification || verification.uncoveredWords > 0 || verification.duplicatedWords > 0) {
          throw new Error('Mushaf layout verification failed.');
        }
        return document;
      })
      .catch((error: unknown) => {
        layoutPromise = null;
        throw error;
      });
  }
  return layoutPromise;
}

export async function getMushafPage(page: number): Promise<MushafPageLayout> {
  const document = await loadMushafLayout();
  const found = document.pages.find((entry) => entry.page === page);
  if (!found) throw new Error(`Mushaf page ${page} is outside the verified layout.`);
  return found;
}
