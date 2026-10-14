import { appendFile, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { assertExplorationAdmission, setExplorationAdmission } from '../../lib/exploration/admissionControl.mjs'
import { controlPath, digestOf, policyFixture, pointerPath, readJson,
  writeJson } from '../execution-control/fixtures/policyAuthorityFixture.mjs'

const changedPolicy = (files) => ({ ...files.policy, budgets: { ...files.policy.budgets, observation: 11 } })
const adopt = (files, policy, options = {}) => commitExecutionPolicy({ runDir: files.runDir,
  policy, bindings: files.bindings, publicationSource: 'operator', ...options })
async function interrupted() {
  const files = await policyFixture({ exploration: 1 })
  const policy = changedPolicy(files)
  await expect(adopt(files, policy, { _afterPolicyPointer: () => { throw new Error('interrupted') } }))
    .rejects.toThrow('interrupted')
  return { ...files, policy }
}

describe('exact policy publication recovery', () => {
  it('recovers an interrupted explicit opt-out only as disabled', async () => {
    const files = await policyFixture({ exploration: 1 })
    const policy = { ...files.policy, budgets: { ...files.policy.budgets, exploration: 0 } }
    await expect(adopt(files, policy, { _afterPolicyPointer: () => { throw new Error('interrupted') } }))
      .rejects.toThrow('interrupted')
    await expect(setExplorationAdmission(files.runDir, 'enabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_POLICY_DISABLED' })
    expect(await setExplorationAdmission(files.runDir, 'disabled')).toMatchObject({ state: 'disabled', epoch: 2 })
    await expect(assertExplorationAdmission(files.runDir, digestOf(policy)))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_DISABLED' })
  })
  it('requires quiescence even when enabled is already the current state', async () => {
    const files = await policyFixture({ exploration: 1 })
    await appendFile(join(files.runDir, 'events.jsonl'), `${JSON.stringify({ kind: 'scenario_start', id: 'S-1', attempt: 1 })}\n`)
    const before = await readFile(controlPath(files.runDir), 'utf8')
    await expect(setExplorationAdmission(files.runDir, 'enabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    expect(await readFile(controlPath(files.runDir), 'utf8')).toBe(before)
  })
  it.each(['null', 'schema', 'digest', 'epoch', 'unparseable'])('rejects arbitrary %s control before new policy publication', async (kind) => {
    const files = await policyFixture({ exploration: 1 })
    const control = await readJson(controlPath(files.runDir))
    const invalid = kind === 'null' ? null : { ...control,
      ...(kind === 'schema' ? { schema_version: 'foreign/v1' } : {}),
      ...(kind === 'digest' ? { policy_digest: 'a'.repeat(64) } : {}),
      ...(kind === 'epoch' ? { epoch: 0 } : {}) }
    if (kind === 'unparseable') await writeFile(controlPath(files.runDir), '{')
    else await writeJson(controlPath(files.runDir), invalid)
    const pointerBefore = await readFile(pointerPath(files.runDir), 'utf8')
    const controlBefore = await readFile(controlPath(files.runDir), 'utf8')
    await expect(adopt(files, changedPolicy(files))).rejects.toThrow(/EXPLORATION_ADMISSION_/)
    await expect(setExplorationAdmission(files.runDir, 'enabled')).rejects.toThrow(/EXPLORATION_ADMISSION_/)
    expect(await readFile(pointerPath(files.runDir), 'utf8')).toBe(pointerBefore)
    expect(await readFile(controlPath(files.runDir), 'utf8')).toBe(controlBefore)
  })
  it.each(['prior-epoch', 'prior-digest', 'missing-prior', 'prepared-drift', 'missing-prepared', 'foreign-prepared'])(
    'refuses %s during explicit recovery without rewriting admission', async (kind) => {
      const files = await interrupted(), pointer = await readJson(pointerPath(files.runDir))
      const path = controlPath(files.runDir), prior = await readJson(path)
      if (kind === 'prior-epoch') await writeJson(path, { ...prior, epoch: prior.epoch + 1 })
      if (kind === 'prior-digest') await writeJson(path, { ...prior, policy_digest: 'a'.repeat(64) })
      if (kind === 'missing-prior') await rm(path)
      const publication = pointer.admission_publication
      if (kind === 'prepared-drift') await writeJson(publication.control_path,
        { ...await readJson(publication.control_path), state: 'disabled' })
      if (kind === 'missing-prepared') await rm(publication.control_path)
      if (kind === 'foreign-prepared') await writeJson(pointerPath(files.runDir), { ...pointer,
        admission_publication: { ...publication, control_path: join(files.runDir, 'policy.json') } })
      const before = await readFile(path, 'utf8').catch(() => null)
      await expect(setExplorationAdmission(files.runDir, 'enabled')).rejects.toThrow(/EXPLORATION_ADMISSION_/)
      expect(await readFile(path, 'utf8').catch(() => null)).toBe(before)
      await expect(assertExplorationAdmission(files.runDir, digestOf(files.policy))).rejects.toThrow(/EXPLORATION_ADMISSION_/)
    },
  )
  it.each(['draining', 'disabled'])('retains %s across interrupted replacement retry until explicit enable', async (state) => {
    const files = await policyFixture({ exploration: 1 })
    await setExplorationAdmission(files.runDir, state)
    const before = await readFile(controlPath(files.runDir), 'utf8'), policy = changedPolicy(files)
    await expect(adopt(files, policy, { _afterPolicyPointer: () => { throw new Error('interrupted') } })).rejects.toThrow('interrupted')
    expect((await adopt(files, policy)).status).toBe('already_committed')
    expect(await readFile(controlPath(files.runDir), 'utf8')).toBe(before)
    expect(await setExplorationAdmission(files.runDir, 'enabled')).toMatchObject({ state: 'enabled' })
    await expect(assertExplorationAdmission(files.runDir, digestOf(policy))).resolves.toMatchObject({ state: 'enabled' })
  })
})
