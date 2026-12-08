/**
 * Development-only diagnostics for the speech pipeline.
 *
 * Contract:
 * - Never logs audio samples, recordings, transcripts or any user content.
 * - Never runs in production builds (`import.meta.env.DEV` is replaced at build time).
 * - Errors are logged as name/message/stage only, never as raw buffers.
 */

const DEV = import.meta.env.DEV;

type DebugLevel = 'info' | 'warn' | 'error';

export interface ErrorSummary {
  name: string;
  message: string;
  stage?: string;
  reason?: string;
}

const CONSOLE: Record<DebugLevel, (...args: unknown[]) => void> = {
  info: console.info.bind(console),
  warn: console.warn.bind(console),
  error: console.error.bind(console),
};

export function isSpeechDebugEnabled(): boolean {
  return DEV;
}

export function speechDebug(
  level: DebugLevel,
  scope: string,
  message: string,
  data?: Record<string, unknown>,
): void {
  if (!DEV) return;
  const prefix = `%c[tilawa:${scope}]`;
  const style =
    level === 'error'
      ? 'color:#b91c1c;font-weight:600'
      : level === 'warn'
        ? 'color:#b45309;font-weight:600'
        : 'color:#0f766e;font-weight:600';
  if (data === undefined) CONSOLE[level](prefix, style, message);
  else CONSOLE[level](prefix, style, message, data);
}

/** Safe, non-sensitive description of an unknown thrown value. */
/** JSON-ish description of a non-Error object, capped so the console stays readable. */
function describeObject(value: object): string {
  try {
    const serialized = JSON.stringify(value);
    if (serialized && serialized !== '{}') return serialized.slice(0, 300);
  } catch {
    // Circular or non-serializable — fall through to the constructor name.
  }
  const constructorName = (value as { constructor?: { name?: unknown } }).constructor?.name;
  return typeof constructorName === 'string' && constructorName
    ? `[${constructorName}]`
    : '[object]';
}

export function summarizeError(error: unknown): ErrorSummary {
  if (error instanceof Error) {
    const extra = error as Error & { stage?: unknown; reason?: unknown };
    return {
      name: error.name,
      message: error.message,
      ...(typeof extra.stage === 'string' ? { stage: extra.stage } : {}),
      ...(typeof extra.reason === 'string' ? { reason: extra.reason } : {}),
    };
  }
  if (typeof error === 'object' && error !== null) {
    const record = error as {
      name?: unknown;
      message?: unknown;
      stage?: unknown;
      reason?: unknown;
    };
    return {
      name: typeof record.name === 'string' ? record.name : 'Object',
      message: typeof record.message === 'string' ? record.message : describeObject(error),
      ...(typeof record.stage === 'string' ? { stage: record.stage } : {}),
      ...(typeof record.reason === 'string' ? { reason: record.reason } : {}),
    };
  }
  return { name: typeof error, message: String(error) };
}

export function speechDebugError(
  scope: string,
  message: string,
  error: unknown,
  data?: Record<string, unknown>,
): void {
  if (!DEV) return;
  speechDebug('error', scope, message, { ...data, error: summarizeError(error) });
}
