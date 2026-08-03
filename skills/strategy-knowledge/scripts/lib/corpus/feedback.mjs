import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { publishProposal } from './publishProposal.mjs'
import { assertPublishable } from './fusionPolicy.mjs'

const eventId = event => `feedback:${createHash('sha256').update(JSON.stringify(event)).digest('hex')}`

const eventPayload = event => ({
  schema_version: event.schema_version,
  proposal_id: event.proposal_id,
  proposal_digest: event.proposal_digest,
  decision: event.decision,
  reviewer: event.reviewer,
  note: event.note,
  created_at: event.created_at,
})

export function validateFeedbackEvent(event) {
  if (!['approve', 'reject'].includes(event?.decision)) throw new Error('feedback decision must be approve or reject')
  if (!event.reviewer) throw new Error('feedback reviewer is required')
  if (!event.proposal_id || !event.proposal_digest || !event.created_at) throw new Error('feedback lineage is incomplete')
  if (event.event_id !== eventId(eventPayload(event))) throw new Error('feedback event digest is invalid')
  return event
}

export function createFeedbackEvent({ proposal, decision, reviewer, note = '', createdAt = new Date().toISOString() }) {
  if (!['approve', 'reject'].includes(decision)) throw new Error('feedback decision must be approve or reject')
  if (!reviewer) throw new Error('feedback reviewer is required')
  const payload = {
    schema_version: 1, proposal_id: proposal.proposal_id,
    proposal_digest: proposal.proposal_digest, decision, reviewer, note, created_at: createdAt,
  }
  return { ...payload, event_id: eventId(payload) }
}

const appendUniqueEvent = async (knowledgeRoot, event) => {
  const path = join(knowledgeRoot, 'feedback', 'events.jsonl')
  await mkdir(join(knowledgeRoot, 'feedback'), { recursive: true })
  const current = existsSync(path) ? await readFile(path, 'utf8') : ''
  const duplicate = current.split('\n').filter(Boolean)
    .some(line => JSON.parse(line).event_id === event.event_id)
  if (!duplicate) await appendFile(path, `${JSON.stringify(event)}\n`, 'utf8')
  return !duplicate
}

export async function applyFeedback({ knowledgeRoot, proposal, event, runShadowCases }) {
  validateFeedbackEvent(event)
  if (event.proposal_id !== proposal.proposal_id || event.proposal_digest !== proposal.proposal_digest) {
    throw new Error('feedback proposal digest does not match')
  }
  if (event.decision === 'reject') {
    await appendUniqueEvent(knowledgeRoot, event)
    return { status: 'rejected', proposal_id: proposal.proposal_id }
  }
  assertPublishable(proposal, event)
  await appendUniqueEvent(knowledgeRoot, event)
  return publishProposal({ knowledgeRoot, proposal, event, runShadowCases })
}
