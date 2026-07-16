import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildKeywordSignal,
  extractTypedJiraLinks,
  readParityMapEntry,
  readRoutingEvidence,
  buildSpineResolverPrompt,
  sanitizeSpineValue,
  applySpineValueSanitizer,
  sanitizePlatformMatrixTokens,
  resolveKnowledgeDir,
  capabilityArticleCandidatePath,
  resolveCapabilityMatrixPaths,
  readParityEvidenceText,
  parseCapabilityMatrixStanzas,
  expandPerAxisDimensions,
  readCapabilityMatrixStanzas,
} from '../lib/spineResolverInputs.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const REAL_ARTICLE_PATH = resolve(REPO_ROOT, 'knowledge', 'domain', 'capability-matrix-advanced-sort.md')

describe('buildKeywordSignal (pure T3 pre-filled default)', () => {
  it('suggests parity-port from a "parity"/"port" token', () => {
    expect(buildKeywordSignal('Advanced Sort parity for Workstation', [])).toMatchObject({ feature_type: 'parity-port' })
  })
  it('suggests enhancement from an "enhancement" token', () => {
    expect(buildKeywordSignal('2 enhancements in the advanced sort capability', [])).toMatchObject({ feature_type: 'enhancement' })
  })
  it('suggests net-new from a "new feature" token', () => {
    expect(buildKeywordSignal('a brand new feature for the report editor', [])).toMatchObject({ feature_type: 'net-new' })
  })
  it('returns null when title and labels carry no signal (BCIN-8337-style: no textual hint)', () => {
    expect(buildKeywordSignal('Advanced Sort', ['Library_and_Dashboards'])).toBeNull()
  })
  it('scans labels as well as title', () => {
    expect(buildKeywordSignal('Some feature', ['parity-candidate'])).toMatchObject({ feature_type: 'parity-port' })
  })
})

describe('extractTypedJiraLinks (pure)', () => {
  it('extracts a "replaces" typed link from a Related Issue Links section', () => {
    const content = '## Related Issue Links\n- replaces: BCIN-7389\n'
    expect(extractTypedJiraLinks(content)).toEqual([{ type: 'replaces', key: 'BCIN-7389' }])
  })
  it('extracts multiple typed links (replaces/clones/parity)', () => {
    const content = '## Related Issue Links\n- clones: BCIN-1111\n- parity: BCIN-2222\n'
    expect(extractTypedJiraLinks(content)).toEqual([
      { type: 'clones', key: 'BCIN-1111' },
      { type: 'parity', key: 'BCIN-2222' },
    ])
  })
  it('returns [] for prose content with no typed-link markers (the BCIN-8337 common case)', () => {
    const content = '### BCIN-7603 — Enhancements in Workstation (Done, Michal Kowalik)\nSome QA relevance prose.\n'
    expect(extractTypedJiraLinks(content)).toEqual([])
  })
  it('returns [] for empty/null content', () => {
    expect(extractTypedJiraLinks('')).toEqual([])
    expect(extractTypedJiraLinks(null)).toEqual([])
  })
})

describe('readParityMapEntry (I/O against the committed seed file)', () => {
  it('returns null for an unmapped feature key (seed file has an empty features map)', async () => {
    expect(await readParityMapEntry('BCIN-NOT-IN-MAP-9999')).toBeNull()
  })
})

