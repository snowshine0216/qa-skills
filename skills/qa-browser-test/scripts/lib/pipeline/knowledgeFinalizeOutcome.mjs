// skills/qa-browser-test/scripts/lib/pipeline/knowledgeFinalizeOutcome.mjs
// How the knowledge_save stage reads the finalize subprocess's result, split out of
// pipeline/knowledgeSaveStage.mjs's runKnowledgeSave under the qa-browser-test size
// ratchet. Pure.
//
// Both failure shapes SKIP rather than fail the run: knowledge capture is valuable but
// never worth losing a completed test run over. They differ only in what the operator is
// told, which is why they are one classifier over two messages rather than a flag.

/** Pure: the reason recorded in task.json — first line only, length-capped, because a
 *  stage record is an index into the log, not a copy of it. */
const firstLine = (text, limit) => String(text ?? '').split('\n')[0].slice(0, limit)

/**
 * Pure: `null` when finalize succeeded, otherwise `{ reason, logLines }` — the reason for
 * task.json and the lines to print. A SIGTERM is reported as a timeout rather than a
 * failure: a 30-minute finalize that was killed has not failed, it has not finished, and
 * the operator's next step is to check on it rather than to read an error.
 */
export function classifyFinalizeResult(result, { stCli, strategyTestRunDir, repoRoot }) {
  if (result.signal === 'SIGTERM') {
    return {
      reason: 'finalize timed out after 30 minutes',
      logLines: [`[knowledge_save] finalize timed out after 30 minutes — check status: ${stCli} finalize ${strategyTestRunDir}`],
    }
  }
  if (result.status !== 0) {
    const errOut = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n')
    return {
      reason: firstLine(errOut, 200),
      logLines: [
        `[knowledge_save] finalize failed: ${firstLine(errOut, Infinity)}`,
        `[knowledge_save] retry: ${stCli} finalize ${strategyTestRunDir} --repo-root ${repoRoot} --json`,
      ],
    }
  }
  return null
}

/**
 * Pure: the reason recorded when the strategy-test binding itself is unusable.
 *
 * Phase 1c (BCIN-8194): this skip is how a whole run silently lost every finding. A
 * binding that is missing, stranded in a deleted worktree, or no longer active must be
 * LOUD — recorded in task.json with its real reason AND printed — never a 40ms no-op
 * nobody sees. The 300-char cap is wider than the finalize one because an assert message
 * names paths.
 */
export function unusableBindingReason(err) {
  return firstLine(err.message, 300)
}
