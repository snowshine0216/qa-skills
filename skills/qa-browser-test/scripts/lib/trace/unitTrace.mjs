// The unit grain — qa-browser-test's real unit of work.
//
// One `execution` stage dispatches dozens of scenario units, so a stage-level
// trace reports the most expensive part of the run as a single row. The grain
// here is plan decision 4: `step` records carrying a `unit` field, plus ONE
// `llm` record per unit. Reusing the two existing kinds rather than minting a
// sixth keeps schema_version at 1 and keeps both reducers identical; promoting
// `unit` to its own kind later is additive, whereas renaming one after data has
// accrued needs a migration of every run on disk.
//
// NO RECEIPTS (parent plan decision 7). Every field below is read off artifacts
// the pipeline already writes — scenarios/<id>/{meta,usage,result}.json — and
// never from something a subagent was asked to report about itself. A subagent
// that mis-states its own model or token count is indistinguishable from one
// that is telling the truth; a file the commit path wrote is not.
//
// TWO NUMBERS THAT LOOK LIKE ONE. The envelope `attempt` is the STAGE attempt,
// because that is the key the completeness gate joins the trace to events.jsonl
// on. A unit's own retry counter — the `generation` markUnitDispatched books
// against — is a different number entirely, and rides in `unit_generation` so
// neither is lost and neither is mistaken for the other.
import { join } from 'node:path'
import { readJson, nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildLlmRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { promptSidecarPath } from '../../../../../lib/run-trace/llm.mjs'
import { measured, unmeasurable } from '../../../../../lib/run-trace/schema.mjs'
import { objectContainerDir, scenarioContainerDir } from '../unit-commit/unitContainer.mjs'
import { resolveStageAttempt } from './stageAttempt.mjs'
import { recordUnitObservedOutputs } from './observedIo.mjs'
import { unitCallId } from './unitCallIdentity.mjs'

export { unitCallId } from './unitCallIdentity.mjs'

export const UNIT_DISPATCH_STEP = 'unit_dispatch'
export const UNIT_COMMIT_STEP = 'unit_commit'

const NO_USAGE = 'no usage.json in the unit container, so nothing ever counted this unit’s tokens'
const VERDICT_ELSEWHERE = 'scenario pass/fail/blocked is deliberately out of the trace (plan decision 11); '
  + 'the run’s own account of it is final_report.md and the re-verification report'

/** Pure: the stage a unit of this kind belongs to. */
export const stageForUnitKind = (kind) => (kind === 'object' ? 'object_creation' : 'execution')

const containerFor = (runDir, kind, unitId) => (kind === 'object'
  ? objectContainerDir(runDir, unitId)
  : scenarioContainerDir(runDir, unitId))

/**
 * Pure: a `step` record for one unit.
 *
 * `unit` is omitted rather than nulled when absent, so an ordinary step record
 * written anywhere else in the pipeline keeps exactly the bytes it has today.
 */
export function buildUnitStepRecord({ runId, stage, attempt, unit, generation, name, status, reason, timestamp, durationMs } = {}) {
  const base = buildStepRecord({ runId, stage, attempt, name, status, reason, timestamp, durationMs })
  if (!unit) return base
  return { ...base, unit, unit_generation: Number.isInteger(generation) ? generation : null }
}

// A sidecar whose estimator never ran reports every counter as 0. That is NOT a
// measurement of zero — it is the absence of a measurement, and the two must not
// collapse: one says the call was free, the other says nobody looked.
function classifyUnitTokens(usage) {
  if (!usage) return unmeasurable(NO_USAGE)
  if (usage.tokens_source === 'estimator_skipped') {
    const why = usage.skip_reason ? ` (${usage.skip_reason})` : ''
    return unmeasurable(`the unit usage sidecar records tokens_source=estimator_skipped${why}; no token count was ever produced for this unit`)
  }
  return measured({
    input: Number(usage.input_tokens) || 0,
    output: Number(usage.output_tokens) || 0,
    cache_read: Number(usage.cache_read_tokens) || 0,
    cache_creation: Number(usage.cache_creation_tokens) || 0,
  })
}

/**
 * Pure: the call id for one unit's subagent call.
 *
 * Deliberately NOT llm.mjs's deriveCallId. That one keys on the output file's
 * BASENAME, which is correct when each call writes a distinctly-named artifact
 * — and catastrophic here, because every unit's output is `result.json`, so all
 * of a run's units would fold into a single call. A unit container distinguishes
 * its calls by DIRECTORY, so the unit id is the key.
 */
/** Pure: the one `llm` record for a unit, folded from its container. */
export function buildUnitLlmRecord({ runId, stage, attempt, unit, runDir, meta, usage, timestamp } = {}) {
  const generation = Number.isInteger(meta?.attempt) ? meta.attempt : null
  const resultPath = meta?.result_path ? join(runDir ?? '', meta.result_path) : null

  const record = {
    ...buildLlmRecord({
      runId,
      stage,
      attempt,
      timestamp,
      callId: unitCallId({ stage, attempt, unit, generation }),
      lifecycle: 'completed',
      agentName: meta?.agent_name ?? null,
      model: usage?.model ?? unmeasurable(`${NO_USAGE}, so its model is unknown`),
      modelSource: usage?.model ? 'unit_usage_sidecar' : null,
      outputPath: resultPath,
      // The prompt this unit's subagent was handed. A unit's planned output IS its
      // result.json — the exec manifest's `output_file` is
      // `scenarios/<unit>/result.json` — so llmTrace.mjs's sidecar for that call
      // lands inside this container, and promptSidecarPath derives the same name
      // from the same path on both sides. Null when the container names no result
      // path: a derived `null.prompt.txt` would be a path to nothing presented as
      // a fact, which is the failure the whole no-receipts rule exists to avoid.
      promptPath: resultPath ? promptSidecarPath(resultPath) : null,
      tokens: classifyUnitTokens(usage),
      tokenSource: usage?.tokens_source ?? null,
      verdict: unmeasurable(VERDICT_ELSEWHERE),
    }),
    unit,
    unit_generation: generation,
  }
  return {
    ...record,
    duration_ms: Number.isFinite(usage?.duration_ms) ? usage.duration_ms : null,
    timing_source: usage?.timing_source ?? meta?.timing_source ?? null,
  }
}

/** I/O: the three files of one unit container. Never throws; absent reads as null. */
export async function readUnitArtifacts(runDir, { kind, unitId }) {
  const dir = containerFor(runDir, kind, unitId)
  const [meta, usage, result] = await Promise.all([
    readJson(join(dir, 'meta.json'), null),
    readJson(join(dir, 'usage.json'), null),
    readJson(join(dir, 'result.json'), null),
  ])
  return { meta, usage, result }
}

/** I/O: one step record for a unit that was just booked. Never throws. */
export async function traceUnitDispatch(runDir, { kind, unitId, generation }) {
  const stage = stageForUnitKind(kind)
  await appendTrace(runDir, buildUnitStepRecord({
    stage,
    attempt: await resolveStageAttempt(runDir, stage),
    unit: unitId,
    generation,
    name: UNIT_DISPATCH_STEP,
    status: 'ok',
    timestamp: nowIso(),
  }))
}

/**
 * I/O: the step and the llm record for a unit that just committed. Never throws.
 *
 * Called AFTER the commit has written meta.json and the usage sidecar — the
 * whole point of decision 7 is that this reads what the pipeline produced, so
 * running it earlier would source nothing and record a container-shaped hole.
 *
 * The step's status is `ok` for "the commit happened", never the scenario's own
 * pass/fail: that verdict belongs to final_report.md (decision 11), and a second
 * account of it here is a second thing to keep in step.
 */
export async function traceUnitCommit(runDir, { kind, unitId }) {
  const stage = stageForUnitKind(kind)
  const attempt = await resolveStageAttempt(runDir, stage)
  const { meta, usage, result } = await readUnitArtifacts(runDir, { kind, unitId })
  const generation = Number.isInteger(meta?.attempt) ? meta.attempt : null

  await appendTrace(runDir, buildUnitStepRecord({
    stage, attempt, unit: unitId, generation, name: UNIT_COMMIT_STEP, status: 'ok', timestamp: nowIso(),
  }))
  await appendTrace(runDir, buildUnitLlmRecord({
    stage, attempt, unit: unitId, runDir, meta, usage, timestamp: nowIso(),
  }))
  // The container itself, as OBSERVED output. These three are the bulk of what a
  // run writes — 25 containers on BCIN-8194, none of them named by any io record —
  // and they cannot be declared: a unit id is not knowable before execution
  // schedules it. At commit time they have just been written, so recording them is
  // an observation rather than the guess stageDeclaredIo.mjs forbids.
  //
  // The container's three files plus the screenshots this result CITES, and none of
  // the other 249. Both halves of that choice are argued in observedIo.mjs, which owns
  // the arithmetic and is the file the next person opens to revisit it.
  await recordUnitObservedOutputs(runDir, {
    stage, attempt, unitId, dir: containerFor(runDir, kind, unitId), result,
  })
}
