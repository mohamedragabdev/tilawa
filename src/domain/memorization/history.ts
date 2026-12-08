import type { MemorizationTestRecord } from '@/infrastructure/db/records';

export type TestOutcomeFilter = 'all' | 'passed' | 'failed';

export interface TestHistoryFilter {
  surah: number | null;
  outcome: TestOutcomeFilter;
  /** Inclusive ISO date lower bound (local calendar day interpreted by the caller). */
  from: string | null;
  /** Inclusive ISO date upper bound. */
  to: string | null;
}

export const EMPTY_TEST_FILTER: TestHistoryFilter = {
  surah: null,
  outcome: 'all',
  from: null,
  to: null,
};

export function filterTests(
  tests: readonly MemorizationTestRecord[],
  filter: TestHistoryFilter,
): MemorizationTestRecord[] {
  return tests.filter((test) => {
    if (filter.surah !== null && test.surah !== filter.surah) return false;
    if (filter.outcome === 'passed' && !test.passed) return false;
    if (filter.outcome === 'failed' && test.passed) return false;
    if (filter.from !== null && test.createdAt < filter.from) return false;
    if (filter.to !== null && test.createdAt > filter.to) return false;
    return true;
  });
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  pageCount: number;
  total: number;
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number): Page<T> {
  const size = Math.max(1, Math.floor(pageSize));
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Math.floor(page)), pageCount);
  const start = (current - 1) * size;
  return {
    items: items.slice(start, start + size),
    page: current,
    pageSize: size,
    pageCount,
    total,
  };
}
