// Task 5 (docs/2026-07-17-capability-evidence-acquisition/plan.md, CONTROLLER
// ADDENDUM): blocker #1 — nothing ever SEARCHES for an existing
// capability-matrix article. This suite pins the deterministic, offline
// scorer that PROPOSES a candidate (never binds one) plus its I/O edges.
//
// Design decisions pinned here (see task-5-report.md for full reasoning):
//   1. Scores TITLE + TAGS, never `search_text` — search_text interpolates
//      unbounded body prose, which would skew any normalized ratio by how
//      verbose an article happens to be, not by relevance.
//   2. CANDIDATE_SCORE_THRESHOLD = 0.75 (overlap coefficient: shared tokens /
//      min(reference, candidate) token-set size).
//   3. A near-tie (top two candidates within NEAR_TIE_MARGIN) proposes
//      NEITHER — refuse to guess.
//   4. `status: draft` articles ARE proposable — the only real corpus entry
//      is draft, and drafts are already legitimate (pending-review) evidence
//      elsewhere in this pipeline (ensureCapabilityEvidence's localStage).
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../../../../strategy-knowledge/scripts/lib/catalog/catalogBuilder.mjs'
import { knowledgeRoot } from '../../../../../test-support/testRoots.mjs'
import {
  CANDIDATE_SCORE_THRESHOLD,
  MIN_OVERLAP_TOKEN_COUNT,
  NEAR_TIE_MARGIN,
  scoreCapabilityCandidates,
  proposeCapabilityCandidate,
  rejectedSlugsFor,
  loadCatalogEntries,
  discoverCapabilityCandidate,
  renderCapabilityDiscoveryHalt,
} from '../../lib/capability/capabilityDiscovery.mjs'
import { hashCapabilityReference } from '../../lib/featureRouting/featureTypeRouting.mjs'

// Mirrors the SHAPE of the one real capability-matrix catalog entry
// (knowledge/_catalog.json, verified 2026-07-17) without touching the real
// file — the addendum is explicit that no-match/near-tie cases must use
// synthetic fixtures, and this suite keeps EVERY case synthetic/in-memory so
// it never depends on real corpus content drifting.
const ADVANCED_SORT_ENTRY = {
  slug: 'capability-matrix-advanced-sort',
  title: 'Capability Matrix — Advanced Sort (metric sort on the column axis)',
  tags: ['capability-matrix', 'advanced-sort', 'report', 'sorting', 'parity', 'metric-editor'],
  status: 'draft',
  search_text: 'x'.repeat(5000), // deliberately huge — must never affect the score (decision 1)
}

