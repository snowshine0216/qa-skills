import { createJourneyJournal } from '../../../../../tools/knowledge-dashboard/lib/journeyJournal.mjs'

const eventId = ({ batchKey, artifactId }) => `processing:${batchKey}:${artifactId}`

export const createProcessingJournal = ({ stateRoot, now }) => {
  const journal = createJourneyJournal(`${stateRoot}/journal`, { now })
  const complete = async ({ runId, batchKey, processorId, input, outputs }) => journal.append({
    event_id: eventId({ batchKey, artifactId: input.artifact_id }), type: 'processing.completed', actor: processorId,
    summary: `Processed ${input.artifact_id}`, run_id: runId, artifact_id: input.artifact_id,
    artifact_digest: input.artifact_digest, output_evidence: outputs.map(output => ({ path: output.path, digest: output.digest })),
    evidence_refs: outputs.map(output => `${output.path}@${output.digest}`), application_state: 'published',
  })
  return Object.freeze({ complete, preflight: journal.preflight, read: journal.read })
}
