import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { runtimeBindingPath } from '../../lib/dispatch-control/runtimeTerminationContract.mjs'
import {
  readRuntimeBinding, recordRuntimeBinding,
} from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'
import { bindingInput, identity, temporaryRunDir } from './runtimeTerminationFixtures.mjs'

describe('runtime binding ledger', () => {
  it('records and reads canonical create-only spawn provenance for one runDir spelling', async () => {
    const runDir = temporaryRunDir()
    const path = runtimeBindingPath({
      runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2,
    })
    await expect(recordRuntimeBinding(Object.freeze(bindingInput(runDir)))).resolves.toBe(path)
    const expected = {
      schema_version: 1, ...identity(), runtime: 'codex', task_handle: 'task-7f58f39b',
      manifest_path: 'spawn_manifest_exec_scenario-17.json', request_index: 0,
      spawned_at: '2026-08-26T01:02:03.000Z', bound_at: '2026-08-26T01:02:04.000Z',
    }
    expect(readFileSync(path, 'utf8')).toBe(canonicalLeanJson(expected))
    const persisted = await readRuntimeBinding({ runDir, identity: identity() })
    expect(persisted).toEqual(expected)
    expect(Object.isFrozen(persisted)).toBe(true)
  })

  it('never overwrites an existing binding', async () => {
    const runDir = temporaryRunDir()
    const input = bindingInput(runDir)
    await recordRuntimeBinding(input)
    await expect(recordRuntimeBinding(input)).rejects.toMatchObject({ code: 'EEXIST' })
  })

  it.each([undefined, null, '', '   ', '\n'])('fails closed for missing task handle %j', async (taskHandle) => {
    await expect(recordRuntimeBinding(bindingInput(temporaryRunDir(), { taskHandle })))
      .rejects.toMatchObject({ code: 'RUNTIME_BINDING_REQUIRED' })
  })

  it.each([
    [{ runtime: 'shell' }, 'RUNTIME_BINDING_INVALID'],
    [{ requestIndex: -1 }, 'RUNTIME_BINDING_INVALID'],
    [{ manifestPath: '/tmp/outside.json' }, 'RUNTIME_BINDING_INVALID'],
    [{ spawnedAt: 'not-a-date' }, 'RUNTIME_TIMESTAMP_INVALID'],
    [{ boundAt: '2026-08-26T01:02:02.000Z' }, 'RUNTIME_TIMESTAMP_INVALID'],
  ])('rejects malformed binding input %#', async (change, code) => {
    await expect(recordRuntimeBinding(bindingInput(temporaryRunDir(), change)))
      .rejects.toMatchObject({ code })
  })

  it.each([
    ['spawnedAt', '2026-08-26 01:02:03'], ['spawnedAt', '2026-08-26T01:02:03Z'],
    ['spawnedAt', '2026-08-26T09:02:03.000+08:00'],
    ['spawnedAt', '2026-08-26T01:02:03.00Z'],
    ['spawnedAt', '2026-08-26T01:02:03.0000Z'],
    ['boundAt', '2026-08-26T01:02:04Z'],
  ])('rejects noncanonical %s timestamp %s', async (field, value) => {
    await expect(recordRuntimeBinding(bindingInput(temporaryRunDir(), { [field]: value })))
      .rejects.toMatchObject({ code: 'RUNTIME_TIMESTAMP_INVALID' })
  })

  it('keeps binding bytes stable across process timezones', () => {
    const modulePath = new URL('../../lib/dispatch-control/runtimeTerminationContract.mjs', import.meta.url).href
    const script = `import { buildRuntimeBinding } from ${JSON.stringify(modulePath)};
      const identity={kind:'scenario',unit_id:'scenario-17',generation:2,dispatch_id:'dispatch-07b41530a378ad10ec608d3b',dispatch_digest:'fcc8c772604beaba655012ad04d4efd3caeb48a8a789ac0af47a8f6787816400',request_digest:'${'a'.repeat(64)}'};
      process.stdout.write(JSON.stringify(buildRuntimeBinding({runDir:'/tmp/qbt-run',identity,runtime:'codex',taskHandle:'task-1',manifestPath:'/tmp/qbt-run/manifest.json',requestIndex:0,spawnedAt:'2026-08-26T01:02:03.000Z',boundAt:'2026-08-26T01:02:04.000Z'})))`
    const run = (TZ) => execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
      encoding: 'utf8', env: { ...process.env, TZ },
    })
    expect(run('UTC')).toBe(run('Asia/Shanghai'))
  })

  it('rejects noncanonical persisted binding bytes', async () => {
    const runDir = temporaryRunDir()
    await recordRuntimeBinding(bindingInput(runDir))
    const path = runtimeBindingPath({ runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2 })
    writeFileSync(path, JSON.stringify(JSON.parse(readFileSync(path, 'utf8')), null, 2))
    await expect(readRuntimeBinding({ runDir, identity: identity() }))
      .rejects.toMatchObject({ code: 'RUNTIME_BINDING_INVALID' })
  })
})
