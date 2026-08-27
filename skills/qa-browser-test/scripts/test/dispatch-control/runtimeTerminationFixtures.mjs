import { afterEach } from 'vitest'
import {
  mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import {
  ensureTerminationRequest, readRuntimeBinding, recordRuntimeBinding,
} from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'

export const REQUEST_A = 'a'.repeat(64)
export const REQUEST_B = 'b'.repeat(64)
const roots = []

export function temporaryRunDir() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'runtime-termination-'))
  roots.push(root)
  return join(root, 'run')
}

export function temporaryEscapeDir() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'runtime-escape-'))
  roots.push(root)
  return root
}

export function identity(change = {}) {
  return dispatchIdentity({
    kind: 'scenario', unitId: 'scenario-17', generation: 2, requestDigest: REQUEST_A, ...change,
  })
}

export function bindingInput(runDir, change = {}) {
  return {
    runDir, identity: identity(), runtime: 'codex', taskHandle: 'task-7f58f39b',
    manifestPath: join(runDir, 'spawn_manifest_exec_scenario-17.json'), requestIndex: 0,
    spawnedAt: '2026-08-26T01:02:03.000Z', boundAt: '2026-08-26T01:02:04.000Z',
    ...change,
  }
}

export async function requestedTermination(runDir) {
  await recordRuntimeBinding(bindingInput(runDir))
  const binding = await readRuntimeBinding({ runDir, identity: identity() })
  const result = await ensureTerminationRequest({
    runDir, identity: identity(), binding, requestedAt: '2026-08-26T01:47:04.000Z',
  })
  return { binding, request: result.request }
}

export function canonicalRewrite(path, change) {
  const value = JSON.parse(readFileSync(path, 'utf8'))
  writeFileSync(path, canonicalLeanJson({ ...value, ...change }))
}

export function ensureParent(path) {
  mkdirSync(path, { recursive: true })
  return path
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
