import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { buildProposal } from '../../lib/corpus/proposalBuilder.mjs'
import { createFeedbackEvent, applyFeedback } from '../../lib/corpus/feedback.mjs'
import { resolveCandidatePublication } from '../../lib/corpus/proposalPublication.mjs'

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
const knowledgeRoot = prefix => {
  const root = mkdtempSync(join(tmpdir(), prefix))
  roots.push(root)
  ;['sources', 'domain', 'operational', 'feedback'].forEach(name => mkdirSync(join(root, name), { recursive: true }))
  return root
}
const approval = candidate => createFeedbackEvent({
  proposal: candidate, decision: 'approve', reviewer: 'qa-owner', createdAt: '2026-08-03T01:00:00Z',
})
describe('candidate publication resolution', () => {
  it('publishes the byte-identical full body candidate described by the preview contract', async () => {
    const root = knowledgeRoot('candidate-body-path-')
    const candidate = proposal()
    writeFileSync(join(root, candidate.article.body_path), '# Summary\nFull source body beyond preview.')
    const preview = await resolveCandidatePublication({ knowledgeRoot: root, proposal: candidate })
    const published = await applyFeedback({ knowledgeRoot: root, proposal: candidate, event: approval(candidate) })
    expect(preview).toEqual(Object.freeze({
      target_path: join(root, 'domain', 'bcin-1-summary.md'),
      candidate_content: reviewedCandidate('# Summary\nFull source body beyond preview.'),
      candidate_digest: 'sha256:5637c63efcca5d5d094f58eaf775926dd10ffd77efec754047ac424456f00974',
      body_source: 'body-path',
      body_source_path: join(root, 'sources', 'page.md'),
      fallback_reason: null,
    }))
    expect(Object.isFrozen(preview)).toBe(true)
    expect(published.article_path).toBe(preview.target_path)
    expect(readFileSync(published.article_path, 'utf8')).toBe(preview.candidate_content)
  })
  it.each([
    ['ENOENT', 'sources/missing.md'],
    ['ENOTDIR', 'sources/not-a-directory/page.md'],
  ])('uses the byte-identical body preview only for %s', async (fallbackReason, bodyPath) => {
    const root = knowledgeRoot(`candidate-${fallbackReason.toLowerCase()}-`)
    if (fallbackReason === 'ENOTDIR') writeFileSync(join(root, 'sources', 'not-a-directory'), 'file')
    const base = proposal()
    const candidate = { ...base, article: { ...base.article, body_path: bodyPath } }
    const preview = await resolveCandidatePublication({ knowledgeRoot: root, proposal: candidate })
    const published = await applyFeedback({ knowledgeRoot: root, proposal: candidate, event: approval(candidate) })
    expect(preview).toMatchObject({
      candidate_content: reviewedCandidate('# Summary\nExpected behavior.'),
      candidate_digest: 'sha256:7c620a46f13964325faa0ac4152d6ae77e6ca79944101a554468c03c078d605e',
      body_source: 'body-preview', body_source_path: join(root, bodyPath), fallback_reason: fallbackReason,
    })
    expect(readFileSync(published.article_path, 'utf8')).toBe(preview.candidate_content)
  })
  it('uses body preview without an error fallback when body_path is absent', async () => {
    const root = knowledgeRoot('candidate-no-body-path-')
    const base = proposal()
    const candidate = { ...base, article: { ...base.article, body_path: null } }
    await expect(resolveCandidatePublication({ knowledgeRoot: root, proposal: candidate })).resolves.toMatchObject({
      candidate_content: reviewedCandidate('# Summary\nExpected behavior.'),
      body_source: 'body-preview', body_source_path: null, fallback_reason: null,
    })
  })
  it.each([
    ['an absolute body path', candidate => ({ ...candidate.article, body_path: join(tmpdir(), 'escaped.md') }), 'relative'],
    ['body traversal', candidate => ({ ...candidate.article, body_path: '../escaped.md' }), 'confined'],
    ['slug traversal', candidate => ({ ...candidate.article, slug: '../escaped' }), 'slug'],
  ])('rejects %s', async (_name, changeArticle, message) => {
    const root = knowledgeRoot('candidate-invalid-path-')
    const candidate = proposal()
    const unsafe = { ...candidate, article: changeArticle(candidate) }
    await expect(resolveCandidatePublication({ knowledgeRoot: root, proposal: unsafe })).rejects.toThrow(message)
  })
  it('rejects body and target symlink escapes', async () => {
    const root = knowledgeRoot('candidate-symlink-')
    const outside = knowledgeRoot('candidate-symlink-outside-')
    writeFileSync(join(outside, 'body.md'), 'outside')
    symlinkSync(join(outside, 'body.md'), join(root, 'sources', 'linked.md'))
    const base = proposal()
    const escapedBody = { ...base, article: { ...base.article, body_path: 'sources/linked.md' } }
    await expect(resolveCandidatePublication({ knowledgeRoot: root, proposal: escapedBody })).rejects.toThrow('confined')
    rmSync(join(root, 'domain'), { recursive: true })
    symlinkSync(outside, join(root, 'domain'))
    await expect(resolveCandidatePublication({ knowledgeRoot: root, proposal: base })).rejects.toThrow('confined')
  })
  it('fails closed when the target directory becomes an escaping symlink before rename', async () => {
    const root = knowledgeRoot('candidate-target-race-')
    const outside = knowledgeRoot('candidate-target-race-outside-')
    const candidate = proposal()
    await expect(applyFeedback({
      knowledgeRoot: root, proposal: candidate, event: approval(candidate),
      runShadowCases: async ({ draftPath }) => {
        const pending = readFileSync(draftPath, 'utf8')
        rmSync(join(root, 'domain'), { recursive: true })
        symlinkSync(outside, join(root, 'domain'))
        writeFileSync(join(outside, basename(draftPath)), pending)
        return { passed: true }
      },
    })).rejects.toThrow('confined')
    expect(existsSync(join(outside, `${candidate.article.slug}.md`))).toBe(false)
  })
  it('fails closed for body permission errors', async () => {
    const root = knowledgeRoot('candidate-read-error-')
    const base = proposal()
    const deniedPath = join(root, 'sources', 'denied.md')
    writeFileSync(deniedPath, 'denied')
    chmodSync(deniedPath, 0)
    const denied = { ...base, article: { ...base.article, body_path: 'sources/denied.md' } }
    await expect(resolveCandidatePublication({ knowledgeRoot: root, proposal: denied })).rejects.toThrow(/EACCES|permission/i)
  })
  it('fails closed for unexpected body file types', async () => {
    const root = knowledgeRoot('candidate-file-type-')
    const base = proposal()
    const directory = { ...base, article: { ...base.article, body_path: 'sources' } }
    await expect(resolveCandidatePublication({ knowledgeRoot: root, proposal: directory })).rejects.toThrow('regular file')
  })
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
