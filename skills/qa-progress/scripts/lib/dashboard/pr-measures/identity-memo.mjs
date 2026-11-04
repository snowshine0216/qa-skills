import { digest } from '../sync/contract.mjs'

// Identity-keyed caches for pure functions of parsed, never-mutated envelopes. One calendar read checks the same
// ~300 KB PR envelope once per retained PR per sync run; re-hashing and re-projecting it each time dominated the
// read. Each cache is unobservable: it returns exactly what `fn(value)` returns, holds only weak keys, never sees
// primitives and never stores a failure.
export function memoByIdentity(fn) {
  const results = new WeakMap()
  return value => {
    if (value === null || typeof value !== 'object') return fn(value)
    if (!results.has(value)) results.set(value, fn(value))
    return results.get(value)
  }
}
export const memoDigest = memoByIdentity(digest)
