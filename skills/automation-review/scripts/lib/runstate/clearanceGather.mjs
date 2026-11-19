// Gather-time half of clearance (SPEC-outcomes "Clearance attribution"), run right after L0:
// load the open calls (outcomes/openCallsIo), fetch the green consoles of jobs with open calls
// and, for calls seen passing whose commit or Library build is unknown, their failing build's
// console (adapters/wdio-jenkins/passGather), then reduce every console to an observation
// (outcomes/passes). The result is stored in gathered.json as `clearance` (pure data, no console
// text), so the after-extract step and `resume` work from the same facts. Never fails the run:
// an open-call load problem is a warning and leaves no open calls.
import { createHash } from 'node:crypto'
import { gatherFailConsoles, gatherPassConsoles, failRefs } from '../adapters/wdio-jenkins/passGather.mjs'
import { GROK_UNAVAILABLE } from '../outcomes/grokLedger.mjs'
import { loadOpenCalls } from '../outcomes/openCallsIo.mjs'
import { observationOf, passesFor } from '../outcomes/passes.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

const failedLoad = (error) => ({
  calls: [], grok: { available: false, reason: `open calls not loaded (${error.message})`, calls: 0 }, notes: [GROK_UNAVAILABLE],
  warnings: [`open calls: not loaded (${error.message}); no clearance this run`],
})

const consoleRecords = (raws) => raws.filter((r) => r.consolePath).map((r) => ({ job: r.job, build: r.build.number, path: r.consolePath, sha256: sha256(r.consoleText) }))
const consoleWarnings = (raws) => raws.filter((r) => r.consoleError).map((r) => `clearance: console ${r.job}#${r.build.number} not read (${r.consoleError})`)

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
  const failRaws = await gatherFailConsoles(failRefs(passesFor(open.calls, observations)), ctx.io, ctx.runDir)
  const fetched = [...passRaws, ...failRaws]
  return {
    openCalls: withFailFacts(open.calls, observe(failRaws, specRoot)),
    observations, grok: open.grok, notes: open.notes,
    warnings: [...open.warnings, ...consoleWarnings(fetched)], consoles: consoleRecords(fetched),
  }
}
