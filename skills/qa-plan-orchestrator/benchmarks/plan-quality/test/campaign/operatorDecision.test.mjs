import { createHash } from 'node:crypto'
import * as realFs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createOperatorDecisionReader } from '../../lib/campaign/operatorDecision.mjs'

const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const roots = []

const fixture = async () => {
  const root = await realFs.realpath(await realFs.mkdtemp(join(tmpdir(), 'operator-decision-'))); roots.push(root)
  const qpoRunId = join(root, 'qpo'); const haltedEventId = 'qpo_halted-1'
  const artifactPath = join(qpoRunId, 'operator-decisions', 'decision.md')
  const receiptPath = join(qpoRunId, 'operator-decisions', `${haltedEventId}.json`)
  await realFs.mkdir(join(qpoRunId, 'operator-decisions'), { recursive: true }); await realFs.writeFile(artifactPath, 'I confirm no child dispatch occurred.\n')
  const receipt = { schema_version: 1, issuer: 'plan-quality-parent-operator-boundary', status: 'authorized', identity, qpo_run_id: qpoRunId, halted_event_id: haltedEventId, no_replace: true, operator_id: 'operator-1', authority_source: 'incident-123', decided_at: '2026-08-09T00:00:00.000Z', decision_artifact: { path: artifactPath, digest: sha(await realFs.readFile(artifactPath)) } }
  await realFs.writeFile(receiptPath, `${JSON.stringify(receipt)}\n`)
  const reader = createOperatorDecisionReader({ fs: realFs, hashBytes: sha, validateOperatorDecisionReceipt: async () => ({ ok: true }) })
  return { root, qpoRunId, haltedEventId, artifactPath, receiptPath, receipt, reader }
}

afterEach(() => Promise.all(roots.splice(0).map(root => realFs.rm(root, { recursive: true, force: true }))))

describe('operator decision receipt boundary', () => {
  it('adopts a canonical current-byte authorization', async () => {
    const value = await fixture()
    await expect(value.reader.readResumeAuthorization({ identity, qpoRunId: value.qpoRunId, haltedEventId: value.haltedEventId, receiptPath: value.receiptPath })).resolves.toMatchObject({ receipt_path: value.receiptPath, artifact: { path: value.artifactPath } })
  })

  it.each([
    ['receipt alias', async value => { const alias = `${value.receiptPath}.alias`; await realFs.symlink(value.receiptPath, alias); return alias }],
    ['receipt escape', async value => join(value.root, 'operator-decisions', `${value.haltedEventId}.json`)],
    ['removed artifact', async value => { await realFs.rm(value.artifactPath); return value.receiptPath }],
    ['changed artifact', async value => { await realFs.writeFile(value.artifactPath, 'changed'); return value.receiptPath }],
    ['wrong issuer', async value => { await realFs.writeFile(value.receiptPath, JSON.stringify({ ...value.receipt, issuer: 'wrong' })); return value.receiptPath }],
    ['malformed decision time', async value => { await realFs.writeFile(value.receiptPath, JSON.stringify({ ...value.receipt, decided_at: 'nope' })); return value.receiptPath }],
    ['missing operator', async value => { const { operator_id, ...receipt } = value.receipt; await realFs.writeFile(value.receiptPath, JSON.stringify(receipt)); return value.receiptPath }],
    ['missing authority', async value => { const { authority_source, ...receipt } = value.receipt; await realFs.writeFile(value.receiptPath, JSON.stringify(receipt)); return value.receiptPath }],
  ])('rejects %s before the QPO boundary can be called', async (_name, mutate) => {
    const value = await fixture(); const receiptPath = await mutate(value); const runQpo = vi.fn()
    await expect(value.reader.readResumeAuthorization({ identity, qpoRunId: value.qpoRunId, haltedEventId: value.haltedEventId, receiptPath })).rejects.toThrow(/operator|canonical/i)
    expect(runQpo).not.toHaveBeenCalled()
  })
})
