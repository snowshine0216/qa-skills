import { mkdirSync, realpathSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeRun } from '../../../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'
export { writeRun }
export function nativeFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-feature-')))
  const plansRoot = join(root, 'native-input')
  mkdirSync(plansRoot)
  return { root, plansRoot, appDbPath: join(root, 'metrics.sqlite'), dbPath: join(root, 'review.sqlite'),
    feature: { root: plansRoot }, dispose: () => rmSync(root, { recursive: true, force: true }) }
}
export const request = (mutationId = 'first') => ({ mutationId, syncStart: '2026-10-27', syncEnd: '2026-10-27', sourceIds: ['local-feature-execution'] })
export async function settle(executor) {
  for (let index = 0; index < 100; index += 1) {
    const attempts = executor.list()
    if (attempts.every(attempt => !['queued', 'running'].includes(attempt.state))) return attempts[0]
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('FEATURE_SYNC_DID_NOT_SETTLE')
}
