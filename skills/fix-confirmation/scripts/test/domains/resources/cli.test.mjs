import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { request, resources } from '../../../../../../lib/q4-workflow/tests/resources/fixtures.mjs'
import { input, setup } from '../confirmation/fixtures.mjs'

const entry = fileURLToPath(new URL('../../../resources.mjs', import.meta.url))
function invoke(action, bundle, root, name) {
  const path = join(root, name + '.json')
  writeFileSync(path, JSON.stringify(bundle))
  const child = spawnSync(process.execPath, [entry, action, '--input', path, '--fixture-root', join(root, 'evidence')],
    { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(child.error).toBeUndefined()
  expect(child.status, child.stderr).toBe(0)
  return JSON.parse(child.stdout)
}

test('fresh public CLI import, exact replay and read preserve one resource expense and verified snapshot', { timeout: 3 * NODE_TIMEOUT_MS + 5000 }, () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4-resource-cli-'))
  try {
    const saved = invoke('import', request(), root, 'entry')
    const replay = invoke('import', request(), root, 'replay')
    const detail = invoke('read', { id: saved.id, permitted: true }, root, 'read')
    expect(replay.save.replay).toBe(true)
    expect(detail.snapshotDigest).toBe(saved.snapshotDigest)
    expect(detail.resources.usage.units).toHaveLength(2)
    expect(detail.resources.effort.personMinutes).toBe(12)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('fresh public FC CLI saves closeout resource bytes in the same invocation and another process reads detail', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4-resource-fc-cli-'))
  try {
    const dependencies = setup(), supplied = { ...input(), resources: resources() }
    const observations = Object.fromEntries(await Promise.all(supplied.checks.map(async check => [check.id, await dependencies.executor(check)])))
    const saved = invoke('fc', { input: supplied, observations }, root, 'fc')
    const detail = invoke('read', { id: saved.workId, permitted: true }, root, 'detail')
    expect(saved.review.state).toBe('pending')
    expect(detail.snapshot.attempts[0].usage.envelope).toEqual(supplied.resources)
    expect(saved.resourceBinding.snapshotDigest).toBe(detail.snapshotDigest)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
