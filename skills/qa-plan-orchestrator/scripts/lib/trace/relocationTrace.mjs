import { nowIso } from '../../../../../lib/json-io.mjs'
import { buildIoRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { resolveTraceAttempt } from '../workflowState/phaseLifecycle.mjs'

// Best-effort trace for an intentional move. The original declaration remains
// honest (`present:false`) while generic readers gain the actual durable path.
export async function recordRelocation(runDir, phaseId, from, to) {
  if (!runDir || !phaseId || !from || !to) return
  try {
    const attempt = await resolveTraceAttempt(runDir, phaseId)
    const stamp = { stage: phaseId, attempt, timestamp: nowIso() }
    await appendTrace(runDir, buildIoRecord({
      ...stamp, direction: 'out', path: from, declared: true, present: false, relocatedTo: to,
    }))
    await appendTrace(runDir, buildIoRecord({
      ...stamp, direction: 'out', path: to, declared: false, present: true,
    }))
  } catch { /* trace loss never changes the underlying move */ }
}
