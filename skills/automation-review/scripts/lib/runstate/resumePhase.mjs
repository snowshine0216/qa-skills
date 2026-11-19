// Resume of the judgment (SPEC-judgment "Validation on resume"): awaiting-judgment or
// awaiting-repair → validate every judge output against its frozen input, then either
//   - outputs-missing: round 1: no output at all; repair round: any repair output still missing
//     (a partial dispatch). Reported (exit 1); no state change, so the repair round is not used up.
//   - repair: from awaiting-judgment, a missing or invalid output → the one repair round. Crash-safe
//     order: judgment/repair/manifest.json (the real errors), then run.json saved as awaiting-repair,
//     then the invalid outputs moved aside; an awaiting-repair resume finishes any move left undone.
//   - judged: every output valid, or the repair round is over (still invalid → G4); guard +
//     assembly (judgment/apply.mjs), cases written back, the `judge` phase recorded from
//     run.judgment.preparedAt, state judged.
// ctx.finalize (awaiting-repair only; the caller refuses it elsewhere): no outputs-missing stop;
// every repair request still missing ("repair output missing") gets G4, an invalid one G4 per
// failing case (apply.mjs), then judged.
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { applyJudgment } from '../judgment/apply.mjs'
import { MANIFEST_FILE } from '../judgment/manifest.mjs'
import { checkRequests, finishRepairMoves, moveOutputsAside, writeRepairManifest } from '../judgment/outputIo.mjs'
import { REPAIR_MANIFEST_FILE, failingRequests } from '../judgment/repair.mjs'
import { readCases, readJsonOrNull } from './runFiles.mjs'
import { saveRun, writeJsonAtomic } from './runFolder.mjs'
import { addErrors, addPhase, transition, withFields } from './state.mjs'
import { phaseTracer } from './measure.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

const advance = (run, to, at) => {
  const next = transition(run, to, at)
  if (!next.ok) throw new Error(next.error)
  return next.run
}

const repairMessage = (runDir, scope, missing) => (missing === scope.length
  ? `none of the ${scope.length} repair outputs exist: dispatch ${join(runDir, REPAIR_MANIFEST_FILE)} first, then run resume again (nothing changed)`
  : `${missing} of the ${scope.length} repair outputs are missing: dispatch the rest of ${join(runDir, REPAIR_MANIFEST_FILE)}, then run resume again, or resume --finalize to close the round (nothing changed)`)

const outputsMissing = (runDir, scope, file) => {
  const missing = scope.filter((c) => !c.present).length
  return {
    kind: 'outputs-missing', requests: scope.length, missing, manifest: join(runDir, file),
    message: file === MANIFEST_FILE
      ? `none of the ${scope.length} judge outputs exist under judgment/out/: dispatch ${join(runDir, file)} first, then run resume again (nothing changed; the repair round is not used up)`
      : repairMessage(runDir, scope, missing),
  }
}

// After the repair round a missing output is reported as such in the G4 note.
const repairMissing = (c) => ({ ...c, validation: { ok: false, errors: ['repair output missing'], cases: {} } })

const repairRound = async (ctx, run, failing) => {
  const { manifestPath } = await writeRepairManifest({ runDir: ctx.runDir, runId: run.runId, failing })
  const repair = { preparedAt: isoNow(ctx.clock), manifest: REPAIR_MANIFEST_FILE, requests: failing.length, clusters: failing.map((c) => c.request.cluster) }
  const next = await saveRun(ctx, advance(withFields(run, { judgment: { ...run.judgment, repair } }), 'awaiting-repair', isoNow(ctx.clock)))
  await moveOutputsAside(ctx.runDir, failing)
  const counts = { requests: failing.length, missing: failing.filter((c) => !c.present).length, invalid: failing.filter((c) => c.present).length }
  return { kind: 'repair', run: next, spawnManifest: manifestPath, repair: { ...counts, manifest: manifestPath } }
}

const judged = async (ctx, run, checked) => {
  const decidedAt = isoNow(ctx.clock)
  const out = applyJudgment({ cases: await readCases(ctx.runDir), checked, decidedAt })
  await Promise.all(out.cases.map((k) => writeJsonAtomic(join(ctx.runDir, 'cases', `${slug(k.caseId)}.json`), k)))
  const stats = { ...out.stats, repaired: run.judgment?.repair?.requests ?? 0, ...(ctx.finalize ? { finalized: true } : {}) }
  const phase = { name: 'judge', startedAt: run.judgment?.preparedAt ?? decidedAt, endedAt: isoNow(ctx.clock) }
  phaseTracer(ctx.runDir, run.runId)('judge', 'close', phase.endedAt)
  const recorded = withFields(addErrors(addPhase(run, phase), out.errors), { judgment: { ...run.judgment, judgedAt: decidedAt, stats } })
  return { kind: 'judged', run: advance(recorded, 'judged', isoNow(ctx.clock)), stats }
}

/**
 * @param {{ runDir, clock, finalize? }} ctx
 * @returns {Promise<{ kind: 'outputs-missing'|'repair'|'judged'|'error', … }>}
 */
export const resumeJudgment = async (ctx, run) => {
  const manifest = await readJsonOrNull(join(ctx.runDir, MANIFEST_FILE))
  if (!Array.isArray(manifest?.requests)) return { kind: 'error', error: 'NO_MANIFEST', message: `${MANIFEST_FILE} missing or unreadable` }
  if (run.state === 'awaiting-repair') await finishRepairMoves(ctx.runDir)
  const read = await checkRequests(ctx.runDir, manifest.requests)
  if (read.errors) return { kind: 'error', error: 'INVALID_RUN_FILES', errors: read.errors }
  const { checked } = read
  if (run.state === 'awaiting-judgment') {
    if (checked.every((c) => !c.present)) return outputsMissing(ctx.runDir, checked, MANIFEST_FILE)
    const failing = failingRequests(checked)
    if (failing.length > 0) return repairRound(ctx, run, failing)
    return judged(ctx, run, checked)
  }
  const inRepair = new Set(run.judgment?.repair?.clusters ?? [])
  const repaired = checked.filter((c) => inRepair.has(c.request.cluster))
  if (!ctx.finalize && repaired.some((c) => !c.present)) return outputsMissing(ctx.runDir, repaired, REPAIR_MANIFEST_FILE)
  return judged(ctx, run, checked.map((c) => (inRepair.has(c.request.cluster) && !c.present ? repairMissing(c) : c)))
}