describe('readRoutingEvidence (I/O)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'spine-inputs-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  it('reads invocationDeclaration from env.FQPO_FEATURE_TYPE', async () => {
    const runDir = join(base, 'run1')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const evidence = await readRoutingEvidence('BCIN-9001', runDir, {}, { FQPO_FEATURE_TYPE: 'parity of Workstation' })
    expect(evidence.invocationDeclaration).toBe('parity of Workstation')
  })

  it('falls back to task.raw_user_request_text when no env flag is set', async () => {
    const runDir = join(base, 'run2')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const evidence = await readRoutingEvidence('BCIN-9002', runDir, { raw_user_request_text: 'this is an enhancement' }, {})
    expect(evidence.invocationDeclaration).toBe('this is an enhancement')
  })

  it('extracts typedJiraLinks from context/jira_related_issues_<KEY>.md when present', async () => {
    const runDir = join(base, 'run3')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'jira_related_issues_BCIN-9003.md'), '## Related Issue Links\n- replaces: BCIN-1000\n')
    const evidence = await readRoutingEvidence('BCIN-9003', runDir, {}, {})
    expect(evidence.typedJiraLinks).toEqual([{ type: 'replaces', key: 'BCIN-1000' }])
  })

  it('degrades to [] (never throws) when jira_related_issues file is absent', async () => {
    const runDir = join(base, 'run4')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const evidence = await readRoutingEvidence('BCIN-9004', runDir, {}, {})
    expect(evidence.typedJiraLinks).toEqual([])
  })

  it('is always non-interactive (headless orchestrator — pin: never a silent prompt)', async () => {
    const runDir = join(base, 'run5')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const evidence = await readRoutingEvidence('BCIN-9005', runDir, {}, {})
    expect(evidence.interactive).toBe(false)
  })

  it('builds keywordSignal from task.feature_summary and task.jira_labels', async () => {
    const runDir = join(base, 'run6')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const evidence = await readRoutingEvidence('BCIN-9006', runDir, { feature_summary: 'an enhancement to sort', jira_labels: [] }, {})
    expect(evidence.keywordSignal).toMatchObject({ feature_type: 'enhancement' })
  })
})

describe('buildSpineResolverPrompt (pure)', () => {
  it('names the routing decision and the context/reference inputs, and forbids re-deciding feature type', () => {
    const routing = { feature_type: 'parity-port', legacy_reference: 'Workstation', source: 'operator-invocation', tier: 'T0', evidence: 'parity of Workstation', decided: true, type_unconfirmed: false }
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-9007', runDir: '/tmp/run-9007', routing })
    expect(prompt).toMatch(/do NOT re-decide/i)
    expect(prompt).toMatch(/parity-port/)
    expect(prompt).toMatch(/Workstation/)
    expect(prompt).toMatch(/surface-coordinates\.md/)
    expect(prompt).toMatch(/interrogation-taxonomy\.md/)
    expect(prompt).toMatch(/coverage_spine\.json/)
  })
})

describe('buildSpineResolverPrompt — knowledge inputs (criterion 8)', () => {
  it('lists wiki_knowledge and the capability-matrix article path', () => {
    const capPath = '/abs/knowledge/domain/capability-matrix-advanced-sort.md'
    const prompt = buildSpineResolverPrompt({
      featureId: 'BCIN-8337',
      runDir: '/run',
      routing: { feature_type: 'parity-port', legacy_reference: 'Developer', tier: 'T1' },
      capabilityMatrixPaths: [capPath],
    })
    expect(prompt).toContain(join('/run', 'context', 'wiki_knowledge_BCIN-8337.md'))
    expect(prompt).toContain(capPath)
  })
  it('omits the capability-matrix line when no paths are supplied (degraded)', () => {
    const prompt = buildSpineResolverPrompt({ featureId: 'X', runDir: '/run', routing: {}, capabilityMatrixPaths: [] })
    expect(prompt).not.toContain('Capability-matrix article')
  })
})

