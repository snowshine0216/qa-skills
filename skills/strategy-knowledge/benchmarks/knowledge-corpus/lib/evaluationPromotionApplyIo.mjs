import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/
const RUN_ID = /^eval-(?:phase0|phase45)-[A-Za-z0-9._-]+$/
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export class EvaluationPromotionApplyError extends Error {
  constructor(code, message, details = {}, retryable = false) {
    super(message)
    this.name = 'EvaluationPromotionApplyError'
    this.code = code
    this.retryable = retryable
    this.details = Object.freeze({ ...details })
  }
}

const failure = (code, message, details) => { throw new EvaluationPromotionApplyError(code, message, details) }
const invalid = (message, details) => failure('INVALID_EVALUATION_INPUT', message, details)
const confined = (root, path) => {
  const offset = relative(resolve(root), resolve(path))
  return offset && !offset.startsWith('..') && !isAbsolute(offset)
}
const parseJson = (text, label) => {
  try { return JSON.parse(text) } catch { return invalid(`${label} is not valid JSON`) }
}
const digestBytes = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`

const readRegularBytes = async (root, path, label, { optional = false, unsafe = false } = {}) => {
  const reject = message => failure(unsafe ? 'APPLY_TARGET_UNSAFE' : 'INVALID_EVALUATION_INPUT', message)
  try {
    const entry = await lstat(path)
    if (entry.isSymbolicLink() || !entry.isFile()) reject(`${label} must be a regular non-symlink file`)
    const canonical = await realpath(path)
    if (canonical !== resolve(path) || !confined(root, canonical)) reject(`${label} escapes or redirects from its trusted root`)
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      if (!(await handle.stat()).isFile()) reject(`${label} changed file type`)
      return await handle.readFile()
    } finally { await handle.close() }
  } catch (error) {
    if (optional && error.code === 'ENOENT') return null
    if (error instanceof EvaluationPromotionApplyError) throw error
    reject(`${label} is missing or unreadable`)
  }
}
const readRegular = async (root, path, label, options) => {
  const bytes = await readRegularBytes(root, path, label, options)
  return bytes === null ? null : bytes.toString('utf8')
}

const readEvidence = async (root, path, label, options) => {
  const bytes = await readRegularBytes(root, path, label, options)
  return bytes === null ? null : Object.freeze({
    root, path, label, bytes, text: bytes.toString('utf8'), digest: digestBytes(bytes),
  })
}

const inspectRealDirectory = async (path, label, code) => {
  try {
    const entry = await lstat(path)
    if (entry.isSymbolicLink() || !entry.isDirectory()) failure(code, `${label} must be a real directory`)
    return Object.freeze({ path: resolve(path), canonical: await realpath(path) })
  } catch (error) {
    if (error instanceof EvaluationPromotionApplyError) throw error
    failure(code, `${label} is missing or unsafe`, { reason: error.message })
  }
}

const inspectCanonicalDirectory = async (path, label, code) => {
  const inspected = await inspectRealDirectory(path, label, code)
  if (inspected.path !== inspected.canonical) failure(code, `${label} path must not contain symlinked components`)
  return inspected
}

const gitText = async (repoRoot, args) => {
  try { return (await execute('git', ['-C', repoRoot, ...args])).stdout.trim() } catch (error) {
    failure('APPLY_TARGET_UNSAFE', 'Repository root is not a usable Git worktree', { reason: error.message })
  }
}

const inspectWorktree = async repoRoot => {
  if (!isAbsolute(repoRoot ?? '')) failure('APPLY_TARGET_UNSAFE', 'Repository root must be absolute')
  const inspected = await inspectCanonicalDirectory(repoRoot, 'Repository root', 'APPLY_TARGET_UNSAFE')
  const [inside, bare, topLevel, branch, head, gitDirText] = await Promise.all([
    gitText(inspected.canonical, ['rev-parse', '--is-inside-work-tree']),
    gitText(inspected.canonical, ['rev-parse', '--is-bare-repository']),
    gitText(inspected.canonical, ['rev-parse', '--show-toplevel']),
    gitText(inspected.canonical, ['symbolic-ref', '--quiet', '--short', 'HEAD']),
    gitText(inspected.canonical, ['rev-parse', '--verify', 'HEAD']),
    gitText(inspected.canonical, ['rev-parse', '--absolute-git-dir']),
  ])
  if (inside !== 'true' || bare !== 'false' || await realpath(topLevel) !== inspected.canonical) {
    failure('APPLY_TARGET_UNSAFE', 'Repository root must be the exact non-bare worktree root')
  }
  if (!branch || ['main', 'master'].includes(branch) || /^m\d+$/i.test(branch)) {
    failure('APPLY_TARGET_UNSAFE', `Branch "${branch || 'detached HEAD'}" is protected`)
  }
  const gitDir = await inspectCanonicalDirectory(gitDirText, 'Worktree Git directory', 'APPLY_TARGET_UNSAFE')
  return Object.freeze({ ...inspected, branch, head, gitDir: gitDir.canonical })
}

const journalRecord = (text, label) => {
  if (typeof text !== 'string' || !text.endsWith('\n')) invalid(`${label} has an incomplete tail`)
  const lines = text.slice(0, -1).split('\n')
  if (lines.length !== 1 || !lines[0]) invalid(`${label} must contain exactly one record`)
  return parseJson(lines[0], label)
}
const requestPath = (trustedState, requestId, label) => {
  if (!REQUEST_ID.test(requestId ?? '')) invalid(`${label} request ID is invalid`)
  return join(trustedState, 'evaluation-promotions/requests', `${requestId}.json`)
}
const replayRequestPath = (trustedState, requestId) => {
  if (!REQUEST_ID.test(requestId ?? '')) invalid('Replay request ID is invalid')
  return join(trustedState, 'evaluation-replays/requests', `${requestId}.json`)
}
const inspectReplayRun = async (trustedState, job, sourceId) => {
  if (!isAbsolute(job?.output_path ?? '') || basename(job.output_path) !== sourceId) {
    invalid(`Replay "${sourceId}" output path is invalid`)
  }
  const evaluationPath = dirname(job.output_path)
  if (dirname(evaluationPath) !== dirname(trustedState) || evaluationPath === trustedState) {
    invalid(`Replay "${sourceId}" output path escapes the authoritative output root`)
  }
  const evaluation = await inspectCanonicalDirectory(evaluationPath, 'Evaluation root', 'INVALID_EVALUATION_INPUT')
  const run = await inspectCanonicalDirectory(job.output_path, `Replay "${sourceId}" run root`, 'INVALID_EVALUATION_INPUT')
  if (dirname(run.canonical) !== evaluation.canonical) invalid(`Replay "${sourceId}" run root is redirected`)
  return run.canonical
}

const readReplayEvidence = async (trustedState, sourceId) => {
  const jobFile = await readEvidence(
    trustedState, join(trustedState, 'evaluation-replays/jobs', `${sourceId}.json`), `Replay "${sourceId}"`,
  )
  const job = parseJson(jobFile.text, `Replay "${sourceId}"`)
  const requestFile = await readEvidence(
    trustedState, replayRequestPath(trustedState, job.request_id), `Replay "${sourceId}" request`,
  )
  const runRoot = await inspectReplayRun(trustedState, job, sourceId)
  const [manifestFile, definitionFile, resultFile, resultDigestFile] = await Promise.all([
    readEvidence(runRoot, join(runRoot, 'input/manifest.json'), `Replay "${sourceId}" input manifest`),
    readEvidence(runRoot, join(runRoot, 'input/definition.json'), `Replay "${sourceId}" input definition`),
    readEvidence(runRoot, join(runRoot, 'result.json'), `Replay "${sourceId}" result`),
    readEvidence(runRoot, join(runRoot, 'result-digest.txt'), `Replay "${sourceId}" result digest`),
  ])
  return Object.freeze({
    sourceId, runRoot, jobFile, requestFile, manifestFile, definitionFile, resultFile, resultDigestFile,
  })
}

export const revalidateEvaluationPromotionEvidence = async ({ stateRoot, evidenceFiles }) => {
  const state = await inspectCanonicalDirectory(stateRoot, 'Trusted state root', 'INVALID_EVALUATION_INPUT')
  if (state.canonical !== stateRoot) invalid('Trusted state root identity changed after preparation')
  await Promise.all(evidenceFiles.map(async evidence => {
    const observed = await readRegularBytes(evidence.root, evidence.path, evidence.label)
    if (digestBytes(observed) !== evidence.digest) invalid(`${evidence.label} changed after preparation`)
  }))
}

export const inspectEvaluationPromotionApplyTarget = inspectWorktree

export const readEvaluationPromotionApplyContext = async ({ stateRoot, promotionId, repoRoot }, targets) => {
  if (!SAFE_ID.test(promotionId ?? '')) invalid('Promotion ID is invalid or unsafe')
  if (!isAbsolute(stateRoot ?? '')) invalid('Trusted state root must be absolute')
  const trustedState = (await inspectCanonicalDirectory(stateRoot, 'Trusted state root', 'INVALID_EVALUATION_INPUT')).canonical
  const packetFile = await readEvidence(
    trustedState, join(trustedState, 'evaluation-promotions/promotions', `${promotionId}.json`),
    `Promotion "${promotionId}"`,
  )
  const packet = parseJson(packetFile.text, 'Promotion packet')
  if (!targets[packet.target_suite]) invalid(`Promotion target suite "${packet.target_suite}" is unsupported`)
  if (!SAFE_ID.test(packet.draft_id ?? '')) invalid('Promotion draft ID is invalid')
  if (!Array.isArray(packet.replay_ids) || packet.replay_ids.some(sourceId => !RUN_ID.test(sourceId))) {
    invalid('Promotion replay ID is invalid')
  }
  const worktree = await inspectWorktree(repoRoot)
  const targetPath = join(worktree.path, targets[packet.target_suite])
  if (!confined(worktree.path, targetPath)) failure('APPLY_TARGET_UNSAFE', 'Governed target escapes the supplied worktree')
  const otherSuite = packet.target_suite === 'phase0' ? 'phase45' : 'phase0'
  const otherPath = join(worktree.path, targets[otherSuite])
  const decisionFile = await readEvidence(
    trustedState, join(trustedState, 'evaluation-promotions/decisions', `${promotionId}.jsonl`),
    'Promotion decision', { optional: true },
  )
  const decision = decisionFile ? journalRecord(decisionFile.text, 'Promotion decision') : null
  const [creationRequestFile, decisionRequestFile, draftFile, replays, targetBytes, otherBytes] = await Promise.all([
    readEvidence(trustedState, requestPath(trustedState, packet.request_id, 'Promotion creation'), 'Promotion creation request'),
    decision ? readEvidence(
      trustedState, requestPath(trustedState, decision.request_id, 'Promotion decision'), 'Promotion decision request',
    ) : null,
    readEvidence(trustedState, join(trustedState, 'evaluation-drafts', `${packet.draft_id}.json`), 'Promotion draft'),
    Promise.all((packet.replay_ids ?? []).map(sourceId => readReplayEvidence(trustedState, sourceId))),
    readRegular(worktree.canonical, targetPath, 'Governed target', { unsafe: true }),
    readRegular(worktree.canonical, otherPath, 'Other governed retrieval suite', { unsafe: true }),
  ])
  const evidenceFiles = Object.freeze([
    packetFile, decisionFile, creationRequestFile, decisionRequestFile, draftFile,
    ...replays.flatMap(replay => [
      replay.jobFile, replay.requestFile, replay.manifestFile, replay.definitionFile,
      replay.resultFile, replay.resultDigestFile,
    ]),
  ].filter(Boolean))
  return Object.freeze({
    packet, promotionId, decisionText: decisionFile?.text ?? null, draftText: draftFile.text,
    promotionRequestText: creationRequestFile.text,
    decisionRequestText: decisionRequestFile?.text ?? null,
    replayEvidence: replays, targetBytes, otherBytes, stateRoot: trustedState, evidenceFiles,
    otherTarget: Object.freeze({ path: otherPath, digest: digestBytes(otherBytes) }),
    target: Object.freeze({
      path: targetPath, root: worktree.canonical, relative: targets[packet.target_suite],
      branch: worktree.branch, head: worktree.head, gitDir: worktree.gitDir,
    }), otherSuite,
  })
}
