/** Errors worth a second try on a lighter model: quota (429), request timeouts (408), 5xx and unknown/network failures. */
export function shouldFallBack(error: unknown): boolean {
  if (!error || typeof error !== "object") return true;
  const { name, statusCode } = error as { name?: unknown; statusCode?: unknown };
  // A timeout or abort means no time is left (or the caller gave up), so a second call would only waste the budget.
  if (name === "TimeoutError" || name === "AbortError") return false;
  if (typeof statusCode !== "number") return true;
  return statusCode === 408 || statusCode === 429 || statusCode >= 500;
}

/**
 * Runs `run` with the primary model; on a transient or quota error, runs it once more with the fallback model.
 * `run` receives `isFallback` so callers can give the second attempt its own timeout.
 */
export async function withVisionFallback<Model, T>(
  run: (model: Model, isFallback: boolean) => Promise<T>,
  models: { primary: Model; fallback: Model | null },
  options: { signal?: AbortSignal } = {},
): Promise<T> {
  try {
    return await run(models.primary, false);
  } catch (error) {
    if (!models.fallback || options.signal?.aborted || !shouldFallBack(error)) throw error;
    return await run(models.fallback, true);
  }
}
