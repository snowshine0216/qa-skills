import { createHash } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const digest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const required = value => { if (typeof value !== 'string' || !value.trim()) throw new Error('Review comment is required'); return value.trim() }
const promoted = text => {
  const match = text.match(/^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/)
  if (!match || !/^status:\s*draft\s*$/m.test(match[2])) throw new Error('Draft frontmatter status is required for promotion')
  return `${match[1]}${match[2].replace(/^status:\s*draft\s*$/m, 'status: published')}${match[3]}${text.slice(match[0].length)}`
}
const stale = message => Object.assign(new Error(message), { code: 'REVIEW_STALE' })

export function createDraftPromotion({ artifactReader, journal, reservations, roots, now = () => new Date().toISOString(), hooks = {} }) {
  const promote = async (artifactId, input) => {
    const comment = required(input.comment)
    const artifact = await artifactReader.inventoryPreview(artifactId)
    if (artifact.status !== 'draft') throw stale('Only draft artifacts can be promoted')
    if (artifact.digest !== input.expected_digest || (input.expected_version !== undefined && artifact.version !== input.expected_version)) throw stale('Draft is stale')
    const reservation = await reservations.reserve(artifactId, { ...input, comment, action: 'promote' })
    if (reservation.deduplicated && reservation.event) return reservation.event
    const path = artifact.file_path ?? join(roots.knowledgeRoot, artifact.path)
    const before = await readFile(path)
    if (digest(before) !== artifact.digest) throw stale('Draft changed before promotion')
    await hooks.beforeWrite?.()
    const after = Buffer.from(promoted(before.toString('utf8')), 'utf8')
    const temporary = `${path}.${process.pid}.${Date.now()}.promotion`
    await writeFile(temporary, after); await rename(temporary, path)
    await hooks.afterWrite?.()
    const event = await journal.append({ type: 'review.promoted', actor: input.actor ?? 'dashboard', summary: `Promoted ${artifact.title ?? artifactId}`,
      artifact_id: artifactId, artifact_digest: digest(before), status: 'published', application_state: 'applied', reason: comment,
      evidence_refs: [], reviewed_digest: digest(before), resulting_digest: digest(after), created_at: now() })
    await hooks.afterEvent?.()
    const result = { event, reviewed_digest: digest(before), resulting_digest: digest(after), status: 'published' }
    await reservations.complete?.(artifactId, input.request_id, result)
    return result
  }
  return Object.freeze({ promote })
}
