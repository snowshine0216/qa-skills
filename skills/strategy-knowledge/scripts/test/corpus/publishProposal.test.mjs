import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildProposal } from '../../lib/corpus/proposalBuilder.mjs'
import { createFeedbackEvent, applyFeedback } from '../../lib/corpus/feedback.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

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

describe('append-only feedback and guarded publication', () => {
  it('publishes one reviewed article only for a matching approval and runs shadow checks', async () => {
    const knowledgeRoot = mkdtempSync(join(tmpdir(), 'publish-proposal-'))
    roots.push(knowledgeRoot)
    mkdirSync(join(knowledgeRoot, 'sources'), { recursive: true })
    mkdirSync(join(knowledgeRoot, 'domain'), { recursive: true })
    mkdirSync(join(knowledgeRoot, 'operational'), { recursive: true })
    mkdirSync(join(knowledgeRoot, 'feedback'), { recursive: true })
    const candidate = proposal()
    const event = createFeedbackEvent({ proposal: candidate, decision: 'approve', reviewer: 'qa-owner', createdAt: '2026-08-03T01:00:00Z' })
    const runShadowCases = vi.fn().mockResolvedValue({ passed: true })

    const first = await applyFeedback({ knowledgeRoot, proposal: candidate, event, runShadowCases })
    const second = await applyFeedback({ knowledgeRoot, proposal: candidate, event, runShadowCases })

    expect(first.status).toBe('published')
    expect(second.status).toBe('already-published')
    expect(runShadowCases).toHaveBeenCalledTimes(1)
    expect(existsSync(first.article_path)).toBe(true)
    expect(readFileSync(first.article_path, 'utf8')).toContain('status: reviewed')
    expect(readFileSync(join(knowledgeRoot, 'feedback/events.jsonl'), 'utf8').trim().split('\n')).toHaveLength(1)
  })

  it('rejects stale approval and conflicting proposals while recording a valid rejection', async () => {
    const knowledgeRoot = mkdtempSync(join(tmpdir(), 'publish-guard-'))
    roots.push(knowledgeRoot)
    const candidate = proposal()
    const approved = createFeedbackEvent({ proposal: candidate, decision: 'approve', reviewer: 'qa-owner' })
    await expect(applyFeedback({ knowledgeRoot, proposal: candidate, event: { ...approved, proposal_digest: 'sha256:stale' } })).rejects.toThrow('digest')
    await expect(applyFeedback({ knowledgeRoot, proposal: candidate, event: { ...approved, reviewer: '' } })).rejects.toThrow('reviewer')
    const rejected = createFeedbackEvent({ proposal: candidate, decision: 'reject', reviewer: 'qa-owner' })
    await expect(applyFeedback({ knowledgeRoot, proposal: candidate, event: rejected })).resolves.toMatchObject({ status: 'rejected' })
    await expect(applyFeedback({ knowledgeRoot, proposal: { ...candidate, disposition: { kind: 'conflict' } }, event: approved })).rejects.toThrow('conflict')
  })

  it('keeps the append-only approval when shadow validation blocks publication', async () => {
    const knowledgeRoot = mkdtempSync(join(tmpdir(), 'publish-shadow-fail-'))
    roots.push(knowledgeRoot)
    const candidate = proposal()
    const event = createFeedbackEvent({ proposal: candidate, decision: 'approve', reviewer: 'qa-owner' })

    await expect(applyFeedback({
      knowledgeRoot, proposal: candidate, event, runShadowCases: async () => ({ passed: false }),
    })).rejects.toThrow('shadow')

    expect(readFileSync(join(knowledgeRoot, 'feedback/events.jsonl'), 'utf8')).toContain(event.event_id)
    expect(existsSync(join(knowledgeRoot, 'domain', `${candidate.article.slug}.md`))).toBe(false)
  })

  it('delegates cross-functional publication exclusively to qa-plan-gap-miner', async () => {
    const knowledgeRoot = mkdtempSync(join(tmpdir(), 'publish-xf-owner-'))
    roots.push(knowledgeRoot)
    const candidate = { ...proposal(), article: { ...proposal().article, type: 'cross_functional' } }
    const event = createFeedbackEvent({ proposal: candidate, decision: 'approve', reviewer: 'qa-owner' })

    await expect(applyFeedback({ knowledgeRoot, proposal: candidate, event }))
      .rejects.toThrow('qa-plan-gap-miner owns cross-functional publication')
  })
})
