import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildKeywordSignal,
  extractTypedJiraLinks,
  readParityMapEntry,
  readRoutingEvidence,
  buildSpineResolverPrompt,
} from '../lib/spineResolverInputs.mjs'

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
