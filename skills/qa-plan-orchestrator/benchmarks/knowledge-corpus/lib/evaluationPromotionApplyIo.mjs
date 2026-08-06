import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/
const RUN_ID = /^eval-(?:phase0|phase45)-[A-Za-z0-9._-]+$/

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

const readRegular = async (root, path, label, { optional = false, unsafe = false } = {}) => {
  const reject = message => failure(unsafe ? 'APPLY_TARGET_UNSAFE' : 'INVALID_EVALUATION_INPUT', message)
  try {
    const entry = await lstat(path)
    if (entry.isSymbolicLink() || !entry.isFile()) reject(`${label} must be a regular non-symlink file`)
    const canonical = await realpath(path)
    if (!confined(root, canonical)) reject(`${label} escapes its trusted root`)
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      if (!(await handle.stat()).isFile()) reject(`${label} changed file type`)
      return await handle.readFile('utf8')
    } finally { await handle.close() }
  } catch (error) {
    if (optional && error.code === 'ENOENT') return null
    if (error instanceof EvaluationPromotionApplyError) throw error
    reject(`${label} is missing or unreadable`)
  }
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

const gitText = async (repoRoot, args) => {
  try { return (await execute('git', ['-C', repoRoot, ...args])).stdout.trim() } catch (error) {
    failure('APPLY_TARGET_UNSAFE', 'Repository root is not a usable Git worktree', { reason: error.message })
  }
}

const inspectWorktree = async repoRoot => {
  if (!isAbsolute(repoRoot ?? '')) failure('APPLY_TARGET_UNSAFE', 'Repository root must be absolute')
  const inspected = await inspectRealDirectory(repoRoot, 'Repository root', 'APPLY_TARGET_UNSAFE')
  if (inspected.path !== inspected.canonical) {
    failure('APPLY_TARGET_UNSAFE', 'Repository root path must not contain symlinked components')
  }
  const [inside, bare, topLevel, branch] = await Promise.all([
    gitText(inspected.canonical, ['rev-parse', '--is-inside-work-tree']),
    gitText(inspected.canonical, ['rev-parse', '--is-bare-repository']),
    gitText(inspected.canonical, ['rev-parse', '--show-toplevel']),
    gitText(inspected.canonical, ['symbolic-ref', '--quiet', '--short', 'HEAD']),
  ])
  if (inside !== 'true' || bare !== 'false' || await realpath(topLevel) !== inspected.canonical) {
    failure('APPLY_TARGET_UNSAFE', 'Repository root must be the exact non-bare worktree root')
  }
  if (!branch || ['main', 'master'].includes(branch) || /^m\d+$/i.test(branch)) {
    failure('APPLY_TARGET_UNSAFE', `Branch "${branch || 'detached HEAD'}" is protected`)
  }
  return Object.freeze({ ...inspected, branch })
}

export const readEvaluationPromotionApplyContext = async ({ stateRoot, promotionId, repoRoot }, targets) => {
  if (!SAFE_ID.test(promotionId ?? '')) invalid('Promotion ID is invalid or unsafe')
  if (!isAbsolute(stateRoot ?? '')) invalid('Trusted state root must be absolute')
  const trustedState = (await inspectRealDirectory(stateRoot, 'Trusted state root', 'INVALID_EVALUATION_INPUT')).canonical
  const packet = parseJson(await readRegular(
    trustedState, join(trustedState, 'evaluation-promotions/promotions', `${promotionId}.json`),
    `Promotion "${promotionId}"`,
  ), 'Promotion packet')
  if (!targets[packet.target_suite]) invalid(`Promotion target suite "${packet.target_suite}" is unsupported`)
  if (!SAFE_ID.test(packet.draft_id ?? '')) invalid('Promotion draft ID is invalid')
  if (!Array.isArray(packet.replay_ids) || packet.replay_ids.some(sourceId => !RUN_ID.test(sourceId))) {
    invalid('Promotion replay ID is invalid')
  }
  const worktree = await inspectWorktree(repoRoot)
  const targetPath = join(worktree.path, targets[packet.target_suite])
  if (!confined(worktree.path, targetPath)) failure('APPLY_TARGET_UNSAFE', 'Governed target escapes the supplied worktree')
  const otherSuite = packet.target_suite === 'phase0' ? 'phase45' : 'phase0'
  const [decisionText, draftText, replayTexts, targetBytes, otherBytes] = await Promise.all([
    readRegular(trustedState, join(trustedState, 'evaluation-promotions/decisions', `${promotionId}.jsonl`), 'Promotion decision', { optional: true }),
    readRegular(trustedState, join(trustedState, 'evaluation-drafts', `${packet.draft_id}.json`), 'Promotion draft'),
    Promise.all((packet.replay_ids ?? []).map(async sourceId => ({
      sourceId,
      text: await readRegular(trustedState, join(trustedState, 'evaluation-replays/jobs', `${sourceId}.json`), `Replay "${sourceId}"`),
    }))),
    readRegular(worktree.canonical, targetPath, 'Governed target', { unsafe: true }),
    readRegular(worktree.canonical, join(worktree.path, targets[otherSuite]), 'Other governed retrieval suite', { unsafe: true }),
  ])
  return Object.freeze({
    packet, promotionId, decisionText, draftText, replayTexts, targetBytes, otherBytes,
    target: Object.freeze({
      path: targetPath, root: worktree.canonical, relative: targets[packet.target_suite], branch: worktree.branch,
    }), otherSuite,
  })
}
