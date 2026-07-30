// S4 acceptance: a phase0 run must state WHICH path produced the null
// confluence_page_title.
//
// The fetcher's five null-returns are only five of SIX. The sixth is here, in
// the caller, and it is the one instrumenting the fetcher alone can never
// reach: enrichConfluencePageTitle returns before the fetcher is ever called
// when `task.seed_confluence_url` is absent. "No seed url was ever supplied"
// is a completely plausible answer for BCIN-8194 that five perfect fetcher
// records would still render as silence.
//
// The network is mocked at the true boundary (global fetch); the fetcher, the
// classifier, the attempt derivation and the writer are all real.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  enrichConfluencePageTitle,
  classifyConfluenceTitleOutcome,
  CONFLUENCE_TITLE_STEP,
  ENRICHMENT_OUTCOMES,
} from '../../lib/phase0/confluenceTitleEnrichment.mjs'
import { CONFLUENCE_TITLE_OUTCOMES } from '../../lib/artifact/confluenceTitleFetcher.mjs'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

const PAGE_URL = 'https://example.atlassian.net/wiki/spaces/X/pages/6121718363/Personal+View'
const TINYUI_URL = 'https://example.atlassian.net/wiki/x/WwLibAE'

// Credentials are now INJECTED rather than stubbed into process.env. They have
// to be: since the phase-0 edge falls back to the confluence CLI profile,
// clearing CONFLUENCE_* no longer means "no credentials" on a machine that has
// a ~/.confluence-cli/config.json — which is every machine this actually runs
// on. Stubbing the env would have made the missing_env test pass here and
// silently stop testing anything on the operator's box.
const CREDS = {
  baseUrl: 'https://example.atlassian.net/wiki',
  email: 'tester@example.com',
  apiToken: 'token',
}
const NO_CREDS = {}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const titleSteps = (runDir) =>
  readTrace(runDir).filter((r) => r.kind === 'step' && r.name === CONFLUENCE_TITLE_STEP)

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-conf-title-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

// The one thing the test must never do is assert only on the status: three
// paths share `skipped` and five share `failed`. The REASON is the answer.
async function enrichAndRead(runDir, task, credentials = CREDS) {
  await enrichConfluencePageTitle(task, runDir, { credentials })
  const records = titleSteps(runDir)
  expect(records).toHaveLength(1)
  expect(validateRecord(records[0])).toEqual([])
  return records[0]
}

describe('classifyConfluenceTitleOutcome (pure)', () => {
  const CASES = [
    [CONFLUENCE_TITLE_OUTCOMES.OK, 'ok'],
    // Legitimate absence. A status:"failed" record on one of these libels the
    // pipeline exactly as badly as silence hides a real failure.
    [ENRICHMENT_OUTCOMES.ALREADY_PRESENT, 'skipped'],
    [ENRICHMENT_OUTCOMES.NO_SEED_URL, 'skipped'],
    [CONFLUENCE_TITLE_OUTCOMES.NO_PAGE_ID, 'skipped'],
    // We asked and something went wrong — or, for missing_env, we could not ask
    // and the operator needs to know. missing_env moved out of `skipped` on the
    // operator's ruling after the 2026-07-27 pilot, where a green phase-0 card
    // hid the fact that only phase 0 could not see the machine's credentials.
    [CONFLUENCE_TITLE_OUTCOMES.MISSING_ENV, 'failed'],
    [CONFLUENCE_TITLE_OUTCOMES.HTTP_ERROR, 'failed'],
    [CONFLUENCE_TITLE_OUTCOMES.FETCH_THREW, 'failed'],
    [CONFLUENCE_TITLE_OUTCOMES.NO_TITLE_IN_BODY, 'failed'],
    [ENRICHMENT_OUTCOMES.ENRICHER_THREW, 'failed'],
  ]

  it.each(CASES)('%s -> %s', (outcome, status) => {
    expect(classifyConfluenceTitleOutcome({ outcome, reason: 'r' }).status).toBe(status)
  })

  it('covers every outcome code both modules define', () => {
    const declared = [...Object.values(CONFLUENCE_TITLE_OUTCOMES), ...Object.values(ENRICHMENT_OUTCOMES)]
    expect(CASES.map(([code]) => code).sort()).toEqual(declared.sort())
  })

  it('an unknown code is failed with a reason, never a silent ok', () => {
    const verdict = classifyConfluenceTitleOutcome({ outcome: 'brand_new_code', reason: 'r' })
    expect(verdict.status).toBe('failed')
    expect(verdict.reason).toContain('brand_new_code')
  })

  it('is deterministic and free of I/O — same input, byte-identical verdict', () => {
    const input = { outcome: CONFLUENCE_TITLE_OUTCOMES.HTTP_ERROR, reason: 'HTTP 404' }
    expect(JSON.stringify(classifyConfluenceTitleOutcome(input)))
      .toBe(JSON.stringify(classifyConfluenceTitleOutcome(input)))
  })
})

