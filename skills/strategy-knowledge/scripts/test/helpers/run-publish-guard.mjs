#!/usr/bin/env node

import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { buildProposal } from '../../lib/corpus/proposalBuilder.mjs'
import { createFeedbackEvent, applyFeedback } from '../../lib/corpus/feedback.mjs'
import { atomicWriteJson } from '../../lib/confluence-sync/writeCoordinator.mjs'

const args = process.argv.slice(2)
const evidenceIndex = args.indexOf('--evidence')
const evidencePath = resolve(evidenceIndex >= 0 ? args[evidenceIndex + 1] : 'output/verification/confluence-corpus/s3/publish-guard.json')
const knowledgeRoot = await mkdtemp(join(tmpdir(), 'stage3-publish-guard-'))
await Promise.all(['domain', 'operational', 'feedback'].map(dir => mkdir(join(knowledgeRoot, dir), { recursive: true })))
await writeFile(join(knowledgeRoot, 'feedback/events.jsonl'), '')
const base = buildProposal({
  source: { artifact_id: 'fixture:page:1@v1', page_id: '1', version: 1, title: 'Fixture governed article', body_path: null, body_sha256: 'a' },
  snapshotId: 'sha256:fixture', classification: { class: 'feature-qa-summary', evidence: [] },
  facets: { execution_planes: ['server'], client_surfaces: [], backend_components: [], product_objects: ['report'], quality_dimensions: ['functional'], source_artifact_kinds: ['qa-summary'] },
  body: '# Fixture\nExpected result.', availableAt: '2026-08-03T00:00:00Z',
})
const proposal = { ...base, disposition: { kind: 'new' }, knowledge_disposition: 'staged' }
const approval = createFeedbackEvent({ proposal, decision: 'approve', reviewer: 'fixture-reviewer', createdAt: '2026-08-03T01:00:00Z' })

const rejected = async action => {
  try { await action(); return false } catch { return true }
}
const result = {
  missing_approval_rejected: await rejected(() => applyFeedback({ knowledgeRoot, proposal, event: {} })),
  stale_digest_rejected: await rejected(() => applyFeedback({ knowledgeRoot, proposal, event: { ...approval, proposal_digest: 'sha256:stale' } })),
  conflict_rejected: await rejected(() => applyFeedback({ knowledgeRoot, proposal: { ...proposal, disposition: { kind: 'conflict' } }, event: approval })),
}
const first = await applyFeedback({ knowledgeRoot, proposal, event: approval, runShadowCases: async () => ({ passed: true }) })
const second = await applyFeedback({ knowledgeRoot, proposal, event: approval, runShadowCases: async () => ({ passed: true }) })
const evidence = {
  schema_version: 1, ...result, first_status: first.status, second_status: second.status,
  valid: Object.values(result).every(Boolean) && first.status === 'published' && second.status === 'already-published',
}
await atomicWriteJson(evidencePath, evidence)
console.log(JSON.stringify(evidence, null, 2))
process.exit(evidence.valid ? 0 : 3)
