// Consoles for clearance (SPEC-outcomes "Seeing a pass"). I/O through `io` only (gatherJob):
//   pass consoles  a job whose assessed build is green (SUCCESS) is fetched ONLY when it has open
//                  calls (bounded by the open-call jobs), once per job, unless already gathered
//                  as a failing job; a disabled or never-built job is never fetched;
//   fail consoles  for a call seen passing whose commit or Library build is unknown (a Grok call;
//                  an unresolved case), its failing build's console (job#build), once each.
// A console that cannot be read is recorded on the raw (consoleError), never thrown.
import { gatherJob } from './gather.mjs'

const mapSeries = (items, fn) => items.reduce(async (acc, item) => [...(await acc), await fn(item)], Promise.resolve([]))

const firstPerKey = (items, keyOf) => items.filter((x, i) => items.findIndex((y) => keyOf(y) === keyOf(x)) === i)

/** Pure: refs of green, enabled jobs with open calls that this run has not gathered yet. */
export const passRefs = (snapshots, openJobs, gatheredRaws) => {
  const gathered = new Set(gatheredRaws.map((r) => r.job))
  const green = snapshots.filter((s) => s.state !== 'disabled' && s.assessedBuild?.result === 'SUCCESS' && openJobs.has(s.job) && !gathered.has(s.job))
  return firstPerKey(green, (s) => s.job).map((s) => ({ job: s.job, source: s.source, parent: null, build: s.assessedBuild }))
}

export const gatherPassConsoles = (snapshots, openJobs, gatheredRaws, io, runDir) =>
  mapSeries(passRefs(snapshots, openJobs, gatheredRaws), (ref) => gatherJob(ref, io, runDir))

const needsFailFacts = ({ call }) => Number.isInteger(call.build) && (call.commit == null || call.libraryVersion == null)

/** Pure: refs of the failing builds whose console would fill a passing call's unknown commit or Library build. */
export const failRefs = (passing) =>
  firstPerKey(passing.filter(needsFailFacts).map(({ call }) => ({ job: call.job, source: null, parent: null, build: { number: call.build, result: null } })),
    (r) => `${r.job}#${r.build.number}`)

export const gatherFailConsoles = (refs, io, runDir) => mapSeries(refs, (ref) => gatherJob(ref, io, runDir))
