import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildSpineResolverPrompt,
  sanitizeSpineValue,
  applySpineValueSanitizer,
  sanitizePlatformMatrixTokens,
  resolveKnowledgeDir,
  capabilityArticleCandidatePath,
  resolveCapabilityMatrixPaths,
  expandPerAxisDimensions,
} from '../../lib/spine/spineResolverInputs.mjs'
import * as spineResolverInputsModule from '../../lib/spine/spineResolverInputs.mjs'
import { hashCapabilityReference } from '../../lib/featureRouting/referenceHashing.mjs'
// The capability-article parser moved to capabilityArticle.mjs (Item 3.5); this
// suite still needs the real article's stanzas to drive per-axis expansion.
import { parseCapabilityMatrixStanzas } from '../../lib/capability/capabilityArticle.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const REAL_ARTICLE_PATH = resolve(REPO_ROOT, 'knowledge', 'domain', 'capability-matrix-advanced-sort.md')

// ADR 0025 deleted every routing-inference helper that used to live here
// (buildKeywordSignal, extractTypedJiraLinks, readParityEvidenceText,
// readRoutingEvidence, readParityMapEntry, TYPED_LINK_RE) — with no tiers there
// is no evidence left to assemble for a routing decision; the decision arrives
// already made, from decisionContext.mjs. Pinned here so a future regression
// can't silently resurrect one of these under the old name.
describe('deleted routing-inference helpers (ADR 0025 — pinned as gone)', () => {
  it('no longer exports buildKeywordSignal / extractTypedJiraLinks / readParityEvidenceText / readRoutingEvidence / readParityMapEntry / TYPED_LINK_RE', () => {
    expect(spineResolverInputsModule.buildKeywordSignal).toBeUndefined()
    expect(spineResolverInputsModule.extractTypedJiraLinks).toBeUndefined()
    expect(spineResolverInputsModule.readParityEvidenceText).toBeUndefined()
    expect(spineResolverInputsModule.readRoutingEvidence).toBeUndefined()
    expect(spineResolverInputsModule.readParityMapEntry).toBeUndefined()
    expect(spineResolverInputsModule.TYPED_LINK_RE).toBeUndefined()
  })
})

describe('buildSpineResolverPrompt (pure)', () => {
  it('explicitly supplies the reviewed source-obligation packet and raw evidence index', () => {
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-1', runDir: '/run', decision: {} })
    expect(prompt).toContain('/run/context/spine_source_manifest.json')
    expect(prompt).toContain('/run/context/spine_source_obligations.json')
    expect(prompt).toContain('/run/context/spine_source_review.json')
    expect(prompt).toMatch(/needs_clarification.*typed unresolved applicability/i)
    expect(prompt).toMatch(/Preserve every typed unresolved applicability obligation/i)
    expect(prompt).toContain('/run/context/github_raw_diff_BCIN-1/index.md')
    expect(prompt).toContain('/run/context/design_contracts_BCIN-1.md')
    expect(prompt).toContain('/run/context/jira_related_issues_BCIN-1.md')
  })
  it('names the feature decision and the context/reference inputs, and forbids re-deciding it', () => {
    const decision = { feature_type: 'parity-port', capability_applicability: 'required', legacy_reference: 'Workstation', source: 'operator-declaration' }
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-9007', runDir: '/tmp/run-9007', decision })
    expect(prompt).toMatch(/Feature decision/)
    expect(prompt).toMatch(/do NOT re-decide/i)
    expect(prompt).toMatch(/parity-port/)
    expect(prompt).toMatch(/required/)
    expect(prompt).toMatch(/Workstation/)
    expect(prompt).toMatch(/operator-declaration/)
    expect(prompt).toMatch(/surface-coordinates\.md/)
    expect(prompt).toMatch(/interrogation-taxonomy\.md/)
    expect(prompt).toMatch(/coverage_spine\.json/)
  })

  // ADR 0025: the ADR 0014-shaped routing block is gone entirely — no
  // "Feature-type routing" heading, no tier:/evidence: lines.
  it('renders the "Feature decision" block, never the deleted "Feature-type routing" block, and carries no tier/evidence lines', () => {
    const decision = { feature_type: 'enhancement', capability_applicability: 'required', legacy_reference: null, source: 'parity-map' }
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-9008', runDir: '/tmp/run-9008', decision })
    expect(prompt).not.toMatch(/Feature-type routing/i)
    expect(prompt).not.toMatch(/^\s*tier:/mi)
    expect(prompt).not.toMatch(/^\s*evidence:/mi)
  })
})

