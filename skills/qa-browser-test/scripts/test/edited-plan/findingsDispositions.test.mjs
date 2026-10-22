import { afterEach, beforeEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareEditedPlan } from '../../lib/edited-plan/runner.mjs'
import { readExecutionHandoff } from '../../lib/execution-findings/resume.mjs'
import { writeShard, shardBody, seedFrom, observation, captureFromPrompt } from './findingsFixtures.mjs'

let runDir
let input
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'edited-dispositions-'))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-report' }))
  input = { runDir, shard: 'library-01.md', sessionOwnerDir: runDir }
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

it('captures an exclusion with original reason and unattempted intentions before any executor exists', async () => {
  writeShard(runDir, 'library-01.md', `### scenario-manual — Review Quarterly Revenue Copy on the legacy workstation
**Status:** manual_only
**Setup:**
1. [ ] Open Quarterly Revenue Copy in Revenue Analytics.
**Checks:**
- [ ] Revenue Band remains visible after reopening.
**Notes:**
OPERATOR EXCLUDED: The legacy workstation is unavailable in this authorized browser-only run.
A human must validate this procedure when workstation access is restored.
`)
  const result = await prepareEditedPlan(input)
  expect(result).toMatchObject({ state: 'complete', tally: { excluded: 1 } })
  const handoff = await readExecutionHandoff({ runDir })
  expect(handoff.records).toHaveLength(1)
  const record = handoff.records[0]
  expect(record).toMatchObject({ category: 'excluded_case', original_disposition: 'manual_only', steps: [] })
  expect(record.decision_reason).toContain('legacy workstation is unavailable')
  expect(record.decision_reason).toContain('A human must validate')
  expect(record.intended_steps).toContain('Open Quarterly Revenue Copy in Revenue Analytics.')
  expect(record.context).toMatchObject({ mode: 'edited_plan', source_shard: 'library-01.md', attempt: 0 })
  expect(record.context.url).toMatch(/Unavailable/)
  expect(record.context.username).toMatch(/Unavailable/)
  const markdown = readFileSync(join(runDir, record.record_path), 'utf8')
  expect(markdown).toContain('Intended steps — not attempted')
  expect(markdown).toContain('Trials: Unavailable')
  expect(markdown).toContain('not browser evidence')
  expect(markdown).not.toContain('Zero browser attempts')
  await prepareEditedPlan(input)
  expect((await readExecutionHandoff({ runDir })).records[0].history).toHaveLength(1)
})

it('retains a case-specific blocker linked to its observed issue, without excluding pending work or changing truth', async () => {
  writeShard(runDir, 'library-01.md', `${shardBody()}\n### scenario-pending — Review another report\n**Setup:**\n1. [ ] Open Monthly Revenue Copy.\n**Checks:**\n- [ ] Monthly Revenue Copy is visible.\n`)
  const prepared = await prepareEditedPlan(input)
  const seed = seedFrom(prepared)
  const issue = captureFromPrompt(prepared, observation(seed))
  captureFromPrompt(prepared, observation(seed, { category: 'blocker', observation_id: 'case-blocked',
    title: 'Quarterly Revenue Copy cannot continue until its saved editor is reattached',
    related_records: [{ record_id: issue.record_id, category: 'issue', title: observation(seed).title }] }))
  const resumed = await prepareEditedPlan(input)
  const handoff = await readExecutionHandoff({ runDir })
  expect(handoff.records.filter((row) => row.category === 'excluded_case')).toHaveLength(0)
  const blocker = handoff.records.find((row) => row.category === 'blocker')
  expect(blocker.related_records[0].record_id).toBe(issue.record_id)
  expect(readFileSync(join(runDir, blocker.record_path), 'utf8')).toContain('Double-click Quarterly Revenue Copy in My Reports.')
  expect(resumed.request.dispatch.args.task).toContain('cannot continue until its saved editor is reattached')
  expect(resumed.tally).toMatchObject({ pending: 1, pass: 0 })
})
