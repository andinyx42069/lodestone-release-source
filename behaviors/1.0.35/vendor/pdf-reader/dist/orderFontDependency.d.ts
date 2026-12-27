export interface OrderFontObjectPool {
    get(ref: string, resolve: (value: unknown) => void, reject: (reason: unknown) => void): unknown;
}
/** Wait for PDF.js's asynchronously resolved font without retaining it. */
export declare function awaitOrderFontDependency(pool: OrderFontObjectPool, ref: string, signal?: AbortSignal): Promise<unknown>;