describe('buildSpineResolverPrompt — knowledge inputs (criterion 8)', () => {
  it('lists wiki_knowledge and the capability-matrix article path when a slug is present', () => {
    const capPath = '/abs/knowledge/domain/capability-matrix-advanced-sort.md'
    const prompt = buildSpineResolverPrompt({
      featureId: 'BCIN-8337',
      runDir: '/run',
      decision: { feature_type: 'parity-port', capability_applicability: 'required', legacy_reference: 'Developer' },
      capabilityMatrixPaths: [capPath],
      capabilitySlug: 'capability-matrix-advanced-sort',
    })
    expect(prompt).toContain(join('/run', 'context', 'wiki_knowledge_BCIN-8337.md'))
    expect(prompt).toContain(capPath)
  })
  it('omits the capability-matrix line when no paths are supplied (degraded)', () => {
    const prompt = buildSpineResolverPrompt({ featureId: 'X', runDir: '/run', decision: {}, capabilityMatrixPaths: [] })
    expect(prompt).not.toContain('Capability-matrix article')
  })
})

// Item 4.5 / Gap 2: the capability-matrix article path and its
// `capability:<slug>#<stanza-id>` citation-contract line are gated TOGETHER by
// capabilitySlug — a stray capabilityMatrixPaths entry without a usable slug
// must never leak the article in without the citation rule the agent needs to
// use it correctly (mirrors resolveCapabilitySlug's inert-on-gate-off semantics).
describe('buildSpineResolverPrompt — capability citation contract (Item 4.5, Gap 2 gating)', () => {
  const capPath = '/abs/knowledge/domain/capability-matrix-advanced-sort.md'

  it('contains the capability:<slug>#<stanza-id> citation contract when an article + slug are present', () => {
    const prompt = buildSpineResolverPrompt({
      featureId: 'BCIN-8337',
      runDir: '/run',
      decision: { feature_type: 'parity-port', capability_applicability: 'required', legacy_reference: 'Developer' },
      capabilityMatrixPaths: [capPath],
      capabilitySlug: 'capability-matrix-advanced-sort',
    })
    expect(prompt).toContain(capPath)
    expect(prompt).toContain('capability:capability-matrix-advanced-sort#<stanza-id>')
    expect(prompt).toMatch(/Citing the capability matrix/)
  })

  it('contains NEITHER the article path NOR the citation token rule when the lane is gated off (no slug)', () => {
    const prompt = buildSpineResolverPrompt({
      featureId: 'BCIN-8337',
      runDir: '/run',
      decision: { feature_type: 'parity-port', capability_applicability: 'not-applicable', legacy_reference: null },
      capabilityMatrixPaths: [],
      capabilitySlug: null,
    })
    expect(prompt).not.toContain(capPath)
    expect(prompt).not.toMatch(/Citing the capability matrix/)
    expect(prompt).not.toContain('capability:')
  })
})

