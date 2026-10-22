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

describe('edited-plan prepare and commit', () => {
  let runDir
  let credentialsFile

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'edited-plan-'))
    credentialsFile = join(runDir, '.credentials.env')
    writeFileSync(credentialsFile, 'QA_LANE_1_USER=ai-admin-1\nQA_LANE_1_PASS=swordfish\n')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-base' }))
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{obsolete invalid manifest')
    writeShard(runDir)
  })

  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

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

  it('refuses malformed output and a passing partial authored-check list', async () => {
    const prepared = await prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile })
    mkdirSync(join(prepared.request.dispatch.args.output_file, '..'), { recursive: true })
    writeFileSync(prepared.request.dispatch.args.output_file, JSON.stringify({
      scenario_id: 'scenario-01--Library-Report--authoring', execution_mode: 'edited_plan', status: 'pass', verification: [],
    }))
    await expect(commitEditedPlan({ runDir, shard: 'library-01.md' }))
      .rejects.toThrow(/authored checks|execution_mode/i)
  })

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

  it('refuses to strand an uncommitted active request with another scenario or session', async () => {
    writeShard(runDir, `${unit()}\n### scenario-02--Library-Report--authoring — second\n**Setup:**\n1. [ ] Open.\n**Checks:**\n- [ ] Visible.\n**Notes:** none.\n`)
    const first = await prepareEditedPlan({
      runDir, shard: 'library-01.md', scenario: 'scenario-01--Library-Report--authoring',
      session: 'qa-one', credentialsFile,
    })
    await expect(prepareEditedPlan({
      runDir, shard: 'library-01.md', scenario: 'scenario-02--Library-Report--authoring',
      session: 'qa-one', credentialsFile,
    })).rejects.toThrow(/ACTIVE_REQUEST_CONFLICT/)
    await expect(prepareEditedPlan({
      runDir, shard: 'library-01.md', scenario: 'scenario-01--Library-Report--authoring',
      session: 'qa-two', credentialsFile,
    })).rejects.toThrow(/ACTIVE_REQUEST_CONFLICT/)
    expect(readFileSync(first.manifestPath, 'utf8')).toContain('qa-one')
  })

  it('refuses screenshot-only success when the cited PNG is missing', async () => {
    const prepared = await prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile })
    mkdirSync(join(prepared.request.dispatch.args.output_file, '..'), { recursive: true })
    writeFileSync(prepared.request.dispatch.args.output_file, JSON.stringify({
      scenario_id: 'scenario-01--Library-Report--authoring', execution_mode: 'edited_plan', status: 'pass',
      verification: [{
        step: 'The saved group remains after reopen.', expected: 'The saved group remains after reopen.',
        observed: 'The screenshot shows the saved group.', status: 'pass', evidence: [],
        screenshots: ['scenarios/scenario-01--Library-Report--authoring/edited-plan/shards/library-01/attempts/1/screenshots/001-missing.png'],
      }],
    }))
    await expect(commitEditedPlan({ runDir, shard: 'library-01.md' }))
      .rejects.toThrow(/SCREENSHOT_MISSING/)
  })

  it('does not publish an active ledger entry when required session validation fails', async () => {
    writeFileSync(join(runDir, 'run.json'), '{}')
    await expect(prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile }))
      .rejects.toThrow(/SESSION_REQUIRED/)
    const ledgerFile = join(runDir, 'edited-plan', 'ledger.json')
    if (existsSync(ledgerFile)) {
      const ledger = JSON.parse(readFileSync(ledgerFile, 'utf8'))
      expect(ledger.shards?.['library-01.md']?.active_request ?? null).toBeNull()
    }
    const retried = await prepareEditedPlan({
      runDir, shard: 'library-01.md', session: 'qa-corrected', credentialsFile,
    })
    expect(retried.request.dispatch.env.QA_BROWSER_PW_SESSION).toBe('qa-corrected')
  })

  it('refuses another shard while any edited-plan request is active in the run', async () => {
    const shardDir = join(runDir, 'test_progress', 'shards')
    writeFileSync(join(shardDir, 'library-02.md'), `### scenario-other — other\n**Setup:**\n1. [ ] Open.\n**Checks:**\n- [ ] Visible.\n**Notes:** none.\n`)
    await prepareEditedPlan({
      runDir, shard: 'library-01.md', session: 'qa-shared', credentialsFile,
    })
    await expect(prepareEditedPlan({
      runDir, shard: 'library-02.md', session: 'qa-shared', credentialsFile,
    })).rejects.toThrow(/RUN_ACTIVE_REQUEST_CONFLICT/)
    const ledger = JSON.parse(readFileSync(join(runDir, 'edited-plan', 'ledger.json'), 'utf8'))
    expect(ledger.shards['library-02.md']).toBeUndefined()
  })

})
