// Gather-time half of clearance (SPEC-outcomes "Clearance attribution"), run right after L0:
// load the open calls (outcomes/openCallsIo), fetch the green consoles of jobs with open calls
// and, for calls seen passing whose commit or Library build is unknown, their failing build's
// console (adapters/wdio-jenkins/passGather; an earlier run's saved copy first, savedConsoles),
// then reduce every console to an observation
// (outcomes/passes). The result is stored in gathered.json as `clearance` (pure data, no console
// text), so the after-extract step and `resume` work from the same facts. Never fails the run:
// an open-call load problem is a warning and leaves no open calls.
import { createHash } from 'node:crypto'
import { gatherPassConsoles, failRefs } from '../adapters/wdio-jenkins/passGather.mjs'
import { GROK_UNAVAILABLE } from '../outcomes/grokLedger.mjs'
import { loadOpenCalls } from '../outcomes/openCallsIo.mjs'
import { observationOf, passesFor } from '../outcomes/passes.mjs'
import { gatherFailConsolesSaved } from './savedConsoles.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

const failedLoad = (error) => ({
  calls: [], grok: { available: false, reason: `open calls not loaded (${error.message})`, calls: 0 }, notes: [GROK_UNAVAILABLE],
  warnings: [`open calls: not loaded (${error.message}); no clearance this run`],
})

/** Pure: each saved console (path, sha256); `savedFrom` names the earlier run it was reused from. */
export const consoleRecords = (raws) => raws.filter((r) => r.consolePath).map((r) => ({
  job: r.job, build: r.build.number, path: r.consolePath, sha256: sha256(r.consoleText), ...(r.savedFrom ? { savedFrom: r.savedFrom } : {}),
}))
const notRead = (r) => `clearance: console ${r.job}#${r.build.number} not read (${r.consoleError})`
// SPEC-outcomes "Clarified in F0": a failing build Jenkins discarded leaves the commit unknown (never guessed).
const failNote = (r) => (r.consoleErrorKind === 'discarded'
  ? `clearance: console ${r.job}#${r.build.number} discarded by Jenkins (HTTP 404); commit stays unknown, no attribution`
  : notRead(r))

/** Pure: one warning per console not read (pass consoles, then the failing builds' consoles). */
export const consoleWarnings = (passRaws, failRaws) => [
  ...passRaws.filter((r) => r.consoleError).map(notRead),
  ...failRaws.filter((r) => r.consoleError).map(failNote),
]

// A passing call's unknown commit / Library build, filled from its failing build's console.
const withFailFacts = (calls, failObservations) => calls.map((call) => {
  const obs = failObservations.find((o) => o.job === call.job && o.build === call.build)
  return obs ? { ...call, commit: call.commit ?? obs.commit, libraryVersion: call.libraryVersion ?? obs.libraryVersion } : call
})

const observe = (raws, specRoot) => raws.map((r) => observationOf(r, specRoot)).filter(Boolean)

/**
 * @param ctx { dataRoot, profile, runId, runDir, io }
 * @returns {Promise<{ openCalls, observations, grok, notes, warnings, consoles }>}
 */
export const gatherClearance = async (ctx, { snapshots, gathered }) => {
  const open = await loadOpenCalls({ dataRoot: ctx.dataRoot, profile: ctx.profile, runId: ctx.runId }).catch(failedLoad)
  const specRoot = ctx.profile.testRepo.specRoot
  const passRaws = await gatherPassConsoles(snapshots, new Set(open.calls.map((c) => c.job)), gathered.raws, ctx.io, ctx.runDir)
  const observations = observe([...gathered.raws, ...passRaws], specRoot)
  const failRaws = await gatherFailConsolesSaved(failRefs(passesFor(open.calls, observations)), ctx)
  const fetched = [...passRaws, ...failRaws]
  return {
    openCalls: withFailFacts(open.calls, observe(failRaws, specRoot)),
    observations, grok: open.grok, notes: open.notes,
    warnings: [...open.warnings, ...consoleWarnings(passRaws, failRaws)], consoles: consoleRecords(fetched),
  }
}
