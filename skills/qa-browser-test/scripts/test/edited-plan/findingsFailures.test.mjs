import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { prepareEditedPlan, commitEditedPlan } from '../../lib/edited-plan/runner.mjs'
import { readExecutionHandoff } from '../../lib/execution-findings/resume.mjs'
import { writeShard, seedFrom, observation, captureFromPrompt, passingResult, prepareCli } from './findingsFixtures.mjs'

const captureCli = resolve(import.meta.dirname, '../../executionFinding.mjs')
let runDir
let input
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'edited-failures-'))
  const credentialsFile = join(runDir, '.credentials.env')
  writeFileSync(credentialsFile, 'QA_LANE_1_USER=configured-account\nQA_LANE_1_PASS=xy\n')
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-report' }))
  writeShard(runDir)
  input = { runDir, shard: 'library-01.md', credentialsFile, sessionOwnerDir: runDir }
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

it('pauses active prepare and terminal commit after bounded capture failure, then repairs and resumes the preserved observation', { timeout: 4 * NODE_TIMEOUT_MS + 5000 }, async () => {
  const prepared = await prepareEditedPlan(input)
  const seed = seedFrom(prepared)
  const payload = join(runDir, 'preserved-observation.json')
  writeFileSync(payload, JSON.stringify(observation(seed)))
  writeFileSync(join(runDir, 'execution-findings'), 'blocking bytes; preserve until operator repairs storage')
  const failed = spawnSync(process.execPath, [captureCli, 'capture', runDir, '--from-file', payload], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(failed.status).toBe(3)
  expect(failed.stderr).toContain('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  const handoff = await readExecutionHandoff({ runDir })
  expect(handoff.failures[0]).toMatchObject({ attempts: 3, paused: true })
  const prepare = spawnSync(process.execPath, [prepareCli, 'prepare', runDir, '--shard', input.shard], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(prepare.status).toBe(1)
  expect(prepare.stdout).not.toContain('SPAWN_MANIFEST')
  expect(prepare.stderr).toMatch(/restore writable execution findings storage/i)
  passingResult(prepared)
  const before = readFileSync(join(runDir, 'edited-plan/ledger.json'), 'utf8')
  const commit = spawnSync(process.execPath, [prepareCli, 'commit', runDir, '--shard', input.shard], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(commit.status).toBe(1)
  expect(commit.stderr).toMatch(/retry the preserved observation/i)
  expect(readFileSync(join(runDir, 'edited-plan/ledger.json'), 'utf8')).toBe(before)
  expect(readFileSync(join(runDir, 'execution-findings'), 'utf8')).toContain('blocking bytes')
  rmSync(join(runDir, 'execution-findings'))
  await expect(prepareEditedPlan(input)).rejects.toThrow(/CAPTURE_PAUSED/)
  captureFromPrompt(prepared, observation(seed))
  const resumed = await prepareEditedPlan(input)
  expect(resumed.request.generation).toBe(1)
  expect(await commitEditedPlan(input)).toMatchObject({ status: 'pass' })
})

it('requires no invented context for a partial capture and combines explicit credential-file with process secret redaction', async () => {
  const prepared = await prepareEditedPlan(input)
  const seed = seedFrom(prepared)
  const saved = captureFromPrompt(prepared, { ...seed, observation: 'The tool returned process-secret and xy.',
    context: { ...seed.context, url: 'https://qa.example/Library?token=xy#session=process-secret' } },
  { ...process.env, QBT_PROCESS_TOKEN: 'process-secret' })
  const record = readFileSync(join(runDir, saved.record_path), 'utf8')
  expect(record).not.toContain('process-secret')
  expect(record).not.toContain('xy')
  expect(record).toContain('Readiness: partial')
  expect(record).toContain('Username: Unavailable')
  passingResult(prepared)
  expect(await commitEditedPlan(input)).toMatchObject({ status: 'pass' })
})

it('withholds preparation when an exclusion cannot be durably captured', async () => {
  writeShard(runDir, 'library-01.md', `### case-excluded — Quarterly Revenue Copy manual review\n**Setup:**\n1. [ ] Open Quarterly Revenue Copy.\n**Checks:**\n- [ ] Revenue Band is visible.\n**Notes:** OPERATOR EXCLUDED: Workstation access is unavailable.\n`)
  writeFileSync(join(runDir, 'execution-findings'), 'storage unavailable')
  const result = spawnSync(process.execPath, [prepareCli, 'prepare', runDir, '--shard', input.shard], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  expect(result.stdout).not.toContain('SPAWN_MANIFEST')
  expect(existsSync(join(runDir, 'edited-plan/ledger.json'))).toBe(false)
})

it('rejects evidence from another edited shard or attempt through the real capture CLI', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, async () => {
  const prepared = await prepareEditedPlan(input)
  const seed = seedFrom(prepared)
  const payload = join(runDir, 'cross-context-observation.json')
  for (const evidence of [
    'scenarios/scenario-report-reopen/edited-plan/shards/library-02/attempts/1/screenshots/001-proof.png',
    'scenarios/scenario-report-reopen/edited-plan/shards/library-01/attempts/2/screenshots/001-proof.png',
  ]) {
    writeFileSync(payload, JSON.stringify(observation(seed, { evidence: [evidence] })))
    const result = spawnSync(process.execPath, [captureCli, 'capture', runDir, '--from-file', payload], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(3)
    expect(result.stderr).toContain('CAPTURE_REJECTED')
  }
  expect((await readExecutionHandoff({ runDir })).records).toHaveLength(0)
})

it('rejects an unavailable explicit credential source instead of silently capturing without its secrets', async () => {
  const prepared = await prepareEditedPlan(input)
  const payload = join(runDir, 'observation.json')
  writeFileSync(payload, JSON.stringify(observation(seedFrom(prepared))))
  const result = spawnSync(process.execPath, [captureCli, 'capture', runDir, '--from-file', payload,
    '--credentials-file', join(runDir, 'missing.env')], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(result.status).toBe(3)
  expect((await readExecutionHandoff({ runDir })).records).toHaveLength(0)
})
