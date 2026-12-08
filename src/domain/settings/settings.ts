import { z } from 'zod';

/**
 * User preferences. Persisted as a single settings record so a partial write can
 * never leave the app in a mixed configuration.
 */
export const settingsSchema = z.object({
  theme: z.enum(['system', 'light', 'dark']).default('system'),
  quranFontSize: z.number().min(20).max(48).default(28),
  modelTier: z.enum(['auto', 'full', 'lite']).default('auto'),
  vad: z.boolean().default(false),
  confirmPolicy: z.enum(['delay', 'next-word']).default('next-word'),
  countSelfCorrections: z.boolean().default(false),
  minConfidence: z.number().min(0.3).max(0.95).default(0.6),
  passThreshold: z.number().min(50).max(100).default(90),
  reduceMotion: z.boolean().default(false),
  showWordHighlight: z.boolean().default(true),
  showWordFeedback: z.boolean().default(true),
  concealMode: z.enum(['full', 'progressive', 'review']).default('full'),
  reciterCode: z.string().min(1).default('mahmoud-husary/r1'),
  reciterName: z.string().min(1).default('محمود خليل الحصري'),
  audioQuality: z.enum(['original', 'mp3_64', 'opus_48']).default('original'),
  lastBackupAt: z.string().nullable().default(null),
});

export type AppSettings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: AppSettings = settingsSchema.parse({});

export const SETTINGS_KEY = 'app-settings';

export function mergeSettings(value: unknown): AppSettings {
  const parsed = settingsSchema.partial().safeParse(value);
  if (!parsed.success) return { ...DEFAULT_SETTINGS };
  const defined = Object.fromEntries(
    Object.entries(parsed.data).filter(([, entry]) => entry !== undefined),
  ) as Partial<AppSettings>;
  return { ...DEFAULT_SETTINGS, ...defined };
}
