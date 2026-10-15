import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { failedCloseout, request } from '../../../../../../lib/q4-workflow/tests/recovery/fixtures/fc.mjs'

const cli = fileURLToPath(new URL('../../../recovery.mjs', import.meta.url))
const run = argv => spawnSync(process.execPath, [cli, ...argv], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

test('fresh process imports an actual failed-save export and returns exact readback identity', async () => {
  const fixture = await failedCloseout()
  try {
    const file = join(fixture.root, 'import.json')
    writeFileSync(file, JSON.stringify(request(fixture.bundle)))
    const child = run(['import', '--input', file, '--fixture-root', fixture.root])
    expect(child.status).toBe(0)
    expect(JSON.parse(child.stdout)).toMatchObject({ exitCode: 0, status: 'imported', id: fixture.bundle.id,
      revisionId: fixture.bundle.revision.revisionId, save: { status: 'saved', verified: true } })
    expect((await fixture.store.read(fixture.bundle.id)).snapshot).toEqual(fixture.bundle.snapshot)
  } finally { fixture.cleanup() }
}, NODE_TIMEOUT_MS + 5000)

test('fresh-process export and reconcile preserve pending status and original source revision before import', async () => {
  const fixture = await failedCloseout()
  try {
    const bundle = fixture.bundle
    const file = join(fixture.root, 'export.json')
    writeFileSync(file, JSON.stringify({ apiVersion: 'q4-workflow/v1', permitted: true, append: { id: bundle.id, kind: bundle.kind,
      expectedRevision: bundle.expectedRevision, sourceKey: bundle.sourceKey, actor: bundle.actor,
      recordedAt: bundle.recordedAt, payload: bundle.snapshot } }))
    const exported = run(['export', '--input', file])
    expect(exported.status).toBe(0)
    const result = JSON.parse(exported.stdout)
    expect(result).toMatchObject({ status: 'pending-import', capture: { savedContribution: 0, pendingImport: true } })
    expect(result.export).toEqual(bundle)
    writeFileSync(file, JSON.stringify(request(result.export)))
    const reconciled = run(['reconcile', '--input', file, '--fixture-root', fixture.root])
    expect(reconciled.status).toBe(0)
    expect(JSON.parse(reconciled.stdout)).toMatchObject({ status: 'ready-to-import', save: { verified: false } })
  } finally { fixture.cleanup() }
}, NODE_TIMEOUT_MS * 2 + 5000)

test('fresh-process exact replay and changed-source conflict retain one imported revision', async () => {
  const fixture = await failedCloseout()
  try {
    const file = join(fixture.root, 'import.json')
    writeFileSync(file, JSON.stringify(request(fixture.bundle)))
    const imported = run(['import', '--input', file, '--fixture-root', fixture.root])
    expect(imported.status).toBe(0)
    const before = await fixture.store.read(fixture.bundle.id)
    const repeated = run(['import', '--input', file, '--fixture-root', fixture.root])
    expect(repeated.status).toBe(0)
    expect(JSON.parse(repeated.stdout)).toMatchObject({ status: 'replay', capture: { savedContribution: 0 } })
    writeFileSync(file, JSON.stringify(request({ ...fixture.bundle, snapshot: { ...fixture.bundle.snapshot, scope: 'Changed source bytes' } })))
    const changed = run(['import', '--input', file, '--fixture-root', fixture.root])
    expect(changed.status).toBe(1)
    expect(JSON.parse(changed.stdout)).toMatchObject({ error: 'SOURCE_CONFLICT', save: { verified: false } })
    expect((await fixture.store.read(fixture.bundle.id)).history).toEqual(before.history)
  } finally { fixture.cleanup() }
}, NODE_TIMEOUT_MS * 3 + 5000)
