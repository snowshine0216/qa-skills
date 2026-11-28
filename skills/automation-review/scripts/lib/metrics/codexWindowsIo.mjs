// Reads receipt windows used to split a shared Codex parent session. I/O edge.
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

const MAX_BYTES = 64 * 1024
const DATE_DIR = /^\d{4}-\d{2}-\d{2}(?:-\d+)?$/
const SKIP = new Set(['registry', 'logs', 'fix-worktrees', 'node_modules', '.git'])

const entries = (dir) => {
  const stat = lstatSync(dir, { throwIfNoEntry: false })
  return stat?.isDirectory() ? readdirSync(dir, { withFileTypes: true }) : []
}
const dirs = (dir) => entries(dir).filter((entry) => entry.isDirectory() && !entry.isSymbolicLink() && !SKIP.has(entry.name)).map((entry) => entry.name)
const receiptFiles = (dir) => entries(join(dir, 'receipts'))
  .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && entry.name.endsWith('.json'))
  .map((entry) => join(dir, 'receipts', entry.name))

const runReceiptFiles = (runDir) => [
  ...receiptFiles(runDir),
  ...dirs(join(runDir, 'handoff', 'fix')).flatMap((slug) => receiptFiles(join(runDir, 'handoff', 'fix', slug))),
]

const allReceiptFiles = (root) => dirs(root).flatMap((profile) => dirs(join(root, profile))
  .filter((folder) => DATE_DIR.test(folder)).flatMap((folder) => runReceiptFiles(join(root, profile, folder))))

const readStamp = (path, sessionId) => {
  try {
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size > MAX_BYTES) return null
    const stamp = JSON.parse(readFileSync(path, 'utf8'))
    if (stamp.runtime !== 'codex' || stamp.sessionId !== sessionId || !stamp.startedAt) return null
    return { owner: dirname(dirname(path)), startedAt: stamp.startedAt, endedAt: stamp.endedAt ?? null }
  } catch {
    return null
  }
}

export const codexWindows = ({ dataRoot, sessionId }) => allReceiptFiles(join(dataRoot, 'output', 'automation-review'))
  .map((path) => readStamp(path, sessionId)).filter(Boolean)
