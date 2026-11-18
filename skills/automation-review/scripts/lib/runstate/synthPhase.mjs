// Synthesis phase (SPEC-judgment "Synthesis (L5)"), between judgment and the render:
//   prepareSynthPhase  judged → awaiting-synthesis: judgment/in/_synth.json + the one-request
//                      judgment/synth-manifest.json written; run.synthesis and run.versions.synth
//                      (sha8 of the synth agent file) recorded; the orchestrator dispatches it.
//   closeSynthPhase    awaiting-synthesis → synthesized: the output read and validated. A missing or
//                      invalid output is status 'unavailable' with its first error (the page shows
//                      "Pattern notes unavailable (…)"): synthesis never blocks the run and has no
//                      repair round. The `synth` phase spans dispatch (from preparedAt).
// RunSummary has no versions field, so versions.synth lives in run.json (run.versions.synth).
import { readSynthesis, prepareSynthesis } from '../judgment/synthIo.mjs'
import { SYNTH_INPUT_FILE, SYNTH_MANIFEST_FILE } from '../judgment/synth.mjs'
import { resumeCommand } from '../judgment/manifest.mjs'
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
    runDir: ctx.runDir, runId: run.runId, profileId: run.profile, ...(ctx.synthAgentPath ? { agentPath: ctx.synthAgentPath } : {}),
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
    report: { status: result.status, patternNotes: result.patternNotes.length, error: result.error },
  }
}

/** The synthesis result fields the render reads from run.json (none = a run without synthesis). */
export const storedSynthesis = (run) => (run.synthesis?.status
  ? { status: run.synthesis.status, patternNotes: run.synthesis.patternNotes ?? [], headline: run.synthesis.headline ?? null, error: run.synthesis.error ?? null }
  : undefined)
