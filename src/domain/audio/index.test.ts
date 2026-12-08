import { describe, expect, it } from 'vitest';
import { buildClipUrl, findAyahTiming, type AyahTimings } from './index';

const timings: AyahTimings = {
  surah: 1,
  complete: true,
  ayahs: [
    { ayah: 1, startMs: 0, endMs: 1000 },
    { ayah: 2, startMs: 1000, endMs: 2000 },
  ],
};

describe('audio timing helpers', () => {
  it('returns only the exact verified ayah window', () => {
    expect(findAyahTiming(timings, 2)).toEqual({ ayah: 2, startMs: 1000, endMs: 2000 });
    expect(findAyahTiming(timings, 3)).toBeUndefined();
    expect(findAyahTiming(null, 1)).toBeUndefined();
  });

  it('builds an encoded clip URL without double slashes', () => {
    expect(buildClipUrl('https://api.mp3quran.net/v4/', 'mahmoud-husary/r1', 1, 2)).toBe(
      'https://api.mp3quran.net/v4/recitations/mahmoud-husary/r1/surahs/1/clip?ayah=2',
    );
  });
});
