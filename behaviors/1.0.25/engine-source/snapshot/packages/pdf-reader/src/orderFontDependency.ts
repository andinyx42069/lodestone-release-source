export interface OrderFontObjectPool {
  get(ref: string, resolve: (value: unknown) => void, reject: (reason: unknown) => void): unknown;
}

/** Wait for PDF.js's asynchronously resolved font without retaining it. */
export function awaitOrderFontDependency(
  pool: OrderFontObjectPool,
  ref: string,
  signal?: AbortSignal,
): Promise<unknown> {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = (): void => { signal?.removeEventListener('abort', onAbort); };
    const finish = (value: unknown, failed: boolean): void => {
      if (settled) return;
      settled = true;
      cleanup();
      if (failed) reject(value);
      else resolve(value);
    };
    const onAbort = (): void => finish(abortError(), true);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) { onAbort(); return; }
    try {
      pool.get(ref, value => finish(value, false), reason => finish(dependencyError(reason), true));
    } catch (reason) {
      finish(dependencyError(reason), true);
    }
  });
}

function abortError(): DOMException {
  return new DOMException('Operation aborted.', 'AbortError');
}

function dependencyError(reason: unknown): Error | DOMException {
  return reason && typeof reason === 'object' && 'name' in reason && reason.name === 'AbortError'
    ? abortError()
    : new Error('PDF font dependency unavailable.');
}
