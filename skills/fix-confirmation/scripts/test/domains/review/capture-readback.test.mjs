import { expect, test } from 'vitest'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { captureFixture } from '../../../../../../lib/q4-workflow/tests/evidence/fixtures/captures.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runFixConfirmation } from '../../../lib/domains/confirmation/workflow.mjs'
import { runReviewCli } from '../../../lib/domains/review/cli.mjs'
import { input, instant, reviewRequest } from '../../../../../../lib/q4-workflow/tests/review/fixtures.mjs'

const entry = fileURLToPath(new URL('../../../review.mjs', import.meta.url))
async function seed(f, limited = false) {
  const state = join(f.root, 'state'), store = createEvidenceStore({ fixtureRoot: join(state, 'records') })
  const supplied = limited ? { ...input(), target: null } : input()
  const saved = await runFixConfirmation(supplied, { store, clock: () => instant,
    executor: async () => ({ status: 'pass', observed: 'Prompt succeeds', target: supplied.target,
      evidence: [{ ...f.reference, ...(limited ? { integrity: false } : {}) }] }) })
  expect(saved.exitCode).toBe(0)
  return { state, store, record: await store.read(saved.workId) }
}
function invoke(f, state, argv, subprocess) {
  const flags = [...argv, '--fixture-root', state, '--evidence-root', f.captures]
  if (!subprocess) return runReviewCli(flags)
  const child = spawnSync(process.execPath, [entry, ...flags], { cwd: f.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(child.error).toBeUndefined()
  const result = JSON.parse(child.stdout)
  expect(child.status, child.stderr).toBe(result.exitCode)
  return result
}
const invokeApi = (f, state, argv) => runReviewCli([...argv, '--fixture-root', state, '--evidence-root', f.captures])

test.each([false, true])('public documented review/read PNG damage, historical retention and restoration (process=%s)',
  { timeout: 12 * NODE_TIMEOUT_MS + 5000 }, async subprocess => {
    const f = captureFixture()
    try {
      const { state, store, record } = await seed(f), request = join(f.root, 'review.json')
      writeFileSync(request, JSON.stringify(reviewRequest(record)))
      const accepted = await invoke(f, state, ['review', '--input', request], subprocess)
      expect(accepted).toMatchObject({ exitCode: 0, review: { state: 'accepted' }, verifiedConfirmation: true })
      const historicalBytes = readFileSync(join(state, 'records', record.id + '.json'))
      for (const damage of ['delete', 'tamper', 'manifest']) {
        const image = join(f.captures, 'check.png'), manifest = join(f.captures, f.reference.path)
        if (damage === 'delete') rmSync(image)
        else if (damage === 'tamper') writeFileSync(image, 'tampered screenshot')
        else writeFileSync(manifest, 'tampered manifest')
        expect(await invoke(f, state, ['read', '--id', record.id], subprocess))
          .toMatchObject({ exitCode: 0, review: { state: 'stale' }, integrity: { valid: false }, verifiedConfirmation: false })
        expect(await invoke(f, state, ['read', '--id', record.id, '--revision', accepted.headRevisionId], subprocess))
          .toMatchObject({ historical: true, review: { state: 'accepted' }, digest: record.digest, verifiedConfirmation: false })
        writeFileSync(request, JSON.stringify({ ...reviewRequest(record), expectedRevision: accepted.headRevisionId, sourceKey: 'damaged:' + damage }))
        expect(await invoke(f, state, ['review', '--input', request], subprocess)).toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
        expect(readFileSync(join(state, 'records', record.id + '.json'))).toEqual(historicalBytes)
        writeFileSync(image, f.bytes); writeFileSync(manifest, f.reference.content)
      }
      expect(await invoke(f, state, ['read', '--id', record.id], subprocess))
        .toMatchObject({ review: { state: 'accepted' }, integrity: { valid: true }, verifiedConfirmation: true })
      expect((await store.read(record.id, { revision: record.revisionId })).snapshot).toEqual(record.snapshot)
    } finally { rmSync(f.root, { recursive: true, force: true }) }
  })

test('initial negative artifact acknowledgement never upgrades the outcome and later damage denies acceptance', async () => {
  const f = captureFixture()
  try {
    const { state, record } = await seed(f, true), request = join(f.root, 'review.json')
    writeFileSync(request, JSON.stringify(reviewRequest(record)))
    expect(await runReviewCli(['review', '--input', request, '--fixture-root', state]))
      .toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
    const accepted = await invokeApi(f, state, ['review', '--input', request])
    expect(accepted).toMatchObject({ review: { state: 'accepted' }, verdict: 'inconclusive', verifiedConfirmation: false })
    rmSync(join(f.captures, 'check.png'))
    expect(await invokeApi(f, state, ['read', '--id', record.id])).toMatchObject({ review: { state: 'stale' }, verifiedConfirmation: false })
    writeFileSync(request, JSON.stringify({ ...reviewRequest(record), expectedRevision: accepted.headRevisionId, sourceKey: 'damaged:limited' }))
    expect(await invokeApi(f, state, ['review', '--input', request])).toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})
