// The run boundary — PURE. Decides mint / reuse / refuse from a run listing.
//
// Root cause this closes (plan revision 3, blind spot 1): nothing ever minted a
// run identity. `run.sh` parsed `--resume` and threw it away, and
// runStateIO.loadState inherited run_key AND started_at from any existing
// task.json — so a "re-run" silently continued the previous run's record and
// clobbered its artifacts in place. The nine hand-made backup directories in
// output/qa-plan-orchestrator/ are the visible symptom.
//
// Two policies, because two entry points mean two different intents:
//   strict — the operator CLI (run.sh). A fresh start over an unfinalized run
//            is REFUSED, never forked.
//   attach — a node phase invoked with no explicit run dir. The operator
//            plainly means "the run in flight", so it attaches silently.
// Both refuse ambiguity; neither ever guesses which run to write into.

export const REFUSAL = {
  UNFINALIZED_RUN_EXISTS: 'UNFINALIZED_RUN_EXISTS',
  NOTHING_TO_RESUME: 'NOTHING_TO_RESUME',
  AMBIGUOUS_RESUME: 'AMBIGUOUS_RESUME',
  RUN_ID_NOT_FOUND: 'RUN_ID_NOT_FOUND',
  RUNS_ROOT_UNREADABLE: 'RUNS_ROOT_UNREADABLE',
}

const RUN_SH_SKILLS = new Set(['qa-plan-orchestrator'])

// A run with no run.json at all is in flight, not finalized: the directory was
// minted and the process died (or is still running) before the first save.
function isUnfinalized(run) {
  return !run?.finalizedAt
}

function refuse(code, candidates, requestedRunId = '') {
  return { action: 'refuse', code, candidates, requestedRunId }
}

function resolveExplicit(runs, runId) {
  const match = runs.find((run) => run.runId === runId)
  return match ? { action: 'reuse', runId: match.runId } : refuse(REFUSAL.RUN_ID_NOT_FOUND, runs, runId)
}

function resolveActive(active, { onZero }) {
  if (active.length === 0) return onZero
  if (active.length === 1) return { action: 'reuse', runId: active[0].runId }
  return refuse(REFUSAL.AMBIGUOUS_RESUME, active)
}

export function decideRunResolution({ runs = [], listError = null, resume = false, runId = '', policy = 'strict' } = {}) {
  // Before every branch below, because every one of them reads `runs` as the
  // COMPLETE truth about what exists — mint because nothing is active, refuse
  // because nothing is there to resume, refuse because a named run is not in the
  // list. Each is a claim the caller has no evidence for when the listing failed,
  // and the first of them forks the run record by minting beside a run it could
  // not see. This module refuses ambiguity rather than guessing which run to
  // write into; a listing that could not be taken is the strongest form of it.
  if (listError) return { ...refuse(REFUSAL.RUNS_ROOT_UNREADABLE, [], String(runId || '').trim()), listError }

  const requested = String(runId || '').trim()
  if (requested) return resolveExplicit(runs, requested)

  const active = runs.filter(isUnfinalized)

  if (resume || policy === 'attach') {
    const onZero = resume ? refuse(REFUSAL.NOTHING_TO_RESUME, []) : { action: 'mint' }
    return resolveActive(active, { onZero })
  }

  return active.length === 0 ? { action: 'mint' } : refuse(REFUSAL.UNFINALIZED_RUN_EXISTS, active)
}

// The resume command an operator can copy verbatim. qa-plan-orchestrator has a
// documented run.sh entry point (SKILL.md:486 already re-enters with --resume);
// any other skill gets a skill-named generic form rather than a wrong path.
export function formatResumeCommand({ skill, feature, runId = '' }) {
  const suffix = runId ? ` --resume --run-id ${runId}` : ' --resume'
  return RUN_SH_SKILLS.has(skill)
    ? `bash skills/${skill}/scripts/run.sh ${feature}${suffix}`
    : `<${skill} entry point> ${feature}${suffix}`
}

function listCandidates(candidates, context, { withRunId }) {
  return candidates
    .map((run) => `  - ${run.runId}\n      ${formatResumeCommand({ ...context, runId: withRunId ? run.runId : '' })}`)
    .join('\n')
}

export function formatRefusal(decision, context) {
  const { skill, feature } = context
  const head = `RUN_REFUSED (${decision.code}) for ${skill}/${feature}:`

  if (decision.code === REFUSAL.RUNS_ROOT_UNREADABLE) {
    return `${head}\n  The runs directory could not be listed, so what exists is unknown: ${decision.listError}\n` +
      '  Refusing rather than minting a run beside one that may already be there.\n' +
      '  Fix the directory (permissions, or a stale mount) and re-run.'
  }

  if (decision.code === REFUSAL.NOTHING_TO_RESUME) {
    return `${head}\n  Nothing to resume — every run of ${feature} is finalized.\n` +
      `  Start a new run:\n      ${formatResumeCommand({ skill, feature }).replace(' --resume', '')}`
  }

  if (decision.code === REFUSAL.RUN_ID_NOT_FOUND) {
    return `${head}\n  No run named "${decision.requestedRunId}" exists for ${feature}.\n` +
      `  Known runs:\n${listCandidates(decision.candidates, context, { withRunId: true })}`
  }

  if (decision.code === REFUSAL.AMBIGUOUS_RESUME) {
    return `${head}\n  ${decision.candidates.length} runs are unfinalized — resume is ambiguous. ` +
      `Re-run with --run-id:\n${listCandidates(decision.candidates, context, { withRunId: true })}`
  }

  return `${head}\n  An unfinalized run already exists. Refusing to fork it into a second run.\n` +
    `  Resume it:\n${listCandidates(decision.candidates, context, { withRunId: decision.candidates.length > 1 })}`
}
