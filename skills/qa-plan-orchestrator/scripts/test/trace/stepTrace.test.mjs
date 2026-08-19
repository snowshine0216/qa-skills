// S4: the shared step recorder every converted silent-failure site writes
// through. Its whole job is joining the stage rows S3 writes — same stage id,
// same attempt, same file — so this pins the attempt derivation against a real
// cost_events.jsonl rather than against a constant.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordStep, recordFailedStep, traceOutcomeStep } from '../../lib/trace/stepTrace.mjs'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

function makeRunDir(files = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-step-trace-'))
  for (const [name, body] of Object.entries(files)) writeFileSync(join(runDir, name), body, 'utf8')
  return runDir
}

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const steps = (runDir) => readTrace(runDir).filter((r) => r.kind === 'step')

async function withRunDir(files, fn) {
  const runDir = makeRunDir(files)
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

// A phase0 open at attempt 3 in cost_events.jsonl. resolveTraceAttempt must
// ADOPT it, not invent 1 — the S6 gate cross-checks trace keys against this
// exact file, and phase0 is not round-tracked, so a hard-coded 1 would look
// correct in every normal run and diverge in exactly the resumed ones.
const COST_EVENTS_PHASE0_ATTEMPT_3 = `${JSON.stringify({
  kind: 'start', stage: 'phase0', attempt: 3, timestamp: '2026-07-27T00:00:00Z', lifecycle: 'open',
})}\n`

describe('recordStep', () => {
  it('writes one schema-valid step record joined to the phase stage rows', async () => {
    await withRunDir({}, async (runDir) => {
      await recordStep(runDir, { phaseId: 'phase0', name: 'jira_feature_summary', status: 'ok' })
      const [record] = steps(runDir)
      expect(validateRecord(record)).toEqual([])
      expect(record).toMatchObject({ kind: 'step', stage: 'phase0', name: 'jira_feature_summary', status: 'ok' })
    })
  })

  it('adopts the attempt from cost_events.jsonl instead of defaulting to 1', async () => {
    await withRunDir({ 'cost_events.jsonl': COST_EVENTS_PHASE0_ATTEMPT_3 }, async (runDir) => {
      await recordStep(runDir, { phaseId: 'phase0', name: 'confluence_page_title', status: 'ok' })
      expect(steps(runDir)[0].attempt).toBe(3)
    })
  })

  it('carries the reason on a failed or skipped step', async () => {
    await withRunDir({}, async (runDir) => {
      await recordStep(runDir, { phaseId: 'phase0', name: 'a', status: 'skipped', reason: 'no seed url' })
      await recordStep(runDir, { phaseId: 'phase0', name: 'b', status: 'failed', reason: 'HTTP 404' })
      expect(steps(runDir).map((r) => [r.status, r.reason])).toEqual([
        ['skipped', 'no seed url'],
        ['failed', 'HTTP 404'],
      ])
    })
  })

  it('never throws when the trace channel is dead — a lost record cannot break a phase', async () => {
    await expect(recordStep('/definitely/not/a/run/dir', {
      phaseId: 'phase0', name: 'a', status: 'ok',
    })).resolves.toBeUndefined()
  })

  it('never throws on a record the schema would REFUSE (a refusal is a trace loss, not a crash)', async () => {
    await withRunDir({}, async (runDir) => {
      await expect(recordStep(runDir, { phaseId: 'phase0', name: 'a', status: 'failed' }))
        .resolves.toBeUndefined()
      expect(steps(runDir)).toEqual([])
    })
  })

  it('does not append an attempt-1 step when legacy migration integrity fails', async () => {
    await withRunDir({
      'task.json': JSON.stringify({
        current_phase: 'phase_5b_checkpoint_refactor',
        return_to_phase: 'phase5a',
        phase5a_round: 5,
        phase5b_round: 1,
      }),
    }, async (runDir) => {
      await expect(recordStep(runDir, { phaseId: 'phase5a', name: 'legacy_integrity', status: 'ok' }))
        .resolves.toBeUndefined()
      expect(steps(runDir).filter((row) => row.attempt === 1)).toEqual([])
    })
  })
})

describe('recordFailedStep', () => {
  it('names the thrown error in the reason', async () => {
    await withRunDir({}, async (runDir) => {
      await recordFailedStep(runDir, {
        phaseId: 'phase7', name: 'teams_notify', error: new TypeError('webhookUrl is required'),
      })
      expect(steps(runDir)[0]).toMatchObject({
        stage: 'phase7', name: 'teams_notify', status: 'failed',
      })
      expect(steps(runDir)[0].reason).toContain('TypeError: webhookUrl is required')
    })
  })

  it('handles a non-Error throw without producing an unreasoned record', async () => {
    await withRunDir({}, async (runDir) => {
      await recordFailedStep(runDir, { phaseId: 'phase7', name: 'teams_notify', error: 'plain string' })
      expect(steps(runDir)[0].reason).toContain('plain string')
      expect(validateRecord(steps(runDir)[0])).toEqual([])
    })
  })

  it('prefixes the reason with context when one is supplied', async () => {
    await withRunDir({}, async (runDir) => {
      await recordFailedStep(runDir, {
        phaseId: 'phase5a', name: 'archive_rejected_round', error: new Error('EACCES'),
        context: 'drafts/qa_plan_phase5a_r1.md',
      })
      expect(steps(runDir)[0].reason).toContain('drafts/qa_plan_phase5a_r1.md')
      expect(steps(runDir)[0].reason).toContain('EACCES')
    })
  })
})

describe('traceOutcomeStep', () => {
  it('returns the wrapped call value unchanged and classifies it', async () => {
    await withRunDir({}, async (runDir) => {
      const value = await traceOutcomeStep(runDir, {
        phaseId: 'phase0',
        name: 'confluence_page_title',
        classify: (v) => (v.ok ? { status: 'ok' } : { status: 'failed', reason: v.why }),
      }, async () => ({ ok: false, why: 'HTTP 401' }))

      expect(value).toEqual({ ok: false, why: 'HTTP 401' })
      expect(steps(runDir)[0]).toMatchObject({ status: 'failed', reason: 'HTTP 401' })
    })
  })

  it('records a throw as failed and RETHROWS the identical value', async () => {
    await withRunDir({}, async (runDir) => {
      const boom = new Error('import failed')
      await expect(traceOutcomeStep(runDir, { phaseId: 'phase0', name: 'x' }, async () => { throw boom }))
        .rejects.toBe(boom)
      expect(steps(runDir)[0]).toMatchObject({ status: 'failed' })
      expect(steps(runDir)[0].reason).toContain('import failed')
    })
  })

  it('uses the cost_events attempt for the wrapped call too', async () => {
    await withRunDir({ 'cost_events.jsonl': COST_EVENTS_PHASE0_ATTEMPT_3 }, async (runDir) => {
      await traceOutcomeStep(runDir, { phaseId: 'phase0', name: 'x' }, async () => 'v')
      expect(steps(runDir)[0].attempt).toBe(3)
    })
  })
})
