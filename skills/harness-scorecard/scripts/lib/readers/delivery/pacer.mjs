// GitHub search pacing (SPEC-feature-delivery §4, plan D7): the search API allows 30 calls a minute, so no
// more than `limit` searches start in any rolling `windowMs`, and each starts at least `minGapMs` after the last
// (a burst of 24 searches hit GitHub's secondary rate limit in the 2026-11-24 real check). waitMs is pure; createPacer is the I/O edge
// (clock and sleep injected, so tests use a fake clock). Its start instants are local to one pacer.
export const SEARCHES_PER_WINDOW = 30
export const WINDOW_MS = 60000
export const MIN_GAP_MS = 2500
export const MIN_GAP_ENV = 'HARNESS_DELIVERY_MIN_GAP_MS'

// Test-only override of the gap (a child-process test must not sleep 2.5 s per search). Honoured only when
// it is a whole number ≥ 0; anything else, or no value, keeps MIN_GAP_MS. Pure: env → ms.
export const minGapFrom = (env = {}) => {
  const raw = String(env?.[MIN_GAP_ENV] ?? '').trim()
  const ms = Number(raw)
  return /^[0-9]+$/.test(raw) && Number.isSafeInteger(ms) ? ms : MIN_GAP_MS
}

const realSleep = (ms) => new Promise((done) => { setTimeout(done, ms) })

// stamps: start instants (ms) of earlier searches, oldest first → ms to wait before the next one.
const windowWait = (recent, nowMs, limit, windowMs) =>
  (recent.length < limit ? 0 : recent[recent.length - limit] + windowMs - nowMs)

const gapWait = (stamps, nowMs, minGapMs) => (stamps.length ? stamps[stamps.length - 1] + minGapMs - nowMs : 0)

export const waitMs = (stamps, nowMs, { limit = SEARCHES_PER_WINDOW, windowMs = WINDOW_MS, minGapMs = MIN_GAP_MS } = {}) => {
  const recent = stamps.filter((at) => nowMs - at < windowMs)
  return Math.max(0, windowWait(recent, nowMs, limit, windowMs), gapWait(stamps, nowMs, minGapMs))
}

// → async () => void: resolves when the next search may start, and records its start.
export const createPacer = ({ now = Date.now, sleep = realSleep, limit = SEARCHES_PER_WINDOW, windowMs = WINDOW_MS, minGapMs = MIN_GAP_MS } = {}) => {
  let stamps = []
  return async () => {
    const wait = waitMs(stamps, now(), { limit, windowMs, minGapMs })
    if (wait > 0) await sleep(wait)
    const at = now()
    stamps = [...stamps.filter((s) => at - s < windowMs), at]
  }
}