describe('scoreCapabilityCandidates / proposeCapabilityCandidate — pure scorer', () => {
  it('required case: "Report Editor sorting" proposes capability-matrix-advanced-sort above threshold', () => {
    const { proposal, scored } = proposeCapabilityCandidate('Report Editor sorting', [ADVANCED_SORT_ENTRY])
    expect(scored[0].slug).toBe('capability-matrix-advanced-sort')
    expect(scored[0].score).toBeGreaterThanOrEqual(CANDIDATE_SCORE_THRESHOLD)
    expect(proposal).not.toBeNull()
    expect(proposal.slug).toBe('capability-matrix-advanced-sort')
  })

  it('a status:draft article IS proposable (decision 4 — the only real corpus entry is draft)', () => {
    const { proposal } = proposeCapabilityCandidate('Report Editor sorting', [ADVANCED_SORT_ENTRY])
    expect(proposal.status).toBe('draft')
  })

  it('an unrelated reference proposes nothing', () => {
    const { proposal, scored } = proposeCapabilityCandidate('Data Mart Export Scheduling', [ADVANCED_SORT_ENTRY])
    expect(proposal).toBeNull()
    expect(scored[0].overlap).toBe(0)
  })

  it('two near-ties propose NEITHER — refuse to guess', () => {
    const entryA = {
      slug: 'capability-matrix-foo-sort', title: 'Capability Matrix — Foo Sort',
      tags: ['capability-matrix', 'foo-sort', 'report', 'sorting'], status: 'draft',
    }
    const entryB = {
      slug: 'capability-matrix-bar-sort', title: 'Capability Matrix — Bar Sort',
      tags: ['capability-matrix', 'bar-sort', 'report', 'sorting'], status: 'draft',
    }
    const { proposal, scored } = proposeCapabilityCandidate('Report sorting', [entryA, entryB])
    expect(scored[0].score).toBeGreaterThanOrEqual(CANDIDATE_SCORE_THRESHOLD)
    expect(Math.abs(scored[0].score - scored[1].score)).toBeLessThan(NEAR_TIE_MARGIN)
    expect(proposal).toBeNull()
  })

  it('a single confident candidate is proposed even though nothing else is in the catalog', () => {
    const { proposal } = proposeCapabilityCandidate('Report Editor sorting', [ADVANCED_SORT_ENTRY])
    expect(proposal).not.toBeNull()
  })

  it('a candidate below MIN_OVERLAP_TOKEN_COUNT is never proposed even at ratio 1.0 (single trivial token)', () => {
    const tinyEntry = { slug: 'capability-matrix-tiny', title: 'Sort', tags: ['capability-matrix'], status: 'draft' }
    const { proposal, scored } = proposeCapabilityCandidate('Sort', [tinyEntry])
    expect(scored[0].score).toBe(1)
    expect(scored[0].overlap).toBeLessThan(MIN_OVERLAP_TOKEN_COUNT)
    expect(proposal).toBeNull()
  })

  it('an entry with no usable slug is filtered out rather than throwing on the tie-break sort (round 2 minor)', () => {
    // isCapabilityMatrixEntry only checks `tags`, so a tagged-but-slugless
    // entry survives that guard and reaches the `a.slug.localeCompare(b.slug)`
    // tie-break. Two entries at an identical score is what triggers it.
    const slugless = { title: 'Capability Matrix — Advanced Sort', tags: ['capability-matrix', 'sorting'], status: 'draft' }
    const alsoSlugless = { slug: null, title: 'Capability Matrix — Advanced Sort', tags: ['capability-matrix', 'sorting'], status: 'draft' }
    expect(() => proposeCapabilityCandidate('Advanced Sort sorting', [slugless, alsoSlugless])).not.toThrow()
    expect(proposeCapabilityCandidate('Advanced Sort sorting', [slugless, alsoSlugless]).scored).toEqual([])
  })

  it('entries without the capability-matrix tag are excluded regardless of text similarity (capabilityMatrixGuard consulted)', () => {
    const notTagged = { ...ADVANCED_SORT_ENTRY, tags: ['advanced-sort', 'report', 'sorting'] } // no 'capability-matrix' tag
    const { proposal, scored } = proposeCapabilityCandidate('Report Editor sorting', [notTagged])
    expect(scored).toEqual([])
    expect(proposal).toBeNull()
  })

  it('deprecated capability-matrix entries are excluded even when they would otherwise score high', () => {
    const deprecated = { ...ADVANCED_SORT_ENTRY, status: 'deprecated' }
    const { proposal, scored } = proposeCapabilityCandidate('Report Editor sorting', [deprecated])
    expect(scored).toEqual([])
    expect(proposal).toBeNull()
  })

  it('search_text is never consulted, however long or matching it is (decision 1 pin)', () => {
    const searchTextMatchesButTitleTagsDoNot = {
      slug: 'capability-matrix-decoy', title: 'Capability Matrix — Unrelated Feature',
      tags: ['capability-matrix', 'unrelated'],
      search_text: 'report editor sorting '.repeat(200), // huge and keyword-stuffed
      status: 'draft',
    }
    const { proposal } = proposeCapabilityCandidate('Report Editor sorting', [searchTextMatchesButTitleTagsDoNot])
    expect(proposal).toBeNull()
  })

  it('is deterministic — same inputs, same outputs, across repeated calls', () => {
    const first = proposeCapabilityCandidate('Report Editor sorting', [ADVANCED_SORT_ENTRY])
    const second = proposeCapabilityCandidate('Report Editor sorting', [ADVANCED_SORT_ENTRY])
    expect(first).toEqual(second)
  })

  it('handles empty/missing entries and empty reference text without throwing', () => {
    expect(proposeCapabilityCandidate('', []).proposal).toBeNull()
    expect(proposeCapabilityCandidate('Report sorting', []).proposal).toBeNull()
    expect(proposeCapabilityCandidate('', [ADVANCED_SORT_ENTRY]).proposal).toBeNull()
  })
})

