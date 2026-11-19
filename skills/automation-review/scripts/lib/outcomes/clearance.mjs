// Clearance attribution (SPEC-outcomes "Clearance attribution"). Pure.
// For each open call seen passing in this run that has no clearance event yet (one event per
// call, ever: a later pass adds nothing), plan the read-only git query
// `git log <failCommit>..<passCommit> -- <spec> <helpers>`, then build the clearance Outcome.
// specChanged: [] when both commits are equal, the git answer otherwise; null when a commit is
// unknown or git failed. productVersion = the Library builds of the failing call and the pass.
// The attribution comes from lib/qa-review attributionOf (null when an input is unknown).
import { API_VERSION, attributionOf } from '../../../../../lib/qa-review/index.mjs'
import { passesFor, sameSpec } from './passes.mjs'

const SHA = /^[0-9a-f]{7,40}$/i
const isSha = (v) => typeof v === 'string' && SHA.test(v)

const pathsFor = (call, pass) => {
  if (Array.isArray(call.paths) && call.paths.length > 0) return call.paths
  const ran = pass.specs.find((s) => sameSpec(call.spec, s.path))
  return ran ? [ran.path] : null
}

/** { from, to, paths } for the spec-change query, or null when it cannot be asked. */
export const gitQueryOf = (call, pass) => {
  const paths = pathsFor(call, pass)
  if (!isSha(call.commit) || !isSha(pass.commit) || !paths) return null
  return { from: call.commit, to: pass.commit, paths }
}

/** The changed paths: [] for the same commit, the git answer (a list) otherwise, else null. */
export const specChangedOf = (query, answer) => {
  if (!query) return null
  if (query.from === query.to) return []
  return Array.isArray(answer) ? answer : null
}

const valueOf = ({ call, pass, specChanged, runId, baseline }) => {
  const productVersion = { from: call.libraryVersion ?? null, to: pass.libraryVersion ?? null }
  return {
    call: call.id, callClass: call.class, failRun: call.runId ?? `grok:${call.reviewDate}`, passRun: runId,
    failBuild: { job: call.job, number: call.build ?? null }, passBuild: { job: pass.job, number: pass.build },
    failCommit: isSha(call.commit) ? call.commit : null, passCommit: isSha(pass.commit) ? pass.commit : null,
    specChanged, productVersion, attribution: attributionOf(specChanged, productVersion),
    ...(baseline ? { baseline } : {}),
  }
}

/** The clearance Outcome for one (open call, pass); baseline (T22b) only for an areview IMAGE call. A Grok call has no caseId: settles is null. */
export const clearanceEvent = ({ call, pass, specChanged, runId, observedAt, baseline }) => ({
  apiVersion: API_VERSION, kind: 'Outcome', caseKey: call.caseKey, settles: call.origin === 'areview' ? call.id : null,
  event: 'clearance', value: valueOf({ call, pass, specChanged, runId, baseline }), observedAt, source: { kind: 'review-run', ref: runId },
})

const clearedCalls = (outcomes) => new Set(outcomes.filter((o) => o.event === 'clearance').map((o) => o.value?.call))

/** [{ call, pass, query }] for open calls seen passing with no clearance event yet. */
export const planClearance = ({ openCalls, observations, outcomes }) => {
  const done = clearedCalls(outcomes)
  return passesFor(openCalls.filter((c) => !done.has(c.id)), observations).map(({ call, pass }) => ({ call, pass, query: gitQueryOf(call, pass) }))
}