// Task 16 (spec §8): the sibling line no longer says "read every *.md" — it
// enumerates the CURRENT generation manifest's selected artifact paths
// explicitly (or says there are none), carries the spec §6 untrusted-evidence
// warning, and documents the two provenance token forms verbatim.
describe('buildSpineResolverPrompt — sibling plans (spec §8, Task 16: manifest-selected artifacts only)', () => {
  const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')

  function manifestFixture() {
    const artifactPath1 = 'skills/qa-plan-orchestrator/output/BCIN-8337/context/sibling_plans_BCIN-8337/generations/h1/g1/111.page.md'
    const artifactPath2 = 'skills/qa-plan-orchestrator/output/BCIN-8337/context/sibling_plans_BCIN-8337/generations/h1/g1/222__att1__x.xmind.md'
    return {
      manifest: {
        schema_version: 2,
        selected: [
          { page_id: '111', title: 'Sibling A', artifact_ids: ['111#page'] },
          { page_id: '222', title: 'Sibling B', artifact_ids: ['222#attachment:att1@v1:markdown'] },
        ],
        artifacts: [
          { artifact_id: '111#page', kind: 'page-md', page_id: '111', status: 'usable', path: artifactPath1, byte_size: 1, sha256: 'a' },
          { artifact_id: '222#attachment:att1@v1:markdown', kind: 'xmind-md', page_id: '222', attachment_id: 'att1', attachment_version: 1, status: 'usable', path: artifactPath2, byte_size: 1, sha256: 'b' },
        ],
      },
      absPaths: [join(REPO_ROOT, artifactPath1), join(REPO_ROOT, artifactPath2)],
    }
  }

  it('lists exactly the 2 selected artifact paths + _fetch.json, never "read every"', () => {
    const { manifest, absPaths } = manifestFixture()
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-8337', runDir: '/run', decision: {}, siblingManifest: manifest, siblingPlansOff: false })
    expect(prompt).toContain(join('/run', 'context', 'sibling_plans_BCIN-8337', '_fetch.json'))
    expect(prompt).toContain(absPaths[0])
    expect(prompt).toContain(absPaths[1])
    expect(prompt).not.toMatch(/read every/i)
  })

  it('carries the untrusted-evidence warning (spec §6) and the two citation token forms', () => {
    const { manifest } = manifestFixture()
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-8337', runDir: '/run', decision: {}, siblingManifest: manifest, siblingPlansOff: false })
    expect(prompt).toMatch(/untrusted/i)
    expect(prompt).toMatch(/never (follow|treat).*instruction/i)
    expect(prompt).toMatch(/override/i)
    expect(prompt).toContain('sibling:<page-id>#page')
    expect(prompt).toContain('sibling:<page-id>#attachment:<attachment-id>@v<version>')
  })

  it('says there are no sibling plans (never a directory to glob) when the manifest is null', () => {
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-8337', runDir: '/run', decision: {}, siblingPlansOff: false })
    expect(prompt).toMatch(/no sibling plans/i)
    expect(prompt).not.toContain(join('/run', 'context', 'sibling_plans_BCIN-8337'))
    expect(prompt).not.toMatch(/read every/i)
  })

  it('says there are no sibling plans when the manifest has an empty selection', () => {
    const prompt = buildSpineResolverPrompt({
      featureId: 'BCIN-8337', runDir: '/run', decision: {},
      siblingManifest: { schema_version: 2, selected: [], artifacts: [] },
      siblingPlansOff: false,
    })
    expect(prompt).toMatch(/no sibling plans/i)
  })

  it('writes to the overridden outputPath (attempt-scoped dispatch) instead of coverage_spine.json', () => {
    const attemptPath = join('/run', 'coverage_spine_resolution_attempts', 'gen-1', 'attempt-1.json')
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-8337', runDir: '/run', decision: {}, outputPath: attemptPath })
    expect(prompt).toContain(`Write the coverage spine JSON (schema in your role definition) to: ${attemptPath}`)
  })
})

describe('buildSpineResolverPrompt — recorded collapse decisions', () => {
  it('puts the exact stored reject and null-rationale fallback into a fresh resolver prompt', () => {
    const prompt = buildSpineResolverPrompt({
      featureId: 'BCIN-8194',
      runDir: '/run',
      decision: {},
      collapseDecisions: {
        'subscription-delivery-type-selector-options:unaffected-sibling-delivery-option': {
          verdict: 'reject', rationale: null, evidence_refs: [],
          decided_by: 'xuyin', decided_at: '2026-07-31T06:18:47.543Z',
        },
      },
    })
    expect(prompt).toContain('subscription-delivery-type-selector-options:unaffected-sibling-delivery-option = reject')
    expect(prompt).toContain('no rationale supplied')
    expect(prompt).toMatch(/must not propose/i)
  })
})

describe('sanitizeSpineValue (pure — ";" is unrepresentable in the Iterates: grammar)', () => {
  it('replaces a ";" and adjacent whitespace with a single space', () => {
    expect(sanitizeSpineValue('MetricName ; row/path')).toBe('MetricName row/path')
  })
  it('collapses multiple ";" and whitespace runs, then trims', () => {
    expect(sanitizeSpineValue('  a ;;  b ;c  ')).toBe('a b c')
  })
  it('leaves a clean value untouched', () => {
    expect(sanitizeSpineValue('Big Decimal')).toBe('Big Decimal')
  })
  it('never returns a value containing ";"', () => {
    for (const v of ['x;y', 'a; b; c', '1;2;3']) {
      expect(sanitizeSpineValue(v).includes(';')).toBe(false)
    }
  })
})

