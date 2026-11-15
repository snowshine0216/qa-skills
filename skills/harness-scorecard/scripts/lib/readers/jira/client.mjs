// I/O edge: one call = one `bash jira-read.sh <verb> …` (GET-only allowlist) with a timeout.
// Returns { ok: true, body } | { ok: false, code } and never throws; codes only, no messages.
import { execFile } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const JIRA_CALL_TIMEOUT_MS = 60000
export const DEFAULT_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'jira-read.sh')
const MAX_BUFFER = 64 * 1024 * 1024
const EXIT_CODES = { 2: 'ENDPOINT_NOT_ALLOWED', 3: 'AUTH', 4: 'NOT_FOUND', 5: 'HTTP', 6: 'NETWORK', 7: 'RUNTIME' }

export const runScript = (scriptPath, args, { timeoutMs }) =>
  new Promise((resolve) => {
    execFile('bash', [scriptPath, ...args], { encoding: 'utf8', timeout: timeoutMs, maxBuffer: MAX_BUFFER }, (error, stdout) => {
      if (!error) return resolve({ exitCode: 0, stdout, timedOut: false })
      return resolve({ exitCode: typeof error.code === 'number' ? error.code : null, stdout: '', timedOut: Boolean(error.killed) })
    })
  })

// Pure: process outcome → result.
export const toResult = (raw) => {
  if (raw.timedOut) return { ok: false, code: 'TIMEOUT' }
  if (raw.exitCode !== 0) return { ok: false, code: EXIT_CODES[raw.exitCode] ?? 'SCRIPT_FAILED' }
  try {
    return { ok: true, body: JSON.parse(raw.stdout) }
  } catch {
    return { ok: false, code: 'MALFORMED' }
  }
}

// The call counter is the only state here, local to one read.
export const createInvoker = ({ scriptPath = DEFAULT_SCRIPT, run = runScript, timeoutMs = JIRA_CALL_TIMEOUT_MS }) => {
  let calls = 0
  return {
    invoke: async (args) => {
      calls += 1
      return toResult(await run(scriptPath, args, { timeoutMs }))
    },
    calls: () => calls,
  }
}

// Runs fn over items with at most `limit` calls in flight; keeps input order.
export const mapLimit = async (items, limit, fn) => {
  const batches = Array.from({ length: Math.ceil(items.length / limit) }, (_, i) => items.slice(i * limit, i * limit + limit))
  return batches.reduce(async (done, batch) => [...(await done), ...(await Promise.all(batch.map(fn)))], Promise.resolve([]))
}
