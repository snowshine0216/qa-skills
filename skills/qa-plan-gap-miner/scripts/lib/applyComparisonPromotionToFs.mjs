import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { writeFileAtomicSync } from '../../../../lib/json-io.mjs'
import { projectXfReservoirArticle } from '../../../strategy-knowledge/scripts/lib/xf-reservoir/xfReservoirProjection.mjs'
import { promotePlanComparison } from './comparisonPromotion.mjs'

const json = value => `${JSON.stringify(value, null, 2)}\n`

const reviewMarkdown = result => [
  '# Plan-comparison generalizability review', '',
  `- Promoted: ${result.proposals.length}`,
  `- Rejected: ${result.rejected.length}`, '',
  '## Promoted', '',
  ...result.proposals.flatMap(item => [`- ${item.source_scenario_id}: ${item.article.title}`, `  - Proposal: \`${item.proposal_id}\``]),
  '', '## Rejected', '',
  ...result.rejected.map(item => `- ${item.scenario_id}: ${item.reasons.join('; ')}`), '',
].join('\n')

const lineage = result => ({
  schema_version: 1,
  edges: result.proposals.flatMap(proposal => [
    ...proposal.source_artifacts.map(artifactId => ({ from: artifactId, relation: 'supports', to: proposal.proposal_id })),
    { from: proposal.proposal_id, relation: 'projects-to', to: `xf:${proposal.article.pattern_id}` },
  ]),
})

const projection = proposal => projectXfReservoirArticle({
  slug: proposal.article.pattern_id,
  title: proposal.article.title,
  type: 'cross_functional',
  status: proposal.status,
  body: proposal.article.markdown,
}).entry

export function applyComparisonPromotionToFs({ comparisonPath, outputDir }) {
  const input = JSON.parse(readFileSync(resolve(comparisonPath), 'utf8'))
  const result = promotePlanComparison(input)
  if (result.errors.length > 0) throw new Error(result.errors.join('; '))
  const target = resolve(outputDir)
  mkdirSync(join(target, 'staging'), { recursive: true })
  for (const proposal of result.proposals) {
    writeFileAtomicSync(join(target, 'staging', `${proposal.proposal_digest.slice(7)}.json`), json(proposal))
  }
  writeFileAtomicSync(join(target, 'xf-proposals.json'), json({ schema_version: 1, ...result }))
  writeFileAtomicSync(join(target, 'projected-reservoir.json'), json({
    schema_version: 1,
    entries: result.proposals.map(projection),
    note: 'Projection-valid staging records remain unavailable to Phase 4.5 until separately approved.',
  }))
  writeFileAtomicSync(join(target, 'generalizability-review.md'), `${reviewMarkdown(result)}\n`)
  writeFileAtomicSync(join(target, 'lineage.json'), json(lineage(result)))
  return { outputDir: target, ...result }
}
