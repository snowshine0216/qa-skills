// The gh runner: the only place this reader starts a process. Read-only gh commands (see queries.mjs),
// a timeout on every call, no prompts. Resolves { stdout }; rejects with the child's error (stderr kept).
import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'

const execFile = promisify(execFileCallback)
export const GH_TIMEOUT_MS = 60000
const MAX_BUFFER = 64 * 1024 * 1024

export const createGhRunner = ({ bin = 'gh', env = process.env, timeoutMs = GH_TIMEOUT_MS } = {}) => {
  const childEnv = { ...env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' }
  return async (args) => {
    const { stdout } = await execFile(bin, args, { env: childEnv, timeout: timeoutMs, maxBuffer: MAX_BUFFER, encoding: 'utf8' })
    return { stdout }
  }
}

// Wraps a runner to count calls. The counter is local to one read (the I/O edge).
export const countingRunner = (run) => {
  let calls = 0
  return { run: (args) => { calls += 1; return run(args) }, count: () => calls }
}

const TOKEN_SHAPES = /\b(?:gh[pousr]_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,})/g
const MAX_DETAIL = 300

// The first meaningful line of a gh failure, token-shaped strings masked. Pure.
export const failureDetail = (error) => {
  const text = String(error?.stderr || error?.message || 'gh failed')
  const line = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? 'gh failed'
  const detail = error?.killed ? 'gh timed out' : line
  return detail.replace(TOKEN_SHAPES, '[masked]').slice(0, MAX_DETAIL)
}
