import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildReviewBundle, validateBundleDecision } from '../lib/reviewBundles.mjs'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

const digest = character => `sha256:${character.repeat(64)}`
const roots = []
afterEach(() => roots.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })))
const component = (name, content, character = 'a') => ({
  name, artifact_id: `golden:BCIN-1:${name}`, digest: digest(character), content: JSON.stringify(content), required: true,
})
const completeGolden = () => [
  component('case.json', { source_kind: 'xmindmark', glossary_snapshot_digest: digest('f') }),
  component('source-manifest.json', { source_kind: 'xmindmark', roots: [{ attachment_id: 'a1' }] }, 'b'),
  component('source-hierarchy.json', { roots: [{ attachment_id: 'a1' }], nodes: [
    { node_id: 'r', structural_kind: 'attachment-root', reviewed_role: 'group' },
    { node_id: 'l', structural_kind: 'leaf', reviewed_role: 'mapped' },
  ] }, 'c'),
  component('coverage-obligations.json', { leaves: [{ source_node_id: 'l' }], dispositions: [{ source_node_id: 'l', decision: 'mapped' }] }, 'd'),
  { name: 'reference-plan.md', artifact_id: 'golden:BCIN-1:reference-plan.md', digest: digest('e'), required: true,
    content: 'Feature QA Plan (BCIN-1)\n\n## Pre-Requisites\n\n- Functional\n    * <P1> Save\n        - Save\n            - Saved\n' },
  component('glossary-expansions.json', { glossary_snapshot_digest: digest('f'), matches: [] }, 'f'),
  component('adjudication.json', { status: 'ready' }, '1'),
]

describe('review bundle governance', () => {
  it.each([
    ['domain', 'strategy-knowledge'], ['operational', 'strategy-knowledge'],
    ['cross-functional', 'qa-plan-gap-miner'], ['xmind-waiver', 'strategy-knowledge'],
  ])('assigns %s bundles to the owning apply flow', (bundleType, owner) => {
    const payload = bundleType === 'xmind-waiver' ? { source_digest: digest('a'), reason: 'source is corrupt' } : { article: { type: bundleType } }
    const name = bundleType === 'xmind-waiver' ? 'waiver.json' : 'proposal.json'
    const bundle = buildReviewBundle({ bundle_id: `${bundleType}:1`, bundle_type: bundleType, components: [component(name, payload)] })
    expect(bundle).toMatchObject({ owner, ready: true, application_state: 'not-applied' })
  })

  it('requires the complete XMind hierarchy, leaf map, current glossary, and QA-plan template', () => {
    const bundle = buildReviewBundle({
      bundle_id: 'golden:BCIN-1', bundle_type: 'golden', components: completeGolden(), current_glossary_digest: digest('f'),
    })
    expect(bundle).toMatchObject({ owner: 'golden-admission', ready: true, evaluation_blocker: 'offline-double-run-required' })
    expect(bundle.blockers).toEqual([])
  })

  it('keeps an incomplete or summary-shaped golden unapprovable', () => {
    const components = completeGolden().map(item => item.name === 'reference-plan.md' ? { ...item, content: '# Summary\nSaves things.' } : item)
    const bundle = buildReviewBundle({
      bundle_id: 'golden:BCIN-1', bundle_type: 'golden', components, current_glossary_digest: digest('0'),
    })
    expect(bundle.ready).toBe(false)
    expect(bundle.blockers).toEqual(expect.arrayContaining(['qa-plan-template-invalid', 'glossary-snapshot-stale']))
    expect(() => validateBundleDecision(bundle, {
      decision: 'approve', reviewer: 'qa-owner', expected_digest: bundle.bundle_digest,
    })).toThrow(/not ready/i)
  })

  it('binds decisions to the bundle digest and rejects whitespace comments for every decision', () => {
    const bundle = buildReviewBundle({ bundle_id: 'domain:1', bundle_type: 'domain', components: [component('proposal.json', { article: { type: 'domain' } })] })
    for (const decision of ['approve', 'reject', 'feedback']) {
      expect(() => validateBundleDecision(bundle, { decision, reviewer: 'qa-owner', reason: '  ', expected_digest: bundle.bundle_digest })).toThrow(/reason/i)
    }
    expect(() => validateBundleDecision(bundle, { decision: 'approve', reviewer: 'qa-owner', expected_digest: digest('9') })).toThrow(/stale/i)
    expect(validateBundleDecision(bundle, {
      decision: 'feedback', reviewer: 'qa-owner', reason: 'Add security coverage.', expected_digest: bundle.bundle_digest,
    })).toMatchObject({ event_type: 'review.feedback', bundle_id: 'domain:1', application_state: 'not-applied' })
  })

  it('produces schema-valid human events with actor, reason, provenance, and statuses', async () => {
    const root = mkdtempSync(join(tmpdir(), 'review-bundle-event-'))
    roots.push(root)
    const journal = createJourneyJournal(root, { now: () => '2026-08-07T00:00:00.000Z' })
    const bundle = buildReviewBundle({ bundle_id: 'domain:1', bundle_type: 'domain', components: [component('proposal.json', { article: { type: 'domain' } })] })
    const decision = validateBundleDecision(bundle, {
      decision: 'approve', reviewer: 'qa-owner', reason: 'Evidence is complete.', expected_digest: bundle.bundle_digest,
    })
    const event = await journal.append({ type: decision.event_type, event_id: 'bundle-approve-1', ...decision })
    expect(event).toMatchObject({
      actor: 'qa-owner', reason: 'Evidence is complete.', review_status: 'needs-process', artifact_id: 'domain:1',
      artifact_digest: bundle.bundle_digest, source_path: 'review-bundles/domain:1.json',
      previous_status: 'needs-review', resulting_status: 'needs-process',
    })
    await expect(journal.read()).resolves.toEqual([event])
  })
})
