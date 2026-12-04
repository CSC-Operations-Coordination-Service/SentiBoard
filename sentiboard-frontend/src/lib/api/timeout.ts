const DEFAULT_TIMEOUT_MS = 10_000;

/** Parses BACKEND_TIMEOUT_MS. Returns a positive integer millisecond value, or the default. */
export function parseTimeoutMs(raw: string | undefined): number {
  if (!raw || !raw.trim()) return DEFAULT_TIMEOUT_MS;
  const n = Number(raw);
  if (Number.isInteger(n) && n > 0) return n;
  return DEFAULT_TIMEOUT_MS;
}
