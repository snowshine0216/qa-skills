// I/O: the other defect-verify run folders a session stamped (batch mode, SPEC-verify-metrics V2).
// Reads only <output>/defect-verify/<KEY>/<run>/receipts/session-*.json: small JSON stamps, never a
// symlink, capped at 64 KB. A stamp that cannot be read is skipped. Returns absolute run dirs, sorted.
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

const KEY_DIR = /^[A-Z][A-Z0-9]+-\d+$/
const STAMP_FILE = /^session-.+\.json$/
const MAX_STAMP_BYTES = 64 * 1024

const isRealDir = (path) => existsSync(path) && lstatSync(path).isDirectory()
const subdirs = (path) => (isRealDir(path) ? readdirSync(path).sort().map((name) => join(path, name)).filter(isRealDir) : [])

const sessionIdOf = (path) => {
  try {
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size > MAX_STAMP_BYTES) return null
    const stamp = JSON.parse(readFileSync(path, 'utf8'))
    return typeof stamp?.sessionId === 'string' ? stamp.sessionId : null
  } catch {
    return null
  }
}

const stampedBy = (runDir, sessionId) => {
  const receipts = join(runDir, 'receipts')
  if (!isRealDir(receipts)) return false
  return readdirSync(receipts).filter((f) => STAMP_FILE.test(f)).some((f) => sessionIdOf(join(receipts, f)) === sessionId)
}

/** { runDir, sessionId } → other run dirs under the same output/defect-verify whose receipts name sessionId. */
export const sessionPeers = ({ runDir, sessionId }) => {
  if (typeof sessionId !== 'string' || sessionId === '') return []
  const self = resolve(runDir)
  const root = dirname(dirname(self))
  return subdirs(root)
    .filter((keyDir) => KEY_DIR.test(basename(keyDir)))
    .flatMap(subdirs)
    .filter((dir) => resolve(dir) !== self && stampedBy(dir, sessionId))
}
