import { afterEach, beforeEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareEditedPlan, commitEditedPlan } from '../../lib/edited-plan/runner.mjs'
import { readExecutionHandoff } from '../../lib/execution-findings/resume.mjs'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { writeShard, shardBody, seedFrom, observation, captureFromPrompt, passingResult } from './findingsFixtures.mjs'

let runDir
let input
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'edited-isolation-'))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-report' }))
  writeShard(runDir)
  input = { runDir, shard: 'library-01.md', sessionOwnerDir: runDir }
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

it('keeps identical source bytes in another shard distinct and never borrows recipe, PASS or evidence', async () => {
  const first = await prepareEditedPlan(input)
  const old = captureFromPrompt(first, observation(seedFrom(first), { evidence: ['scenarios/scenario-report-reopen/edited-plan/shards/library-01/attempts/1/tool-error.txt'] }))
  passingResult(first)
  await commitEditedPlan(input)
  writeShard(runDir, 'library-02.md')
  const second = await prepareEditedPlan({ ...input, shard: 'library-02.md' })
  const seed = seedFrom(second)
  expect(seed.context.source_revision).toBe(seedFrom(first).context.source_revision)
  const saved = captureFromPrompt(second, { ...seed, title: observation(seed).title })
  expect(saved.record_id).not.toBe(old.record_id)
  captureFromPrompt(second, { ...seed, record_id: old.record_id, observation_id: 'changed-shard-observation', title: observation(seed).title })
  const changed = (await readExecutionHandoff({ runDir })).records.find((row) => row.record_id === old.record_id)
  expect(changed.context.source_shard).toBe('library-02.md')
  expect(changed.steps).toEqual([])
  expect(changed.evidence).toEqual([])
  expect(changed.current_state).toMatch(/Unavailable/)
  expect(changed.history[0].evidence).toEqual(['scenarios/scenario-report-reopen/edited-plan/shards/library-01/attempts/1/tool-error.txt'])
  expect(changed.history[0].context.source_shard).toBe('library-01.md')
  expect(readFileSync(join(runDir, saved.record_path), 'utf8')).toContain('Source shard: library-02.md')
  await expect(commitEditedPlan({ ...input, shard: 'library-02.md' })).rejects.toThrow(/ENOENT/)
})

it('starts changed setup at a fresh attempt and carries only attributed historical evidence', async () => {
  const first = await prepareEditedPlan(input)
  const old = captureFromPrompt(first, observation(seedFrom(first), { evidence: ['scenarios/scenario-report-reopen/edited-plan/shards/library-01/attempts/1/tool-error.txt'] }))
  passingResult(first)
  await commitEditedPlan(input)
  writeShard(runDir, 'library-01.md', shardBody('Open Quarterly Revenue Copy in the separate Revenue Review workspace.'))
  const second = await prepareEditedPlan(input)
  const seed = seedFrom(second)
  expect(seed.context.attempt).toBe(2)
  expect(seed.context.source_revision).not.toBe(seedFrom(first).context.source_revision)
  captureFromPrompt(second, { ...seed, record_id: old.record_id, title: observation(seed).title })
  const current = (await readExecutionHandoff({ runDir })).records[0]
  expect(current.history).toHaveLength(2)
  expect(current.evidence).toEqual([])
  expect(current.steps).toEqual([])
  expect(current.history[0].context.attempt).toBe(1)
  expect(current.history[0].evidence).toEqual(['scenarios/scenario-report-reopen/edited-plan/shards/library-01/attempts/1/tool-error.txt'])
  expect(current.history[1].context.attempt).toBe(2)
  expect(current.history[1].evidence).toEqual([])
  await expect(commitEditedPlan(input)).rejects.toThrow(/ENOENT/)
})

it('preserves concurrent edited-plan captures and all shared history during resume', async () => {
  const prepared = await prepareEditedPlan(input)
  const seed = seedFrom(prepared)
  const issue = captureFromPrompt(prepared, observation(seed))
  await Promise.all(['one', 'two'].map((suffix) => captureExecutionFinding({ runDir,
    finding: observation(seed, { record_id: issue.record_id, observation_id: `retry-${suffix}` }) })))
  await prepareEditedPlan(input)
  const handoff = await readExecutionHandoff({ runDir })
  expect(handoff.records).toHaveLength(1)
  expect(handoff.records[0].history).toHaveLength(3)
  expect(readFileSync(join(runDir, 'execution-findings/index.md'), 'utf8')).toContain('Quarterly Revenue Copy')
})

it('redacts secret URL components in edited-plan instructions and snapshots before browser dispatch', async () => {
  writeShard(runDir, 'library-01.md', shardBody('Open https://qa.example/Library?token=source-secret#session=fragment-secret.'))
  const prepared = await prepareEditedPlan(input)
  const manifest = JSON.parse(readFileSync(prepared.manifestPath, 'utf8'))
  for (const text of [prepared.request.dispatch.args.task, readFileSync(manifest.source_snapshot, 'utf8')]) {
    expect(text).not.toContain('source-secret')
    expect(text).not.toContain('fragment-secret')
    expect(text).toContain('token=[REDACTED]')
  }
})
