import type { ReactNode } from 'react';
import type { QuranIndex } from '@/domain/quran';
import { QuranContext } from './quran-context';

export function QuranProvider({ index, children }: { index: QuranIndex; children: ReactNode }) {
  return <QuranContext.Provider value={index}>{children}</QuranContext.Provider>;
}
