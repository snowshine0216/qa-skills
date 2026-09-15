// Pure-ish path map from a spawn request / llm dispatch onto the readable
// artifact after promotion. Existence checks are injected so llmSweep can stay
// async-read and orchestratorUsage can stay a thin sync remap.
import { existsSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { classifierArchivedOutputPath } from '../object-provisioning/classifierPromotion.mjs'
import { sidecarPathFor } from './depClassifierUsageBackfill.mjs'

const PLANNER_LABEL_PREFIX = 'test-plan-shard-'
const REVIEW_LABEL_PREFIX = 'test-plan-review-'

export function pathInside(root, candidate) {
  if (!root || !candidate) return false
  const rel = relative(resolve(root), resolve(candidate))
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

function posixRel(runDir, file) {
  if (!file || !pathInside(runDir, file)) return null
  return relative(resolve(runDir), resolve(file)).split(sep).join('/')
}

function idAfterPrefix(value, prefix) {
  if (typeof value !== 'string' || !value.startsWith(prefix)) return null
  const id = value.slice(prefix.length)
  return id.length > 0 && !id.includes('/') && !id.includes('\\') ? id : null
}

function fileStem(rel, pattern) {
  const match = rel?.match(pattern)
  return match ? match[1] : null
}

function plannerShardId({ runDir, outputFile, label }) {
  const rel = posixRel(runDir, outputFile)
  return fileStem(rel, /^\.staging\/test_progress\/([^/]+)\.md$/)
    ?? fileStem(rel, /^test_progress\/shards\/([^/]+)\.md$/)
    ?? idAfterPrefix(label, PLANNER_LABEL_PREFIX)
}

function reviewTargetId({ runDir, outputFile, label }) {
  const rel = posixRel(runDir, outputFile)
  return fileStem(rel, /^\.staging\/reviews\/test-plan\/([^/]+)\.json$/)
    ?? fileStem(rel, /^reviews\/test-plan\/([^/]+)\.json$/)
    ?? idAfterPrefix(label, REVIEW_LABEL_PREFIX)
}

export function promotedOutputDestinations({ runDir, outputFile, label, agentName, stage }) {
  if (agentName === 'qa-dep-classifier' || stage === 'dependency_classification') {
    return {
      kind: 'classifier_archive',
      stagingPath: outputFile,
      promotedPath: classifierArchivedOutputPath(runDir),
    }
  }
  const shardId = plannerShardId({ runDir, outputFile, label })
  if (shardId) {
    return {
      kind: 'planner_shard',
      stagingPath: join(runDir, '.staging', 'test_progress', `${shardId}.md`),
      promotedPath: join(runDir, 'test_progress', 'shards', `${shardId}.md`),
    }
  }
  const targetId = reviewTargetId({ runDir, outputFile, label })
  if (targetId) {
    return {
      kind: 'review',
      stagingPath: join(runDir, '.staging', 'reviews', 'test-plan', `${targetId}.json`),
      promotedPath: join(runDir, 'reviews', 'test-plan', `${targetId}.json`),
    }
  }
  return { kind: 'none', stagingPath: outputFile, promotedPath: null }
}

function fileExists(exists, path) {
  if (!path) return false
  try { return exists(path) === true } catch { return false }
}

function pickState({ kind, stagingExists, promotedExists }) {
  if (kind === 'classifier_archive' && promotedExists) return 'promoted'
  if (stagingExists) return 'staging_present'
  if (promotedExists) return 'promoted'
  return 'missing'
}

function sidecarBeside(label, outputFile) {
  if (!label || !outputFile) return null
  try { return sidecarPathFor({ label, outputFile }) } catch { return null }
}

function confinedPromotedPath(runDir, path) {
  return path && pathInside(runDir, path) ? path : null
}

/** Resolve the readable output after promotion without mutating `request`. */
export function resolvePromotedOutput({
  runDir,
  request = {},
  outputFile = request.outputFile,
  label = request.label,
  agentName = request.agentName,
  stage = request.stage,
  exists = existsSync,
} = {}) {
  const dest = promotedOutputDestinations({ runDir, outputFile, label, agentName, stage })
  const promotedPath = confinedPromotedPath(runDir, dest.promotedPath)
  const stagingExists = fileExists(exists, dest.stagingPath)
  const promotedExists = fileExists(exists, promotedPath)
  const state = pickState({ kind: dest.kind, stagingExists, promotedExists })
  const resolvedFile = state === 'promoted' ? promotedPath
    : state === 'staging_present' ? dest.stagingPath
    : outputFile
  return {
    outputFile: resolvedFile,
    usageSidecarPath: sidecarBeside(label, resolvedFile),
    state,
    kind: dest.kind,
    stagingPath: dest.stagingPath,
    promotedPath,
  }
}
