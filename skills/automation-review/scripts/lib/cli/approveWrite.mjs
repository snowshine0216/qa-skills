// What `approve` writes after the gate (SPEC-handoff "approve", SPEC-actions F3):
//   recordAndRegenerate  handed-off run: append the approvals, regenerate the packets and QUEUE.md (action
//                        files under handoff/jira and handoff/fix kept), save run.json, re-render in place.
//   recordOnly           awaiting-hand / re-rendered run (jira / fix only): append the approvals and re-render
//                        in place. handoff/ is not rebuilt and run.json is not written, so the hand check's
//                        packets, hand/ folder, manifest and its recorded sha256 stay exactly as hand left them
//                        (a failed re-render too: RENDER_FAILED, the approval kept, run.json untouched).
// Both re-render with runstate/inPlaceRender.mjs reRenderPublished: the state kept, then the publish copy refreshed
// (`publish` in the body; a failed copy is exit 2 PUBLISH_FAILED with the approval kept; run.json not written for it).
import { appendApprovals } from '../handoff/io.mjs'
import { refreshHandoff } from '../runstate/handoffPhase.mjs'
import { reRenderPublished, withPublish } from '../runstate/inPlaceRender.mjs'
import { saveRun } from '../runstate/runFolder.mjs'
import { permissionPatterns } from './handoffStep.mjs'

const TARGET_OF = Object.freeze({ diagnose: 'diagnose', jira: 'jira', 'hand-action': 'qa-test', fix: 'fix' })
const NEEDS = Object.freeze({
  diagnose: 'diagnose needs a hand-confirmed FAIL PRODUCT verdict',
  jira: 'jira needs a hand-confirmed FAIL PRODUCT verdict',
  'hand-action': 'qa-test takes POSSIBLE PROD cases not hand-checked yet',
  fix: 'fix takes SCRIPT cases with a resolved spec, build and error',
})

const packetLines = (entries, ids) => entries
  .filter((e) => ids.includes(e.caseIds[0]))
  .map((e) => ({ target: e.target, caseId: e.caseIds[0], ready: e.ready, waitingFor: e.waitingFor }))

const missingWarnings = (entries, ids, kind) => ids
  .filter((id) => !entries.some((e) => e.caseIds[0] === id && e.target === TARGET_OF[kind]))
  .map((id) => `no ${TARGET_OF[kind]} packet for ${id} yet (${NEEDS[kind]}); the approval is recorded`)

const packetReport = (r, ids, kind, scope) => (scope === 'earlier'
  ? { packets: [], notes: [`hand-action approval for an open call of an earlier run: hand on ${r.run.runId} uses it for that TC`] }
  : { packets: packetLines(r.entries, ids), warnings: missingWarnings(r.entries, ids, kind) })

const append = async (dataRoot, records) => {
  const appended = await appendApprovals(dataRoot, records)
  return appended.ok ? appended : { error: { exitCode: 1, error: 'INVALID_APPROVAL', path: appended.path, errors: appended.errors } }
}

const renderedBody = async ({ ctx, run, path, ids, save }, body) => {
  const rendered = await reRenderPublished(ctx, run, save)
  if (rendered.error) return { error: { ...rendered.error, state: run.state, approved: ids, path } }
  return { state: run.state, path, body: withPublish(body, rendered) }
}

export const recordAndRegenerate = async ({ ctx, run, args, scope, dataRoot, records }) => {
  const pack = await permissionPatterns(ctx)
  if (!pack.ok) return { error: pack.body }
  const appended = await append(dataRoot, records)
  if (appended.error) return appended
  const ids = records.map((a) => a.caseId)
  const r = await refreshHandoff({ ...ctx, run }, run, { patterns: pack.patterns })
  if (r.error) return { error: { ...r.error, path: appended.path, approved: ids } }
  const saved = await saveRun(ctx, r.run)
  const { packets, warnings = [], notes } = packetReport(r, ids, args.for, scope)
  return renderedBody({ ctx, run: saved, path: appended.path, ids, save: true }, {
    packets, handoff: r.report, ...(notes ? { notes } : {}), ...(warnings.length > 0 ? { warnings } : {}),
  })
}

export const recordOnly = async ({ ctx, run, dataRoot, records }) => {
  const appended = await append(dataRoot, records)
  if (appended.error) return appended
  const note = `run is ${run.state}: handoff/ is not rebuilt (the hand check's packets and manifest stay as they are); the report is re-rendered`
  return renderedBody({ ctx, run, path: appended.path, ids: records.map((a) => a.caseId), save: false }, { packets: [], notes: [note] })
}