describe('applySpineValueSanitizer (pure, immutable)', () => {
  it('sanitizes every dimensions[].values[] string and proves no ";" survives', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric; OP', 'Attribute'] }, { id: 'x', values: ['a;b'] }] }
    const out = applySpineValueSanitizer(spine)
    const allValues = out.dimensions.flatMap((d) => d.values)
    expect(allValues.some((v) => v.includes(';'))).toBe(false)
    expect(out.dimensions[0].values).toEqual(['Metric OP', 'Attribute'])
  })
  it('does not mutate the input spine', () => {
    const spine = { dimensions: [{ id: 'x', values: ['a;b'] }] }
    applySpineValueSanitizer(spine)
    expect(spine.dimensions[0].values).toEqual(['a;b'])
  })
  it('returns the spine unchanged when dimensions is absent', () => {
    expect(applySpineValueSanitizer({ feature_key: 'X' })).toEqual({ feature_key: 'X' })
  })

  // Fix round 2, Finding 2: the "Iterates: <dimension-id> = <value>; ..."
  // grammar makes a ";" in the dimension ID exactly as corrupting as one in a
  // value — sanitize dimensions[].id too.
  it('sanitizes ";" out of dimensions[].id (the Iterates: <id> grammar)', () => {
    const spine = { dimensions: [{ id: 'metric-data-type; DROP', values: ['Integer'] }] }
    const out = applySpineValueSanitizer(spine)
    expect(out.dimensions[0].id).toBe('metric-data-type DROP')
  })
  it('sanitizes a ";"-bearing id even on a dimension with no values array', () => {
    const spine = { dimensions: [{ id: 'a;b' }] }
    expect(applySpineValueSanitizer(spine).dimensions[0].id).toBe('a b')
  })
  it('does not mutate the input when sanitizing an id', () => {
    const spine = { dimensions: [{ id: 'a;b', values: ['x'] }] }
    applySpineValueSanitizer(spine)
    expect(spine.dimensions[0].id).toBe('a;b')
  })
})

// Fix round 1, Finding 4: applySpineValueSanitizer only ever covered
// dimensions[].values[] — an operator-override-added platform_matrix[].token
// containing ";" corrupts the "Applies to: <token>/<mode>; …" grammar's own
// item separator (same bug class ADR 0018 closes for dimension values).
describe('sanitizePlatformMatrixTokens (pure, immutable — finding 4)', () => {
  it('sanitizes every platform_matrix[].token and proves no ";" survives', () => {
    const spine = { platform_matrix: [{ token: 'Workstation; DROP', modes: ['authoring'], def: 'd' }, { token: 'Clean-Token', modes: [], def: 'd' }] }
    const out = sanitizePlatformMatrixTokens(spine)
    expect(out.platform_matrix.map((e) => e.token)).toEqual(['Workstation DROP', 'Clean-Token'])
    expect(out.platform_matrix.some((e) => e.token.includes(';'))).toBe(false)
  })
  it('does not mutate the input spine', () => {
    const spine = { platform_matrix: [{ token: 'a;b', modes: [], def: 'd' }] }
    sanitizePlatformMatrixTokens(spine)
    expect(spine.platform_matrix[0].token).toBe('a;b')
  })
  it('returns the spine unchanged when platform_matrix is absent', () => {
    expect(sanitizePlatformMatrixTokens({ feature_key: 'X' })).toEqual({ feature_key: 'X' })
  })
  it('leaves non-string/missing token entries untouched', () => {
    const spine = { platform_matrix: [{ modes: [], def: 'd' }] }
    expect(sanitizePlatformMatrixTokens(spine).platform_matrix[0]).toEqual({ modes: [], def: 'd' })
  })

  // Fix round 2, Finding 2: the "Applies to:" grammar is <token>/<mode>; ... —
  // a ";" inside a MODE corrupts the item separator exactly like one inside
  // the token. Sanitize entry.modes[] too.
  it('sanitizes ";" out of every platform_matrix[].modes[] entry', () => {
    const spine = { platform_matrix: [{ token: 'Library-Report', modes: ['authoring; DROP', 'consumption'], def: 'd' }] }
    const out = sanitizePlatformMatrixTokens(spine)
    expect(out.platform_matrix[0].modes).toEqual(['authoring DROP', 'consumption'])
  })
  it('does not mutate the input modes array', () => {
    const spine = { platform_matrix: [{ token: 'T', modes: ['a;b'], def: 'd' }] }
    sanitizePlatformMatrixTokens(spine)
    expect(spine.platform_matrix[0].modes).toEqual(['a;b'])
  })
  it('leaves non-array modes untouched while still sanitizing the token', () => {
    const spine = { platform_matrix: [{ token: 'a;b', modes: 'not-an-array', def: 'd' }] }
    const out = sanitizePlatformMatrixTokens(spine)
    expect(out.platform_matrix[0].token).toBe('a b')
    expect(out.platform_matrix[0].modes).toBe('not-an-array')
  })
})

