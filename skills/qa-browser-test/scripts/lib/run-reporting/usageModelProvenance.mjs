import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'

export const CALLER_MODEL_SOURCE = 'caller_default'

export function modelFromReceipt(receipt, callerModel) {
  const model = typeof receipt?.model === 'string' ? receipt.model.trim() : ''
  const modelSource = typeof receipt?.model_source === 'string' ? receipt.model_source.trim() : ''
  if (model && modelSource) return { model, model_source: modelSource }
  return { model: callerModel, model_source: CALLER_MODEL_SOURCE }
}

function readReceiptFile(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

function containerName(kind) {
  if (kind === 'object') return 'objects'
  if (kind === 'scenario') return 'scenarios'
  return null
}

function attemptReceiptPaths(runDir, kind, unitId) {
  const container = containerName(kind)
  if (!container || !unitId) return []
  const attemptsDir = join(runDir, container, unitId, 'attempts')
  let names
  try { names = readdirSync(attemptsDir) } catch { return [] }
  return names.map((name) => dispatchReceiptPath(join(attemptsDir, name, 'result.json')))
}

export function receiptPathsFor({ resultPath, runDir, kind, unitId }) {
  const paths = []
  if (resultPath) paths.push(dispatchReceiptPath(resultPath))
  paths.push(...attemptReceiptPaths(runDir, kind, unitId))
  return [...new Set(paths)]
}

export function loadDispatchReceipt(args) {
  for (const path of receiptPathsFor(args)) {
    const receipt = readReceiptFile(path)
    if (receipt) return receipt
  }
  return null
}

export function resolveUnitModel({ resultPath, runDir, kind, unitId, callerModel }) {
  return modelFromReceipt(loadDispatchReceipt({ resultPath, runDir, kind, unitId }), callerModel)
}

export function canonicalResultPath(runDir, kind, unitId) {
  if (kind === 'scenario') return join(runDir, 'scenarios', unitId, 'result.json')
  if (kind === 'object') return join(runDir, 'objects', unitId, 'result.json')
  return join(runDir, 'test-data', unitId)
}
