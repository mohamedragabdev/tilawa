import { describe, expect, it } from 'vitest';
import { EMPTY_TEST_FILTER, filterTests, paginate } from './history';
import type { MemorizationTestRecord } from '@/infrastructure/db/records';

function test(overrides: Partial<MemorizationTestRecord>): MemorizationTestRecord {
  return {
    id: 'x',
    sessionId: 's',
    surah: 1,
    fromAyah: 1,
    toAyah: 1,
    wordCount: 10,
    wordsRecited: 10,
    coverage: 100,
    recognized: true,
    mistakeCount: 0,
    accuracy: 100,
    passed: true,
    threshold: 90,
    durationMs: 1000,
    mistakes: [],
    createdAt: '2026-01-01T10:00:00.000Z',
    trackId: null,
    correct: 10,
    incorrect: 0,
    missing: 0,
    repeated: 0,
    uncertain: 0,
    unsupported: 0,
    hardFail: false,
    scoringVersion: 2,
    extra: 0,
    evaluatedWords: [],
    ...overrides,
  };
}

const tests = [
  test({ id: 'a', surah: 1, passed: true, createdAt: '2026-01-01T10:00:00.000Z' }),
  test({ id: 'b', surah: 2, passed: false, createdAt: '2026-01-02T10:00:00.000Z' }),
  test({ id: 'c', surah: 2, passed: true, createdAt: '2026-01-03T10:00:00.000Z' }),
];

describe('filterTests', () => {
  it('returns everything with the empty filter', () => {
    expect(filterTests(tests, EMPTY_TEST_FILTER)).toHaveLength(3);
  });

  it('filters by surah', () => {
    expect(filterTests(tests, { ...EMPTY_TEST_FILTER, surah: 2 }).map((t) => t.id)).toEqual([
      'b',
      'c',
    ]);
  });

  it('filters by outcome', () => {
    expect(
      filterTests(tests, { ...EMPTY_TEST_FILTER, outcome: 'failed' }).map((t) => t.id),
    ).toEqual(['b']);
    expect(
      filterTests(tests, { ...EMPTY_TEST_FILTER, outcome: 'passed' }).map((t) => t.id),
    ).toEqual(['a', 'c']);
  });

  it('filters by date range inclusively', () => {
    expect(
      filterTests(tests, {
        ...EMPTY_TEST_FILTER,
        from: '2026-01-02T00:00:00.000Z',
        to: '2026-01-02T23:59:59.999Z',
      }).map((t) => t.id),
    ).toEqual(['b']);
  });
});

describe('paginate', () => {
  it('splits pages and clamps the requested page', () => {
    const items = Array.from({ length: 12 }, (_, index) => index + 1);
    const first = paginate(items, 1, 5);
    expect(first.items).toEqual([1, 2, 3, 4, 5]);
    expect(first.pageCount).toBe(3);
    expect(first.total).toBe(12);

    const last = paginate(items, 99, 5);
    expect(last.page).toBe(3);
    expect(last.items).toEqual([11, 12]);
  });

  it('returns one empty page for an empty list', () => {
    const page = paginate([], 3, 5);
    expect(page.items).toEqual([]);
    expect(page.page).toBe(1);
    expect(page.pageCount).toBe(1);
  });
});
