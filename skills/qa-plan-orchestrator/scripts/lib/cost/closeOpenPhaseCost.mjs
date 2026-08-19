import {
  buildCloseEvent,
  findOpenAttempt,
  shouldRecordClose,
} from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { appendEvent, readEvents } from './costTrackerHookRunDir.mjs'

export async function closeOpenPhaseCost({ runDir, phaseId, timestamp } = {}) {
  if (!runDir || !phaseId) return
  const events = await readEvents(runDir)
  const attempt = findOpenAttempt(events, phaseId)
  if (attempt == null) return
  if (!shouldRecordClose(events, phaseId, attempt)) return
  await appendEvent(runDir, buildCloseEvent({
    stage: phaseId,
    attempt,
    timestamp: timestamp ?? new Date().toISOString(),
  }))
}
