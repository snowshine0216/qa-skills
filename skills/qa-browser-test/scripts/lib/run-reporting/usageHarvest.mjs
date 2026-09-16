// I/O: persist staged agent usage onto the durable sidecar path at settle,
// before promoteProgressShard strips markdown to unit blocks (and before
// review staging JSON is unlinked). Never invents zeros for missing Usage.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname } from 'node:path'
import { parseAgentUsageBlock, parseUsageBlock } from '../../../../../lib/cost-tracker/usageParser.mjs'
import { sidecarPathFor } from './depClassifierUsageBackfill.mjs'
import { pathInside, resolvePromotedOutput } from './promotedOutputResolver.mjs'
import { normalizeParsedUsage } from './usageRecord.mjs'

const TOKEN_KEYS = ['input_tokens', 'output_tokens', 'total_tokens', 'cache_read_tokens', 'cache_creation_tokens']

function emptyResult() {
  return { harvested: false, sidecarPath: null, usage: null }
}

function usageFromStagedText(text) {
  if (typeof text !== 'string' || text.length === 0) return null
  return normalizeParsedUsage(parseUsageBlock(text))
    ?? normalizeParsedUsage(parseAgentUsageBlock(text))
}

function sidecarHasUsage(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return false
  return TOKEN_KEYS.some((key) => Number.isFinite(Number(json[key])))
}

async function readJsonObject(path) {
  try {
    const json = JSON.parse(await readFile(path, 'utf8'))
    return sidecarHasUsage(json) ? json : null
  } catch {
    return null
  }
}

async function readStagedSidecar(stagedPath, label) {
  try {
    return await readJsonObject(sidecarPathFor({ label, outputFile: stagedPath }))
  } catch {
    return null
  }
}

async function readStagedUsage({ stagedPath, label }) {
  if (extname(stagedPath) === '.json') return readStagedSidecar(stagedPath, label)
  let raw
  try { raw = await readFile(stagedPath, 'utf8') } catch { raw = null }
  return usageFromStagedText(raw) ?? readStagedSidecar(stagedPath, label)
}

async function writeUsageSidecar({ sidecarPath, usage }) {
  await mkdir(dirname(sidecarPath), { recursive: true })
  await writeFile(sidecarPath, JSON.stringify(usage, null, 2), 'utf8')
}

/** Persist staged Usage (markdown or sibling sidecar) beside the promoted output. */
export async function harvestStagedUsage({ runDir, label, agentName, stagedPath } = {}) {
  try {
    if (!runDir || !label || !stagedPath || !pathInside(runDir, stagedPath)) return emptyResult()
    const resolved = resolvePromotedOutput({
      runDir,
      request: { label, agentName, outputFile: stagedPath },
    })
    if (!resolved.promotedPath || !pathInside(runDir, resolved.promotedPath)) return emptyResult()
    const usage = await readStagedUsage({ stagedPath, label })
    if (!usage) return emptyResult()
    const sidecarPath = sidecarPathFor({ label, outputFile: resolved.promotedPath })
    if (!pathInside(runDir, sidecarPath)) return emptyResult()
    await writeUsageSidecar({ sidecarPath, usage })
    return { harvested: true, sidecarPath, usage }
  } catch {
    return emptyResult()
  }
}

export function harvestPlannerShardUsage({ runDir, shardId, stagedPath } = {}) {
  return harvestStagedUsage({ runDir, label: `test-plan-shard-${shardId}`, agentName: 'qa-test-planner', stagedPath })
}

export function harvestReviewerUsage({ runDir, targetId, stagedPath } = {}) {
  return harvestStagedUsage({ runDir, label: `test-plan-review-${targetId}`, agentName: 'qa-test-reviewer', stagedPath })
}
