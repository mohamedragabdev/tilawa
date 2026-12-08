import { createContext, useContext } from 'react';
import type { QuranIndex } from '@/domain/quran';

export const QuranContext = createContext<QuranIndex | null>(null);

export function useQuran(): QuranIndex {
  const index = useContext(QuranContext);
  if (!index) throw new Error('useQuran must be used inside QuranProvider.');
  return index;
}
