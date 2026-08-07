import { createHash } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const digest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const required = value => { if (typeof value !== 'string' || !value.trim()) throw new Error('Review comment is required'); return value.trim() }
const typed = (code, message) => Object.assign(new Error(message), { code })
const promoted = text => {
  const match = text.match(/^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/)
  if (!match || !/^status:\s*draft\s*$/m.test(match[2])) throw new Error('Draft frontmatter status is required for promotion')
  return `${match[1]}${match[2].replace(/^status:\s*draft\s*$/m, 'status: published')}${match[3]}${text.slice(match[0].length)}`
}
const promotionEvent = ({ artifact, artifactId, input, comment, reviewedDigest, resultingDigest, now }) => ({
  event_id: `journey:promotion:${input.request_id}`, type: 'review.promoted', actor: input.actor ?? 'dashboard', summary: `Promoted ${artifact.title ?? artifactId}`,
  artifact_id: artifactId, artifact_digest: reviewedDigest, status: 'published', application_state: 'applied', reason: comment,
  evidence_refs: [], reviewed_digest: reviewedDigest, resulting_digest: resultingDigest, created_at: now(),
})

export function createDraftPromotion({ artifactReader, journal, reservations, roots, now = () => new Date().toISOString(), hooks = {} }) {
  const promote = async (artifactId, input) => {
    const comment = required(input.comment)
    return reservations.run(artifactId, { ...input, comment, action: 'promote' }, async ({ record, replay, save }) => {
      if (replay) return { ...record.event, deduplicated: true }
      const artifact = await artifactReader.inventoryPreview(artifactId)
      const path = artifact.file_path ?? join(roots.knowledgeRoot, artifact.path)
      const current = await readFile(path)
      const currentDigest = digest(current)
      const reviewedDigest = record.reviewed_digest ?? artifact.digest
      const resultingDigest = record.resulting_digest ?? digest(Buffer.from(promoted(current.toString('utf8')), 'utf8'))
      if (!record.reviewed_digest) {
        if (artifact.status !== 'draft' || artifact.digest !== input.expected_digest || (input.expected_version !== undefined && artifact.version !== input.expected_version)) throw typed('REVIEW_STALE', 'Draft is stale')
        if (currentDigest !== reviewedDigest) throw typed('REVIEW_STALE', 'Draft changed before promotion')
        await save({ reviewed_digest: reviewedDigest, resulting_digest: resultingDigest, path })
      } else if (![reviewedDigest, resultingDigest].includes(currentDigest)) {
        throw typed('REVIEW_PROMOTION_CONFLICT', 'Draft bytes changed during promotion recovery')
      }
      if (currentDigest === reviewedDigest) {
        await hooks.beforeWrite?.()
        const replacement = Buffer.from(promoted(current.toString('utf8')), 'utf8')
        const fence = await readFile(path)
        if (digest(fence) !== reviewedDigest) throw typed('REVIEW_PROMOTION_CONFLICT', 'Draft changed before atomic promotion')
        const temporary = `${path}.${process.pid}.${Date.now()}.promotion`
        await writeFile(temporary, replacement); await rename(temporary, path)
        await hooks.afterWrite?.()
      }
      const event = await journal.append(promotionEvent({ artifact, artifactId, input, comment, reviewedDigest, resultingDigest, now }))
      await hooks.afterEvent?.()
      const result = { event, reviewed_digest: reviewedDigest, resulting_digest: resultingDigest, status: 'published' }
      await save({ state: 'completed', event: result })
      return result
    })
  }
  return Object.freeze({ promote })
}