// ---- round 2, Important 2: the short-reference specificity floor ---------
//
// Round 1's MIN_OVERLAP_TOKEN_COUNT = 2 made CANDIDATE_SCORE_THRESHOLD inert
// for short references: with `min(|ref|,|cand|)` normalization a 2-token
// reference scores only 0.0/0.5/1.0, so 0.75 degenerates to "both tokens
// matched" — and any 2 incidental shared tokens then drew a MAXIMUM-confidence
// (1.00) proposal. Verified against the real corpus entry before the fix:
//   "Metric Editor" 1.00 | "Column Axis" 1.00 | "Parity Report" 1.00
// None are the Advanced Sort capability. The floor is now 3 — see the module's
// own rationale for why 3 is the ONLY value consistent with both the required
// positive case and these required negatives.
describe('Important 2 regression — short generic references must not draw high-confidence proposals', () => {
  it.each([
    ['Metric Editor'],
    ['Column Axis'],
    ['Parity Report'],
  ])('%j (2 incidental shared tokens) proposes NOTHING despite a 1.00 containment ratio', (reference) => {
    const { proposal, scored } = proposeCapabilityCandidate(reference, [ADVANCED_SORT_ENTRY])
    // The ratio genuinely IS 1.0 — the reference is fully contained in the
    // entry's vocabulary. That is exactly why a ratio alone cannot carry the
    // decision, and why the absolute-evidence floor is load-bearing here.
    expect(scored[0].score).toBe(1)
    expect(scored[0].overlap).toBe(2)
    expect(scored[0].overlap).toBeLessThan(MIN_OVERLAP_TOKEN_COUNT)
    expect(proposal).toBeNull()
  })

  it('the required positive case ("Report Editor sorting", 3 corroborated tokens) still proposes — the floor is not set so high it kills discovery', () => {
    const { proposal, scored } = proposeCapabilityCandidate('Report Editor sorting', [ADVANCED_SORT_ENTRY])
    expect(scored[0].overlap).toBe(3)
    expect(proposal?.slug).toBe('capability-matrix-advanced-sort')
  })

  it('the long-reference case still discriminates via the RATIO, not the floor (0.60 < 0.75 at overlap 3)', () => {
    // "Developer Report Editor > Data > Sorting" — 5 tokens, 3 corroborated.
    // It CLEARS the overlap floor (3), so only the ratio rejects it. This pins
    // that both mechanisms are independently load-bearing.
    const { proposal, scored } = proposeCapabilityCandidate('Developer Report Editor > Data > Sorting', [ADVANCED_SORT_ENTRY])
    expect(scored[0].overlap).toBe(3)
    expect(scored[0].overlap).toBeGreaterThanOrEqual(MIN_OVERLAP_TOKEN_COUNT)
    expect(scored[0].score).toBeCloseTo(0.6, 5)
    expect(scored[0].score).toBeLessThan(CANDIDATE_SCORE_THRESHOLD)
    expect(proposal).toBeNull()
  })
})

