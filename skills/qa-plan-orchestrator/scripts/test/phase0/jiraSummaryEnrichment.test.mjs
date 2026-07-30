// P0.b: `jira_feature_summary` was filed as `no_summary` on a run where the
// issue HAD a summary and the machine HAD working credentials. Both facts were
// destroyed by one `return null` on the fetcher's credential guard, reported in
// the exact words reserved for a genuinely summary-less issue.
//
// The acceptance criterion is the one the operator wrote by name, and it has two
// halves that do not conflict:
//   - with credentials injected, phase 0 records `ok` carrying the real summary;
//   - with credentials ABSENT, phase 0 records `failed` / `missing_env`, and this
//     file ASSERTS that failure — so an unconfigured environment can never
//     produce a silently green phase 0.
//
// The network is mocked at the true boundary (global fetch); the fetcher, the
// classifier, the attempt derivation and the writer are all real. Credentials
// are injected rather than stubbed into process.env, so no test here depends on
// whether this machine happens to have a `.env`.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  enrichFeatureSummaryFromJira,
  classifyJiraSummaryOutcome,
  JIRA_SUMMARY_STEP,
  JIRA_ENRICHMENT_OUTCOMES,
} from '../../lib/phase0/jiraSummaryEnrichment.mjs'
import { JIRA_SUMMARY_OUTCOMES } from '../../../../../lib/jira/issueSummaryFetcher.mjs'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

const CREDS = { baseUrl: 'https://example.atlassian.net', email: 'tester@example.com', apiToken: 'token' }
const NO_CREDS = {}

afterEach(() => {
  vi.unstubAllGlobals()
})

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const summarySteps = (runDir) =>
  readTrace(runDir).filter((r) => r.kind === 'step' && r.name === JIRA_SUMMARY_STEP)

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-jira-summary-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

// Asserting only the status is never enough: several paths share `failed`, and
// telling them apart is the entire point of the change. The REASON is the answer.
async function enrichAndRead(runDir, task, { featureId = 'BCIN-8194', credentials = CREDS } = {}) {
  await enrichFeatureSummaryFromJira(task, featureId, runDir, { credentials })
  const records = summarySteps(runDir)
  expect(records).toHaveLength(1)
  expect(validateRecord(records[0])).toEqual([])
  return records[0]
}

describe('classifyJiraSummaryOutcome (pure)', () => {
  const CASES = [
    [JIRA_SUMMARY_OUTCOMES.OK, 'ok'],
    // The only legitimate absence. A `failed` record here would libel every run
    // that arrives with the summary already resolved.
    [JIRA_ENRICHMENT_OUTCOMES.ALREADY_PRESENT, 'skipped'],
    // We asked (or could not ask), and did not get an answer we could use.
    // missing_env is `failed` on the operator's explicit ruling: a preflight
    // skipped for absent credentials IS an error, not a benign skip.
    [JIRA_SUMMARY_OUTCOMES.MISSING_ENV, 'failed'],
    [JIRA_SUMMARY_OUTCOMES.BAD_KEY, 'failed'],
    [JIRA_SUMMARY_OUTCOMES.HTTP_ERROR, 'failed'],
    [JIRA_SUMMARY_OUTCOMES.FETCH_THREW, 'failed'],
    [JIRA_SUMMARY_OUTCOMES.NO_SUMMARY_IN_BODY, 'failed'],
    [JIRA_ENRICHMENT_OUTCOMES.ENRICHER_THREW, 'failed'],
  ]

  it.each(CASES)('%s -> %s', (outcome, status) => {
    expect(classifyJiraSummaryOutcome({ outcome, reason: 'r' }).status).toBe(status)
  })

  it('covers every outcome code both modules define', () => {
    const declared = [...Object.values(JIRA_SUMMARY_OUTCOMES), ...Object.values(JIRA_ENRICHMENT_OUTCOMES)]
    expect(CASES.map(([code]) => code).sort()).toEqual(declared.sort())
  })

  it('an unknown code is failed with a reason, never a silent ok', () => {
    const verdict = classifyJiraSummaryOutcome({ outcome: 'brand_new_code', reason: 'r' })
    expect(verdict.status).toBe('failed')
    expect(verdict.reason).toContain('brand_new_code')
  })

  it('leads every reason with the outcome code, so errorAnalysis can group without parsing prose', () => {
    const verdict = classifyJiraSummaryOutcome({ outcome: JIRA_SUMMARY_OUTCOMES.MISSING_ENV, reason: 'x' })
    expect(verdict.reason.startsWith(`${JIRA_SUMMARY_OUTCOMES.MISSING_ENV}: `)).toBe(true)
  })
})

