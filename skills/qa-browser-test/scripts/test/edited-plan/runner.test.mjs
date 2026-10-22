import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { commitEditedPlan, prepareEditedPlan } from '../../lib/edited-plan/runner.mjs'

const TEST_PASSWORD = 'qbt-synthetic-credential-a7f4-2'

const unit = (check = 'The saved group remains after reopen.') => `
### scenario-01--Library-Report--authoring — Save a derived element
**Status:** pending
**Setup:**
1. [ ] Sign in as ai-admin-1, password ${TEST_PASSWORD}.
2. [ ] Use File > Save As to clone the fixture.
**Checks:**
- [ ] ${check}
**Notes:**
Follow the authored flow.
`

function writeShard(runDir, body = unit()) {
  const dir = join(runDir, 'test_progress', 'shards')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'library-01.md'), body)
}

function writePassingResult(outputFile, check = 'The saved group remains after reopen.', observed = 'Observed the saved group after closing and reopening the report.') {
  mkdirSync(join(outputFile, '..'), { recursive: true })
  writeFileSync(outputFile, JSON.stringify({
    scenario_id: 'scenario-01--Library-Report--authoring',
    execution_mode: 'edited_plan',
    status: 'pass',
    verification: [{
      step: check,
      expected: check,
      status: 'pass',
      observed,
      evidence: [observed],
      screenshots: [],
    }],
  }))
}

let runDir
let credentialsFile
function registerTest01PreparesOneStableRequestInTheS() {
  it('prepares one stable request in the same run without reading the obsolete validator inputs', async () => {
    const first = await prepareEditedPlan({
      runDir, shard: 'library-01.md', session: 'qa-BCIN-152-w1', credentialsFile,
    })
    const second = await prepareEditedPlan({
      runDir, shard: 'library-01.md', session: 'qa-BCIN-152-w1', credentialsFile,
    })

    expect(first.state).toBe('dispatch')
    expect(second.manifestPath).toBe(first.manifestPath)
    expect(second.request.generation).toBe(1)
    expect(second.request.dispatch.args.output_file).toBe(first.request.dispatch.args.output_file)
    expect(first.request.dispatch.args.task).toContain('qa-BCIN-152-w1')
    expect(first.request.dispatch.args.task).toContain(credentialsFile)
    expect(first.request.dispatch.args.task).toContain('QA_LANE_1_USER')
    expect(first.request.dispatch.args.task).not.toContain('swordfish')
    expect(first.request.dispatch.args.task).not.toContain(`password ${TEST_PASSWORD}`)
    expect(existsSync(join(runDir, 'edited-plan', 'ledger.json'))).toBe(true)
    const manifest = JSON.parse(readFileSync(first.manifestPath, 'utf8'))
    const snapshot = readFileSync(manifest.source_snapshot)
    expect(manifest.source_snapshot_sha256).toBe(createHash('sha256').update(snapshot).digest('hex'))
  })
}

function registerTest02CommitsCompleteObservedCheckEv() {
  it('commits complete observed check evidence, then reruns changed prose at a fresh attempt', async () => {
    const prepared = await prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile })
    writePassingResult(prepared.request.dispatch.args.output_file, undefined, `Observed swordfish after password ${TEST_PASSWORD}`)
    const committed = await commitEditedPlan({ runDir, shard: 'library-01.md' })
    expect(committed.status).toBe('pass')
    expect(committed.tally).toMatchObject({ pass: 1, fail: 0, blocked: 0 })
    const repeatedCommit = await commitEditedPlan({ runDir, shard: 'library-01.md' })
    expect(repeatedCommit).toMatchObject({ status: 'pass', alreadyCommitted: true })
    const stored = readFileSync(prepared.request.dispatch.args.output_file, 'utf8')
    expect(stored).not.toContain('swordfish')
    expect(stored).not.toContain(`password ${TEST_PASSWORD}`)

    const complete = await prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile })
    expect(complete.state).toBe('complete')

    writeShard(runDir, unit('The renamed group remains after reopen.'))
    const changed = await prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile })
    expect(changed.state).toBe('dispatch')
    expect(changed.request.generation).toBe(2)
    expect(changed.request.dispatch.args.output_file).toMatch(/attempts\/2\/result\.json$/)
  })
}

function registerTest03RefusesMalformedOutputAndAPass() {
  it('refuses malformed output and a passing partial authored-check list', async () => {
    const prepared = await prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile })
    mkdirSync(join(prepared.request.dispatch.args.output_file, '..'), { recursive: true })
    writeFileSync(prepared.request.dispatch.args.output_file, JSON.stringify({
      scenario_id: 'scenario-01--Library-Report--authoring', execution_mode: 'edited_plan', status: 'pass', verification: [],
    }))
    await expect(commitEditedPlan({ runDir, shard: 'library-01.md' }))
      .rejects.toThrow(/authored checks|execution_mode/i)
  })
}

function registerTest04KeepsExcludedUnitsInTheShardTa() {
  it('keeps excluded units in the shard tally and supports an exact scenario pilot', async () => {
    writeShard(runDir, `${unit()}\n### scenario-02--Library-Report--authoring — excluded\n**Setup:**\n1. [ ] Do not execute this unit.\n**Checks:**\n- [ ] ignored\n**Notes:** OPERATOR EXCLUDED.\n`)
    const all = await prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile })
    expect(all.tally.excluded).toBe(1)

    const pilotDir = mkdtempSync(join(tmpdir(), 'edited-plan-pilot-'))
    try {
      writeFileSync(join(pilotDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-pilot' }))
      writeShard(pilotDir, `${unit()}\n### scenario-02--Library-Report--authoring — runnable\n**Setup:**\n1. [ ] Open.\n**Checks:**\n- [ ] Visible.\n**Notes:** none.\n`)
      const pilot = await prepareEditedPlan({
        runDir: pilotDir, shard: 'library-01.md', scenario: 'scenario-02--Library-Report--authoring', credentialsFile,
      })
      expect(pilot.request.scenario_id).toBe('scenario-02--Library-Report--authoring')
      expect(pilot.tally.total).toBe(1)
    } finally {
      rmSync(pilotDir, { recursive: true, force: true })
    }
  })
}

describe('edited-plan prepare and commit', () => {
beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'edited-plan-'))
    credentialsFile = join(runDir, '.credentials.env')
    writeFileSync(credentialsFile, 'QA_LANE_1_USER=ai-admin-1\nQA_LANE_1_PASS=swordfish\n')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-base' }))
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{obsolete invalid manifest')
    writeShard(runDir)
  })

afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  registerTest01PreparesOneStableRequestInTheS()
  registerTest02CommitsCompleteObservedCheckEv()
  registerTest03RefusesMalformedOutputAndAPass()
  registerTest04KeepsExcludedUnitsInTheShardTa()
})
