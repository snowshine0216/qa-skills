import { appendFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { assertExplorationAdmission, readExplorationAdmissionControl,
  setExplorationAdmission } from '../../lib/exploration/admissionControl.mjs'
import { adoptCli, cli, controlPath, digestOf, policyFixture, pointerPath, readJson,
  writeJson } from '../execution-control/fixtures/policyAuthorityFixture.mjs'

const replacement = (files) => ({ ...files.policy, budgets: { ...files.policy.budgets, observation: 11 } })
const publish = (files, policy, options = {}) => commitExecutionPolicy({ runDir: files.runDir,
  policy, bindings: files.bindings, publicationSource: 'operator', ...options })

describe('digest-bound policy admission publication', () => {
  it('keeps admission coherent across an explicit opt-out followed by a new opt-in', async () => {
    const files = await policyFixture({ exploration: 1 })
    const optedOut = { ...files.policy, budgets: { ...files.policy.budgets, exploration: 0 } }
    await publish(files, optedOut)
    expect(await readExplorationAdmissionControl(files.runDir, digestOf(optedOut)))
      .toMatchObject({ state: 'disabled', epoch: 2 })
    await expect(setExplorationAdmission(files.runDir, 'enabled')).rejects.toMatchObject({ code: 'EXPLORATION_POLICY_DISABLED' })
    const policy = replacement(files)
    await publish(files, policy)
    expect(await readExplorationAdmissionControl(files.runDir, digestOf(policy)))
      .toMatchObject({ state: 'enabled', epoch: 3 })
  })
  it('publishes a quiescent opt-in replacement through the real CLI and preserves retry states', async () => {
    const files = await policyFixture({ exploration: 1 })
    const policy = replacement(files), digest = digestOf(policy)
    await writeJson(join(files.runDir, 'policy.json'), policy)
    const result = adoptCli(files)
    expect(result.status, result.stderr).toBe(0)
    expect(await readExplorationAdmissionControl(files.runDir, digest)).toMatchObject({ state: 'enabled', epoch: 2 })
    expect(cli(files.runDir, 'set-exploration-admission', '--state', 'enabled').status).toBe(0)
    for (const state of ['draining', 'disabled']) {
      await setExplorationAdmission(files.runDir, state)
      const before = await readFile(controlPath(files.runDir), 'utf8')
      expect(JSON.parse(adoptCli(files).stdout).status).toBe('already_committed')
      expect(await readFile(controlPath(files.runDir), 'utf8')).toBe(before)
    }
  })
  it('holds an interrupted replacement until explicit exact quiescent recovery', async () => {
    const files = await policyFixture({ exploration: 1 })
    const policy = replacement(files), digest = digestOf(policy)
    const crash = new Error('crash at policy/control join')
    await expect(publish(files, policy, { _afterPolicyPointer: () => { throw crash } })).rejects.toBe(crash)
    expect((await readJson(pointerPath(files.runDir))).policy_digest).toBe(digest)
    await expect(assertExplorationAdmission(files.runDir, digest)).rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_POLICY_MISMATCH' })
    const before = await readFile(controlPath(files.runDir), 'utf8')
    expect((await publish(files, policy)).status).toBe('already_committed')
    expect(await readFile(controlPath(files.runDir), 'utf8')).toBe(before)
    await appendFile(join(files.runDir, 'events.jsonl'), `${JSON.stringify({ kind: 'scenario_start', id: 'S-1', attempt: 1 })}\n`)
    await expect(setExplorationAdmission(files.runDir, 'enabled')).rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    await appendFile(join(files.runDir, 'events.jsonl'), `${JSON.stringify({ kind: 'scenario_end', id: 'S-1', attempt: 1 })}\n`)
    const recovered = cli(files.runDir, 'set-exploration-admission', '--state', 'enabled')
    expect(recovered.status, recovered.stderr).toBe(0)
    expect(await readExplorationAdmissionControl(files.runDir, digest)).toMatchObject({ state: 'enabled', epoch: 2 })
    await expect(assertExplorationAdmission(files.runDir, digest)).resolves.toMatchObject({ state: 'enabled' })
  })
})