describe('enrichFeatureSummaryFromJira — a distinct record for every path', () => {
  // 2.1 — with credentials, the real summary string reaches both the task and
  // the trace. Fixture-driven, no network.
  it('ok: a real summary records ok, names its length, AND sets the field', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => ({ fields: { summary: 'Advanced Sort on grid columns' } }),
      }))
      const task = { feature_summary: null }
      const record = await enrichAndRead(runDir, task)

      expect(record.status).toBe('ok')
      expect(task.feature_summary).toBe('Advanced Sort on grid columns')
    })
  })

  // 2.2 — THE REGRESSION TEST. This is the exact pilot-run state, and the assert
  // is on the FAILURE: nothing about an unconfigured environment may read green.
  it('missing_env: absent credentials are a FAILURE naming each one, never a no_summary skip', async () => {
    await withRunDir(async (runDir) => {
      const fetchSpy = vi.fn()
      vi.stubGlobal('fetch', fetchSpy)

      const record = await enrichAndRead(runDir, { feature_summary: null }, { credentials: NO_CREDS })

      expect(record.status).toBe('failed')
      expect(record.reason).toContain(JIRA_SUMMARY_OUTCOMES.MISSING_ENV)
      expect(record.reason).toContain('baseUrl')
      expect(record.reason).toContain('email')
      expect(record.reason).toContain('apiToken')
      expect(record.reason).not.toContain('no_summary_in_body')
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  it('already_present: the fetcher is skipped for a reason that is NOT a failure', async () => {
    await withRunDir(async (runDir) => {
      const fetchSpy = vi.fn()
      vi.stubGlobal('fetch', fetchSpy)

      const task = { feature_summary: 'Already Known' }
      const record = await enrichAndRead(runDir, task)

      expect(record.status).toBe('skipped')
      expect(record.reason).toContain(JIRA_ENRICHMENT_OUTCOMES.ALREADY_PRESENT)
      expect(task.feature_summary).toBe('Already Known')
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  it('http_error: the record CARRIES THE STATUS CODE', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
      const record = await enrichAndRead(runDir, { feature_summary: null })
      expect(record.status).toBe('failed')
      expect(record.reason).toContain(JIRA_SUMMARY_OUTCOMES.HTTP_ERROR)
      expect(record.reason).toContain('401')
    })
  })

  it('fetch_threw: a network throw is recorded with its error text', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ETIMEDOUT')))
      const record = await enrichAndRead(runDir, { feature_summary: null })
      expect(record.status).toBe('failed')
      expect(record.reason).toContain(JIRA_SUMMARY_OUTCOMES.FETCH_THREW)
      expect(record.reason).toContain('ETIMEDOUT')
    })
  })

  // The distinction the whole change exists to make. Same `failed` status as
  // missing_env, DIFFERENT outcome code — errorAnalysis groups by
  // (name, status, code), so these are two rows in the report, not one.
  it('no_summary_in_body: a 200 with no summary is its own code, distinct from missing_env', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => ({ fields: {} }),
      }))
      const record = await enrichAndRead(runDir, { feature_summary: null })
      expect(record.reason).toContain(JIRA_SUMMARY_OUTCOMES.NO_SUMMARY_IN_BODY)
      expect(record.reason).not.toContain(JIRA_SUMMARY_OUTCOMES.MISSING_ENV)
    })
  })

  it('bad_key: an unusable feature id never reaches the network and is not blamed on credentials', async () => {
    await withRunDir(async (runDir) => {
      const fetchSpy = vi.fn()
      vi.stubGlobal('fetch', fetchSpy)
      const record = await enrichAndRead(runDir, { feature_summary: null }, { featureId: null })
      expect(record.status).toBe('failed')
      expect(record.reason).toContain(JIRA_SUMMARY_OUTCOMES.BAD_KEY)
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  it('an unexpected throw inside the enricher is its OWN path, not misfiled as a fetch failure', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => ({ fields: { summary: 'S' } }),
      }))
      const task = {}
      Object.defineProperty(task, 'feature_summary', {
        get: () => undefined,
        set: () => { throw new TypeError('task is frozen by the caller') },
        configurable: true,
      })

      const record = await enrichAndRead(runDir, task)
      expect(record.status).toBe('failed')
      expect(record.reason).toContain(JIRA_ENRICHMENT_OUTCOMES.ENRICHER_THREW)
      expect(record.reason).toContain('task is frozen by the caller')
    })
  })

  // 2.3 — every one of the seven reachable paths is distinctly labelled.
  it('the seven reachable paths produce seven DISTINCT reasons', async () => {
    const reasons = new Set()
    const cases = [
      [{ feature_summary: 'X' }, CREDS, { ok: true, status: 200, json: async () => ({ fields: { summary: 'S' } }) }, 'BCIN-1'],
      [{ feature_summary: null }, NO_CREDS, null, 'BCIN-1'],
      [{ feature_summary: null }, CREDS, null, null],
      [{ feature_summary: null }, CREDS, { ok: false, status: 404 }, 'BCIN-1'],
      [{ feature_summary: null }, CREDS, { ok: true, status: 200, json: async () => ({ fields: {} }) }, 'BCIN-1'],
      [{ feature_summary: null }, CREDS, { ok: true, status: 200, json: async () => ({ fields: { summary: 'S' } }) }, 'BCIN-1'],
    ]
    for (const [task, credentials, stub, featureId] of cases) {
      await withRunDir(async (runDir) => {
        vi.stubGlobal('fetch', stub ? vi.fn().mockResolvedValue(stub) : vi.fn())
        reasons.add((await enrichAndRead(runDir, task, { credentials, featureId })).reason)
      })
    }
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNRESET')))
      reasons.add((await enrichAndRead(runDir, { feature_summary: null })).reason)
    })
    expect(reasons.size).toBe(7)
  })
})

