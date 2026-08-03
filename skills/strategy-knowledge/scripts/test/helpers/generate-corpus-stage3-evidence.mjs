#!/usr/bin/env node

import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const knowledgeRoot = resolve(process.argv[2] ?? 'knowledge')
const outputDir = resolve(process.argv[3] ?? 'output/verification/confluence-corpus/s3')
await mkdir(outputDir, { recursive: true })
const inventory = JSON.parse(await readFile(join(knowledgeRoot, 'inventory/releases/26.08.json'), 'utf8'))
const proposalFiles = (await readdir(join(knowledgeRoot, 'staging'))).filter(name => name.endsWith('.json')).sort()
const proposals = await Promise.all(proposalFiles.map(name => (
  readFile(join(knowledgeRoot, 'staging', name), 'utf8').then(JSON.parse)
)))
const proposalByPage = new Map(proposals.map(proposal => [String(proposal.source.page_id), proposal]))

const classificationRows = inventory.pages.map(page => (
  `| ${page.page_id} | ${page.title.replaceAll('|', '\\|')} | ${page.classification} | ${page.classification_evidence.join(', ')} | ${page.knowledge_disposition} |`
))
const classification = [
  '# Stage 3 classification gallery', '',
  '| Page | Title | Class | Evidence | Knowledge disposition |',
  '|---|---|---|---|---|', ...classificationRows, '',
].join('\n')

const facetRows = inventory.pages.map(page => {
  const proposal = proposalByPage.get(page.page_id)
  const facets = proposal?.article?.facets ?? {}
  return `| ${page.page_id} | ${(facets.execution_planes ?? []).join(', ')} | ${(facets.client_surfaces ?? []).join(', ')} | ${(facets.backend_components ?? []).join(', ')} | ${(facets.product_objects ?? []).join(', ')} | ${(facets.source_artifact_kinds ?? []).join(', ')} | ${(proposal?.unmapped_mentions ?? []).join(', ')} |`
})
const facets = [
  '# Stage 3 facet gallery', '',
  '| Page | Execution planes | Client surfaces | Backend components | Product objects | Source artifact kinds | Unmapped mentions |',
  '|---|---|---|---|---|---|---|', ...facetRows, '',
].join('\n')

await Promise.all([
  writeFile(join(outputDir, 'classification-gallery.md'), classification, 'utf8'),
  writeFile(join(outputDir, 'facet-gallery.md'), facets, 'utf8'),
])
console.log(JSON.stringify({ pages: inventory.pages.length, proposals: proposals.length, output_dir: outputDir }))