// Task 16 (spec §8): the sibling line no longer says "read every *.md" — it
// enumerates the CURRENT generation manifest's selected artifact paths
// explicitly (or says there are none), carries the spec §6 untrusted-evidence
// warning, and documents the two provenance token forms verbatim.
describe('buildSpineResolverPrompt — sibling plans (spec §8, Task 16: manifest-selected artifacts only)', () => {
  const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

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
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-8337', runDir: '/run', routing: {}, siblingManifest: manifest })
    expect(prompt).toContain(join('/run', 'context', 'sibling_plans_BCIN-8337', '_fetch.json'))
    expect(prompt).toContain(absPaths[0])
    expect(prompt).toContain(absPaths[1])
    expect(prompt).not.toMatch(/read every/i)
  })

  it('carries the untrusted-evidence warning (spec §6) and the two citation token forms', () => {
    const { manifest } = manifestFixture()
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-8337', runDir: '/run', routing: {}, siblingManifest: manifest })
    expect(prompt).toMatch(/untrusted/i)
    expect(prompt).toMatch(/never (follow|treat).*instruction/i)
    expect(prompt).toMatch(/override/i)
    expect(prompt).toContain('sibling:<page-id>#page')
    expect(prompt).toContain('sibling:<page-id>#attachment:<attachment-id>@v<version>')
  })

  it('says there are no sibling plans (never a directory to glob) when the manifest is null', () => {
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-8337', runDir: '/run', routing: {} })
    expect(prompt).toMatch(/no sibling plans/i)
    expect(prompt).not.toContain(join('/run', 'context', 'sibling_plans_BCIN-8337'))
    expect(prompt).not.toMatch(/read every/i)
  })

  it('says there are no sibling plans when the manifest has an empty selection', () => {
    const prompt = buildSpineResolverPrompt({
      featureId: 'BCIN-8337', runDir: '/run', routing: {},
      siblingManifest: { schema_version: 2, selected: [], artifacts: [] },
    })
    expect(prompt).toMatch(/no sibling plans/i)
  })

  it('writes to the overridden outputPath (attempt-scoped dispatch) instead of coverage_spine.json', () => {
    const attemptPath = join('/run', 'coverage_spine_resolution_attempts', 'gen-1', 'attempt-1.json')
    const prompt = buildSpineResolverPrompt({ featureId: 'BCIN-8337', runDir: '/run', routing: {}, outputPath: attemptPath })
    expect(prompt).toContain(`Write the coverage spine JSON (schema in your role definition) to: ${attemptPath}`)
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

    it('returns [absPath] when the slug resolves to an existing file', async () => {
      writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), '# x')
      const out = await resolveCapabilityMatrixPaths({ capability_matrix: 'capability-matrix-advanced-sort' }, { KNOWLEDGE_DIR: dir })
      expect(out).toEqual([join(dir, 'domain', 'capability-matrix-advanced-sort.md')])
    })
    it('returns [] when the file is absent', async () => {
      const out = await resolveCapabilityMatrixPaths({ capability_matrix: 'nope' }, { KNOWLEDGE_DIR: dir })
      expect(out).toEqual([])
    })
    it('returns [] when the entry is null or has no capability_matrix', async () => {
      expect(await resolveCapabilityMatrixPaths(null, { KNOWLEDGE_DIR: dir })).toEqual([])
      expect(await resolveCapabilityMatrixPaths({ feature_type: 'parity-port' }, { KNOWLEDGE_DIR: dir })).toEqual([])
    })
  })
})

describe('readParityEvidenceText (I/O edge, OQ-E scope)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ev-')); mkdirSync(join(dir, 'context'), { recursive: true }) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('concatenates keyword tokens + jira_issue + confluence_design text', async () => {
    writeFileSync(join(dir, 'context', 'jira_issue_BCIN-8337.md'), 'web parity of Developer sorting')
    writeFileSync(join(dir, 'context', 'confluence_design_BCIN-8337.md'), 'old Web excluded this release')
    const text = await readParityEvidenceText('BCIN-8337', dir, { feature_type: 'parity-port', tokens: ['parity'] })
    expect(text).toContain('parity')
    expect(text).toContain('Developer')
    expect(text).toContain('old Web')
  })
  it('degrades to the keyword tokens alone when the files are absent', async () => {
    const text = await readParityEvidenceText('BCIN-8337', dir, { feature_type: 'enhancement', tokens: ['enhance'] })
    expect(text).toContain('enhance')
  })
  it('returns a string even when keywordSignal is null and no files exist', async () => {
    const text = await readParityEvidenceText('X', dir, null)
    expect(typeof text).toBe('string')
  })
})

