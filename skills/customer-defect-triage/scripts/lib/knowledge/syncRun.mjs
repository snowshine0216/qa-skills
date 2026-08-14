import { appendKnowledgeEvent, operationalSyncedEvent } from './events.mjs'
import { syncClosedRecord } from './inventory.mjs'

export const syncRun = async ({ record, outputRoot }, deps) => {
  const result = await syncClosedRecord({ record, outputRoot }, deps)
  await appendKnowledgeEvent({
    outputRoot,
    issueKey: record.issueKey,
    event: operationalSyncedEvent({
      issueKey: record.issueKey,
      lifecycleGeneration: record.lifecycleGeneration,
      closureRevision: record.closureRevision,
    }),
  }, deps)
  return result
}
