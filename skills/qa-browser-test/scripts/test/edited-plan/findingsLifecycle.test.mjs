import { afterEach, beforeEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareEditedPlan, commitEditedPlan } from '../../lib/edited-plan/runner.mjs'
import { readExecutionHandoff } from '../../lib/execution-findings/resume.mjs'
import { id, writeShard, seedFrom, observation, captureFromPrompt, passingResult } from './findingsFixtures.mjs'

let runDir
let input
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'edited-findings-'))
  const credentialsFile = join(runDir, '.credentials.env')
  writeFileSync(credentialsFile, 'QA_LANE_1_USER=configured-account\nQA_LANE_1_PASS=xy\n')
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'findings-run', pw_session_name: 'qa-report' }))
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), 'frozen obsolete bytes')
  writeShard(runDir)
  input = { runDir, shard: 'library-01.md', credentialsFile, sessionOwnerDir: runDir }
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

it('captures before commit, repairs an interrupted index, resumes exact state and retains recovered issues with real PASS', async () => {
  const prepared = await prepareEditedPlan(input)
  const seed = seedFrom(prepared)
  expect(seed?.context).toMatchObject({ unit_id: id, mode: 'edited_plan', source_shard: 'library-01.md', attempt: 1 })
  expect(seed.context.source_revision).toMatch(/^[a-f0-9]{64}$/)
  expect(prepared.request.dispatch.args.task).not.toContain('authenticated as ai-admin-1')
  const first = captureFromPrompt(prepared, observation(seed, { observation: 'Tool failed with secret xy.' }))
  const record = readFileSync(join(runDir, first.record_path), 'utf8')
  expect(record).toContain('Quarterly Revenue Copy')
  expect(record).toContain('Username: qa-revenue-author')
  expect(record).toContain('token=[REDACTED]')
  expect(record).not.toContain('secret xy')
  expect(readFileSync(join(runDir, 'execution-findings/index.md'), 'utf8')).toContain('could not reopen')
  expect(readFileSync(join(runDir, 'edited-plan/ledger.json'), 'utf8')).toContain('"status": "pending"')
  unlinkSync(join(runDir, 'execution-findings/index.md'))
  const resumed = await prepareEditedPlan(input)
  expect(resumed.request.generation).toBe(1)
  expect(resumed.request.dispatch.args.task).toContain('Persisted execution handoff')
  expect(resumed.request.dispatch.args.task).toContain('Select the existing My Reports tab')
  expect(resumed.request.dispatch.args.task).toContain('editor is detached')
  const recovered = observation(seed, { record_id: first.record_id, observation_id: `${seed.observation_id}:recovered`,
    state: 'recovered', observation: 'Reattached My Reports and reopened the saved report.',
    actual: 'Quarterly Revenue Copy reopened and Revenue Band is visible.', next_action: 'Close Quarterly Revenue Copy without saving.' })
  captureFromPrompt(resumed, recovered)
  captureFromPrompt(resumed, recovered)
  passingResult(resumed)
  expect(await commitEditedPlan(input)).toMatchObject({ status: 'pass', tally: { pass: 1 } })
  const handoff = await readExecutionHandoff({ runDir })
  expect(handoff.records).toHaveLength(1)
  expect(handoff.records[0].history).toHaveLength(2)
  expect(handoff.records[0].state).toBe('recovered')
  expect(readFileSync(join(runDir, 'coverage_execution_manifest.json'), 'utf8')).toBe('frozen obsolete bytes')
})

it('resumes with the pinned credential source and browser owner when optional flags are omitted', async () => {
  const prepared = await prepareEditedPlan(input)
  captureFromPrompt(prepared, observation(seedFrom(prepared)))
  const resumed = await prepareEditedPlan({ runDir, shard: input.shard })
  expect(resumed.request.dispatch.args.task).toContain(`--credentials-file '${input.credentialsFile}'`)
  expect(resumed.request.dispatch.env.QA_BROWSER_SCREENSHOT_DIR).toContain(runDir)
  expect(resumed.request.dispatch.args.task).toContain('qa-revenue-author')
})
