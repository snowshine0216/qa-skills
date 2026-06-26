// skills/library-language-users/scripts/lib/agentBrowser.mjs
import { spawnSync } from 'node:child_process'

// agent-browser talks to a background daemon. Firing commands back-to-back against a
// daemon busy rendering a heavy SPA can (a) briefly return EAGAIN ("Resource temporarily
// unavailable" / "daemon may be busy") or (b) hang. So we: cap each command with a hard
// timeout, retry transient errors with backoff, and pace successful commands. Real
// failures (selector not found, etc.) are returned immediately, never retried.
export function isTransientBrowserError(text) {
  return /temporarily unavailable|daemon may be busy|unresponsive|os error 35|ECONNREFUSED/i.test(text || '')
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

export function runCommand(
  args,
  { cwd, retries = 3, timeoutMs = 90000, pace = 500, spawn = spawnSync, sleep = sleepSync } = {},
) {
  let last
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = spawn('agent-browser', args, { encoding: 'utf8', cwd, timeout: timeoutMs })
    last = { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' }
    if (last.status === 0) {
      if (pace) sleep(pace) // give the daemon room before the next command
      return last
    }
    if (!isTransientBrowserError(`${last.stderr}${last.stdout}`)) return last
    if (attempt < retries) sleep(300 * 2 ** attempt)
  }
  return last
}
