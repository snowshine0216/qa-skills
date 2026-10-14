import { it, expect } from 'vitest'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { quiescenceState, commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { cli, json, attemptPath, retirementPath } from './recoveryRetirementFixtures.mjs'
import { settledRecovery } from './policyQuiescenceFixtures.mjs'

it('public disable, replacement and enabled admission settle exact never-booked recovery', async () => {
  const f = await settledRecovery()
  try {
    const attempt = await readFile(attemptPath(f.runDir, f.old), 'utf8')
    const receipt = await readFile(retirementPath(f.runDir, f.old), 'utf8')
    expect(await json(retirementPath(f.runDir, f.old))).toMatchObject({ reason: 'never_booked' })
    const disabled = cli('disable-execution-policy', f.runDir)
    expect(disabled.status, disabled.stderr).toBe(0)
    expect(JSON.parse(disabled.stdout)).toEqual({ status: 'disabled' })
    expect(await quiescenceState(f.runDir)).toEqual([])
    await expect(commitExecutionPolicy({ runDir: f.runDir,
      policy: { ...f.policy, budgets: { exploration: 1, observation: 11 } },
      bindings: f.bindings, publicationSource: 'operator' })).resolves.toMatchObject({ status: 'committed' })
    const draining = cli('set-exploration-admission', f.runDir, '--state', 'draining')
    expect(draining.status, draining.stderr).toBe(0)
    const enabled = cli('set-exploration-admission', f.runDir, '--state', 'enabled')
    expect(enabled.status, enabled.stderr).toBe(0)
    expect(JSON.parse(enabled.stdout)).toMatchObject({ state: 'enabled' })
    expect(await readFile(attemptPath(f.runDir, f.old), 'utf8')).toBe(attempt)
    expect(await readFile(retirementPath(f.runDir, f.old), 'utf8')).toBe(receipt)
    expect((await readEvents(f.runDir)).filter(e => e.id === f.old.aux_id || e.object_name === f.old.aux_id)).toEqual([])
    await expect(readFile(join(f.runDir, 'auxiliary', f.old.aux_id, 'attempts', '1',
      'terminal_actor_receipt.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  } finally { await rm(f.runDir, { recursive: true, force: true }) }
})
