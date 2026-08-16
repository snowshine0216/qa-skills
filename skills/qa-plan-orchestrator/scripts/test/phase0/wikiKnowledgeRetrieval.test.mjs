// Mirrored leaf test for scripts/lib/phase0/wikiKnowledgeRetrieval.mjs —
// retrieveWikiKnowledge is entirely non-fatal (wrapped in a top-level
// try/catch) and its real dependency (lib/wiki-retrieval.mjs) hits the local
// knowledge-catalog filesystem, so this mocks it at that true boundary. Zero
// coverage existed anywhere for this leaf before this file.
//
// S4 adds the trace half: the outer catch (shape C — console.log only) and
// the jira-summary catch (shape A — empty) both used to erase their own
// evidence. Both enrichments now have their own module and their own test file
// — confluenceTitleEnrichment.test.mjs and jiraSummaryEnrichment.test.mjs —
// which own the per-path assertions. What is left HERE is the wiring: that
// retrieveWikiKnowledge still drives both, and that every step it produces
// joins the same stage row.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'
import { JIRA_SUMMARY_STEP } from '../../lib/phase0/jiraSummaryEnrichment.mjs'

vi.mock('../../../../../lib/wiki-retrieval.mjs', () => ({ loadRelevantKnowledge: vi.fn() }))
// Only the network-touching function is replaced. The outcome constants are
// kept REAL — the enricher classifies against all six of them at module load,
// and a mock that lists a subset silently poisons the classifier's Set with
// `undefined`.
vi.mock('../../../../../lib/jira/issueSummaryFetcher.mjs', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchIssueSummaryOutcome: vi.fn(),
}))

const { retrieveWikiKnowledge, WIKI_RETRIEVAL_STEP } =
  await import('../../lib/phase0/wikiKnowledgeRetrieval.mjs')
const { loadRelevantKnowledge } = await import('../../../../../lib/wiki-retrieval.mjs')
const { fetchIssueSummaryOutcome } = await import('../../../../../lib/jira/issueSummaryFetcher.mjs')

// Credentials are always injected here. Without that, the phase-0 edge would
// read this machine's real `.env` and CLI profile and the "no credentials" cases
// would quietly start hitting the network.
const CREDENTIALS = {
  jira: { baseUrl: 'https://example.atlassian.net', email: 'tester@example.com', apiToken: 'token' },
  confluence: { baseUrl: 'https://example.atlassian.net/wiki', email: 'tester@example.com', apiToken: 'token' },
}

const okOutcome = (summary) => ({ summary, outcome: 'ok', reason: 'summary resolved', status: 200 })

function buildContext(taskOverrides = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'wiki-retrieval-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  // feature_summary already set + no seed_confluence_url -> both non-fatal
  // enrichment sub-steps (jira summary, confluence title) are pure no-ops,
  // isolating this test to loadRelevantKnowledge's own contract.
  const task = { feature_summary: 'Advanced Sort on grid columns', seed_confluence_url: null, ...taskOverrides }
  const run = {}
  return { runDir, task, run, credentials: CREDENTIALS }
}

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const stepNamed = (runDir, name) =>
  readTrace(runDir).filter((r) => r.kind === 'step' && r.name === name)

