// The runDriver `finally` writes the wdio_author_run record after the end stamp on every exit path, and a
// resume with --human-minutes appends the owner's effort entry (SPEC-author-metrics "When", "Human effort").
// Real runSkill path on a temp main root, the real session stamp, a real transcript in a temp projects dir.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { readEffort } from '../../../../../lib/task-metrics/effortIo.mjs'
import { readTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { stampSession } from '../../lib/pipeline/sessionStamp.mjs'
import { S1, S2, assistantAt, lines, userAt, writeSession } from '../metrics/runFolder.mjs'

const FEATURE = 'FEAT-1'

describe('runSkill writes the run record on every exit', () => {
  let root, projects, warnings
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'wdio-author-run-metrics-'))
    projects = join(root, 'projects')
    warnings = []
  })
  afterEach(() => { rmSync(root, { recursive: true, force: true }) })

  const envFor = (sessionId) => ({
    ...process.env, QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: projects, CLAUDE_CODE_SESSION_ID: sessionId,
  })
  // The real stamp; the session's transcript gets one assistant turn inside its stamp window.
  const stampFor = (sessionId) => (runDir, phase) => {
    stampSession({ runDir, phase, env: envFor(sessionId) })
    const at = new Date().toISOString()
    if (phase === 'start') writeSession(projects, sessionId, { main: lines(userAt(at, 'author'), assistantAt(at, 4000)) })
  }
  const run = (argv, sessionId) => runSkill({ argv, env: envFor(sessionId), stamp: stampFor(sessionId), warn: (line) => warnings.push(line) })
  const soleRecord = (runDir) => {
    const records = readTaskMetrics(runDir)
    expect(records).toHaveLength(1)
    expect(records[0].errors).toEqual([])
    return records[0].record
  }
  const qaPlan = () => {
    const path = join(root, 'test-plan.md')
    writeFileSync(path, 'CASE_01\n1. Open the report.\nExpected: saved data.\n')
    return path
  }

  it('a halt (exit 5) writes a valid halted record with the transcript cost', async () => {
    const result = await run([FEATURE], S1)
    expect(result.exitCode).toBe(5)
    const record = soleRecord(result.runDir)
    expect(record).toMatchObject({
      task_type: 'wdio_author_run', run_id: basename(result.runDir), agent_verdict: 'halted', llm_cost_source: 'transcript',
      round_id: `${FEATURE}@author-${basename(result.runDir)}`, human_intervention_minutes: 0, harness_version: '0.2.0',
    })
    expect(record.context.halt_stage).toBe('inputs')
    expect(record.attempts.map((a) => [a.kind, a.outcome])).toEqual([['run', 'inputs-unconfirmed']])
    expect(record.llm_cost_usd).toBeGreaterThan(0)
    expect(warnings).toEqual([])
  })

  it('a resume answering the stop with --human-minutes (exit 0) adds the effort entry and a second attempt', async () => {
    const first = await run([FEATURE], S1)
    const runId = basename(first.runDir)
    const second = await run([FEATURE, '--resume', '--run-id', runId, '--qa-plan', qaPlan(), '--automation-user', 'eligible', '--human-minutes', '6'], S2)
    expect(second.exitCode, second.stderr).toBe(0)
    expect(second.stdout).toContain('SPAWN_MANIFEST:')
    const { entries } = readEffort(first.runDir)
    expect(entries).toEqual([expect.objectContaining({
      skill: 'qa-wdio-author', activity: 'inputs-unconfirmed', minutes: 6, round: `${FEATURE}@author-${runId}`,
    })])
    const record = soleRecord(first.runDir)
    expect(record).toMatchObject({ agent_verdict: 'in-progress', human_intervention_minutes: 6, llm_cost_source: 'transcript' })
    expect(record.context).toMatchObject({ human_minutes_inputs_unconfirmed: 6, session_count: 2 })
    expect(record.attempts.map((a) => a.kind)).toEqual(['run', 'resume'])
    expect(record.steps.find((s) => s.name === 'inputs-unconfirmed')).toMatchObject({ group: 'gate', status: 'ok' })
    expect(warnings).toEqual([])
  })

  it('without --human-minutes a resume appends no effort entry', async () => {
    const first = await run([FEATURE], S1)
    await run([FEATURE, '--resume', '--run-id', basename(first.runDir), '--qa-plan', qaPlan(), '--automation-user', 'eligible'], S2)
    expect(readEffort(first.runDir).entries).toEqual([])
    expect(soleRecord(first.runDir).human_intervention_minutes).toBe(0)
  })

  it('an invalid --human-minutes is a usage error before anything runs', async () => {
    const result = await run([FEATURE, '--resume', '--human-minutes', '2000'], S1)
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(/--human-minutes must be a number of minutes from 0 to 1440/)
    expect(existsSync(join(root, 'output'))).toBe(false)
  })

  it('--human-minutes on a run that is not stopped is a usage error and records nothing', async () => {
    const first = await run([FEATURE], S1)
    const task = JSON.parse(readFileSync(join(first.runDir, 'task.json'), 'utf8'))
    writeFileSync(join(first.runDir, 'task.json'), JSON.stringify({ ...task, stages: { ...task.stages, inputs: { status: 'in_progress' } } }))
    const result = await run([FEATURE, '--resume', '--run-id', basename(first.runDir), '--human-minutes', '4'], S2)
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(/--human-minutes answers a stop, but run .+ is not halted/)
    expect(readEffort(first.runDir).entries).toEqual([])
  })

  it('a failed record write is one warning line and never changes the exit code', async () => {
    const runDir = join(root, 'override-run')
    mkdirSync(runDir)
    writeFileSync(join(runDir, 'metrics'), 'a file, not a folder')
    const result = await runSkill({
      argv: [FEATURE], env: { ...envFor(S1), QA_WDIO_RUN_DIR: runDir }, stamp: stampFor(S1), warn: (line) => warnings.push(line),
    })
    expect(result.exitCode).toBe(5)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^METRICS_WARNING: wdio_author_run record not written: /)
  })
})
