/** Wait for PDF.js's asynchronously resolved font without retaining it. */
export function awaitOrderFontDependency(pool, ref, signal) {
    if (signal?.aborted)
        return Promise.reject(abortError());
    return new Promise((resolve, reject) => {
        let settled = false;
        const cleanup = () => { signal?.removeEventListener('abort', onAbort); };
        const finish = (value, failed) => {
            if (settled)
                return;
            settled = true;
            cleanup();
            if (failed)
                reject(value);
            else
                resolve(value);
        };
        const onAbort = () => finish(abortError(), true);
        signal?.addEventListener('abort', onAbort, { once: true });
        if (signal?.aborted) {
            onAbort();
            return;
        }
        try {
            pool.get(ref, value => finish(value, false), reason => finish(dependencyError(reason), true));
        }
        catch (reason) {
            finish(dependencyError(reason), true);
        }
    });
}
function abortError() {
    return new DOMException('Operation aborted.', 'AbortError');
}
function dependencyError(reason) {
    return reason && typeof reason === 'object' && 'name' in reason && reason.name === 'AbortError'
        ? abortError()
        : new Error('PDF font dependency unavailable.');
}
