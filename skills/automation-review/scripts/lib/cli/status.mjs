// Read-only views of the data root (SPEC-review-run "Commands"):
//   status [--profile p]  per profile: the latest run (state, counts, round, page, the next step: the
//                         manifest to dispatch and the RESUME command when it waits) and the lock holder
//   list [--profile p]    per profile: its runs newest first (state, counts, page)
// They read run.json, review-summary.json (public) and the lock holder file; nothing is written
// and no case file is read, so no secret can reach the line.
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { MANIFEST_FILE, resumeCommand } from '../judgment/manifest.mjs'
import { HAND_MANIFEST_FILE, handLine, handResumeLine } from '../hand/manifest.mjs'
import { REPAIR_MANIFEST_FILE } from '../judgment/repair.mjs'
import { SYNTH_MANIFEST_FILE } from '../judgment/synth.mjs'
import { SYNTH_REPAIR_MANIFEST_FILE } from '../judgment/synthRepair.mjs'
import { PROFILES_DIR } from '../runstate/loadProfile.mjs'
import { holderPath } from '../runstate/lock.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { roundCounts } from '../runstate/roundCounts.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { runFoldersNewestFirst } from './knownCandidates.mjs'
import { parseViewArgs, VIEW_USAGE } from './viewArgs.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const LIST_LIMIT = 20

const WAITING = Object.freeze({ 'awaiting-judgment': MANIFEST_FILE, 'awaiting-repair': REPAIR_MANIFEST_FILE, 'awaiting-synthesis': SYNTH_MANIFEST_FILE })
const STOPPED = Object.freeze(['gathered', 'extracted', 'decided-by-rules', 'judged', 'synthesized', 'rendered'])

const waitingManifest = (state, synthRepair) => (state === 'awaiting-synthesis' && synthRepair ? SYNTH_REPAIR_MANIFEST_FILE : WAITING[state])

/** Pure: what to do next with a run in `state` (synthRepair: the run is inside the synth repair round). */
export const nextStep = (runDir, state, { synthRepair = false } = {}) => {
  if (WAITING[state]) {
    const spawnManifest = join(runDir, waitingManifest(state, synthRepair))
    return { next: `dispatch ${spawnManifest} (one agent per request, in parallel), then run the resume command`, spawnManifest, resume: resumeCommand(runDir) }
  }
  if (STOPPED.includes(state)) return { next: 'the run stopped between steps: run the resume command', resume: resumeCommand(runDir) }
  if (state === 'awaiting-hand') {
    const spawnManifest = join(runDir, HAND_MANIFEST_FILE)
    return { next: `dispatch ${spawnManifest} (one request at a time, sequentially), then run the resume command`, spawnManifest, resume: handResumeLine(runDir) }
  }
  if (state === 'handed-off') return { next: 'handed off: run the hand check (hand) when the qa-test packets should be checked', hand: handLine(runDir) }
  if (state === 'hand-done') return { next: 'the hand check is recorded but not re-rendered: run the resume command', resume: handResumeLine(runDir) }
  if (state === 'created') return { next: 'gather never finished: start a new run' }
  return { next: null }
}

const PUBLISHED = Object.freeze(['written', 'replaced', 'unchanged'])

const runView = async (profileDir, folder) => {
  const runDir = join(profileDir, folder)
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  if (run?.apiVersion !== 'automation-review/v1') return null
  const summary = await readJsonOrNull(join(runDir, 'review-summary.json'))
  const report = join(runDir, 'report.html')
  return {
    runId: run.runId, state: run.state, reviewDate: run.reviewDate, runDir,
    // SPEC D2: the round's platform version on every run (null for a run without a round); status adds the counts.
    platformVersion: run.round?.platformVersion ?? null, roundId: run.round?.roundId ?? null,
    ...(run.round ? { round: roundCounts(run.round) } : {}),
    counts: summary?.counts ?? null, cases: Array.isArray(summary?.cases) ? summary.cases.length : null,
    page: { report: existsSync(report) ? report : null, published: PUBLISHED.includes(run.publish?.action) ? run.publish.path : null },
    warnings: Array.isArray(run.errors) ? run.errors.length : 0,
    ...nextStep(runDir, run.state, { synthRepair: Boolean(run.synthesis?.repair) }),
  }
}

const runsOf = async (profileDir, limit) => {
  const folders = runFoldersNewestFirst(await listNames(profileDir)).slice(0, limit)
  return (await Promise.all(folders.map((f) => runView(profileDir, f)))).filter(Boolean)
}

const profileIds = async (profilesDir) =>
  (await listNames(profilesDir)).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)).toSorted()

const selected = async (d, verb, argv) => {
  const parsed = parseViewArgs(verb, argv)
  if (!parsed.ok) return { error: { exitCode: 1, error: 'USAGE', errors: parsed.errors, usage: VIEW_USAGE } }
  const ids = await profileIds(d.profilesDir)
  const profile = parsed.args.profile
  if (profile !== null && !ids.includes(profile)) return { error: { exitCode: 1, error: 'UNKNOWN_PROFILE', errors: [`no profile ${profile}.json in ${d.profilesDir}`] } }
  const base = join(resolveMainRepoRoot({ cwd: HERE, env: d.env }), 'output', 'automation-review')
  return { base, ids: profile === null ? ids : [profile] }
}

const defaults = (deps) => ({ env: process.env, profilesDir: PROFILES_DIR, ...deps })

export const statusCommand = async (argv, deps = {}) => {
  const d = defaults(deps)
  const s = await selected(d, 'status', argv)
  if (s.error) return s.error
  const profiles = await Promise.all(s.ids.map(async (profile) => {
    const dir = join(s.base, profile)
    const [latest] = await runsOf(dir, LIST_LIMIT)
    return { profile, latest: latest ?? null, lock: await readJsonOrNull(holderPath(dir, profile)) }
  }))
  return { exitCode: 0, command: 'status', profiles }
}

export const listCommand = async (argv, deps = {}) => {
  const d = defaults(deps)
  const s = await selected(d, 'list', argv)
  if (s.error) return s.error
  const profiles = await Promise.all(s.ids.map(async (profile) => ({ profile, runs: await runsOf(join(s.base, profile), LIST_LIMIT) })))
  return { exitCode: 0, command: 'list', profiles }
}
