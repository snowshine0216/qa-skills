// Fenced lane recovery: close a lane session and verify (via `list`) that it is gone.
// Pure core: classifyVerifyGone. Shell: closeAndVerifyGone (injectable exec).
// NEVER calls `kill-all` (it would nuke sibling lanes). Reports a stuck session.
import { spawnSync } from 'node:child_process'
import { parseSessionList, sessionIsOpen } from '../../../../../lib/playwright-session/parseSessionList.mjs'
import { SESSION_OWNER_DIR } from './sessionOwnerDir.mjs'

// Pure: gone unless `list` has an exact-name Browsers row with status open.
// Closed registry rows and substring names (qa-r-w1 vs qa-r-w10) are gone.
export function classifyVerifyGone({ session, listStdout }) {
  return sessionIsOpen(parseSessionList(listStdout), session)
    ? { gone: false, reason: 'session_still_listed' }
    : { gone: true }
}

function defaultExec(cmd, args, options = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', ...options })
}

// Shell: `playwright-cli -s=<session> close` then `playwright-cli list`; success only
// when list has no open Browsers row for the session.
export async function closeAndVerifyGone({ session, sessionOwnerDir = SESSION_OWNER_DIR, exec = defaultExec }) {
  const options = { cwd: sessionOwnerDir }
  exec('playwright-cli', [`-s=${session}`, 'close'], options) // best-effort; close exit code not trusted — list is the oracle
  const list = exec('playwright-cli', ['list'], options)
  if (!list || list.status !== 0) {
    return { ok: false, gone: false, reason: 'list_failed' }
  }
  const verdict = classifyVerifyGone({ session, listStdout: list.stdout })
  if (verdict.gone) return { ok: true, gone: true }
  return { ok: false, gone: false, reason: verdict.reason }
}
