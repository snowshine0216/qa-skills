import { readFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { estimateTokensFromText, estimateUsdCost } from './usageEstimator.mjs'
import { resolveUsageTiming } from './usageTiming.mjs'
import { defaultWriteSidecar } from './depClassifierUsageBackfill.mjs'
import { readJsonFile } from './orchestratorUsage.mjs'
import { loadExpectedUsageKeys } from './expectedUsageKeys.mjs'
import { unavailableCacheAndTools } from './usageEstimateFields.mjs'

export function planUsageBackfill({ expectedKeys, existingSidecarKeys, hasResult }) {
  return expectedKeys
    .filter(key => !existingSidecarKeys.has(key) && hasResult(key))
    .map(key => {
      const colonIdx = key.indexOf(':')
      const kind = key.slice(0, colonIdx)
      const unitId = key.slice(colonIdx + 1)
      return { key, kind, unitId }
    })
}

const parseResult = (resultText) => {
  try { return JSON.parse(resultText) } catch { return {} }
}

export function estimatedIoFromTexts({ promptText = '', resultText = '', model = 'claude-opus-4' }) {
  const inputTokens = estimateTokensFromText(promptText)
  const outputTokens = estimateTokensFromText(resultText)
  const { usd, rate_source } = estimateUsdCost({ inputTokens, outputTokens, model })
  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    ...unavailableCacheAndTools(),
    usd_estimate: usd,
    rate_source,
  }
}

export function buildBackfillSidecar({ kind, unitId, resultText, promptText = '', meta = {} }) {
  const idField = kind === 'scenario' ? 'scenario_id' : 'object_name'
  return {
    [idField]: unitId,
    ...estimatedIoFromTexts({ promptText, resultText }),
    ...resolveUsageTiming(parseResult(resultText), meta),
    tokens_source: 'estimated_backfill',
    rate_source: 'fallback_opus',
  }
}

function containerDirForKey(runDir, kind, unitId) {
  if (kind === 'scenario') return join(runDir, 'scenarios', unitId)
  if (kind === 'object') return join(runDir, 'objects', unitId)
  return join(runDir, 'test-data', unitId)
}

async function fileExists(path) {
  try { await access(path); return true } catch { return false }
}

async function readTextOrEmpty(path) {
  try { return await readFile(path, 'utf8') } catch { return '' }
}

export async function backfillMissingUsageSidecars({ runDir, writeSidecar = defaultWriteSidecar, expectedKeys }) {
  const keys = expectedKeys ?? (await loadExpectedUsageKeys(runDir)).expectedKeys
  if (keys.length === 0) return keys

  const plan = planUsageBackfill({
    expectedKeys: keys,
    existingSidecarKeys: new Set(),
    hasResult: key => key.startsWith('scenario:') || key.startsWith('object:'),
  })

  for (const { kind, unitId } of plan) {
    const dir = containerDirForKey(runDir, kind, unitId)
    const resultPath = join(dir, 'result.json')
    const usagePath = join(dir, 'usage.json')
    const [hasResult, alreadyExists] = await Promise.all([
      fileExists(resultPath),
      fileExists(usagePath),
    ])
    if (!hasResult || alreadyExists) continue

    let resultText = ''
    try { resultText = await readFile(resultPath, 'utf8') } catch { continue }

    const meta = await readJsonFile(join(dir, 'meta.json'), {})
    const promptText = await readTextOrEmpty(`${resultPath}.prompt.txt`)
    const sidecar = buildBackfillSidecar({ kind, unitId, resultText, promptText, meta })
    try {
      await writeSidecar({ dir, usagePath, sidecar })
    } catch {
      continue
    }
  }

  return keys
}
