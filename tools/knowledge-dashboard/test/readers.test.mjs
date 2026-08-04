import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createArtifactReader } from '../lib/artifactReader.mjs'
import { readRelease } from '../lib/releaseReader.mjs'
import { listEvalRuns, readEvalArtifact, readEvalCase } from '../lib/evalReader.mjs'
import {
  runOfflineSuite,
  writeEvaluationArtifacts,
} from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/suiteRunner.mjs'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const knowledgeRoot = resolve(repoRoot, 'knowledge')
const corpusRoot = resolve(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus')
let temporaryRoot
let evaluationRoot

describe('dashboard readers over the committed corpus', () => {
  beforeAll(async () => {
    temporaryRoot = await mkdtemp(resolve(tmpdir(), 'knowledge-dashboard-readers-'))
    evaluationRoot = resolve(temporaryRoot, 'evaluations')
    const result = await runOfflineSuite(corpusRoot, 'all')
    await writeEvaluationArtifacts(resolve(evaluationRoot, 'all-1'), result)
  })

  afterAll(async () => {
    await rm(temporaryRoot, { recursive: true, force: true })
  })

  it('accounts for the complete 26.08 release and document facets', async () => {
    const release = await readRelease({ knowledgeRoot, sourceId: 'cqt-feature-qa', release: '26.08' })
    expect(release.counts).toMatchObject({ discovered: 17, accounted: 17, indexed: 17, dispositioned: 17 })
    expect(release.pages).toHaveLength(17)
    expect(release.pages.some(page => page.facets.product_objects.includes('document'))).toBe(true)
  })

  it('lists every indexed artifact and previews content by stable ID', async () => {
    const reader = createArtifactReader({ repoRoot, knowledgeRoot, sourceId: 'cqt-feature-qa' })
    const artifacts = await reader.list()
    expect(artifacts).toHaveLength(188)
    const page = artifacts.find(item => item.kind === 'source-page')
    const preview = await reader.preview(page.artifact_id)
    expect(preview).toMatchObject({ artifact_id: page.artifact_id, digest: expect.stringMatching(/^sha256:/) })
    expect(preview.content.length).toBeGreaterThan(40)
    const hierarchy = artifacts.find(item => item.artifact_id === 'golden:BCFR-4963:source-hierarchy.json')
    const hierarchyPreview = await reader.preview(hierarchy.artifact_id)
    expect(hierarchyPreview).toMatchObject({ preview_kind: 'text', truncated: false })
    expect(hierarchyPreview.content).toContain('Direct Data Access')
    const largeHierarchy = artifacts.find(item => item.artifact_id === 'golden:BCDA-10101:source-hierarchy.json')
    const boundedPreview = await reader.preview(largeHierarchy.artifact_id)
    expect(boundedPreview).toMatchObject({ truncated: true, total_bytes: expect.any(Number) })
    const reviewInput = await reader.readForReview(largeHierarchy.artifact_id)
    expect(reviewInput).toMatchObject({ truncated: false, bytes: reviewInput.total_bytes })
    expect(JSON.parse(reviewInput.content).nodes.length).toBeGreaterThan(1_000)
    expect(reviewInput.digest).toBe(boundedPreview.digest)
    await expect(reader.preview('../unknown')).rejects.toThrow(/unknown artifact/i)
  })

  it('makes each latest evaluation case and report reachable', async () => {
    const runs = await listEvalRuns({ evaluationRoot })
    const run = runs.find(item => item.suite === 'all')
    expect(run.case_count).toBe(33)
    expect(run.artifacts.map(item => item.kind)).toEqual(expect.arrayContaining(['json', 'markdown', 'html', 'digest']))
    for (const artifact of run.artifacts) {
      const preview = await readEvalArtifact({ evaluationRoot, runId: run.run_id, kind: artifact.kind })
      expect(preview.content.length).toBeGreaterThan(0)
      expect(preview.digest).toMatch(/^sha256:/)
    }
    const detail = await readEvalCase({ evaluationRoot, runId: run.run_id, caseId: 'P0-document-object' })
    expect(detail.case.passed).toBe(true)
    expect(detail.case.trace.rejected.length).toBeGreaterThan(0)
  })
})
