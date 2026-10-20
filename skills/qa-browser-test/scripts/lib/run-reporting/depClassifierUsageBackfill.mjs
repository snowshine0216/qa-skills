// The dep-classifier's usage sidecar, estimated after the fact.
//
// Phase 4b (B3 / item 9): dep-classifier's output_file is JSON — structurally
// unable to carry a markdown `## Usage` block, and its own contract forbids
// "markdown wrapping, no commentary" outright. So its cost is estimated from the
// output it produced, mirroring backfillMissingUsageSidecars' approach (never a
// genuine agent-reported count) rather than depending on the subagent reliably
// writing a second sidecar as a separate tool-call side effect.
//
// Extracted from runUsageAggregator.mjs by B3: converting its two swallowed
// failures grew that module past its ratchet baseline, and the ratchet has no
// accept-growth verb by design. The split is along a real seam — the aggregator
// DISCOVERS requests, this module ensures ONE request's sidecar exists — and the
// dependency runs one way only, so nothing here imports the aggregator back.
//
// Both failure paths stay NON-FATAL and are now RECORDED. Each one silently
// produced a run whose reported cost omitted a call that really happened, and
// the aggregate looked identical either way: "the agent's output could not be
// read" and "the sidecar could not be written" were both just a missing number.
import { constants } from 'node:fs'
import { readFile, mkdir, open, lstat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { estimateTokensFromText, estimateUsdCost } from './usageEstimator.mjs'
import { unavailableCacheAndTools } from './usageEstimateFields.mjs'
import { traceSilentFailure, describeCause } from '../trace/silentFailure.mjs'

/** Pure: the estimated sidecar body for one agent output. Result text is output. */
export function estimatedSidecarFor(resultText, promptText = '') {
  const inputTokens = estimateTokensFromText(promptText)
  const outputTokens = estimateTokensFromText(resultText)
  const { usd } = estimateUsdCost({ inputTokens, outputTokens, model: 'claude-opus-4' })
  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    ...unavailableCacheAndTools(),
    duration_ms: 0,
    usd_estimate: usd,
    tokens_source: 'estimated_backfill',
    rate_source: 'fallback_opus',
  }
}

/** Pure: where the sidecar for `req` belongs. */
const safeLabel = (value) => typeof value === 'string' && value.length > 0 && value.length <= 255
  && value !== '.' && value !== '..' && !value.includes('/') && !value.includes('\\') && !value.includes('\0')

export const sidecarPathFor = (req) => {
  if (!safeLabel(req?.label)) throw new Error('usage sidecar label must be a safe filename segment')
  const outputDir = dirname(req.outputFile)
  // Canonical progress contains only descriptor-declared files. Keep accounting
  // at the run root, already consumed by cost snapshots, while the output stays
  // readable at its promoted path. Staged inputs retain their sibling contract.
  const canonicalShard = basename(outputDir) === 'shards' && basename(dirname(outputDir)) === 'test_progress'
  const sidecarDir = canonicalShard ? dirname(dirname(outputDir)) : outputDir
  return join(sidecarDir, `${req.label}.usage.json`)
}

/** I/O: write the estimated sidecar for one request. Never throws. */
export async function writeEstimatedSidecar({ runDir, req, writeSidecar }) {
  let sidecarPath
  try {
    sidecarPath = sidecarPathFor(req)
  } catch (error) {
    await traceSilentFailure(runDir, {
      step: 'write_usage_sidecar', code: 'usage_backfill_path_rejected', detail: describeCause(error),
    })
    return
  }

  let resultText
  try {
    resultText = await readFile(req.outputFile, 'utf8')
  } catch (error) {
    await traceSilentFailure(runDir, {
      step: 'read_agent_output_for_usage',
      code: 'usage_backfill_read_failed',
      detail: `${req.label}: ${describeCause(error)}`,
    })
    return
  }

  let promptText = ''
  try {
    promptText = await readFile(`${req.outputFile}.prompt.txt`, 'utf8')
  } catch {
    promptText = ''
  }

  try {
    await writeSidecar({
      dir: dirname(sidecarPath),
      usagePath: sidecarPath,
      sidecar: estimatedSidecarFor(resultText, promptText),
    })
  } catch (error) {
    await traceSilentFailure(runDir, {
      step: 'write_usage_sidecar',
      code: 'usage_backfill_write_failed',
      detail: `${sidecarPath}: ${describeCause(error)}`,
    })
  }
}

/** I/O: the default sidecar writer, shared by both backfill paths (per-unit containers in
 * runUsageAggregator.mjs and orchestrator-level spawn requests in orchestratorUsage.mjs).
 * It lived in the aggregator, but orchestratorUsage needs it too and importing it back would
 * make the dependency circular. */
export async function defaultWriteSidecar({ dir, usagePath, sidecar }) {
  await mkdir(dir, { recursive: true })
  const parent = await lstat(dir)
  if (!parent.isDirectory() || parent.isSymbolicLink()) throw new Error('usage sidecar parent must be a real directory')
  const handle = await open(
    usagePath,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  )
  try {
    await handle.writeFile(JSON.stringify(sidecar, null, 2), 'utf8')
  } finally {
    await handle.close()
  }
}
