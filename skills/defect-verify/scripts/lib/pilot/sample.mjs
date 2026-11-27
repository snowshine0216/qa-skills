// Pure, seeded sampling of the RTT Ready For Validation queue for pilot mode.
import { CONSUMPTION_QA_OWNERS } from '../../../../../lib/qa-owners/consumption.mjs'

// Jira filter 30581 (owner, 2026-11-25): RTT assignees, Defect, Ready For Validation. The JQL text is
// embedded, not `filter = 30581`, so a recorded run stays reproducible if the filter is edited. The
// assignees are the shared consumption QA owner roster (lib/qa-owners/consumption.json).
const RTT_ASSIGNEES = CONSUMPTION_QA_OWNERS.accounts

export const PILOT_JQL =
  `type = Defect AND assignee in (${RTT_ASSIGNEES.join(', ')}) AND status = "Ready For Validation" ORDER BY updatedDate ASC`

export const PILOT_FILTER_ID = '30581'
export const DEFAULT_COUNT = 5
const MAX_SEED = 2 ** 32 - 1

// Small 32-bit PRNG: a seed always yields the same sequence in [0, 1).
export const mulberry32 = (seed) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const byKey = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

// Partial Fisher–Yates over the key-sorted population, so Jira's order never changes the sample.
export const sampleIssues = (issues, { count, seed }) => {
  const pool = [...issues].sort(byKey)
  const next = mulberry32(seed)
  const n = Math.min(count, pool.length)
  for (let i = 0; i < n; i += 1) {
    const j = i + Math.floor(next() * (pool.length - i))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, n)
}

export const parseSeed = (raw) => {
  const text = String(raw ?? '')
  if (!/^\d+$/.test(text) || Number(text) > MAX_SEED) return { error: `--seed must be an integer 0..${MAX_SEED}` }
  return { seed: Number(text) }
}

export const randomSeed = (random = Math.random) => Math.floor(random() * (MAX_SEED + 1))
