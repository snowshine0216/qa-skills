// Seeing a pass (SPEC-outcomes "Clearance attribution"). Pure.
// observationOf: what one gathered build's console says — the specs that ran (last reporter
// status), the failed list, the test-repo commit and the Library version. A build is `completed`
// when Jenkins finished it with SUCCESS / UNSTABLE / FAILURE and the suite printed its test-case
// summary; it is `uncertain` when a failed-list token could not be expanded to TC ids.
// seesPass: a TC passes in this run only when its spec ran in a completed, certain, later build of
// the same job, its spec's last status is PASSED (or FAILED with other TCs listed for it: a crashed
// spec lists none), and the TC is not in that build's failed list. No spec, no evidence.
import { parseCheckouts, testRepoCommit } from '../adapters/wdio-jenkins/parse/checkout.mjs'
import { parseEnvLine } from '../adapters/wdio-jenkins/parse/envLine.mjs'
import { parseFailedSpecFiles } from '../adapters/wdio-jenkins/parse/failedSpecFiles.mjs'
import { parseSpecRuns } from '../adapters/wdio-jenkins/parse/specRuns.mjs'
import { parseVersions } from '../adapters/wdio-jenkins/parse/versions.mjs'
import { normalizeSpecPath } from '../adapters/wdio-jenkins/specPath.mjs'

export const COMPLETED_RESULTS = Object.freeze(['SUCCESS', 'UNSTABLE', 'FAILURE'])

const unique = (items) => [...new Set(items)]

const failedFacts = (text, specRoot, knownFull) => {
  const failed = parseFailedSpecFiles(text)
  return {
    failedTcIds: unique([...failed.failedTestCases, ...failed.bySpec.flatMap((b) => b.tcIds)]).sort(),
    failedSpecs: unique(failed.bySpec.map((b) => normalizeSpecPath(b.spec, specRoot, knownFull)).filter(Boolean)).sort(),
    uncertain: failed.unexpanded.length > 0,
  }
}

/** @returns observation | null (no console text) */
export const observationOf = (raw, specRoot) => {
  const text = raw.consoleText
  if (typeof text !== 'string' || text.trim() === '') return null
  const runs = parseSpecRuns(text)
  const specs = runs.specs.map((s) => ({ path: normalizeSpecPath(s.spec, specRoot), status: s.status })).filter((s) => s.path)
  const facts = failedFacts(text, specRoot, specs.map((s) => s.path))
  const result = raw.build?.result ?? null
  return {
    job: raw.job, build: raw.build?.number ?? null, result,
    completed: raw.build?.building !== true && COMPLETED_RESULTS.includes(result) && runs.summary !== null,
    uncertain: facts.uncertain, specs, failedTcIds: facts.failedTcIds, failedSpecs: facts.failedSpecs,
    commit: testRepoCommit(parseCheckouts(text), parseEnvLine(text)?.branch)?.sha ?? null,
    libraryVersion: parseVersions(text).library?.value ?? null,
  }
}

const stripRoot = (path) => String(path).replace(/^\/+/, '').replace(/^(?:.*?\/)?(?=specs\/)/, '')

/** The spec path and a call's spec name the same file: equal, or one ends with the other's whole segments. */
export const sameSpec = (callSpec, ranPath) => {
  if (typeof callSpec !== 'string' || callSpec.trim() === '') return false
  const a = stripRoot(callSpec)
  const b = stripRoot(ranPath)
  return a === b || b.endsWith(`/${a}`)
}

const isLater = (call, obs) => !Number.isInteger(call.build) || (Number.isInteger(obs.build) && obs.build > call.build)

const specFinished = (spec, obs) => spec.status === 'PASSED' || (spec.status === 'FAILED' && obs.failedSpecs.includes(spec.path))

/** Pure: does `obs` show `call`'s TC passing? */
export const seesPass = (call, obs) => {
  if (obs?.job !== call.job || !obs.completed || obs.uncertain || !isLater(call, obs)) return false
  const spec = obs.specs.find((s) => sameSpec(call.spec, s.path))
  return Boolean(spec) && specFinished(spec, obs) && !obs.failedTcIds.includes(call.tcId)
}

/** Each call with the first observation that shows its pass; calls with no evidence are dropped. */
export const passesFor = (calls, observations) => calls.flatMap((call) => {
  const pass = observations.find((obs) => seesPass(call, obs))
  return pass ? [{ call, pass }] : []
})
