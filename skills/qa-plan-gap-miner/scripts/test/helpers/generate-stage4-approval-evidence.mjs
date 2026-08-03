import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { approveXfProposal, createXfApprovalEvent } from '../../lib/xfApproval.mjs'
import { projectXfReservoirArticle } from '../../../../strategy-knowledge/scripts/lib/xf-reservoir/xfReservoirProjection.mjs'

const outputArg = process.argv.indexOf('--output')
if (outputArg < 0 || !process.argv[outputArg + 1]) throw new Error('--output is required')
const outputDir = resolve(process.argv[outputArg + 1])
mkdirSync(outputDir, { recursive: true })

const manifest = JSON.parse(readFileSync(join(outputDir, 'xf-proposals.json'), 'utf8'))
const proposal = manifest.proposals[0]
if (!proposal) throw new Error('at least one proposal is required')
const event = createXfApprovalEvent(proposal, {
  reviewer: 'stage-4-verification-owner',
  createdAt: '2026-08-03T01:00:00Z',
})
const article = approveXfProposal(proposal, event)
const projected = projectXfReservoirArticle({
  slug: article.pattern_id,
  title: article.title,
  type: article.type,
  status: article.status,
  body: article.markdown,
})
if (projected.error) throw new Error(projected.error)

const liveId = `xf:${article.pattern_id}@${proposal.semantic_digest}`
const lineage = {
  schema_version: 1,
  edges: [
    ...proposal.source_artifacts.map(from => ({ from, relation: 'supports', to: proposal.proposal_id })),
    { from: proposal.proposal_id, relation: 'approved-by', to: event.event_id },
    { from: event.event_id, relation: 'publishes', to: liveId },
  ],
}
writeFileSync(join(outputDir, 'approval-event.json'), `${JSON.stringify(event, null, 2)}\n`)
writeFileSync(join(outputDir, 'approved-article.md'), article.markdown)
writeFileSync(join(outputDir, 'projected-reservoir.json'), `${JSON.stringify({ schema_version: 1, entries: [projected.entry] }, null, 2)}\n`)
writeFileSync(join(outputDir, 'lineage.json'), `${JSON.stringify(lineage, null, 2)}\n`)
console.log(JSON.stringify({ proposal_id: proposal.proposal_id, approval_event_id: event.event_id, live_id: liveId, projection_valid: true }, null, 2))
