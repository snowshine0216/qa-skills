import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commitEditedPlan, prepareEditedPlan } from '../../lib/edited-plan/runner.mjs'

const TEST_PASSWORD = 'qbt-synthetic-credential-a7f4-0'

const unit = (setup = '2. [ ] Use File > Save As to clone the fixture.') => `
### scenario-01--Library-Report--authoring — Save a derived element
**Status:** pending
**Setup:**
1. [ ] Sign in as ai-admin-1, password ${TEST_PASSWORD}.
${setup}
**Checks:**
- [ ] The saved group remains after reopen.
**Notes:**
Follow the authored flow.
`

function writeShard(runDir, shard, body) {
  const path = join(runDir, 'test_progress', 'shards', shard)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, body)
}

function writePassingResult(outputFile, observed = 'Observed the saved group after reopening.') {
  mkdirSync(join(outputFile, '..'), { recursive: true })
  writeFileSync(outputFile, JSON.stringify({
    scenario_id: 'scenario-01--Library-Report--authoring', execution_mode: 'edited_plan', status: 'pass',
    verification: [{ step: 'The saved group remains after reopen.', expected: 'The saved group remains after reopen.',
      status: 'pass', observed, evidence: [observed], screenshots: [] }],
  }))
}

function registerFreshOutputIdentityCase(getState) {
  it('uses fresh output and screenshot identities for a repeated scenario in another shard', async () => {
    const { runDir, credentialsFile } = getState()
    const first = await prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile })
    writePassingResult(first.request.dispatch.args.output_file)
    await commitEditedPlan({ runDir, shard: 'library-01.md' })

    writeShard(runDir, 'library-02.md', unit('2. [ ] Use File > Save As to clone the fixture.\n3. [ ] Open a separately configured workspace.'))
    const second = await prepareEditedPlan({ runDir, shard: 'library-02.md', credentialsFile })

    expect(second.state).toBe('dispatch')
    expect(second.request.dispatch.args.output_file).not.toBe(first.request.dispatch.args.output_file)
    expect(existsSync(second.request.dispatch.args.output_file)).toBe(false)
    await expect(commitEditedPlan({ runDir, shard: 'library-02.md' })).rejects.toThrow(/ENOENT/)
  })
}

function registerConcurrentAdmissionCase(getState) {
  it('admits only one concurrent prepare for different shards in the same run', async () => {
    const { runDir, credentialsFile } = getState()
    writeShard(runDir, 'library-02.md', `### scenario-other — other\n**Setup:**\n1. [ ] Open.\n**Checks:**\n- [ ] Visible.\n**Notes:** none.\n`)
    const results = await Promise.allSettled([
      prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile }),
      prepareEditedPlan({ runDir, shard: 'library-02.md', credentialsFile }),
    ])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    const ledger = JSON.parse(readFileSync(join(runDir, 'edited-plan', 'ledger.json'), 'utf8'))
    expect(Object.values(ledger.shards).filter((state) => state.active_request)).toHaveLength(1)
  })
}

function registerCredentialRedactionCase(getState) {
  it('redacts short credentials in the manifest, snapshot, and committed result', async () => {
    const { runDir, credentialsFile } = getState()
    writeFileSync(credentialsFile, 'QA_LANE_1_USER=ai-admin-1\nQA_LANE_1_PASS=x\nQA_LANE_2_TOKEN=xy\n')
    writeShard(runDir, 'library-01.md', unit('2. [ ] Use passcode x and token xy only if authentication has expired.'))
    const prepared = await prepareEditedPlan({ runDir, shard: 'library-01.md', credentialsFile })
    const manifest = readFileSync(prepared.manifestPath, 'utf8')
    const snapshot = readFileSync(JSON.parse(manifest).source_snapshot, 'utf8')
    for (const text of [prepared.request.dispatch.args.task, manifest, snapshot]) {
      expect(text).not.toContain('passcode x')
      expect(text).not.toContain('token xy')
    }
    expect(prepared.request.dispatch.args.task).toContain('scenario-01--Library-Report--authoring')

    writePassingResult(prepared.request.dispatch.args.output_file, 'Observed passcode x and token xy are accepted.')
    await commitEditedPlan({ runDir, shard: 'library-01.md' })
    const result = readFileSync(prepared.request.dispatch.args.output_file, 'utf8')
    expect(result).not.toContain('passcode x')
    expect(result).not.toContain('token xy')
  })
}

function registerUnsafeSessionRejectionCase(getState) {
  it('rejects unsafe and over-budget session names before writing an admission', async () => {
    const { runDir, credentialsFile } = getState()
    for (const session of ['qa-base;touch', 'qa-session-name-that-is-too-long']) {
      await expect(prepareEditedPlan({ runDir, shard: 'library-01.md', session, credentialsFile }))
        .rejects.toThrow(/session-safe|budget/i)
    }
    expect(existsSync(join(runDir, 'edited-plan', 'ledger.json'))).toBe(false)
  })
}

describe('edited-plan admission safety', () => {
  let runDir
  let credentialsFile

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'edited-plan-safety-'))
    credentialsFile = join(runDir, '.credentials.env')
    writeFileSync(credentialsFile, 'QA_LANE_1_USER=ai-admin-1\nQA_LANE_1_PASS=swordfish\n')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-base' }))
    writeShard(runDir, 'library-01.md', unit())
  })

  afterEach(() => rmSync(runDir, { recursive: true, force: true }))
  const getState = () => ({ runDir, credentialsFile })
  registerFreshOutputIdentityCase(getState)
  registerConcurrentAdmissionCase(getState)
  registerCredentialRedactionCase(getState)
  registerUnsafeSessionRejectionCase(getState)
})