// The single highest-value pin in this suite: BCIN-8194 is a REAL, in-flight
// operator run whose shard carries capability_applicability=required and NO
// capability_matrix. It must fall through to the research lane — proposing the
// Advanced Sort article for a History List subscription feature would be a
// false positive on live operator state.
//
// Corpus source (drift-remediation plan §2.1/§2.2): this block builds catalog
// state IN MEMORY with `buildCatalog(knowledgeRoot())` over the COMMITTED
// `knowledge/**/*.md` article sources. It deliberately does NOT read
// `knowledge/_catalog.json`: that file is generated and gitignored, so reading
// it made this suite's verdict depend on whichever pipelines the developer had
// run locally — and, worse, on WHEN it was read inside a full `vitest run`,
// because other suites rebuild the real catalog concurrently. That is exactly
// how this pin failed in a full root `npm test` (Advanced Sort scored 0.2)
// while passing when the file was run alone (0.0).
//
// buildCatalog() is the SAME parser that produces the real catalog, so nothing
// about the scoring contract is relaxed here — only the mutable cache is cut
// out of the loop. It never writes: `writeCatalogAndIndex` is not called and
// the developer's catalog is left untouched.
//
// The reference string is hardcoded verbatim rather than read from the live
// BCIN-8194.json shard, so this test never couples to (or touches) an
// in-flight run's operator state.
describe('BCIN-8194 real reference must never propose the Advanced Sort article (exit-gate pin)', () => {
  const BCIN_8194_REFERENCE = 'MicroStrategy Web History List subscription'
  const ADVANCED_SORT_SLUG = 'capability-matrix-advanced-sort'

  // Built once from committed article sources; shared read-only by every case
  // below. `buildCatalog` is async, hence beforeAll rather than a bare const.
  let capabilityEntries
  beforeAll(async () => {
    const { catalog } = await buildCatalog(knowledgeRoot())
    capabilityEntries = catalog.entries.filter((e) => (e.tags || []).includes('capability-matrix'))
  })

  // §2.2: the candidate must be traceable to a COMMITTED source file, not to a
  // generated cache. `body_path` is the article's repo-relative path, and the
  // entry's own title/tags must still be readable out of that file's
  // frontmatter — if the corpus entry were coming from a stale cache, the file
  // it names could disagree with it (or not exist at all).
  it('the proposed corpus entry is produced from committed article sources, not a generated catalog', () => {
    const entry = capabilityEntries.find((e) => e.slug === ADVANCED_SORT_SLUG)
    expect(entry).toBeDefined()
    expect(entry.body_path).toBe('domain/capability-matrix-advanced-sort.md')

    const articlePath = join(knowledgeRoot(), entry.body_path)
    expect(existsSync(articlePath)).toBe(true)

    const frontmatter = readFileSync(articlePath, 'utf8').split('---')[1]
    expect(frontmatter).toContain(entry.title)
    for (const tag of entry.tags) expect(frontmatter).toContain(tag)
  })

  // Pinned to the ADVANCED SORT entry specifically, not to "proposes nothing".
  //
  // The original form asserted `proposal === null` and `scored[0].score === 0`.
  // That premise held only while the corpus contained no article matching this
  // reference — and the research lane's whole job is to author exactly such an
  // article. Once BCIN-8194's own capability-matrix article was written (it
  // scores 0.8/overlap 4 against its own reference, as it should), the original
  // assertions failed even though nothing regressed.
  //
  // Worse, `knowledge/_catalog.json` is gitignored and regenerated locally, so
  // that form made the test's outcome depend on whether the developer had run
  // the BCIN-8194 pipeline — green in CI, red on any machine that ran it.
  //
  // The durable guarantee is the one the false-positive risk was ever about:
  // a History List subscription feature must never be handed the Advanced Sort
  // article. That holds in both states and is what is pinned here. (Belt and
  // braces in production: discovery also never re-proposes a slug the feature's
  // shard is already bound to, which BCIN-8194's now is.)
  it('never proposes the Advanced Sort article — it scores 0 against a History List reference', () => {
    expect(capabilityEntries.length).toBeGreaterThan(0) // the corpus really does have the entry
    expect(capabilityEntries.some((e) => e.slug === ADVANCED_SORT_SLUG)).toBe(true)

    const { proposal, scored } = proposeCapabilityCandidate(BCIN_8194_REFERENCE, capabilityEntries)
    expect(proposal?.slug).not.toBe(ADVANCED_SORT_SLUG)

    const advancedSort = scored.find((s) => s.slug === ADVANCED_SORT_SLUG)
    expect(advancedSort.score).toBe(0)
    expect(advancedSort.overlap).toBe(0)
  })

  it('the real corpus entry is still discoverable for a genuinely matching reference (proves the pin above is not vacuous)', () => {
    const { proposal } = proposeCapabilityCandidate('Report Editor sorting', capabilityEntries)
    expect(proposal?.slug).toBe(ADVANCED_SORT_SLUG)
  })
})

// ---- round 2, Important 1: operator rejection of a proposal --------------