describe('enrichConfluencePageTitle — a distinct record for every path', () => {
  it('(6) THE NEVER-CALLED PATH: no seed_confluence_url, so the fetcher never runs', async () => {
    await withRunDir(async (runDir) => {
      const fetchSpy = vi.fn()
      vi.stubGlobal('fetch', fetchSpy)

      const record = await enrichAndRead(runDir, { seed_confluence_url: null })

      expect(fetchSpy).not.toHaveBeenCalled()
      expect(record.status).toBe('skipped')
      expect(record.reason).toContain(ENRICHMENT_OUTCOMES.NO_SEED_URL)
      expect(record.reason).toMatch(/seed_confluence_url/)
    })
  })

  it('(6b) already enriched: the fetcher is skipped for a reason that is not a failure', async () => {
    await withRunDir(async (runDir) => {
      const fetchSpy = vi.fn()
      vi.stubGlobal('fetch', fetchSpy)

      const task = { confluence_page_title: 'Already Known', seed_confluence_url: PAGE_URL }
      const record = await enrichAndRead(runDir, task)

      expect(fetchSpy).not.toHaveBeenCalled()
      expect(record.status).toBe('skipped')
      expect(record.reason).toContain(ENRICHMENT_OUTCOMES.ALREADY_PRESENT)
      expect(task.confluence_page_title).toBe('Already Known')
    })
  })

  it('(1) no pageId: a tinyui seed url names that path', async () => {
    await withRunDir(async (runDir) => {
      const record = await enrichAndRead(runDir, { seed_confluence_url: TINYUI_URL })
      expect(record.status).toBe('skipped')
      expect(record.reason).toContain(CONFLUENCE_TITLE_OUTCOMES.NO_PAGE_ID)
      expect(record.reason).toContain(TINYUI_URL)
    })
  })

  it('(2) missing env: a FAILED record naming each absent credential', async () => {
    await withRunDir(async (runDir) => {
      const record = await enrichAndRead(runDir, { seed_confluence_url: PAGE_URL }, NO_CREDS)
      expect(record.status).toBe('failed')
      expect(record.reason).toContain(CONFLUENCE_TITLE_OUTCOMES.MISSING_ENV)
      expect(record.reason).toContain('apiToken')
    })
  })

  it('(3) !res.ok: the record CARRIES THE STATUS CODE', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }))
      const record = await enrichAndRead(runDir, { seed_confluence_url: PAGE_URL })
      expect(record.status).toBe('failed')
      expect(record.reason).toContain(CONFLUENCE_TITLE_OUTCOMES.HTTP_ERROR)
      expect(record.reason).toContain('403')
    })
  })

  it('(4) catch: a network throw is recorded as a failure with its error text', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ETIMEDOUT')))
      const record = await enrichAndRead(runDir, { seed_confluence_url: PAGE_URL })
      expect(record.status).toBe('failed')
      expect(record.reason).toContain(CONFLUENCE_TITLE_OUTCOMES.FETCH_THREW)
      expect(record.reason).toContain('ETIMEDOUT')
    })
  })

  it('(5) 200 OK with no title: the path the plan does not list', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: '1' }) }))
      const record = await enrichAndRead(runDir, { seed_confluence_url: PAGE_URL })
      expect(record.status).toBe('failed')
      expect(record.reason).toContain(CONFLUENCE_TITLE_OUTCOMES.NO_TITLE_IN_BODY)
      expect(record.reason).toContain('200')
    })
  })

  it('ok: a real title records an ok step AND sets the field', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => ({ title: 'Personal View Subscription' }),
      }))
      const task = { seed_confluence_url: PAGE_URL }
      const record = await enrichAndRead(runDir, task)
      expect(record.status).toBe('ok')
      expect(task.confluence_page_title).toBe('Personal View Subscription')
    })
  })

  it('an unexpected throw inside the enricher is its OWN path, not misfiled as a fetch failure', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => ({ title: 'T' }),
      }))
      const task = { seed_confluence_url: PAGE_URL }
      Object.defineProperty(task, 'confluence_page_title', {
        get: () => undefined,
        set: () => { throw new TypeError('task is frozen by the caller') },
        configurable: true,
      })

      const record = await enrichAndRead(runDir, task)
      expect(record.status).toBe('failed')
      expect(record.reason).toContain(ENRICHMENT_OUTCOMES.ENRICHER_THREW)
      expect(record.reason).toContain('task is frozen by the caller')
    })
  })

  it('the eight reachable paths produce eight DISTINCT reasons', async () => {
    const reasons = new Set()
    const cases = [
      [{ seed_confluence_url: null }, null],
      [{ confluence_page_title: 'X', seed_confluence_url: PAGE_URL }, null],
      [{ seed_confluence_url: TINYUI_URL }, null],
      [{ seed_confluence_url: PAGE_URL }, { ok: false, status: 404 }],
      [{ seed_confluence_url: PAGE_URL }, { ok: true, status: 200, json: async () => ({}) }],
      [{ seed_confluence_url: PAGE_URL }, { ok: true, status: 200, json: async () => ({ title: 'T' }) }],
    ]
    for (const [task, stub] of cases) {
      await withRunDir(async (runDir) => {
        if (stub) vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stub))
        reasons.add((await enrichAndRead(runDir, task)).reason)
      })
    }
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNRESET')))
      reasons.add((await enrichAndRead(runDir, { seed_confluence_url: PAGE_URL })).reason)
    })
    await withRunDir(async (runDir) => {
      reasons.add((await enrichAndRead(runDir, { seed_confluence_url: PAGE_URL }, NO_CREDS)).reason)
    })
    expect(reasons.size).toBe(8)
  })
})

