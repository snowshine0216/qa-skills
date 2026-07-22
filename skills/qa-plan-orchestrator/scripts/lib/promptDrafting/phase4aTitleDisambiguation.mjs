import { BULLET_RE, isScenarioLine, stripPriorityTag } from '../scenarioOps/scenarioBlockEngine.mjs'

// Exhaustive-4a cross-shard scenario-title collision disambiguation (item 003 fix round 1,
// finding 4; hardened fix round 2, finding 3). Split out of phase4aShards.mjs in the batch-5
// decomposition -- see phase4aAssembly.mjs for how this is used during draft assembly.

// Pure: every SCENARIO-level bullet's tag-stripped title within a fragment BODY, in document
// order. Pre-Requisites/Common Setup blocks are not candidate scenarios, so this only looks at
// `.body` (already split out by splitFragment).
function extractFragmentScenarioTitles(body) {
  const titles = []
  for (const line of body.split('\n')) {
    const m = line.match(BULLET_RE)
    if (!m) continue
    const rest = line.slice(m[0].length)
    if (!isScenarioLine(rest)) continue
    titles.push(stripPriorityTag(rest))
  }
  return titles
}

// Pure-ish (reads the shared usedTitles registry): the first available disambiguated title for
// `base` — `base` itself when free, else `base (2)`, `base (3)`, ... deterministic ordinal
// until unique (item 003 fix round 2, finding 3).
function nextAvailableTitle(base, usedTitles) {
  if (!usedTitles.has(base)) return base
  for (let n = 2; ; n += 1) {
    const candidate = `${base} (${n})`
    if (!usedTitles.has(candidate)) return candidate
  }
}

// Renames every SCENARIO-level occurrence of `oldTitle` in `body`, PER OCCURRENCE (item 003
// fix round 2, finding 3): each occurrence draws its own unique final title from
// nextAvailableTitle — so intra-shard duplicates of a colliding title get DISTINCT ordinals
// instead of identical renames that stay just as ambiguous. The suffix is appended to the
// whole bullet line (tag + original title untouched, purely additive). Records one
// { from, to, shard } row per occurrence into `renames` and claims each final title in
// `usedTitles` (both caller-owned accumulators, scoped to one assembly call).
function renameCollidingOccurrences(body, oldTitle, slug, usedTitles, renames) {
  const lines = body.split('\n').map((line) => {
    const m = line.match(BULLET_RE)
    if (!m) return line
    const rest = line.slice(m[0].length)
    if (!isScenarioLine(rest) || stripPriorityTag(rest) !== oldTitle) return line
    const to = nextAvailableTitle(`${oldTitle} — ${slug}`, usedTitles)
    usedTitles.add(to)
    renames.push({ from: oldTitle, to, shard: slug })
    return `${line}${to.slice(oldTitle.length)}`
  })
  return lines.join('\n')
}

// Pure: cross-shard scenario-title collision disambiguation (item 003 fix round 1, finding 4 —
// adversarial 2; hardened in fix round 2, finding 3). Each exhaustive-4a shard only enforces
// INTRA-shard title uniqueness (its own drafting contract, checked elsewhere by parse-lint) —
// it has no visibility into sibling shards' titles, so the SAME title appearing in two
// different shards is an expected outcome of parallel drafting, not a shard's contract
// violation. Left unresolved, it crashes phase 4c's findScenarioBlock
// (REFINE_APPLY_AMBIGUOUS_TITLE) the moment compress tries to locate either block by title.
// Deterministically renames every LATER (by fragment/shard order) occurrence by appending
// " — <section slug>" — and (round 2) RE-CHECKS each rename against the FULL title set (every
// native title across all shards + every rename already assigned): a residual collision (e.g.
// section slug "grid" colliding with a native "T — grid" that legitimately uses the prescribed
// " — <value>" suffix convention) takes a deterministic ordinal " (2)", " (3)", ... until
// unique, and intra-shard duplicates of a colliding title get DISTINCT ordinals. One
// { from, to, shard } row is recorded per renamed OCCURRENCE. A duplicate confined WITHIN one
// shard (never colliding cross-shard) is intentionally left alone — that shard's own contract
// violation, not this fix's job (its own parse-lint / uniqueness check is the backstop).
export function disambiguateCrossShardTitles(frags) {
  const usedTitles = new Set(frags.flatMap((f) => extractFragmentScenarioTitles(f.body)))
  const firstShardForTitle = new Map()
  const renames = []
  const nextFrags = frags.map((f) => {
    const titlesInThisShard = [...new Set(extractFragmentScenarioTitles(f.body))]
    let body = f.body
    for (const title of titlesInThisShard) {
      if (!firstShardForTitle.has(title)) {
        firstShardForTitle.set(title, f.slug)
        continue
      }
      body = renameCollidingOccurrences(body, title, f.slug, usedTitles, renames)
    }
    return { ...f, body }
  })
  return { frags: nextFrags, renames }
}
