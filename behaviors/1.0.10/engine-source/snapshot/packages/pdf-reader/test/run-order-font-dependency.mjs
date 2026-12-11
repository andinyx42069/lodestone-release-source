import assert from 'node:assert/strict';
import { awaitOrderFontDependency } from '../dist/orderFontDependency.js';

let positive = 0, negative = 0;
const testFont = { fontMatrix: [0.001, 0, 0, 0.001, 0, 0], vertical: false, isType3Font: false };
function trackedSignal() {
  const controller = new AbortController(), listeners = new Set();
  return {
    controller, listeners,
    signal: {
      get aborted() { return controller.signal.aborted; },
      addEventListener(type, listener, options) {
        assert.equal(type, 'abort'); listeners.add(listener);
        controller.signal.addEventListener(type, listener, options);
      },
      removeEventListener(type, listener) {
        assert.equal(type, 'abort'); listeners.delete(listener);
        controller.signal.removeEventListener(type, listener);
      },
    },
  };
}
function pendingPool() {
  let resolve, reject, calls = 0;
  return {
    pool: { get(ref, onValue, onError) { assert.equal(ref, 'test-font-01'); calls++; resolve = onValue; reject = onError; return null; } },
    resolve: value => resolve(value), reject: value => reject(value), get calls() { return calls; },
  };
}
const abort = error => error.name === 'AbortError' && error.message === 'Operation aborted.';

{
  const state = trackedSignal(), source = pendingPool(); let complete = false;
  const result = awaitOrderFontDependency(source.pool, 'test-font-01', state.signal).then(value => { complete = true; return value; });
  await Promise.resolve();
  assert.equal(complete, false, 'An unresolved worker font must stay pending, rather than becoming absent.');
  assert.equal(state.listeners.size, 1); assert.equal(source.calls, 1);
  source.resolve(testFont);
  assert.equal(await result, testFont, 'The exact resolved font object reaches the caller.');
  assert.equal(state.listeners.size, 0); positive++;
}
{
  const state = trackedSignal(); let calls = 0;
  const pool = { get(ref, resolve) { calls++; resolve(testFont); return null; } };
  assert.equal(await awaitOrderFontDependency(pool, 'test-font-01', state.signal), testFont);
  assert.equal(calls, 1); assert.equal(state.listeners.size, 0); positive++;
}
{
  const source = pendingPool(), result = awaitOrderFontDependency(source.pool, 'test-font-01');
  source.resolve(testFont); assert.equal(await result, testFont); positive++;
}
{
  const state = trackedSignal(), source = pendingPool();
  const result = awaitOrderFontDependency(source.pool, 'test-font-01', state.signal);
  const rejected = assert.rejects(result, abort);
  state.controller.abort(); await rejected;
  assert.equal(state.listeners.size, 0, 'A never-resolving font must cancel and detach.');
  source.resolve(testFont); source.reject(new Error('Authored late failure'));
  await Promise.resolve(); assert.equal(state.listeners.size, 0); negative++;
}
{
  const state = trackedSignal(), source = pendingPool(); state.controller.abort();
  await assert.rejects(awaitOrderFontDependency(source.pool, 'test-font-01', state.signal), abort);
  assert.equal(source.calls, 0, 'A pre-aborted request must not register a PDF object dependency.');
  assert.equal(state.listeners.size, 0); negative++;
}
{
  const state = trackedSignal(), source = pendingPool(), add = state.signal.addEventListener;
  state.signal.addEventListener = (...args) => { add(...args); state.controller.abort(); };
  await assert.rejects(awaitOrderFontDependency(source.pool, 'test-font-01', state.signal), abort);
  assert.equal(source.calls, 0, 'Cancellation while registering must settle before requesting the font.');
  assert.equal(state.listeners.size, 0); negative++;
}
{
  const state = trackedSignal(), source = pendingPool();
  const result = awaitOrderFontDependency(source.pool, 'test-font-01', state.signal);
  const rejected = assert.rejects(result, { message: 'PDF font dependency unavailable.' });
  source.reject(new Error('Authored private-looking dependency details must not escape.')); await rejected;
  source.resolve(testFont); assert.equal(state.listeners.size, 0); negative++;
}
{
  const state = trackedSignal();
  const pool = { get() { throw new Error('Authored dependency error must be replaced.'); } };
  await assert.rejects(awaitOrderFontDependency(pool, 'test-font-01', state.signal), { message: 'PDF font dependency unavailable.' });
  assert.equal(state.listeners.size, 0); negative++;
}
for (const synchronous of [false, true]) {
  const state = trackedSignal(), dependencyAbort = new DOMException('Authored source-specific text', 'AbortError');
  const pool = { get(ref, resolve, reject) { if (synchronous) throw dependencyAbort; reject(dependencyAbort); return null; } };
  await assert.rejects(awaitOrderFontDependency(pool, 'test-font-01', state.signal), abort);
  assert.equal(state.listeners.size, 0); negative++;
}
{
  const state = trackedSignal();
  const pool = { get(ref, resolve, reject) { resolve(testFont); reject(new Error('Authored duplicate callback')); resolve({}); return null; } };
  assert.equal(await awaitOrderFontDependency(pool, 'test-font-01', state.signal), testFont, 'Only the first dependency callback settles.');
  state.controller.abort(); assert.equal(state.listeners.size, 0); positive++;
}
console.log(JSON.stringify({ suite: 'order-font-dependency', passed: true, positive, negative }));
