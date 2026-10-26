import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { instant } from '../daily/window.mjs'
import { historyRequest } from './request.mjs'
import { historyRoot, immutable, locked } from './storage.mjs'
import { preflightHistory } from './preflight.mjs'
import { publishCapture, retainedCapture } from './manifest.mjs'
import { captureSource, sourceReferences } from './attempts.mjs'
import { sourceFinished } from './source-status.mjs'
const actualClock = clock => () => {
  const value = (clock ?? (() => new Date().toISOString()))()
  if (!instant(value)) throw new Error('INVALID_REQUEST')
  return new Date(value).toISOString()
}
export async function captureHistory(input, dependencies = {}) {
  const binding = { ...historyRequest(input), sourcePackageDigest: dependencies.sourcePackageDigest ?? null }
  const root = join(historyRoot(dependencies), 'runs', input.captureId)
  return locked(root, async () => {
    const requestPath = join(root, 'context/request.json')
    const reportPath = join(root, 'ledger/capture.json')
    const prior = existsSync(reportPath) ? retainedCapture(root) : null
    if (existsSync(join(root, 'source')) && !existsSync(requestPath)) throw new Error('INTEGRITY_FAILURE')
    immutable(requestPath, binding)
    preflightHistory(root, binding, prior?.receipts ?? [])
    if (prior?.sources.every(sourceFinished)) return prior
    let sources = []
    for (const definition of binding.definitions) sources = [...sources, await captureSource(root, definition,
      { ...dependencies, window: binding.window, clock: actualClock(dependencies.clock) })]
    const conflict = sources.some(source => source.gaps.some(gap => gap.code === 'source-conflict'))
    const result = { apiVersion: 'qa-progress/v1', schema: 'qa-progress-history-capture/v1',
      exitCode: conflict ? 3 : 0, ...(conflict ? { error: 'SOURCE_CONFLICT' } : {}),
      captureId: input.captureId, window: binding.window, sources, capturePath: root, requestDigest: digestValue(binding),
      receipts: sourceReferences(root, binding.definitions) }
    publishCapture(root, result, dependencies.fault)
    return result
  })
}