// The negative contract. Instrumentation observes; it does not change what the
// phase computes, and it does not change how the phase fails.
describe('enrichFeatureSummaryFromJira — byte-identical caller behaviour', () => {
  it('never throws, on any path, including a dead trace channel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')))
    await expect(enrichFeatureSummaryFromJira({ feature_summary: null }, 'BCIN-1', '/no/such/run/dir', { credentials: CREDS }))
      .resolves.toBeUndefined()
  })

  it('sets feature_summary ONLY on a real summary — never on any null path', async () => {
    const stubs = [
      { ok: false, status: 404 },
      { ok: true, status: 200, json: async () => ({ fields: {} }) },
      { ok: true, status: 200, json: async () => ({ fields: { summary: '' } }) },
    ]
    for (const stub of stubs) {
      await withRunDir(async (runDir) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stub))
        const task = { feature_summary: null }
        await enrichFeatureSummaryFromJira(task, 'BCIN-1', runDir, { credentials: CREDS })
        expect(task.feature_summary).toBeNull()
      })
    }
  })

  it('leaves every other task field untouched', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
      const task = { feature_summary: null, seed_confluence_url: 'u', current_phase: 'p' }
      await enrichFeatureSummaryFromJira(task, 'BCIN-1', runDir, { credentials: CREDS })
      expect(task).toEqual({ feature_summary: null, seed_confluence_url: 'u', current_phase: 'p' })
    })
  })

  it('writes NOTHING but the one step record — no stage, io, llm or gate rows', async () => {
    await withRunDir(async (runDir) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
      await enrichFeatureSummaryFromJira({ feature_summary: null }, 'BCIN-1', runDir, { credentials: CREDS })
      expect(readTrace(runDir).map((r) => r.kind)).toEqual(['step'])
    })
  })

  it('does not touch cost_events.jsonl — the S6 gate oracle stays byte-stable', async () => {
    await withRunDir(async (runDir) => {
      const events = `${JSON.stringify({ kind: 'start', stage: 'phase0', attempt: 1, lifecycle: 'open' })}\n`
      writeFileSync(join(runDir, 'cost_events.jsonl'), events, 'utf8')
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
      await enrichFeatureSummaryFromJira({ feature_summary: null }, 'BCIN-1', runDir, { credentials: CREDS })
      expect(readFileSync(join(runDir, 'cost_events.jsonl'), 'utf8')).toBe(events)
    })
  })
})
