// `outcome` verbs (SPEC-outcomes "Who records what"; owner gate in SKILL.md):
//   outcome add --case <caseId> --event hand-verdict --verdict "<Test Bot verdict>" --when YYYY-MM-DD [--jira KEY] [--note "<words>"]
//     A hand check done by a person. Run only when the owner (or the person who did the check)
//     reports it, in their words. The case file must exist; under the profile lock (held → exit 2)
//     outcomes.jsonl is read (invalid → exit 1, nothing written) and one hand-verdict Outcome
//     settling that call is appended (the same verdict on the same day again adds nothing).
//     R-HAND reads it through the run history on the next run. The run of that call is then re-rendered in place
//     (handed-off, awaiting-hand or re-rendered; state, run.json and hand/ kept): a person's verdict as new as or
//     newer than the run's hand check shows in the Hand check column and drives the actions (actions/personVerdict.mjs).
//     A failed re-render is exit 1 RENDER_FAILED (the outcome kept). After it the publish copy is refreshed from the
//     new page (runstate/inPlaceRender.mjs; `publish` { path, sha256, action }); a failed copy is exit 2
//     PUBLISH_FAILED (the outcome and the new page kept).
//   outcome list [--tc <tcId>]
//     Read-only: the events of outcomes.jsonl (one TC's with --tc).
// Exit 0 ok · 1 usage / validation · 2 environment (lock held, PUBLISH_FAILED).
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { API_VERSION, parseCaseKey } from '../../../../../lib/qa-review/index.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { appendOutcomes, readOutcomes } from '../outcomes/events.mjs'
import { reRenderPublished, withPublish } from '../runstate/inPlaceRender.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { loadProfile, PROFILES_DIR } from '../runstate/loadProfile.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { caseRef, readCaseFile } from './knownCase.mjs'
import { OUTCOME_USAGE, parseOutcomeArgs } from './outcomeArgs.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const isoNow = (now) => now().toISOString().replace(/\.\d{3}Z$/, 'Z')

/** Pure: the hand-verdict Outcome a person reports for one call. */
export const handVerdictEvent = ({ caseId, caseKey, args, observedAt }) => ({
  apiVersion: API_VERSION, kind: 'Outcome', caseKey, settles: caseId, event: 'hand-verdict',
  value: { verdict: args.verdict, when: args.when, ...(args.jira ? { jira: args.jira } : {}), ...(args.note ? { note: args.note } : {}) },
  observedAt, source: { kind: 'person', ref: 'outcome add' },
})

const RENDER_STATES = Object.freeze(['handed-off', 'awaiting-hand', 're-rendered'])

// The report of the call's run, re-rendered in place with the outcome just recorded; { skipped } for a run that has no
// page to refresh yet (or none at all).
const reRenderUnsafe = async (d, dataRoot, kase) => {
  const ref = caseRef(kase.caseId)
  const runDir = join(dataRoot, 'output', 'automation-review', ref.profile, ref.folder)
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  if (!RENDER_STATES.includes(run?.state)) return { skipped: `run ${run?.runId ?? ref.folder} is ${run?.state ?? 'missing'}: report not re-rendered` }
  const loaded = await loadProfile(run.profile, d.profilesDir)
  if (!loaded.ok) return { error: { exitCode: 1, error: 'RENDER_FAILED', errors: loaded.errors ?? [loaded.error] } }
  const ctx = { runDir, run, profile: loaded.profile, clock: d.now, dataRoot, env: d.env, home: d.home, qe: d.env?.AUTOMATION_REVIEW_QE || undefined, renderRun: d.renderRun }
  return reRenderPublished(ctx, run, false)
}

const renderFailed = (error) => ({ error: { exitCode: 1, error: 'RENDER_FAILED', errors: [error.message] } })

// Any throw after the outcome is appended (the profile, the case ref, the render) is RENDER_FAILED; the outcome is kept.
const reRenderRun = (d, dataRoot, kase) => reRenderUnsafe(d, dataRoot, kase).catch(renderFailed)

const renderPart = (rendered) => {
  if (rendered.error) return rendered.error
  return rendered.skipped ? { note: rendered.skipped } : withPublish({}, rendered)
}

const invalid = (command, r) => ({ exitCode: 1, command, error: 'INVALID_OUTCOMES', path: r.path, errors: r.errors })

const addLocked = (d, dataRoot, kase, args) => async () => {
  const current = await readOutcomes(dataRoot)
  if (!current.ok) return invalid('outcome add', current)
  const event = handVerdictEvent({ caseId: kase.caseId, caseKey: kase.caseKey, args, observedAt: isoNow(d.now) })
  const appended = await appendOutcomes(dataRoot, [event])
  if (!appended.ok) return invalid('outcome add', appended)
  return {
    exitCode: 0, command: 'outcome add', path: appended.path, caseId: kase.caseId, event: 'hand-verdict', verdict: args.verdict,
    appended: appended.appended, ...(appended.appended === 0 ? { unchanged: true } : {}),
    ...renderPart(await reRenderRun(d, dataRoot, kase)),
  }
}

const add = async (d, dataRoot, args) => {
  const found = await readCaseFile(dataRoot, args.case)
  if (!found.ok) return { exitCode: 1, command: 'outcome add', error: found.error, message: found.message }
  const ref = caseRef(args.case)
  const profileDir = join(dataRoot, 'output', 'automation-review', ref.profile)
  const locked = await withProfileLock(profileDir, ref.profile, addLocked(d, dataRoot, found.kase, args))
  if (locked.held) return { exitCode: 2, command: 'outcome add', error: 'LOCK_HELD', message: `profile ${ref.profile} is locked by another run`, holder: locked.holder }
  return locked.value
}

const list = async (dataRoot, args) => {
  const current = await readOutcomes(dataRoot)
  if (!current.ok) return invalid('outcome list', current)
  const events = args.tc ? current.outcomes.filter((o) => parseCaseKey(o.caseKey)?.tcId === args.tc) : current.outcomes
  return { exitCode: 0, command: 'outcome list', path: current.path, exists: current.exists, ...(args.tc ? { tc: args.tc } : {}), count: events.length, events }
}

export const outcomeCommand = async (argv, deps = {}) => {
  const d = { env: process.env, now: () => new Date(), home: homedir(), profilesDir: PROFILES_DIR, ...deps }
  const parsed = parseOutcomeArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'outcome', error: 'USAGE', errors: parsed.errors, usage: OUTCOME_USAGE }
  const dataRoot = resolveMainRepoRoot({ cwd: HERE, env: d.env })
  return parsed.verb === 'add' ? add(d, dataRoot, parsed.args) : list(dataRoot, parsed.args)
}
