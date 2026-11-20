// The scheduler-run fix chain (SPEC-actions "Clarified in F5": session D's agent only writes; scheduled.sh runs the
// deterministic verbs with every argument derived in code), pure:
//   CHAIN            qa-wdio-fix-jobs approved-draft verbs after the session, in order (worktree runs before it)
//   VERB_TIMEOUT_MS  each verb's bound; the local runs (3 × 15 min) fit 50 min, the whole chain 90 min
//   nextStep         a verb's result → { next } | { record: { status, reason } } | { pr, ciBuild }
//   endingOfSession  a session that did not exit 0 → the failed ending it records (the chain does not run)
export const CHAIN = Object.freeze(['validate', 'candidate', 'local-run', 'publish'])

export const VERB_TIMEOUT_MS = Object.freeze({
  worktree: 10 * 60 * 1000, validate: 5 * 60 * 1000, candidate: 10 * 60 * 1000, 'local-run': 50 * 60 * 1000, publish: 10 * 60 * 1000,
})

export const chainTimeoutMs = () => CHAIN.reduce((sum, verb) => sum + VERB_TIMEOUT_MS[verb], 0)

const failed = (reason) => ({ record: { status: 'failed', reason } })
const brief = (text) => String(text ?? '').trim().split('\n')[0]

const broken = (verb, result) => {
  if (result.timedOut) return failed(`${verb}: timed out`)
  return failed(`${verb}: exit ${result.exitCode}${result.stderr ? ` (${brief(result.stderr)})` : ''}`)
}

const redRun = (body) => {
  const red = (body.runs ?? []).find((r) => r.green !== true)
  const logs = (body.runs ?? []).map((r) => r.log).filter(Boolean)
  return `local headless run ${red?.n ?? '?'} red: ${red?.reason ?? 'not green'}${logs.length > 0 ? ` (logs ${logs.join(', ')})` : ''}`
}

const STEPS = Object.freeze({
  validate: (body) => (body.ok === true ? { next: true } : failed(`validate: ${(body.errors ?? [body.reason]).join('; ')}`)),
  candidate: (body) => {
    if (body.status === 'candidate') return { next: true }
    return body.status === 'proposal-only' ? { record: { status: 'proposal-only', reason: body.reason } } : failed(`candidate: ${body.reason}`)
  },
  'local-run': (body) => {
    if (body.status === 'green') return { next: true }
    return failed(body.status === 'red' ? redRun(body) : `local-run: ${body.reason}`)
  },
  publish: (body) => {
    if (body.status === 'draft-pr' && body.pr) return { pr: body.pr, ciBuild: body.ciBuild ?? null }
    return body.status === 'proposal-only' ? { record: { status: 'proposal-only', reason: body.reason } } : failed(`publish: ${body.reason}`)
  },
})

/** result: { exitCode, body (the verb's JSON line or null), stderr?, timedOut? } */
export const nextStep = (verb, result) => {
  if (!result.body || result.timedOut || ![0, 3].includes(result.exitCode)) return broken(verb, result)
  return STEPS[verb](result.body)
}

/** sessionExit: '0' | '<n>' | 'timeout' (scheduled.sh). */
export const endingOfSession = (sessionExit) => (String(sessionExit) === '0'
  ? null
  : { status: 'failed', reason: `session ended without a result (${sessionExit === 'timeout' ? 'timeout' : `exit ${sessionExit}`})` })
