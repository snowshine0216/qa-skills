import { closeSync, mkdtempSync, mkdirSync, openSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildProposal } from '../../lib/corpus/proposalBuilder.mjs'
import { createFeedbackEvent } from '../../lib/corpus/feedback.mjs'

export const createFifo = path => execFileSync('mkfifo', [path])
export const releaseFifoReader = path => closeSync(openSync(path, 'w'))

const proposal = () => ({
  ...buildProposal({
    source: { artifact_id: 'source:page:1@v1', page_id: '1', version: 1, title: 'BCIN-1 Summary', body_path: 'sources/page.md', body_sha256: 'a' },
    snapshotId: 'sha256:s', classification: { class: 'feature-qa-summary', evidence: [] },
    facets: { execution_planes: ['server'], client_surfaces: [], backend_components: [], product_objects: ['report'], quality_dimensions: ['functional'], source_artifact_kinds: ['confluence-page'] },
    body: '# Summary\nExpected behavior.', availableAt: '2026-08-03T00:00:00Z',
  }),
  disposition: { kind: 'new', reason: 'no match' },
  knowledge_disposition: 'staged',
})

const reviewedCandidate = body => `---
title: BCIN-1 Summary
type: domain
tags: [plane:server, object:report, quality:functional, artifact:confluence-page]
status: reviewed
available_at: 2026-08-03T00:00:00Z
semantic_digest: sha256:a5f52c49365a6bb5ecbbdf7a96e969f7c5263082788405852545ab77a90127fd
source_snapshot: sha256:s
source_artifacts: [source:page:1@v1]
backend_components: []
client_surfaces: []
execution_planes: [server]
product_objects: [report]
quality_dimensions: [functional]
source_artifact_kinds: [confluence-page]
---
${body}`

const approval = candidate => createFeedbackEvent({
  proposal: candidate, decision: 'approve', reviewer: 'qa-owner', createdAt: '2026-08-03T01:00:00Z',
})

export const publicationFixtures = roots => Object.freeze({
  proposal,
  reviewedCandidate,
  approval,
  knowledgeRoot: prefix => {
    const root = mkdtempSync(join(tmpdir(), prefix))
    roots.push(root)
    ;['sources', 'domain', 'operational', 'feedback']
      .forEach(name => mkdirSync(join(root, name), { recursive: true }))
    return root
  },
})
