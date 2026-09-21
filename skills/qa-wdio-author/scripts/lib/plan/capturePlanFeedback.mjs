import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, unlink } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileExists, nowIso, readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { UsageError } from '../cli/parseArgs.mjs'
import {
  automationPlanPath,
  contractDraftPath,
  contractPath,
  historyContractPath,
  historyPlanPath,
  planFeedbackDir,
  planFeedbackMarkdownPath,
  planFeedbackMetaPath,
} from '../contract/paths.mjs'
import { readOperatorFile } from '../inputs/readOperatorFile.mjs'
import { withAnalyzeAttempt } from '../analyze/requestContext.mjs'
import { withStageStatus } from '../pipeline/runState.mjs'

const ROUND_NAME = /^r(\d+)\.md$/

export function missingPathFallback(error, fallback) {
  if (error?.code === 'ENOENT') return fallback
  throw error
}

function feedbackSha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function listedRounds(names) {
  return names
    .map((name) => ROUND_NAME.exec(name))
    .filter(Boolean)
    .map((match) => Number(match[1]))
    .sort((left, right) => left - right)
}

function reopenTask(task, round) {
  const cleared = {
    ...withAnalyzeAttempt(task, 0),
    plan_digest: null,
    plan_reuse_digest: null,
    plan_approval: null,
    plan_feedback_round: round,
  }
  return withStageStatus(
    withStageStatus(cleared, 'analyze', 'pending'),
    'plan',
    'pending',
  )
}

async function copyIfPresent(from, to) {
  if (!(await fileExists(from))) return false
  await mkdir(dirname(to), { recursive: true })
  await copyFile(from, to)
  return true
}

async function removeIfPresent(path) {
  try {
    await unlink(path)
  } catch (error) {
    missingPathFallback(error)
  }
}

async function listRounds(runDir) {
  try {
    return listedRounds(await readdir(planFeedbackDir(runDir)))
  } catch (error) {
    return missingPathFallback(error, [])
  }
}

async function readFeedback(sourcePath) {
  const loaded = await readOperatorFile(sourcePath)
  if (!loaded.ok) {
    throw new UsageError(`--plan-feedback file is unreadable: ${sourcePath}`)
  }
  if (String(loaded.text).trim() === '') {
    throw new UsageError(`--plan-feedback file is empty: ${sourcePath}`)
  }
  return loaded.text
}

async function archivePrior(runDir, round) {
  await copyIfPresent(contractPath(runDir), historyContractPath(runDir, round))
  await copyIfPresent(automationPlanPath(runDir), historyPlanPath(runDir, round))
}

async function removeCurrentCanonical(runDir) {
  await removeIfPresent(contractPath(runDir))
  await removeIfPresent(contractDraftPath(runDir))
}

async function writeRound(runDir, { round, sourcePath, text }) {
  const digest = feedbackSha256(text)
  await writeFileAtomic(planFeedbackMarkdownPath(runDir, round), text)
  await writeJsonAtomic(planFeedbackMetaPath(runDir, round), {
    round,
    source_path: sourcePath,
    sha256: digest,
    captured_at: nowIso(),
    byte_length: Buffer.byteLength(text, 'utf8'),
  })
  return digest
}

async function latestDigest(runDir, rounds) {
  if (rounds.length === 0) return null
  const latest = rounds[rounds.length - 1]
  const meta = await readJson(planFeedbackMetaPath(runDir, latest), null)
  return { round: latest, sha256: String(meta?.sha256 ?? '') }
}

/** Effect: persist verbatim plan feedback and archive the prior contract/plan. */
export async function capturePlanFeedback({ runDir, parsed = {}, task = {}, save } = {}) {
  const sourcePath = String(parsed.planFeedback ?? '').trim()
  if (!sourcePath) return { task, captured: false, idempotent: false, round: 0 }
  const text = await readFeedback(sourcePath)
  const digest = feedbackSha256(text)
  const rounds = await listRounds(runDir)
  const latest = await latestDigest(runDir, rounds)
  if (latest && latest.sha256 === digest) {
    return { task, captured: true, idempotent: true, round: latest.round }
  }
  const round = rounds.length + 1
  await archivePrior(runDir, round)
  await writeRound(runDir, { round, sourcePath, text })
  await removeCurrentCanonical(runDir)
  const next = reopenTask(task, round)
  if (save) await save(next)
  return { task: next, captured: true, idempotent: false, round }
}
