'use strict'
{
// M2: one startup snapshot. The calendar and record list defer their first load until the Sync controller
// has read the first attempts list (at most WAIT_MS). An attempt already finished in that list is then inside
// their snapshot and needs no second publication. If the list is slow, the consumers load anyway and the
// controller republishes first-observed finished attempts, exactly as for a consumer that loaded before
// this gate existed (the startup race guard in client-publication.test.mjs).
const WAIT_MS = 600
let release
let state = 'waiting'
const ready = new Promise(resolve => { release = resolve })
let deferred = 0
const open = next => { if (state !== 'waiting') return false; state = next; release(); return true }
const timer = setTimeout(() => { open('timed-out') }, WAIT_MS)
globalThis.qaStartup = {
  defer(load) { deferred += 1; void ready.then(load) },
  // True only when this first list is what releases consumers that are still waiting: they read after it.
  syncObserved() { clearTimeout(timer); return open('observed') && deferred > 0 },
}
}