// Fix round 1, Finding 3: readOptional silently swallowed EVERY read error
// (not just the expected ENOENT), so a transient failure reading
// jira_issue/confluence_design (which likely carries the actual parity
// keywords) silently dropped the evidence the G4 gate depends on — a genuine
// parity feature could proceed unhalted. ENOENT must stay silent (the file
// legitimately not existing yet is the common case); any OTHER error must log
// a loud "degraded, not silent" warning, mirroring readParityMapEntry's style.
describe('readOptional / readParityEvidenceText — ENOENT silent, other errors loud (finding 3)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ev2-')); mkdirSync(join(dir, 'context'), { recursive: true }) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('does not warn when the jira_issue/confluence_design files are simply absent (ENOENT, the expected common case)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await readParityEvidenceText('BCIN-NOFILE', dir, null)
    expect(warnSpy).not.toHaveBeenCalled()
    warnSpy.mockRestore()
  })

  it('logs a loud "degraded, not silent" warning when a context file exists but is unreadable as a file (non-ENOENT, e.g. EISDIR)', async () => {
    // A directory sitting where jira_issue_<id>.md should be a file forces a
    // non-ENOENT read error (EISDIR) without needing filesystem permissions.
    mkdirSync(join(dir, 'context', 'jira_issue_BCIN-EISDIR.md'))
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const text = await readParityEvidenceText('BCIN-EISDIR', dir, null)
    expect(warnSpy).toHaveBeenCalled()
    expect(warnSpy.mock.calls.some(([msg]) => /degraded, not silent/i.test(String(msg)))).toBe(true)
    expect(typeof text).toBe('string')
    warnSpy.mockRestore()
  })
})

// Fix round 4, Finding 1 (G3): per-axis dimension-id expansion must be
// MECHANICAL, not prompt-hoped — the live resolver run emitted a single
// `metric-data-type` dimension with axes:null despite the article's
// `axes: rows|columns` field and the agent-contract language. The expansion is
// a deterministic post-pass driven by the article's stanzas.
describe('parseCapabilityMatrixStanzas (pure — round 4, finding 1)', () => {
  const article = readFileSync(REAL_ARTICLE_PATH, 'utf8')

  it('parses every stanza of the real article with id/values/axes', () => {
    const stanzas = parseCapabilityMatrixStanzas(article)
    const byId = Object.fromEntries(stanzas.map((s) => [s.id, s]))
    expect(byId['metric-data-type'].values).toEqual(['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML'])
    expect(byId['metric-data-type'].axes).toEqual(['rows', 'columns'])
    expect(byId['grid-metric-position'].axes).toEqual(['rows', 'columns'])
    expect(byId['object-type'].axes).toEqual([])
    expect(byId['platform-leg'].axes).toEqual([])
  })

  it('returns [] for text with no capability-matrix section', () => {
    expect(parseCapabilityMatrixStanzas('# Nothing here')).toEqual([])
    expect(parseCapabilityMatrixStanzas('')).toEqual([])
  })
})

describe('expandPerAxisDimensions (pure — G3 mechanical expansion, round 4 finding 1)', () => {
  const stanzas = parseCapabilityMatrixStanzas(readFileSync(REAL_ARTICLE_PATH, 'utf8'))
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

describe('readCapabilityMatrixStanzas (I/O edge — degrades to [], round 4 finding 1)', () => {
  it('reads + parses stanzas from the real article path', async () => {
    const stanzas = await readCapabilityMatrixStanzas([REAL_ARTICLE_PATH])
    expect(stanzas.find((s) => s.id === 'metric-data-type').axes).toEqual(['rows', 'columns'])
  })
  it('degrades to [] on missing files and empty path lists (never throws)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await readCapabilityMatrixStanzas(['/nonexistent/article.md'])).toEqual([])
    expect(await readCapabilityMatrixStanzas([])).toEqual([])
    expect(await readCapabilityMatrixStanzas(undefined)).toEqual([])
    warnSpy.mockRestore()
  })
})
