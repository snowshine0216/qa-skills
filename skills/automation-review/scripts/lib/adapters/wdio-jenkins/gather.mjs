// L0 Gather (SPEC-wdio-jenkins-adapter items 1–4). All I/O goes through `io`:
//   io.jenkins.viewSnapshot(view) → view-snapshot JSON
//   io.jenkins.console(job, n)    → console text (throws on failure; error.kind, e.g. 'discarded', kept as consoleErrorKind)
//   io.jenkins.build(job, n)      → build JSON { number, url, result, timestamp } (roundGather.mjs)
//   io.git (optional)             → spec sources at the test-repo commit (specSources.mjs)
//   io.fs.writeText(absPath, text)
import { join } from 'node:path'
import { snapshotFromJenkins } from './snapshot.mjs'
import { gatherSpecSources } from './specSources.mjs'
import { gatherSpectre } from './spectreGather.mjs'

const mapSeries = (items, fn) =>
  items.reduce(async (acc, item) => [...(await acc), await fn(item)], Promise.resolve([]))

export const consoleFile = (job, number) => `evidence/_consoles/${String(job).replace(/[^A-Za-z0-9_-]/g, '_')}_${number}.txt`

export const snapshotViews = async (profile, io) => {
  const perView = await mapSeries(profile.sources, async (s) => snapshotFromJenkins(await io.jenkins.viewSnapshot(s.name), { source: s.name }))
  return perView.flat()
}

const fetchConsole = async (io, runDir, job, number) => {
  try {
    const text = await io.jenkins.console(job, number)
    const consolePath = consoleFile(job, number)
    await io.fs.writeText(join(runDir, consolePath), text)
    return { consolePath, consoleText: text, consoleError: null }
  } catch (error) {
    return { consolePath: null, consoleText: null, consoleError: error.message, consoleErrorKind: error.kind ?? null }
  }
}

/** One job ref `{ job, source, parent, build }` → RawFailure (console saved or its error recorded). */
export const gatherJob = async (ref, io, runDir) => ({ ...ref, ...(await fetchConsole(io, runDir, ref.job, ref.build.number)) })

/**
 * The round's failing builds (round.mjs / roundJobs.mjs reviewRefs), gathered in order: each console is saved, then
 * spec sources (io.git) and, with io.spectre and options.runId, the Spectre images of screenshot mismatches.
 * options.recoverShot supplies an earlier run's saved shot when a Spectre GET fails. A multijob is never a ref:
 * `children` and `triggerFailures` stay empty (the fields keep the shape older runs have).
 */
export const gatherRun = async (refs, profile, io, runDir, options = {}) => {
  const consoles = await mapSeries(refs, (ref) => gatherJob(ref, io, runDir))
  const sourced = io.git ? await gatherSpecSources(consoles, profile, io, runDir) : consoles
  const raws = io.spectre && options.runId ? await gatherSpectre(sourced, io, runDir, options.runId, { recover: options.recoverShot }) : sourced
  return { raws, children: [], triggerFailures: [] }
}
