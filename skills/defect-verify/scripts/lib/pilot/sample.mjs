// Pure, seeded sampling of the RTT Ready For Validation queue for pilot mode.

// Jira filter 30581 (owner, 2026-11-25): RTT assignees, Defect, Ready For Validation. The JQL text is
// embedded, not `filter = 30581`, so a recorded run stays reproducible if the filter is edited.
const RTT_ASSIGNEES = Object.freeze([
  '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40', '557058:94d57215-29f6-4706-b1be-6325e0f12fc0',
  '5c6678e5bc6e9876e6842057', '557058:68e32e34-94c8-4c62-8932-f4c221985b06', '5c6689ca27daf22edc5dc5be',
  '5c82655262a2f76817b7f689', '557058:65fbcfd5-7a9a-49f4-998d-298bfa908a5b', '5c044c2fd8fae3561c1966c0',
  '557058:5adfb8b4-5972-4b2f-80cf-f8f9529b379f', '557058:dece6a53-d9c8-48f9-8f81-17a4b498d7a1',
  '61ba51a91baa2b0069e93f95', '5b72cdcee6230705b624d9c6', '557058:335cdb7e-3bd0-45ab-95e5-0f7d506533ec',
])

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
