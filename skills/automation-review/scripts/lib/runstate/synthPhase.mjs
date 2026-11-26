// Synthesis phase (SPEC-judgment "Synthesis (L5)"), between judgment and the render:
//   prepareSynthPhase  judged → awaiting-synthesis: judgment/in/_synth.json + the one-request
//                      judgment/synth-manifest.json written; run.synthesis and run.versions.synth
//                      (sha8 of the synth agent file) recorded; the orchestrator dispatches it.
//   resumeSynthPhase   awaiting-synthesis on resume: a valid output closes; a missing or invalid
//                      first output gets the ONE repair round (judgment/repair/synth-manifest.json
//                      with every error, run.synthesis.repair saved, then the output moved aside:
//                      crash-safe, as the judge repair). Inside the round a missing output waits
//                      (outputs-missing, nothing changed) unless --finalize; anything else closes.
//                      --finalize before the round closes at once (no dispatch is possible).
//   closeSynthPhase    awaiting-synthesis → synthesized: the output read and validated. A missing or
//                      invalid output is status 'unavailable' with its first error (the page shows
//                      "Pattern notes unavailable (…)"). The `synth` phase spans dispatch (from
//                      preparedAt) and any repair.
// RunSummary has no versions field, so versions.synth lives in run.json (run.versions.synth).
import { join } from 'node:path'
import { checkSynthOutput, finishSynthMove, moveSynthAside, readSynthesis, prepareSynthesis, writeSynthRepairManifest } from '../judgment/synthIo.mjs'
import { SYNTH_REPAIR_MANIFEST_FILE } from '../judgment/synthRepair.mjs'
import { SYNTH_INPUT_FILE, SYNTH_MANIFEST_FILE } from '../judgment/synth.mjs'
import { resumeCommand } from '../judgment/manifest.mjs'
import { saveRun } from './runFolder.mjs'
import { addErrors, addPhase, transition, withFields } from './state.mjs'
import { phaseTracer } from './measure.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

const advance = (run, to, at) => {
  const next = transition(run, to, at)
  if (!next.ok) throw new Error(next.error)
  return next.run
}

/**
 * @param {{ runDir, clock, synthAgentPath? }} ctx
 * @returns {Promise<{ run, spawnManifest, resume, report: { manifest, decisions, previousRunId, versions } }>}
 */
export const prepareSynthPhase = async (ctx, run) => {
  const preparedAt = isoNow(ctx.clock)
  phaseTracer(ctx.runDir, run.runId)('synth', 'open', preparedAt)
  const prepared = await prepareSynthesis({
    runDir: ctx.runDir, runId: run.runId, profileId: run.profile, legacy: ctx.profile?.history?.legacyProfiles ?? [], ...(ctx.synthAgentPath ? { agentPath: ctx.synthAgentPath } : {}),
  })
  const synthesis = { preparedAt, manifest: SYNTH_MANIFEST_FILE, input: SYNTH_INPUT_FILE, decisions: prepared.decisions, previousRunId: prepared.previousRunId, versions: prepared.versions }
  const recorded = withFields(run, { synthesis, versions: { ...run.versions, synth: prepared.versions.synth } })
  return {
    run: advance(recorded, 'awaiting-synthesis', isoNow(ctx.clock)),
    spawnManifest: prepared.manifestPath,
    resume: resumeCommand(ctx.runDir),
    report: { manifest: prepared.manifestPath, decisions: prepared.decisions, previousRunId: prepared.previousRunId, versions: prepared.versions },
  }
}

/** @returns {Promise<{ run, report: { status, patternNotes: number, error } }>} */
export const closeSynthPhase = async (ctx, run) => {
  const result = await readSynthesis(ctx.runDir)
  const synthesizedAt = isoNow(ctx.clock)
  const phase = { name: 'synth', startedAt: run.synthesis?.preparedAt ?? synthesizedAt, endedAt: synthesizedAt }
  phaseTracer(ctx.runDir, run.runId)('synth', 'close', synthesizedAt)
  const warnings = result.status === 'ok' ? [] : [`synth: pattern notes unavailable (${result.error})`]
  const recorded = withFields(addErrors(addPhase(run, phase), warnings), { synthesis: { ...run.synthesis, synthesizedAt, ...result } })
  return {
    run: advance(recorded, 'synthesized', isoNow(ctx.clock)),
    report: { status: result.status, patternNotes: result.patternNotes.length, error: result.error, ...(run.synthesis?.repair ? { repaired: true } : {}) },
  }
}

const repairRound = async (ctx, run, check) => {
  const manifestPath = await writeSynthRepairManifest({ runDir: ctx.runDir, runId: run.runId, check })
  const repair = { preparedAt: isoNow(ctx.clock), manifest: SYNTH_REPAIR_MANIFEST_FILE, missing: !check.present, errors: check.errors.length }
  const saved = await saveRun(ctx, withFields(run, { synthesis: { ...run.synthesis, repair } }))
  if (check.present) await moveSynthAside(ctx.runDir)
  return { kind: 'repair', run: saved, spawnManifest: manifestPath, resume: resumeCommand(ctx.runDir), report: { manifest: manifestPath, missing: !check.present, errors: check.errors } }
}

const repairOutputMissing = (runDir) => {
  const manifest = join(runDir, SYNTH_REPAIR_MANIFEST_FILE)
  return { kind: 'outputs-missing', manifest, message: `the synth repair output is missing: dispatch ${manifest}, then run resume again, or resume --finalize to render without pattern notes (nothing changed)` }
}

const closed = async (ctx, run) => ({ kind: 'closed', ...(await closeSynthPhase(ctx, run)) })

/**
 * @param {{ runDir, clock, finalize?, afterStateSaved? }} ctx
 * @returns {Promise<{ kind: 'closed', run, report } | { kind: 'repair', run, spawnManifest, resume, report } | { kind: 'outputs-missing', manifest, message }>}
 */
export const resumeSynthPhase = async (ctx, run) => {
  if (run.synthesis?.repair) {
    await finishSynthMove(ctx.runDir)
    const check = await checkSynthOutput(ctx.runDir)
    return !check.present && !ctx.finalize ? repairOutputMissing(ctx.runDir) : closed(ctx, run)
  }
  if (ctx.finalize) return closed(ctx, run)
  const check = await checkSynthOutput(ctx.runDir)
  return check.ok ? closed(ctx, run) : repairRound(ctx, run, check)
}

/** The synthesis result fields the render reads from run.json (none = a run without synthesis). */
export const storedSynthesis = (run) => (run.synthesis?.status
  ? { status: run.synthesis.status, patternNotes: run.synthesis.patternNotes ?? [], headline: run.synthesis.headline ?? null, error: run.synthesis.error ?? null }
  : undefined)