describe('rejectedSlugsFor / rejection filtering — the escape from the propose-halt', () => {
  const REFERENCE = 'Report Editor sorting'
  const SLUG = 'capability-matrix-advanced-sort'

  it('returns the slugs rejected for THIS reference', () => {
    const mapEntry = {
      capability_discovery_rejections: [{ slug: SLUG, reference_hash: hashCapabilityReference(REFERENCE) }],
    }
    expect(rejectedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set([SLUG]))
  })

  it('is reference-hash-bound: a rejection recorded for reference A does NOT suppress a proposal for reference B', () => {
    const mapEntry = {
      capability_discovery_rejections: [{ slug: SLUG, reference_hash: hashCapabilityReference('Some Other Surface') }],
    }
    expect(rejectedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set())
  })

  it('normalizes the reference the same way the association hash does (case/whitespace drift never resurrects a rejection)', () => {
    const mapEntry = {
      capability_discovery_rejections: [{ slug: SLUG, reference_hash: hashCapabilityReference('report editor sorting') }],
    }
    expect(rejectedSlugsFor(mapEntry, '  Report   Editor  Sorting ')).toEqual(new Set([SLUG]))
  })

  it.each([
    ['no map entry', null],
    ['no rejections field', { feature_type: 'parity-port' }],
    ['rejections is not an array', { capability_discovery_rejections: 'nope' }],
    ['a malformed row', { capability_discovery_rejections: [null, { slug: 42 }, {}] }],
  ])('degrades to an empty set for %s', (_label, mapEntry) => {
    expect(rejectedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set())
  })

  it('a rejected slug is excluded from scoring entirely — the proposal that halted now falls through', () => {
    const before = proposeCapabilityCandidate(REFERENCE, [ADVANCED_SORT_ENTRY])
    expect(before.proposal?.slug).toBe(SLUG) // it WOULD have halted

    const after = proposeCapabilityCandidate(REFERENCE, [ADVANCED_SORT_ENTRY], new Set([SLUG]))
    expect(after.proposal).toBeNull()
    expect(after.scored).toEqual([]) // excluded from scoring, not merely from the proposal
  })

  it('rejecting one slug still allows a DIFFERENT genuinely-matching article to be proposed', () => {
    const other = {
      slug: 'capability-matrix-other-sort', title: 'Capability Matrix — Report Editor Sorting Other',
      tags: ['capability-matrix', 'report', 'editor', 'sorting'], status: 'draft',
    }
    const { proposal } = proposeCapabilityCandidate(REFERENCE, [ADVANCED_SORT_ENTRY, other], new Set([ADVANCED_SORT_ENTRY.slug]))
    expect(proposal?.slug).toBe('capability-matrix-other-sort')
  })

  // The fix must not merely RELOCATE the livelock: rejecting a candidate can
  // surface the runner-up, which halts again. That is correct (a different
  // article is a different question), but it must TERMINATE. It does, because
  // each rejection strictly shrinks the scored pool — so the chain is bounded
  // by the number of capability-matrix entries (the real corpus has ONE, so at
  // most one rejection ever). This drives the only shape where the chain can
  // actually run: a reference long enough for scores to differ by more than
  // NEAR_TIE_MARGIN.
  it('the reject -> propose-runner-up chain strictly shrinks the pool and terminates at the research lane', () => {
    const reference = 'developer report editor data sorting'
    const entries = [
      { slug: 'capability-matrix-all5', title: 'Developer Report Editor Data Sorting', tags: ['capability-matrix', 'extra'], status: 'draft' },
      { slug: 'capability-matrix-four', title: 'Developer Report Editor Data Widget', tags: ['capability-matrix', 'alpha', 'beta'], status: 'draft' },
    ]
    const seen = []
    let rejected = new Set()
    for (let i = 0; i < 5; i += 1) {
      const poolSize = scoreCapabilityCandidates(reference, entries, rejected).length
      const { proposal } = proposeCapabilityCandidate(reference, entries, rejected)
      if (!proposal) break
      seen.push({ slug: proposal.slug, poolSize })
      rejected = new Set([...rejected, proposal.slug])
    }
    expect(seen.map((s) => s.slug)).toEqual(['capability-matrix-all5', 'capability-matrix-four'])
    expect(seen.map((s) => s.poolSize)).toEqual([2, 1]) // strictly shrinking
    expect(scoreCapabilityCandidates(reference, entries, rejected)).toEqual([]) // exhausted -> research
  })
})

