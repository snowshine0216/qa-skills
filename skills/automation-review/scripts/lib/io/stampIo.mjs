// Session stamp boundary (docs/2026-11-14-claim-ledger/SPEC-stage-2-receipts.md §4.1): runs
// `node lib/run-receipt/stamp.mjs --skill <name> --run-dir <dir> --phase start|end` through
// execFile with an argument array and a timeout, never a shell. The CLI writes
// <runDir>/receipts/session-<runtime>-<id>.json (one file per session; the scorecard sums them), or
// session-<runtime>-<id>-<skill>.json for a second skill of the same session in the same folder.
// A failure is returned as a warning and never thrown: a stamp never fails a run. A stamp is read the
// way the CLI reads its prior (readPrior: no links, 64 KB cap); a symlinked stamp or receipts folder
// never counts as this session's stamp.
import { execFile as execFileCb } from 'node:child_process'
import { lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { holdsOtherSkill, runtimeOf, stampFileName } from '../../../../../lib/run-receipt/session.mjs'
import { readPrior } from '../../../../../lib/run-receipt/stamp.mjs'

/** The review run (run → resume). */
export const SKILL = 'automation-review'
/** The hand-check stage (SPEC-hand-check, T17) stamps under its own name. */
export const HAND_SKILL = 'automation-review-hand'
/** The file verb (SPEC-verify-areview-cost D5) stamps the run folder under its own name. */
export const FILE_SKILL = 'automation-review-file'
/** prepare-fix (start) and finish-fix / settle-fix (end) stamp the case's fix folder (D5). */
export const FIX_SKILL = 'automation-review-fix'

export const STAMP_CLI = join(dirname(fileURLToPath(import.meta.url)), '../../../../../lib/run-receipt/stamp.mjs')
export const STAMP_TIMEOUT_MS = 10_000
const MAX_BUFFER = 64 * 1024

/** Pure: the argv after the node binary. */
export const stampArgs = ({ cliPath, skill, runDir, phase }) => [cliPath, '--skill', skill, '--run-dir', runDir, '--phase', phase]

const lstatOrNull = (path) => lstatSync(path, { throwIfNoEntry: false }) ?? null
const isRealDir = (path) => lstatOrNull(path)?.isDirectory() === true
const isRealFile = (path) => lstatOrNull(path)?.isFile() === true

const cliError = (stderr) => {
  try {
    return JSON.parse(String(stderr).trim().split('\n')[0]).error ?? null
  } catch {
    return null
  }
}

/** Pure: one short reason for a failed stamp call. */
export const failureReason = (error, timeoutMs) => {
  if (error?.killed || error?.signal === 'SIGTERM') return `timed out after ${timeoutMs} ms`
  return cliError(error?.stderr ?? '') ?? String(error?.code ?? error?.message ?? 'failed').slice(0, 200)
}

/**
 * @param {{ env?: object, execFile?: Function, nodePath?: string, cliPath?: string, timeoutMs?: number }} options
 * @returns {{ stamp: ({ skill, runDir, phase }) => Promise<{ ok: true, path } | { ok: false, warning }>,
 *   hasSessionStamp: (runDir, skill?) => boolean }}
 */
export const createStampIo = ({
  env = process.env, execFile = promisify(execFileCb), nodePath = process.execPath, cliPath = STAMP_CLI, timeoutMs = STAMP_TIMEOUT_MS,
} = {}) => {
  const stamp = async ({ skill, runDir, phase }) => {
    try {
      const { stdout } = await execFile(nodePath, stampArgs({ cliPath, skill, runDir, phase }), { env, timeout: timeoutMs, encoding: 'utf8', maxBuffer: MAX_BUFFER })
      return { ok: true, path: String(stdout).trim() }
    } catch (error) {
      return { ok: false, warning: `stamp ${phase}: ${failureReason(error, timeoutMs)}` }
    }
  }
  // This session's stamp file already in receipts/? (The CLI names it from the same env.) With a skill: a stamp of
  // that skill, in the skill's own file or in the default file when that one does not hold another skill.
  const hasSessionStamp = (runDir, skill) => {
    const name = stampFileName(runtimeOf(env))
    if (name === null) return false
    const receipts = join(runDir, 'receipts')
    if (!isRealDir(receipts)) return false
    const defaultPath = join(receipts, name)
    if (skill === undefined) return isRealFile(defaultPath)
    const own = stampFileName({ ...runtimeOf(env), skill })
    if (own !== null && isRealFile(join(receipts, own))) return true
    return isRealFile(defaultPath) && !holdsOtherSkill(readPrior(defaultPath), skill)
  }
  return Object.freeze({ stamp, hasSessionStamp })
}
