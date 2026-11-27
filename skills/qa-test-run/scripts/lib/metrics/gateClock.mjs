// The run's owner-wait wall clock — PURE. trace.jsonl records → seconds spent in closed owner-wait
// windows (lib/stages.mjs QA_TEST_RUN_GATE_STAGES). An owner wait still open counts 0.
import { gateSecondsOf } from '../../../../../lib/task-metrics/effort.mjs'
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { QA_TEST_RUN_GATE_STAGES } from '../stages.mjs'

export const gateWallSecondsOf = (traceRecords) => gateSecondsOf(stepsFromTrace(traceRecords), QA_TEST_RUN_GATE_STAGES)
