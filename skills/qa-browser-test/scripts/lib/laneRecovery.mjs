// Fenced lane recovery: close a lane session and verify (via `list`) that it is gone.
// Pure core: classifyVerifyGone. Shell: closeAndVerifyGone (injectable exec).
// NEVER calls `kill-all` (it would nuke sibling lanes). Reports a stuck session.
import { spawnSync } from 'node:child_process'

// Pure: is `session` absent from the `playwright-cli list` stdout? Word-boundary
// match so 'qa-r-w1' does not match 'qa-r-w10'.
export function classifyVerifyGone({ session, listStdout }) {
  const present = (listStdout || '')
    .split(/\s+/)
    .filter(Boolean)
    .includes(session)
  return present ? { gone: false, reason: 'session_still_listed' } : { gone: true }
}

function defaultExec(cmd, args) {
  return spawnSync(cmd, args, { encoding: 'utf8' })
}

// Shell: `playwright-cli -s=<session> close` then `playwright-cli list`; success only
// when list confirms the session is absent.
export async function closeAndVerifyGone({ session, exec = defaultExec }) {
  exec('playwright-cli', [`-s=${session}`, 'close']) // best-effort; close exit code not trusted — list is the oracle
  const list = exec('playwright-cli', ['list'])
  if (!list || list.status !== 0) {
    return { ok: false, gone: false, reason: 'list_failed' }
  }
  const verdict = classifyVerifyGone({ session, listStdout: list.stdout })
  if (verdict.gone) return { ok: true, gone: true }
  return { ok: false, gone: false, reason: verdict.reason }
}
