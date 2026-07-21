// Step 3 live dispatch (plan 2026-07-18; ADR 0025 §4): the production adapter
// that turns the runner's `summarize` seam into a real qa-capability-summarizer
// dispatch. Pure prompt builders + id parser are unit-tested here; the two
// seam methods are tested against a fake runSingleAgent that (a) returns a
// cached output on resume and (b) throws OrchestratorSpawnSignal on first
// entry — the second case pins the invariant that the adapter NEVER swallows
// the spawn signal (the runner's best-effort catch must see it and re-throw).
import { describe, it, expect } from 'vitest'
import {
  buildConfluenceSelectPrompt,
  buildConfluenceSummarizePrompt,
  parseSelectedIds,
  makeConfluenceSummarizer,
} from '../../lib/capability/capabilityConfluenceSummarizer.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

const HITS = [
  { id: '111', title: 'History List Subscription', excerpt: 'How subscriptions to a history list work.' },
  { id: '222', title: 'Subscription Editor', excerpt: 'Fields of the subscription editor dialog.' },
  { id: '333', title: 'Unrelated Marketing Page', excerpt: 'A sales blurb.' },
]

const PAGES = [
  { id: '111', title: 'History List Subscription', markdown: '# History List\nSupports daily and weekly cadence.' },
  { id: '222', title: 'Subscription Editor', markdown: '# Editor\nHas a name field and a schedule field.' },
]

describe('buildConfluenceSelectPrompt', () => {
  const prompt = buildConfluenceSelectPrompt({ reference: 'history list subscription', hits: HITS })

  it('states the reference phrase being resolved', () => {
    expect(prompt).toMatch(/history list subscription/)
  })

  it('includes every hit id, title, and excerpt as reference data', () => {
    for (const h of HITS) {
      expect(prompt).toContain(h.id)
      expect(prompt).toContain(h.title)
      expect(prompt).toContain(h.excerpt)
    }
  })

  it('asks for the select-mode output contract: 1-3 ids, ceiling 10, bare id list', () => {
    expect(prompt).toMatch(/1[–-]3/)
    expect(prompt).toMatch(/\b10\b/)
    expect(prompt).toMatch(/bare|only the ids|list of ids/i)
  })

  it('delimits the untrusted hit data and flags it as data, not instructions', () => {
    expect(prompt).toMatch(/untrusted|DATA/i)
  })
})

describe('buildConfluenceSummarizePrompt', () => {
  const prompt = buildConfluenceSummarizePrompt({ reference: 'history list subscription', pages: PAGES })

  it('includes every selected page body', () => {
    for (const p of PAGES) {
      expect(prompt).toContain(p.markdown)
      expect(prompt).toContain(p.title)
    }
  })

  it('asks for ONE condensed Markdown summary faithful to the source', () => {
    expect(prompt).toMatch(/one\b/i)
    expect(prompt).toMatch(/summary/i)
    expect(prompt).toMatch(/faithful|never invent|do not invent/i)
  })

  it('delimits the untrusted page bodies', () => {
    expect(prompt).toMatch(/untrusted|DATA/i)
  })
})

describe('parseSelectedIds', () => {
  it('parses a comma-separated bare list', () => {
    expect(parseSelectedIds('111, 222')).toEqual(['111', '222'])
  })

  it('parses a newline-separated list', () => {
    expect(parseSelectedIds('111\n222\n333')).toEqual(['111', '222', '333'])
  })

  it('strips code fences and preamble text', () => {
    expect(parseSelectedIds('```\n111\n222\n```')).toEqual(['111', '222'])
  })

  it('dedupes while preserving first-seen order', () => {
    expect(parseSelectedIds('111, 222, 111')).toEqual(['111', '222'])
  })

  it('returns [] for empty or whitespace-only input', () => {
    expect(parseSelectedIds('')).toEqual([])
    expect(parseSelectedIds('   \n  ')).toEqual([])
    expect(parseSelectedIds(null)).toEqual([])
    expect(parseSelectedIds(undefined)).toEqual([])
  })
})