describe('capability-matrix path resolution (criterion 9)', () => {
  it('capabilityArticleCandidatePath builds knowledge/domain/<slug>.md', () => {
    expect(capabilityArticleCandidatePath('capability-matrix-advanced-sort', '/k'))
      .toBe(join('/k', 'domain', 'capability-matrix-advanced-sort.md'))
  })
  it('capabilityArticleCandidatePath returns null for a falsy slug', () => {
    expect(capabilityArticleCandidatePath(undefined, '/k')).toBeNull()
    expect(capabilityArticleCandidatePath('', '/k')).toBeNull()
  })
  it('resolveKnowledgeDir honors KNOWLEDGE_DIR', () => {
    expect(resolveKnowledgeDir({ KNOWLEDGE_DIR: '/custom/knowledge' })).toBe('/custom/knowledge')
  })

  describe('resolveCapabilityMatrixPaths (I/O edge, degrades to [])', () => {
    let dir
    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-')) ; mkdirSync(join(dir, 'domain'), { recursive: true }) })
    afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

    const requiredDecision = (legacy_reference, feature_type = 'parity-port') =>
      ({ feature_type, capability_applicability: 'required', legacy_reference })
    const boundEntry = (slug, reference) =>
      ({ capability_matrix: slug, capability_reference_hash: hashCapabilityReference(reference) })

    it('returns [absPath] when the decision is required and the slug is hash-bound to the decided reference', async () => {
      writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), '# x')
      const decision = requiredDecision('Advanced Sort')
      const parityMapEntry = boundEntry('capability-matrix-advanced-sort', 'Advanced Sort')
      const out = await resolveCapabilityMatrixPaths({ decision, parityMapEntry }, { KNOWLEDGE_DIR: dir })
      expect(out).toEqual([join(dir, 'domain', 'capability-matrix-advanced-sort.md')])
    })

    it('returns [] when the file is absent', async () => {
      const decision = requiredDecision('Nope')
      const parityMapEntry = boundEntry('nope', 'Nope')
      const out = await resolveCapabilityMatrixPaths({ decision, parityMapEntry }, { KNOWLEDGE_DIR: dir })
      expect(out).toEqual([])
    })

    it('returns [] when the entry is null or has no capability_matrix', async () => {
      const decision = requiredDecision('X')
      expect(await resolveCapabilityMatrixPaths({ decision, parityMapEntry: null }, { KNOWLEDGE_DIR: dir })).toEqual([])
      expect(await resolveCapabilityMatrixPaths({ decision, parityMapEntry: { feature_type: 'parity-port' } }, { KNOWLEDGE_DIR: dir })).toEqual([])
    })

    // Gap 2 regression pin: the article being physically present on disk, and
    // even mapped by slug, must NEVER leak through when the DECIDED
    // applicability says the capability lane isn't required — the decision is
    // the sole behavioral gate (ADR 0025), not the mere existence of a mapped
    // file.
    it('returns [] when applicability is not-applicable even though a mapped slug exists and its article file is present (Gap 2 regression pin)', async () => {
      writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), '# x')
      const decision = { feature_type: 'parity-port', capability_applicability: 'not-applicable', legacy_reference: null }
      const parityMapEntry = boundEntry('capability-matrix-advanced-sort', 'Advanced Sort')
      const out = await resolveCapabilityMatrixPaths({ decision, parityMapEntry }, { KNOWLEDGE_DIR: dir })
      expect(out).toEqual([])
    })

    // capability_applicability is the SOLE behavioral gate (ADR 0025) —
    // feature_type is descriptive only, so a required decision resolves the
    // same article whether it is filed as parity-port or enhancement.
    it('resolves the article when applicability is required, for both parity-port and enhancement feature types', async () => {
      writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), '# x')
      const parityMapEntry = boundEntry('capability-matrix-advanced-sort', 'Workstation Advanced Sort')
      for (const feature_type of ['parity-port', 'enhancement']) {
        const decision = requiredDecision('Workstation Advanced Sort', feature_type)
        const out = await resolveCapabilityMatrixPaths({ decision, parityMapEntry }, { KNOWLEDGE_DIR: dir })
        expect(out).toEqual([join(dir, 'domain', 'capability-matrix-advanced-sort.md')])
      }
    })

    // association-reference-mismatch (revision 22): an A->B legacy-reference
    // correction leaves the retained slug hash-bound to the OLD reference A —
    // it must go inert, never silently re-attach to the new decided reference.
    it('returns [] after an A->B legacy-reference correction where the retained slug is still hash-bound to A', async () => {
      writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), '# x')
      const parityMapEntry = boundEntry('capability-matrix-advanced-sort', 'Reference A')
      const decision = requiredDecision('Reference B')
      const out = await resolveCapabilityMatrixPaths({ decision, parityMapEntry }, { KNOWLEDGE_DIR: dir })
      expect(out).toEqual([])
    })
  })
})

