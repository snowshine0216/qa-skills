import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { daily } from '../../lib/daily/run.mjs'
import { emptyStore } from './fixtures/binding.mjs'
import { space, render } from './fixtures/space.mjs'
import { input, families, runDir, freezeCollection, advance, answerCurrent, storeBytes, noReaders, interrupt } from './fixtures/candidate-intent.mjs'
const entry = fileURLToPath(new URL('../../run.mjs', import.meta.url))
const cases = families.flatMap(family => ['after-candidate', 'after-index'].map(phase => [family.name, phase, family]))
function retry(s) {
  const child = spawnSync(process.execPath, [entry, 'daily', '--input', s.file(input), '--fixture-root', join(s.root, 'store'),
    '--source-package', s.file({ schema: 'MUST_NOT_RECOLLECT' })], { cwd: s.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, QA_SKILLS_TELEMETRY: 'off', QA_PLANS_ROOT: join(s.root, 'absent-plans') } })
  expect(child.error).toBeUndefined()
  return child
}
async function crash(s, store, family, phase) {
  freezeCollection(s)
  await expect(daily(input, { store: interrupt(store, family, phase), fixtureRoot: join(s.root, 'store'), readers: noReaders, render }))
    .rejects.toThrow('CRASH')
}
test.each(cases)('CLI refuses %s foreign confirmed facts after %s without recollection', async (name, phase, family) => {
  const s = space()
  try {
    const store = emptyStore(s)
    await crash(s, store, family, phase)
    await advance(store, name)
    expect(await answerCurrent(store, name)).toMatchObject({ refused: [], saved: [expect.anything()] })
    const before = storeBytes(s)
    const child = retry(s)
    expect(child.status, child.stderr || child.stdout).toBe(3)
    expect(JSON.parse(child.stdout)).toMatchObject({ exitCode: 3, error: 'DAILY_CANDIDATE_CONFLICT',
      save: { status: 'unknown', action: expect.stringContaining('newer facts and answers') } })
    expect(JSON.parse(readFileSync(join(runDir(s), 'ledger/status.json')))).toMatchObject({
      complete: false, status: 'failed', code: 'DAILY_CANDIDATE_CONFLICT',
    })
    expect(storeBytes(s)).toEqual(before)
  } finally { s.cleanup() }
})
test.each(cases)('CLI recovers %s cleanly after %s without recollection', async (_, phase, family) => {
  const s = space()
  try {
    const store = emptyStore(s)
    await crash(s, store, family, phase)
    const child = retry(s)
    expect(child.status, child.stderr || child.stdout).toBe(0)
    for (const candidate of families) {
      expect((await store.read(candidate.id)).history).toHaveLength(1)
      expect((await store.read(candidate.index)).snapshot.entries).toContain(candidate.id)
    }
    const before = storeBytes(s)
    expect(retry(s).status).toBe(0)
    expect(storeBytes(s)).toEqual(before)
  } finally { s.cleanup() }
}, 45000)
