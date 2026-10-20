import { it, expect } from 'vitest'
import { proseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'

it('header review retains bounded presentation identity and leaves per-check semantics to shards', async () => {
  const { buildHeaderReviewRequest } = await import('../../lib/review/reviewPromptBuilder.mjs')
  const { headerApplicableRubrics } = await import('../../lib/review/reviewRubrics.mjs')
  const { checkpointPresentationSha256 } = await import('../../lib/test-plan/checkpointPresentation.mjs')
  const f = proseFixture()
  const build = checkpointPresentation => buildHeaderReviewRequest({ headerText: '# Synthetic header', manifest: f.coverageManifest,
    envInfo: {}, objects: null, checkpointPresentation, rubrics: headerApplicableRubrics(), strategyTestRunDir: '/synthetic/strategy-test' })
  const built = build(f.checkpointPresentation)
  expect(built.prompt).toContain('## Frozen checkpoint presentation identity')
  expect(built.prompt).toContain(checkpointPresentationSha256(f.checkpointPresentation))
  expect(built.prompt).toContain(f.checkpointPresentation.coverage_manifest_content_hash)
  expect(built.prompt).toContain(f.checkpointPresentation.source_plan_sha256)
  expect(built.prompt).toContain('Per-check actionability and semantic fidelity are reviewed in the owning shards.')
  expect(built.prompt).not.toContain('Review every supplied acceptance, iteration, parity and negative check')
  expect(built.prompt).not.toContain('"entries"')
  expect(built.prompt).not.toContain(f.checkpointPresentation.entries[0].text)
  const larger = { ...f.checkpointPresentation, entries: Array.from({ length: 1000 }, () => f.checkpointPresentation.entries[0]) }
  expect(build(larger).prompt.length).toBe(built.prompt.length)
  expect(built.inputHashes.checkpoint_presentation_sha256).toBe(checkpointPresentationSha256(f.checkpointPresentation))
  expect(build(larger).inputHashes.checkpoint_presentation_sha256).not.toBe(built.inputHashes.checkpoint_presentation_sha256)
  expect(build(null).inputHashes).not.toHaveProperty('checkpoint_presentation_sha256')
})