// The negative contract. Instrumentation observes; it does not change what the
// phase computes, and it does not change how the phase fails.
describe('enrichConfluencePageTitle — byte-identical caller behaviour', () => {
  it('never throws, on any path, including a dead trace channel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')))
    await expect(enrichConfluencePageTitle({ seed_confluence_url: PAGE_URL }, '/no/such/run/dir', { credentials: CREDS }))
      .resolves.toBeUndefined()
  })

  it('sets confluence_page_title ONLY on a real title — never on any null path', async () => {
    const stubs = [
      { ok: false, status: 404 },
      { ok: true, status: 200, json: async () => ({}) },
      { ok: true, status: 200, json: async () => ({ title: '' }) },
    ]
    for (const stub of stubs) {
      await withRunDir(async (runDir) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stub))
        const task = { seed_confluence_url: PAGE_URL }
        await enrichConfluencePageTitle(task, runDir, { credentials: CREDS })
        expect(task.confluence_page_title).toBeUndefined()
      })
    }
  })

  it('leaves every other task field untouched', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
      const task = { seed_confluence_url: PAGE_URL, feature_summary: 'S', current_phase: 'p' }
      await enrichConfluencePageTitle(task, runDir, { credentials: CREDS })
      expect(task).toEqual({ seed_confluence_url: PAGE_URL, feature_summary: 'S', current_phase: 'p' })
    })
  })

  it('writes NOTHING but the one step record — no stage, io, llm or gate rows', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
      await enrichConfluencePageTitle({ seed_confluence_url: PAGE_URL }, runDir, { credentials: CREDS })
      expect(readTrace(runDir).map((r) => r.kind)).toEqual(['step'])
    })
  })

  it('does not touch cost_events.jsonl — the S6 gate oracle stays byte-stable', async () => {
    await withRunDir(async (runDir) => {
      const events = `${JSON.stringify({ kind: 'start', stage: 'phase0', attempt: 1, lifecycle: 'open' })}\n`
      writeFileSync(join(runDir, 'cost_events.jsonl'), events, 'utf8')
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
      await enrichConfluencePageTitle({ seed_confluence_url: PAGE_URL }, runDir, { credentials: CREDS })
      expect(readFileSync(join(runDir, 'cost_events.jsonl'), 'utf8')).toBe(events)
    })
  })
})