describe('loadCatalogEntries — I/O edge, read-only', () => {
  it('returns [] when _catalog.json is absent (ENOENT)', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-catalog-'))
    try {
      expect(await loadCatalogEntries(tmp)).toEqual([])
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('returns [] and does not throw on malformed JSON', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-catalog-'))
    try {
      writeFileSync(join(tmp, '_catalog.json'), '{ not valid json')
      expect(await loadCatalogEntries(tmp)).toEqual([])
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('returns the entries array from a valid catalog', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-catalog-'))
    try {
      writeFileSync(join(tmp, '_catalog.json'), JSON.stringify({ schema_version: 1, entries: [ADVANCED_SORT_ENTRY] }))
      const entries = await loadCatalogEntries(tmp)
      expect(entries).toHaveLength(1)
      expect(entries[0].slug).toBe('capability-matrix-advanced-sort')
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})

describe('discoverCapabilityCandidate — I/O edge composing loader + scorer', () => {
  it('returns null when the decision has no legacy_reference', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-'))
    try {
      expect(await discoverCapabilityCandidate({ decision: { legacy_reference: null }, env: { KNOWLEDGE_DIR: tmp } })).toBeNull()
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('returns null when the knowledge dir has no catalog at all', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-'))
    try {
      const result = await discoverCapabilityCandidate({ decision: { legacy_reference: 'Report Editor sorting' }, env: { KNOWLEDGE_DIR: tmp } })
      expect(result).toBeNull()
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('proposes the matching candidate end-to-end through the real loader', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-'))
    try {
      writeFileSync(join(tmp, '_catalog.json'), JSON.stringify({ schema_version: 1, entries: [ADVANCED_SORT_ENTRY] }))
      const result = await discoverCapabilityCandidate({ decision: { legacy_reference: 'Report Editor sorting' }, env: { KNOWLEDGE_DIR: tmp } })
      expect(result?.slug).toBe('capability-matrix-advanced-sort')
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  // Round-2 reviewer aside: they called discoverCapabilityCandidate(ref, arr)
  // positionally and got a falsy result even where the scorer said 1.00, and
  // asked whether the top-level API actually proposes where the scorer does.
  // It does — the function takes ONE options object; a positional string makes
  // `decision` undefined, so it returns null via the no-reference guard. This
  // pins the agreement explicitly so the two can never silently drift.
  it('agrees with the pure scorer — proposes exactly where proposeCapabilityCandidate proposes', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-'))
    try {
      writeFileSync(join(tmp, '_catalog.json'), JSON.stringify({ schema_version: 1, entries: [ADVANCED_SORT_ENTRY] }))
      for (const reference of ['Report Editor sorting', 'Metric Editor', 'Data Mart Export Scheduling']) {
        const viaScorer = proposeCapabilityCandidate(reference, [ADVANCED_SORT_ENTRY]).proposal
        const viaEdge = await discoverCapabilityCandidate({ decision: { legacy_reference: reference }, env: { KNOWLEDGE_DIR: tmp } })
        expect(viaEdge?.slug ?? null).toBe(viaScorer?.slug ?? null)
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('honors a persisted rejection carried on the mapEntry (the halt does not re-fire after an operator rejects)', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-'))
    try {
      writeFileSync(join(tmp, '_catalog.json'), JSON.stringify({ schema_version: 1, entries: [ADVANCED_SORT_ENTRY] }))
      const decision = { legacy_reference: 'Report Editor sorting' }
      const mapEntry = {
        capability_discovery_rejections: [
          { slug: 'capability-matrix-advanced-sort', reference_hash: hashCapabilityReference('Report Editor sorting') },
        ],
      }
      expect(await discoverCapabilityCandidate({ decision, env: { KNOWLEDGE_DIR: tmp } })).not.toBeNull()
      expect(await discoverCapabilityCandidate({ decision, mapEntry, env: { KNOWLEDGE_DIR: tmp } })).toBeNull()
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  // Minor 4 (final-whole-branch-review fix): scoreCapabilityCandidates
  // already filtered rejectedSlugs but never consulted mapEntry.capability_matrix
  // — a slug the shard is ALREADY bound to. If that binding's article ever
  // becomes unresolvable (catalog entry present, article body missing/deleted
  // on disk), every subsequent run re-proposes the SAME slug it is already
  // bound to, and ACCEPT is a no-op (associateCapabilityArticle rewriting an
  // identical binding) — a repeating halt escapable only via REJECT, never by
  // its own "correct" answer. Proposing an article a feature is already bound
  // to is never useful, so discovery must exclude it unconditionally.
  it('never re-proposes a slug the shard is already bound to via capability_matrix (no explicit rejection recorded)', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-bound-'))
    try {
      writeFileSync(join(tmp, '_catalog.json'), JSON.stringify({ schema_version: 1, entries: [ADVANCED_SORT_ENTRY] }))
      const decision = { legacy_reference: 'Report Editor sorting' }
      // No capability_discovery_rejections at all — only a BINDING.
      const mapEntry = { capability_matrix: 'capability-matrix-advanced-sort' }

      // Sanity: with no binding, this reference DOES propose the same entry.
      expect(await discoverCapabilityCandidate({ decision, env: { KNOWLEDGE_DIR: tmp } })).not.toBeNull()
      // With the binding present, the identical proposal must be suppressed.
      expect(await discoverCapabilityCandidate({ decision, mapEntry, env: { KNOWLEDGE_DIR: tmp } })).toBeNull()
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  // A binding to a DIFFERENT slug than the one discovery would propose must
  // not suppress the real proposal — only the bound slug itself is excluded.
  it('a binding to a different slug does not suppress a genuine proposal for this one', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cap-discovery-bound-other-'))
    try {
      writeFileSync(join(tmp, '_catalog.json'), JSON.stringify({ schema_version: 1, entries: [ADVANCED_SORT_ENTRY] }))
      const decision = { legacy_reference: 'Report Editor sorting' }
      const mapEntry = { capability_matrix: 'capability-matrix-some-other-slug' }

      const proposal = await discoverCapabilityCandidate({ decision, mapEntry, env: { KNOWLEDGE_DIR: tmp } })
      expect(proposal?.slug).toBe('capability-matrix-advanced-sort')
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})

describe('renderCapabilityDiscoveryHalt — mirrors routingHalt.mjs\'s HALT_*/PHASE/FEATURE/REASON/NEXT_ACTION shape', () => {
  const candidate = { slug: 'capability-matrix-advanced-sort', score: 1, status: 'draft', title: 'Capability Matrix — Advanced Sort' }
  const decision = { feature_type: 'parity-port', legacy_reference: 'Report Editor sorting', capability_applicability: 'required' }

  it('names the halt code, the feature, and the candidate slug', () => {
    const text = renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate })
    expect(text).toMatch(/^HALT_CAPABILITY_DISCOVERY_PROPOSED/)
    expect(text).toContain('PHASE: phase2_5')
    expect(text).toContain('FEATURE: BCIN-1234')
    expect(text).toContain('capability-matrix-advanced-sort')
    expect(text).toMatch(/NEXT_ACTION/)
  })

  it('names the exact re-declaration operators must supply, including the new capability_matrix field', () => {
    const text = renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate })
    expect(text).toContain('capability_applicability=required capability_matrix=capability-matrix-advanced-sort')
  })

  it('never claims a specific exit code — Task 6 owns exit-code mapping', () => {
    const text = renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate })
    expect(text).not.toMatch(/exit code 6/i)
  })

  // Round 2, Important 1: round 1's halt told operators that omitting
  // capability_matrix would "fall through to the remote-research lane". That
  // instruction reproduced the halt verbatim, forever — capability_matrix
  // never enters the decision object, so an identical declaration yields an
  // identical proposal. A NEXT_ACTION that provably cannot work is worse than
  // none. The rejection declaration below is the real escape; these pin that
  // the text names IT and no longer names the livelocking advice.
  it('names the REJECTION declaration, keeping required + the correct legacy_reference', () => {
    const text = renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate })
    expect(text).toContain('capability_applicability=required capability_matrix_rejected=capability-matrix-advanced-sort')
  })

  it('no longer advises "omit capability_matrix" as the rejection path (that advice livelocked)', () => {
    const text = renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate })
    expect(text).not.toMatch(/omits? capability_matrix\b(?!_rejected)/)
  })

  it('does not steer operators toward not-applicable, which the plan reserves for honest disproof', () => {
    const text = renderCapabilityDiscoveryHalt({ featureId: 'BCIN-1234', decision, candidate })
    expect(text).not.toMatch(/capability_applicability=not-applicable/)
  })
})
