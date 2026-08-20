// skills/qa-browser-test/scripts/lib/browser-session/sharedSession.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: closeSharedSession and closeOnceIfNeeded.

import { spawnSync } from 'node:child_process'
import { saveState } from '../run-context/workflowState.mjs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { closeOwnedSessions, listIsUsable } from '../../../../../lib/playwright-session/closeOwnedSessions.mjs'
import { deriveSessionName, MAX_LANES } from './sessionName.mjs'
import { traceSilentFailure, traceSilentFailureSync, describeCause } from '../trace/silentFailure.mjs'

// Close the shared playwright-cli session. Best-effort; never throws.
// `spawn` is injected to make this testable without spying on node:child_process.
//
// B3: still best-effort, and now RECORDED. A failed close leaves a browser
// process holding a session for a run that believes it cleaned up, and nothing
// said so — the operator found out from a stale lane the next run could not
// authenticate. Synchronous on purpose: this is called from cleanup paths that
// do not await, and a floating promise here would never settle.
export function closeSharedSession(runDir, spawn = spawnSync) {
  try {
    closeRunOwnedSessions(runDir, spawn)
  } catch (error) {
    traceSilentFailureSync(runDir, {
      step: 'close_shared_session',
      code: 'session_close_failed',
      detail: describeCause(error),
    })
  }
}

function closeRunOwnedSessions(runDir, spawn) {
  const exec = (cmd, args) => spawn(cmd, args, { encoding: 'utf8' })
  const listed = exec('playwright-cli', ['list'])
  const listStatus = listed?.status
  const listStdout = listed?.stdout
  if (!listIsUsable(listStatus, listStdout)) {
    traceSilentFailureSync(runDir, {
      step: 'close_shared_session',
      code: 'session_list_failed',
      detail: `status ${listStatus ?? 'missing'}`,
    })
  }
  closeOwnedSessions({
    baseName: deriveSessionName(runDir),
    listStdout,
    listStatus,
    exec,
    laneCount: MAX_LANES,
  })
}

// Close the shared session exactly once per run. Subsequent calls are no-ops
// (avoids spawning `playwright-cli close` on every later-stage CLI invocation
// after final_report has already completed). Returns the (possibly updated) state.
// `deps` is dependency-injected for testability.
export async function closeOnceIfNeeded(
  state,
  opts,
  deps = { close: closeSharedSession, save: saveState }
) {
  if (state.run?.pw_session_closed_at) return state
  deps.close(opts.runDir)
  const updatedRun = { ...state.run, pw_session_closed_at: nowIso() }
  const updatedState = { ...state, run: updatedRun }
  try {
    await deps.save(updatedState)
  } catch (error) {
    // Persistence is best-effort; the marker is on the returned state so the
    // current process won't double-close even if disk write failed. B3: the
    // NEXT process gets no marker at all, so it closes a session that is
    // already gone — recorded here rather than left to be re-derived from the
    // symptom.
    await traceSilentFailure(opts.runDir, {
      step: 'persist_session_close_marker',
      code: 'state_save_failed',
      detail: describeCause(error),
    })
  }
  return updatedState
}