describe('retrieveWikiKnowledge', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('writes the wiki-knowledge artifact and stamps run fields when articles are found', async () => {
    const { runDir, task, run, credentials } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [{ slug: 'capability-matrix-sort-ab12', title: 'Sort capability', body: 'details' }],
      })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })

      const artifactPath = join(runDir, 'context', 'wiki_knowledge_BCIN-1.md')
      expect(existsSync(artifactPath)).toBe(true)
      expect(readFileSync(artifactPath, 'utf8')).toContain('Wiki Knowledge Context — BCIN-1')
      expect(run.wiki_knowledge_article_count).toBe(1)
      expect(run.wiki_knowledge_slugs).toEqual(['capability-matrix-sort-ab12'])
      expect(run.wiki_knowledge_loaded_at).toBeTruthy()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('writes nothing and stamps no run fields when no articles are found', async () => {
    const { runDir, task, run, credentials } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })

      expect(existsSync(join(runDir, 'context', 'wiki_knowledge_BCIN-1.md'))).toBe(false)
      expect(run.wiki_knowledge_loaded_at).toBeUndefined()
      expect(run.wiki_knowledge_article_count).toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('requests production-approved knowledge so staging cannot enter Phase 0', async () => {
    const { runDir, task, run, credentials } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })

      expect(loadRelevantKnowledge).toHaveBeenCalledWith(expect.objectContaining({ productionOnly: true }))
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('forwards pinned cutoff, snapshots, and excluded keys into retrieval', async () => {
    const { runDir, task, run, credentials } = buildContext({
      knowledge_as_of: '2026-08-03T00:00:00.000Z',
      source_snapshot_id: 'source-1',
      knowledge_snapshot_id: 'knowledge-1',
      excluded_knowledge_keys: ['BCFR-9'],
    })
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })
      expect(loadRelevantKnowledge).toHaveBeenCalledWith(expect.objectContaining({
        asOf: '2026-08-03T00:00:00.000Z',
        sourceSnapshotId: 'source-1',
        knowledgeSnapshotId: 'knowledge-1',
        excludeFeatureKeys: ['BCFR-9'],
      }))
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('never throws when retrieval fails — degrades to a non-fatal skip', async () => {
    const { runDir, task, run, credentials } = buildContext()
    try {
      loadRelevantKnowledge.mockRejectedValue(new Error('knowledge catalog unreadable'))

      await expect(retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })).resolves.toBeUndefined()

      expect(existsSync(join(runDir, 'context', 'wiki_knowledge_BCIN-1.md'))).toBe(false)
      expect(run.wiki_knowledge_loaded_at).toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// The shape-C site: `catch (err) { console.log('[wiki] Retrieval skipped: …') }`.
// S3's tee persists that line to logs/phase0-r<n>.log, but a log line is not a
// record — the S6 reducer reads trace.jsonl, and a run whose wiki retrieval
// died looked identical there to one that simply found nothing.
describe('retrieveWikiKnowledge — the outer catch is now a record', () => {
  afterEach(() => vi.clearAllMocks())

  it('a retrieval throw produces a failed step naming the error', async () => {
    const { runDir, task, run, credentials } = buildContext()
    try {
      loadRelevantKnowledge.mockRejectedValue(new Error('knowledge catalog unreadable'))
      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })

      const [record] = stepNamed(runDir, WIKI_RETRIEVAL_STEP)
      expect(validateRecord(record)).toEqual([])
      expect(record.status).toBe('failed')
      expect(record.reason).toContain('knowledge catalog unreadable')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('zero articles is skipped-with-a-reason, NOT failed — absence is not a defect', async () => {
    const { runDir, task, run, credentials } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })

      const [record] = stepNamed(runDir, WIKI_RETRIEVAL_STEP)
      expect(record.status).toBe('skipped')
      expect(record.reason).toMatch(/no relevant/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('a successful retrieval records ok with the article count', async () => {
    const { runDir, task, run, credentials } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [{ slug: 'a', title: 'A', body: 'b' }, { slug: 'c', title: 'C', body: 'd' }],
      })
      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })

      const [record] = stepNamed(runDir, WIKI_RETRIEVAL_STEP)
      expect(record.status).toBe('ok')
      expect(record.reason).toContain('2')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// The shape-A site: `catch { /* non-fatal */ }`, which erased a jira outage
// completely. The summary feeds buildWikiQueryTexts, so losing it silently
// degrades every downstream retrieval score.
//
// The per-path assertions now live in jiraSummaryEnrichment.test.mjs, which owns
// the module. What matters HERE is only that retrieveWikiKnowledge still drives
// it, still passes the caller's credentials down, and still never throws.
describe('retrieveWikiKnowledge — the jira enrichment is still wired in', () => {
  afterEach(() => vi.clearAllMocks())

  it('a jira throw produces a failed step naming the error, and does not escape', async () => {
    const { runDir, task, run, credentials } = buildContext({ feature_summary: null })
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      fetchIssueSummaryOutcome.mockRejectedValue(new Error('JIRA_API_TOKEN missing'))

      await expect(retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials }))
        .resolves.toBeUndefined()

      const [record] = stepNamed(runDir, JIRA_SUMMARY_STEP)
      expect(validateRecord(record)).toEqual([])
      expect(record.status).toBe('failed')
      expect(record.reason).toContain('JIRA_API_TOKEN missing')
      expect(task.feature_summary).toBeNull()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('an already-set summary is skipped, and jira is not called', async () => {
    const { runDir, task, run, credentials } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })

      expect(fetchIssueSummaryOutcome).not.toHaveBeenCalled()
      expect(stepNamed(runDir, JIRA_SUMMARY_STEP)[0].status).toBe('skipped')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('the caller-supplied jira credentials are the ones the fetcher is handed', async () => {
    const { runDir, task, run, credentials } = buildContext({ feature_summary: null })
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      fetchIssueSummaryOutcome.mockResolvedValue(okOutcome('S'))

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })

      expect(fetchIssueSummaryOutcome).toHaveBeenCalledWith('BCIN-1', credentials.jira)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('a real summary records ok and sets the field', async () => {
    const { runDir, task, run, credentials } = buildContext({ feature_summary: null })
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      fetchIssueSummaryOutcome.mockResolvedValue(okOutcome('Advanced Sort on grid columns'))

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run, credentials })

      expect(stepNamed(runDir, JIRA_SUMMARY_STEP)[0].status).toBe('ok')
      expect(task.feature_summary).toBe('Advanced Sort on grid columns')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// The acceptance criterion, from the caller the pipeline actually uses.
describe('retrieveWikiKnowledge — the confluence-title answer reaches trace.jsonl', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
  })

  it('names the never-called path when no seed url was ever supplied', async () => {
    const { runDir, task, run, credentials } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      await retrieveWikiKnowledge({ featureId: 'BCIN-8194', runDir, task, run, credentials })

      const [record] = stepNamed(runDir, 'confluence_page_title')
      expect(record.status).toBe('skipped')
      expect(record.reason).toContain('no_seed_url')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('names the HTTP status when the seed url was supplied and the api refused', async () => {
    const { runDir, task, run, credentials } = buildContext({ seed_confluence_url: 'https://x.atlassian.net/wiki/spaces/S/pages/9/T' })
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })

      await retrieveWikiKnowledge({ featureId: 'BCIN-8194', runDir, task, run, credentials })

      const [record] = stepNamed(runDir, 'confluence_page_title')
      expect(record.status).toBe('failed')
      expect(record.reason).toContain('401')
      expect(task.confluence_page_title).toBeUndefined()
    } finally {
      vi.unstubAllGlobals()
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('every step in the phase shares one stage and one attempt — they join S3 stage rows', async () => {
    const { runDir, task, run, credentials } = buildContext({ feature_summary: null })
    try {
      writeFileSync(join(runDir, 'cost_events.jsonl'), `${JSON.stringify({
        kind: 'start', stage: 'phase0', attempt: 2, timestamp: '2026-07-27T00:00:00Z', lifecycle: 'open',
      })}\n`, 'utf8')
      fetchIssueSummaryOutcome.mockResolvedValue(okOutcome('S'))
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })

      await retrieveWikiKnowledge({ featureId: 'BCIN-8194', runDir, task, run, credentials })

      const records = readTrace(runDir).filter((r) => r.kind === 'step')
      expect(records.length).toBeGreaterThanOrEqual(3)
      expect([...new Set(records.map((r) => `${r.stage}::${r.attempt}`))]).toEqual(['phase0::2'])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('uses an injected frozen provider without touching Jira or wiki retrieval', async () => {
    const { runDir, task, run, credentials } = buildContext({ feature_summary: null })
    try {
      const frozenProvider = vi.fn(async () => { task.wiki_knowledge_artifact_written = true })
      await retrieveWikiKnowledge({ featureId: 'BCIN-8194', runDir, task, run, credentials, frozenProvider })
      expect(frozenProvider).toHaveBeenCalledTimes(1)
      expect(fetchIssueSummaryOutcome).not.toHaveBeenCalled()
      expect(loadRelevantKnowledge).not.toHaveBeenCalled()
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })
})
