import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readCommittedExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { collectLiveProgressInputs } from '../../lib/execution-control/liveProgressRepository.mjs'
import { adoptCli, book, cli, digestOf, policyFixture, pointerPath, readJson,
  writeJson, writePrepared } from './fixtures/policyAuthorityFixture.mjs'

const malformed = [
  ['unsupported status', (p) => ({ ...p, status: 'unsupported' })],
  ['wrong schema', (p) => ({ ...p, schema_version: 'foreign/v1' })],
  ['wrong source', (p) => ({ ...p, publication_source: 'foreign' })],
  ['missing source', (p) => ({ ...p, publication_source: undefined })],
  ['missing status', (p) => ({ ...p, status: undefined })],
  ['wrong digest', (p) => ({ ...p, policy_digest: 'bad' })],
  ['missing path', (p) => ({ ...p, bindings_path: undefined })],
  ['wrong path type', (p) => ({ ...p, policy_path: [] })],
  ['array', () => []], ['false', () => false], ['zero', () => 0],
]

describe('present execution policy authority', () => {
  it('rejects a JSON null pointer through booking, readers and operator mutations', async () => {
    const files = await policyFixture()
    const path = pointerPath(files.runDir)
    await writeJson(path, null)
    const dispatched = book(files)
    expect(dispatched.status, dispatched.stderr).toBe(1)
    expect(dispatched.stderr).toContain('POLICY_COMMIT_INVALID')
    await expect(readCommittedExecutionPolicy(files.runDir)).rejects.toMatchObject({ code: 'POLICY_COMMIT_INVALID' })
    expect(collectLiveProgressInputs(files.runDir).policyMode).toBe('unavailable')
    expect(adoptCli(files).stderr).toContain('POLICY_COMMIT_INVALID')
    expect(cli(files.runDir, 'disable-execution-policy').stderr).toContain('POLICY_COMMIT_INVALID')
    expect(await readFile(path, 'utf8')).toBe('null\n')
    await expect(readFile(join(files.runDir, 'events.jsonl'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })
  it.each(malformed)('rejects %s without booking or repairing it implicitly', async (_label, corrupt) => {
    const files = await policyFixture()
    const path = pointerPath(files.runDir)
    await writeJson(path, corrupt(await readJson(path)))
    const before = await readFile(path, 'utf8')
    expect(book(files).stderr).toContain('POLICY_COMMIT_INVALID')
    await expect(readCommittedExecutionPolicy(files.runDir)).rejects.toMatchObject({ code: 'POLICY_COMMIT_INVALID' })
    expect(collectLiveProgressInputs(files.runDir).policyMode).toBe('unavailable')
    expect(adoptCli(files).stderr).toContain('POLICY_COMMIT_INVALID')
    expect(cli(files.runDir, 'disable-execution-policy').stderr).toContain('POLICY_COMMIT_INVALID')
    expect(await readFile(path, 'utf8')).toBe(before)
  })
  it.each(['committed', 'disabled', 'disabling'])('checks prepared body authority even in %s state', async (status) => {
    for (const kind of ['drift', 'schema', 'mode', 'digest-type', 'bindings']) {
      const files = await policyFixture()
      const path = pointerPath(files.runDir), pointer = await readJson(path)
      const policy = kind === 'schema' ? { ...files.policy, schema_version: 'foreign/v1' }
        : kind === 'mode' ? { ...files.policy, mode: 'unsupported' }
          : kind === 'digest-type' ? { ...files.policy, plan_digest: [] } : { ...files.policy, mode: 'off' }
      const bindings = kind === 'digest-type' ? { ...files.bindings, plan_digest: [] }
        : kind === 'bindings' ? { ...files.bindings, bindings: {} } : files.bindings
      await writePrepared(pointer.policy_path, policy)
      await writePrepared(pointer.bindings_path, bindings)
      await writeJson(path, { ...pointer, status,
        ...(kind === 'drift' ? {} : { policy_digest: digestOf(policy), bindings_digest: digestOf(bindings) }) })
      const before = await readFile(path, 'utf8')
      expect(book(files).stderr).toContain('POLICY_COMMIT_INVALID')
      expect(adoptCli(files).stderr).toContain('POLICY_COMMIT_INVALID')
      expect(cli(files.runDir, 'disable-execution-policy').stderr).toContain('POLICY_COMMIT_INVALID')
      expect(collectLiveProgressInputs(files.runDir).policyMode).toBe('unavailable')
      expect(await readFile(path, 'utf8')).toBe(before)
    }
  })
  it('retains absent legacy admission and valid restart/idempotency', async () => {
    const absent = await policyFixture({ adopt: false })
    expect(await readCommittedExecutionPolicy(absent.runDir)).toBeNull()
    expect(collectLiveProgressInputs(absent.runDir).policyMode).toBe('legacy')
    expect(cli(absent.runDir, 'disable-execution-policy').status).toBe(0)
    expect(book(absent).status).toBe(0)
    const valid = await policyFixture({ readiness: false })
    expect(JSON.parse(adoptCli(valid).stdout).status).toBe('already_committed')
    expect(collectLiveProgressInputs(valid.runDir).policyMode).toBe('enforce')
    expect(book(valid).status).toBe(0)
    const absentAgain = await policyFixture()
    await rm(pointerPath(absentAgain.runDir))
    expect(await readCommittedExecutionPolicy(absentAgain.runDir)).toBeNull()
  })
})