describe('makeConfluenceSummarizer.select', () => {
  it('dispatches qa-capability-summarizer to a stable path and returns parsed ids', async () => {
    const calls = []
    const runSingleAgent = async (agentId, prompt, outputFile, opts) => {
      calls.push({ agentId, outputFile, opts })
      return { status: 'completed', output: '111, 222' }
    }
    const s = makeConfluenceSummarizer({ runSingleAgent, runDir: '/run', featureId: 'BCIN-1', phaseId: 'phase2_5' })
    const first = await s.select({ reference: 'ref', hits: HITS })
    await s.select({ reference: 'ref', hits: HITS })

    expect(first).toEqual({ selectedIds: ['111', '222'] })
    expect(calls[0].opts.agentName).toBe('qa-capability-summarizer')
    expect(calls[0].opts.phaseId).toBe('phase2_5')
    // Stable output path across resume runs so runSingleAgent finds the cache.
    expect(calls[0].outputFile).toBe(calls[1].outputFile)
    expect(calls[0].outputFile).toMatch(/BCIN-1/)
  })

  it('propagates OrchestratorSpawnSignal — never swallows it into an empty selection', async () => {
    const runSingleAgent = async () => { throw new OrchestratorSpawnSignal('/run/context/.orch-x.json') }
    const s = makeConfluenceSummarizer({ runSingleAgent, runDir: '/run', featureId: 'BCIN-1', phaseId: 'phase2_5' })
    await expect(s.select({ reference: 'ref', hits: HITS })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('returns an empty selection when the agent output is empty (best-effort degrade)', async () => {
    const runSingleAgent = async () => ({ status: 'completed', output: '' })
    const s = makeConfluenceSummarizer({ runSingleAgent, runDir: '/run', featureId: 'BCIN-1', phaseId: 'phase2_5' })
    expect(await s.select({ reference: 'ref', hits: HITS })).toEqual({ selectedIds: [] })
  })
})

describe('makeConfluenceSummarizer.summarize', () => {
  it('dispatches to a stable summary path and returns the summary markdown', async () => {
    const calls = []
    const runSingleAgent = async (agentId, prompt, outputFile, opts) => {
      calls.push({ agentId, outputFile, opts })
      return { status: 'completed', output: '# History List\nDaily/weekly cadence.' }
    }
    const s = makeConfluenceSummarizer({ runSingleAgent, runDir: '/run', featureId: 'BCIN-1', phaseId: 'phase2_5' })
    const result = await s.summarize({ reference: 'ref', pages: PAGES })

    expect(result).toEqual({ summaryMarkdown: '# History List\nDaily/weekly cadence.' })
    expect(calls[0].opts.agentName).toBe('qa-capability-summarizer')
    expect(calls[0].outputFile).toMatch(/BCIN-1/)
    // select and summary must be DISTINCT paths.
    expect(calls[0].outputFile).not.toBe('/run/context/capability_confl_select_BCIN-1.txt')
  })

  it('propagates OrchestratorSpawnSignal from the summarize dispatch', async () => {
    const runSingleAgent = async () => { throw new OrchestratorSpawnSignal('/run/context/.orch-y.json') }
    const s = makeConfluenceSummarizer({ runSingleAgent, runDir: '/run', featureId: 'BCIN-1', phaseId: 'phase2_5' })
    await expect(s.summarize({ reference: 'ref', pages: PAGES })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('returns an empty summary when the agent output is empty (best-effort degrade)', async () => {
    const runSingleAgent = async () => ({ status: 'failed' })
    const s = makeConfluenceSummarizer({ runSingleAgent, runDir: '/run', featureId: 'BCIN-1', phaseId: 'phase2_5' })
    expect(await s.summarize({ reference: 'ref', pages: PAGES })).toEqual({ summaryMarkdown: '' })
  })
})
