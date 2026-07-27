// Mirrored leaf test for scripts/lib/phase0/wikiKnowledgeRetrieval.mjs —
// retrieveWikiKnowledge is entirely non-fatal (wrapped in a top-level
// try/catch) and its real dependency (lib/wiki-retrieval.mjs) hits the local
// knowledge-catalog filesystem, so this mocks it at that true boundary. Zero
// coverage existed anywhere for this leaf before this file.
//
// S4 adds the trace half: the outer catch (shape C — console.log only) and
// the jira-summary catch (shape A — empty) both used to erase their own
// evidence. The confluence-title path has its own module and its own test
// file, confluenceTitleEnrichment.test.mjs.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

vi.mock('../../../../../lib/wiki-retrieval.mjs', () => ({ loadRelevantKnowledge: vi.fn() }))
vi.mock('../../../../../lib/jira/issueSummaryFetcher.mjs', () => ({ fetchIssueSummary: vi.fn() }))

const { retrieveWikiKnowledge, WIKI_RETRIEVAL_STEP, JIRA_SUMMARY_STEP } =
  await import('../../lib/phase0/wikiKnowledgeRetrieval.mjs')
const { loadRelevantKnowledge } = await import('../../../../../lib/wiki-retrieval.mjs')
const { fetchIssueSummary } = await import('../../../../../lib/jira/issueSummaryFetcher.mjs')

function buildContext(taskOverrides = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'wiki-retrieval-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  // feature_summary already set + no seed_confluence_url -> both non-fatal
  // enrichment sub-steps (jira summary, confluence title) are pure no-ops,
  // isolating this test to loadRelevantKnowledge's own contract.
  const task = { feature_summary: 'Advanced Sort on grid columns', seed_confluence_url: null, ...taskOverrides }
  const run = {}
  return { runDir, task, run }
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
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [{ slug: 'capability-matrix-sort-ab12', title: 'Sort capability', body: 'details' }],
      })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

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
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      expect(existsSync(join(runDir, 'context', 'wiki_knowledge_BCIN-1.md'))).toBe(false)
      expect(run.wiki_knowledge_loaded_at).toBeUndefined()
      expect(run.wiki_knowledge_article_count).toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('never throws when retrieval fails — degrades to a non-fatal skip', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockRejectedValue(new Error('knowledge catalog unreadable'))

      await expect(retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })).resolves.toBeUndefined()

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
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockRejectedValue(new Error('knowledge catalog unreadable'))
      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      const [record] = stepNamed(runDir, WIKI_RETRIEVAL_STEP)
      expect(validateRecord(record)).toEqual([])
      expect(record.status).toBe('failed')
      expect(record.reason).toContain('knowledge catalog unreadable')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('zero articles is skipped-with-a-reason, NOT failed — absence is not a defect', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      const [record] = stepNamed(runDir, WIKI_RETRIEVAL_STEP)
      expect(record.status).toBe('skipped')
      expect(record.reason).toMatch(/no relevant/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('a successful retrieval records ok with the article count', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [{ slug: 'a', title: 'A', body: 'b' }, { slug: 'c', title: 'C', body: 'd' }],
      })
      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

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
describe('enrichFeatureSummaryFromJira — the empty catch is now a record', () => {
  afterEach(() => vi.clearAllMocks())

  it('a jira throw produces a failed step naming the error', async () => {
    const { runDir, task, run } = buildContext({ feature_summary: null })
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      fetchIssueSummary.mockRejectedValue(new Error('JIRA_API_TOKEN missing'))

      await expect(retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })).resolves.toBeUndefined()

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
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      expect(fetchIssueSummary).not.toHaveBeenCalled()
      expect(stepNamed(runDir, JIRA_SUMMARY_STEP)[0].status).toBe('skipped')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('an empty jira response is skipped-with-a-reason and leaves the field unset', async () => {
    const { runDir, task, run } = buildContext({ feature_summary: null })
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      fetchIssueSummary.mockResolvedValue('')

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      const [record] = stepNamed(runDir, JIRA_SUMMARY_STEP)
      expect(record.status).toBe('skipped')
      expect(task.feature_summary).toBeNull()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('a real summary records ok and sets the field', async () => {
    const { runDir, task, run } = buildContext({ feature_summary: null })
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      fetchIssueSummary.mockResolvedValue('Advanced Sort on grid columns')

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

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
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })
      await retrieveWikiKnowledge({ featureId: 'BCIN-8194', runDir, task, run })

      const [record] = stepNamed(runDir, 'confluence_page_title')
      expect(record.status).toBe('skipped')
      expect(record.reason).toContain('no_seed_url')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('names the HTTP status when the seed url was supplied and the api refused', async () => {
    const { runDir, task, run } = buildContext({ seed_confluence_url: 'https://x.atlassian.net/wiki/spaces/S/pages/9/T' })
    try {
      vi.stubEnv('CONFLUENCE_BASE_URL', 'https://x.atlassian.net/wiki')
      vi.stubEnv('CONFLUENCE_EMAIL', 'a@b.c')
      vi.stubEnv('CONFLUENCE_API_TOKEN', 't')
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })

      await retrieveWikiKnowledge({ featureId: 'BCIN-8194', runDir, task, run })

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
    const { runDir, task, run } = buildContext({ feature_summary: null })
    try {
      writeFileSync(join(runDir, 'cost_events.jsonl'), `${JSON.stringify({
        kind: 'start', stage: 'phase0', attempt: 2, timestamp: '2026-07-27T00:00:00Z', lifecycle: 'open',
      })}\n`, 'utf8')
      fetchIssueSummary.mockResolvedValue('S')
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })

      await retrieveWikiKnowledge({ featureId: 'BCIN-8194', runDir, task, run })

      const records = readTrace(runDir).filter((r) => r.kind === 'step')
      expect(records.length).toBeGreaterThanOrEqual(3)
      expect([...new Set(records.map((r) => `${r.stage}::${r.attempt}`))]).toEqual(['phase0::2'])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
