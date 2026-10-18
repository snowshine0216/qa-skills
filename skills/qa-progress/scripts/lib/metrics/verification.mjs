// Verification gate (spec R07, AC13/AC14): two clean, identical, same-candidate
// local receipts, resolved semantic exceptions and, for shared changes, a
// candidate-associated complete premerge pass. Nothing is inferred from green CI.
const ofKind = (events, kind) => events.filter(event => event.kind === kind)
const clean = run => run.result === 'pass' && run.retries === 0 && run.visibleFailures === 0
const configKey = run => JSON.stringify([run.configuration.tests, run.configuration.build ?? null, run.configuration.environment ?? null])

function localGate(events, revision) {
  const runs = ofKind(events, 'local-execution')
  const current = runs.filter(run => run.candidateRevision === revision)
  const cleanRuns = current.filter(clean)
  const pair = cleanRuns.find((run, index) => cleanRuns.slice(index + 1).some(other => configKey(other) === configKey(run)))
  if (pair) return { local: 'qualified', at: cleanRuns.filter(run => configKey(run) === configKey(pair))[1].eventTime }
  const stale = current.length === 0 && runs.length > 0
  return { local: current.length + runs.length === 0 ? 'none' : 'partial',
    reason: stale ? 'no-clean-runs-on-current-candidate' : 'retry-dependent-or-single-pass' }
}

function premergeGate(events, revision, shared) {
  if (!shared) return { premerge: 'not-required' }
  const pass = ofKind(events, 'premerge-evidence').find(item => item.candidateRevision === revision && item.result === 'pass' &&
    item.association === 'candidate-associated' && item.scope === 'complete')
  return pass ? { premerge: 'qualified', at: pass.eventTime }
    : { premerge: 'insufficient', reason: 'shared-change-needs-associated-premerge-pass' }
}

function unresolvedException(events, revision) {
  const latest = new Map(ofKind(events, 'semantic-exception').filter(item => item.candidateRevision === revision)
    .map(item => [item.reviewRef, item.state]))
  return [...latest.values()].includes('unresolved')
}

export function verificationGate(events, obligation) {
  const candidate = ofKind(events, 'candidate').at(-1)
  if (!candidate) return { qualified: false, local: 'none', premerge: 'not-evaluated', reason: 'no-candidate' }
  const revision = candidate.candidateRevision
  const local = localGate(events, revision)
  const premerge = premergeGate(events, revision, obligation?.sharedChange === true)
  const reason = local.reason ?? (unresolvedException(events, revision) ? 'unresolved-semantic-exception' : premerge.reason)
  const at = [local.at, premerge.at].filter(Boolean).sort().at(-1)
  return { qualified: reason === undefined, candidateRevision: revision, attempt: candidate.attempt, local: local.local,
    premerge: premerge.premerge, ...(reason ? { reason } : { verifiedAt: at }) }
}
