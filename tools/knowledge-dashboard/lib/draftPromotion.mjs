import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeDurableAtomic } from './durableAtomic.mjs'

const digest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const required = value => { if (typeof value !== 'string' || !value.trim()) throw new Error('Review comment is required'); return value.trim() }
const typed = (code, message) => Object.assign(new Error(message), { code })
const promoted = text => {
  const match = text.match(/^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/)
  if (!match || !/^status:\s*draft\s*$/m.test(match[2])) throw new Error('Draft frontmatter status is required for promotion')
  return `${match[1]}${match[2].replace(/^status:\s*draft\s*$/m, 'status: published')}${match[3]}${text.slice(match[0].length)}`
}
const snapshotMatches = ({ artifact, bytes, input }) => artifact.status === 'draft'
  && artifact.digest === input.expected_digest
  && (input.expected_version === undefined || artifact.version === input.expected_version)
  && digest(bytes) === artifact.digest
const hasDraftFrontmatter = bytes => {
  try { promoted(bytes.toString('utf8')); return true } catch { return false }
}
const eligibilityProjection = (artifact, eligible) => Object.freeze({
  eligible, artifact_id: artifact.artifact_id, digest: artifact.digest,
  version: artifact.version, status: artifact.status,
})
const promotionEvent = ({ artifact, artifactId, input, comment, reviewedDigest, resultingDigest, createdAt, path }) => ({
  event_id: `journey:promotion:${input.request_id}`, type: 'review.promoted', actor: input.actor ?? 'dashboard', summary: `Promoted ${artifact.title ?? artifactId}`,
  artifact_id: artifactId, artifact_digest: reviewedDigest, status: 'published', application_state: 'applied', reason: comment,
  evidence_refs: [], reviewed_digest: reviewedDigest, resulting_digest: resultingDigest, created_at: createdAt,
  previous_status: 'draft', resulting_status: 'published', source_path: artifact.path ?? path,
})
const appendPromotionEvent = (journal, event) => journal.transact
  ? journal.transact(async ({ read, append }) => {
      const existing = (await read()).find(candidate => candidate.event_id === event.event_id)
      return append(existing ? { ...event, created_at: existing.created_at } : event)
    })
  : journal.append(event)

export function createDraftPromotion({ artifactReader, journal, reservations, roots, projection, now = () => new Date().toISOString(), hooks = {}, durableHooks = {} }) {
  const promotionEligibility = async (artifactId, input = {}) => {
    if (input.expected_status !== undefined && input.expected_status !== 'draft') {
      return eligibilityProjection({
        artifact_id: artifactId, digest: input.expected_digest,
        version: input.expected_version, status: input.expected_status,
      }, false)
    }
    const artifact = await artifactReader.inventoryPreview(artifactId)
    const path = artifact.file_path ?? join(roots.knowledgeRoot, artifact.path)
    const bytes = await readFile(path)
    const expected = {
      expected_digest: input.expected_digest ?? artifact.digest,
      expected_version: input.expected_version ?? artifact.version,
    }
    return eligibilityProjection(artifact, snapshotMatches({ artifact, bytes, input: expected }) && hasDraftFrontmatter(bytes))
  }
  const promote = async (artifactId, input) => {
    const comment = required(input.comment)
    const prior = await reservations.read(artifactId, input.request_id)
    const artifact = await artifactReader.inventoryPreview(artifactId)
    const path = prior?.path ?? artifact.file_path ?? join(roots.knowledgeRoot, artifact.path)
    if (!prior) {
      const initial = await readFile(path)
      if (!snapshotMatches({ artifact, bytes: initial, input })) throw typed('REVIEW_STALE', 'Draft is stale')
    }
    return reservations.run(artifactId, { ...input, comment, action: 'promote' }, async ({ record, replay, save }) => {
      if (replay) return { ...record.event, deduplicated: true }
      if (record.state === 'failed') throw Object.assign(new Error(record.error.message), { code: record.error.code })
      const fail = async error => {
        await save({ state: 'failed', error: { code: error.code, message: error.message } })
        throw error
      }
      await hooks.afterClaim?.()
      const current = await readFile(path)
      const currentDigest = digest(current)
      const reviewedDigest = record.reviewed_digest ?? artifact.digest
      const promotionBytes = async () => {
        try { return Buffer.from(promoted(current.toString('utf8')), 'utf8') } catch (error) {
          return fail(typed('REVIEW_PROMOTION_CONFLICT', error.message))
        }
      }
      const resultingDigest = record.resulting_digest ?? digest(await promotionBytes())
      if (!record.reviewed_digest) {
        if (artifact.status !== 'draft' || artifact.digest !== input.expected_digest || (input.expected_version !== undefined && artifact.version !== input.expected_version)) await fail(typed('REVIEW_STALE', 'Draft is stale'))
        if (currentDigest !== reviewedDigest) await fail(typed('REVIEW_PROMOTION_CONFLICT', 'Draft changed before promotion'))
        await save({ reviewed_digest: reviewedDigest, resulting_digest: resultingDigest, path })
      } else if (![reviewedDigest, resultingDigest].includes(currentDigest)) {
        await fail(typed('REVIEW_PROMOTION_CONFLICT', 'Draft bytes changed during promotion recovery'))
      }
      if (currentDigest === reviewedDigest) {
        await hooks.beforeWrite?.()
        const replacement = await promotionBytes()
        const fence = await readFile(path)
        if (digest(fence) !== reviewedDigest) await fail(typed('REVIEW_PROMOTION_CONFLICT', 'Draft changed before atomic promotion'))
        await writeDurableAtomic(path, replacement, durableHooks)
        await hooks.afterWrite?.()
      }
      const event = await appendPromotionEvent(journal, promotionEvent({
        artifact, artifactId, input, comment, reviewedDigest, resultingDigest,
        createdAt: record.created_at ?? now(), path,
      }))
      await hooks.afterEvent?.()
      const result = { event, reviewed_digest: reviewedDigest, resulting_digest: resultingDigest, status: 'published' }
      await save({ state: 'effect-applied', event: result, reviewed_digest: reviewedDigest, resulting_digest: resultingDigest, path })
      await projection?.()
      await hooks.afterProjection?.()
      await save({ state: 'completed', event: result })
      return result
    })
  }
  return Object.freeze({ promote, promotionEligibility })
}
