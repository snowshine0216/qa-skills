// The approved-draft gate (ADR 0055), pure. What may become a draft PR unattended:
//   assertionLineFindings  the changed test scripts whose added or removed code lines hold an assertion
//                          (diffScan's ASSERTION: expect(…), assert…(, .should, takeScreenshot…(); comments
//                          ignored). Conservative: a locator changed inside an expect line counts too.
//   candidateDecision      validate ok, scan ok, no credential in the patch, no scan flag and no assertion line →
//                          'candidate'; a credential (lib/tokenFindings.mjs) → 'failed'; a scan flag
//                          or an assertion line → 'proposal-only' (each listed as a proposal); a failed
//                          validate or a refused scan → 'failed'
//   draftDecision          a 'candidate' with REQUIRED_LOCAL_RUNS clean local headless runs of the scanned
//                          revision → 'ready'; otherwise 'failed' with the run logs as evidence
// Each returns { status, reason?, proposals, evidence? }; proposals start with the plan's own.
import { ASSERTION, changeOf, parsePatch } from '../scan/diffScan.mjs'

export const REQUIRED_LOCAL_RUNS = 3
const TEST_SCRIPT = /^tests\/.*\.(?:[cm]?js|jsx|ts|tsx)$/
const SCOPE = 'approved-draft implements locator and interaction-step changes only'

const touchesAssertion = (file) => {
  const change = changeOf(file)
  return [...change.added, ...change.removed].some((line) => ASSERTION.test(line))
}

/** @returns {{ path: string }[]} the changed test scripts with an assertion line in the diff */
export const assertionLineFindings = (patch) => parsePatch(String(patch ?? ''))
  .filter((file) => TEST_SCRIPT.test(file.path) && touchesAssertion(file))
  .map((file) => ({ path: file.path }))

const unique = (list, keyOf) => list.filter((item, i) => list.findIndex((other) => keyOf(other) === keyOf(item)) === i)

const flagProposal = ({ flag, path }) => ({
  kind: flag.startsWith('assertion_') ? 'assertion' : 'flagged', flag, summary: `${flag} in ${path} (not implemented unattended)`,
})
const assertionProposal = ({ path }) => ({ kind: 'assertion', summary: `assertion line changed in ${path} (not implemented unattended)` })

const flagsOf = (scan) => (Array.isArray(scan.safetyScan?.flags) ? scan.safetyScan.flags : [])
const failed = (reason, proposals, extra = {}) => ({ status: 'failed', reason, proposals, ...extra })

const proposalOnly = ({ scan, assertionFindings, proposals }) => {
  const flags = flagsOf(scan)
  const findings = unique(scan.findings ?? [], (f) => `${f.flag}|${f.path}`).filter((f) => flags.includes(f.flag))
  const reason = flags.length > 0
    ? `the safety scan flagged ${flags.join(', ')}; ${SCOPE}`
    : `the candidate changes an assertion line (${assertionFindings.map((f) => f.path).join(', ')}); ${SCOPE}`
  return { status: 'proposal-only', reason, proposals: [...proposals, ...findings.map(flagProposal), ...assertionFindings.map(assertionProposal)] }
}

/** validation: validateSpecs report; scan: scanWorktree result; proposals: the plan's. */
export const candidateDecision = ({ validation, scan, assertionFindings = [], secretFindings = [], proposals = [] }) => {
  if (validation?.ok !== true) return failed(`validate: ${(validation?.errors ?? ['not run']).join('; ')}`, proposals)
  if (scan?.ok !== true) return failed(`scan: ${(scan?.errors ?? ['not run']).join('; ')}`, proposals)
  if (secretFindings.length > 0) return failed(`the candidate's patch holds a credential (${secretFindings.join(', ')})`, proposals)
  if (flagsOf(scan).length > 0 || assertionFindings.length > 0) return proposalOnly({ scan, assertionFindings, proposals })
  return { status: 'candidate', proposals }
}

const logsOf = (runs) => runs.map((r) => r.log).filter(Boolean)

const localRunsFailure = (localRuns, revision) => {
  if (!localRuns || !Array.isArray(localRuns.runs)) return { reason: 'no local headless run of the candidate', runs: [] }
  if (localRuns.candidateRevision !== revision) return { reason: `the local runs are not of the candidate ${revision}`, runs: localRuns.runs }
  const red = localRuns.runs.find((r) => r.green !== true)
  if (red) return { reason: `local headless run ${red.n} red: ${red.reason}`, runs: localRuns.runs }
  const clean = localRuns.runs.length
  return clean < REQUIRED_LOCAL_RUNS ? { reason: `local headless runs: ${clean} of ${REQUIRED_LOCAL_RUNS} clean`, runs: localRuns.runs } : null
}

/** candidateDecision plus localRuns: { candidateRevision, runs: [{ n, exitCode, green, reason, log }] } (local-run). */
export const draftDecision = ({ localRuns, ...input }) => {
  const candidate = candidateDecision(input)
  if (candidate.status !== 'candidate') return candidate
  const failure = localRunsFailure(localRuns, input.scan.safetyScan?.candidateRevision)
  if (failure) return failed(failure.reason, candidate.proposals, { evidence: logsOf(failure.runs) })
  return { status: 'ready', proposals: candidate.proposals, evidence: logsOf(localRuns.runs) }
}