// Fix round 4, Finding 1 (G3): per-axis dimension-id expansion must be
// MECHANICAL, not prompt-hoped — the live resolver run emitted a single
// `metric-data-type` dimension with axes:null despite the article's
// `axes: rows|columns` field and the agent-contract language. The expansion is
// a deterministic post-pass driven by the article's stanzas.
describe('expandPerAxisDimensions (pure — G3 mechanical expansion, round 4 finding 1)', () => {
  const stanzas = parseCapabilityMatrixStanzas(readFileSync(REAL_ARTICLE_PATH, 'utf8')).stanzas
  const TEN_VALUES = ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']

  it('expands metric-data-type into -rows and -columns per-axis dims, 10 values each, same source/rationale', () => {
    const spine = {
      feature_key: 'BCIN-8337',
      dimensions: [
        { id: 'metric-data-type', values: TEN_VALUES, source: 'kb:x', status: 'confirmed', rationale: 'r', axes: null },
      ],
    }
    const out = expandPerAxisDimensions(spine, stanzas)
    const ids = out.dimensions.map((d) => d.id)
    expect(ids).toEqual(['metric-data-type-rows', 'metric-data-type-columns'])
    for (const d of out.dimensions) {
      expect(d.values).toEqual(TEN_VALUES)
      expect(d.source).toBe('kb:x')
      expect(d.rationale).toBe('r')
    }
    expect(out.dimensions[0].axes).toBe('rows')
    expect(out.dimensions[1].axes).toBe('columns')
  })

  it('is idempotent — re-running on an expanded spine is a no-op', () => {
    const spine = { dimensions: [{ id: 'metric-data-type', values: TEN_VALUES, source: 's' }] }
    const once = expandPerAxisDimensions(spine, stanzas)
    const twice = expandPerAxisDimensions(once, stanzas)
    expect(twice.dimensions).toEqual(once.dimensions)
  })

  it('leaves single-axis and non-article dimensions untouched', () => {
    const spine = {
      dimensions: [
        { id: 'object-type', values: ['derived metric'], source: 's' }, // article, axes '-'
        { id: 'sort-reset-flow', values: ['enabled', 'disabled'], source: 'figma' }, // non-article
      ],
    }
    const out = expandPerAxisDimensions(spine, stanzas)
    expect(out.dimensions.map((d) => d.id)).toEqual(['object-type', 'sort-reset-flow'])
    expect(out.dimensions[0]).toEqual(spine.dimensions[0])
    expect(out.dimensions[1]).toEqual(spine.dimensions[1])
  })

  it('generated ids are ";"-safe even when a stanza axis carries a ";"', () => {
    const dirtyStanzas = [{ id: 'dim-x', values: ['a'], axes: ['rows; DROP', 'columns'] }]
    const spine = { dimensions: [{ id: 'dim-x', values: ['a'], source: 's' }] }
    const out = expandPerAxisDimensions(spine, dirtyStanzas)
    expect(out.dimensions.every((d) => !d.id.includes(';'))).toBe(true)
    expect(out.dimensions.map((d) => d.id)).toEqual(['dim-x-rows DROP', 'dim-x-columns'])
  })

  it('does not mutate the input spine', () => {
    const spine = { dimensions: [{ id: 'metric-data-type', values: TEN_VALUES }] }
    expandPerAxisDimensions(spine, stanzas)
    expect(spine.dimensions.map((d) => d.id)).toEqual(['metric-data-type'])
  })

  it('returns the spine unchanged when there are no stanzas (no article resolved)', () => {
    const spine = { dimensions: [{ id: 'metric-data-type', values: TEN_VALUES }] }
    expect(expandPerAxisDimensions(spine, []).dimensions.map((d) => d.id)).toEqual(['metric-data-type'])
  })
})
