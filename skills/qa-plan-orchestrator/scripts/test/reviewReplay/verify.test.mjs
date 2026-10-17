import { spawnSync } from 'node:child_process'
import { chmod, lstat, mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { executionScenariosFromPlan } from "../../lib/execution/executionPlanProjection.mjs"
import { buildSpineCoverageReceipt, canonicalJsonBytes, sha256 } from "../../lib/spineEvidence/spineCoverageReceipt.mjs"
import { NODE_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs"
import { malformed, canonical, derivedArtifacts, safeStageName, json, workspace } from "./fixtures/verification.mjs"

describe('review replay verification', () => {
it('rejects the original BCIN-9123 indentation shape without publishing or mutating source evidence', async () => {
    expect(executionScenariosFromPlan(malformed).map(({ title }) => title)).toEqual(['Canonical claim case'])
    const { verifyCandidateMechanics } = await import("../../lib/reviewReplay/verify.mjs")
    const result = verifyCandidateMechanics({
      planText: malformed,
      featureId: 'TEST-1',
      spine: { dimensions: [], interactions: [] },
      mapping: {},
      obligationLedger: { obligations: [] },
      bindings: { bindings: [] },
      spineReceipt: { status: 'accepted' },
      claims: [],
      brief: { risks: [] },
    })
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/SCENARIO_CONSUMER_MISMATCH|SCENARIO_HIERARCHY/)
  })

it('keeps semantic review pending after mechanical success and binds the review-only alias', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    const receipt = await verifyReviewReplay({ outputDir: root })
    expect(receipt.status).toBe('mechanical_pass')
    expect(receipt.semantic_review_status).toBe('pending')
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'), 'utf8')).toBe(canonical)
    const requirements = JSON.parse(await readFile(join(root, 'derived', 'qa_automation_requirements.json'), 'utf8'))
    expect(requirements.requirements[0].source.references[0]).toBe('qa_plan_final.md#scenario-01')
  })

it('does not reuse derived outputs after a candidate hash change', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await verifyReviewReplay({ outputDir: root })
    await writeFile(join(root, 'qa_plan_review_candidate.md'), malformed)
    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/SCENARIO_CONSUMER_MISMATCH|SCENARIO_HIERARCHY/)
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()
  })

it('invalidates draft verification after rebuilt brief mutation', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await writeFile(join(root, 'coverage_brief_candidate.json'), '{"risks":[{"id":"RISK-001"}]}\n')
    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/FROZEN_INPUT_DRIFT: rebuilt_brief/)
    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
  })

it('invalidates semantic acceptance after a mapping-only change', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await verifyReviewReplay({ outputDir: root })
    await json(join(root, 'spine_mapping.json'), { 'unknown:value': 'Saves filter' })
    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/UNKNOWN_SPINE_MAPPING_ROW/)
    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
    expect(receipt.semantic_review_status).toBe('pending')
  })

it.each([
    ['manifest parse', async (root) => writeFile(join(root, 'evidence-manifest.json'), '{bad')],
    ['candidate read', async (root) => rm(join(root, 'qa_plan_review_candidate.md'))],
    ['mapping parse', async (root) => writeFile(join(root, 'spine_mapping.json'), '{bad')],
    ['brief parse', async (root) => writeFile(join(root, 'coverage_brief_candidate.json'), '{bad')],
    ['frozen input drift', async (root) => writeFile(join(root, 'coverage_brief_candidate.json'), '{"risks":[{"id":"changed"}]}\n')],
  ])('writes a current mechanical_fail receipt after prior success on %s failure', async (_label, mutate) => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await verifyReviewReplay({ outputDir: root })

    await mutate(root)
    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow()

    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
    expect(receipt.semantic_review_status).toBe('pending')
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()
  })

it.each([
    ['missing', async (root) => rm(join(root, 'replay_state.json'))],
    ['malformed', async (root) => writeFile(join(root, 'replay_state.json'), '{bad')],
  ])('fails closed when prepared replay state is %s', async (_label, mutate) => {
    const root = await workspace()
    await mutate(root)
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/replay state/)
    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
    await expect(readFile(join(root, 'derived', 'qa_plan_final.md'))).rejects.toThrow()
    await expect(readFile(join(root, 'reviewer', 'original-plan.md'))).rejects.toThrow()
  })

it('preserves a non-ENOENT replay state read failure', async () => {
    const root = await workspace()
    const state = join(root, 'replay_state.json')
    await chmod(state, 0)
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    try {
      await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/EACCES|permission denied/i)
    } finally {
      await chmod(state, 0o600)
    }
    const receipt = JSON.parse(await readFile(join(root, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
  })

it('rejects a symlinked original-plan authority root before reviewer evidence', async () => {
    const root = await workspace()
    const linkedRoot = join(root, 'reviewer-source-link')
    await symlink(root, linkedRoot, 'dir')
    await json(join(root, 'replay_state.json'), { schema: 'qa-plan-review-replay-state/v1', phase: 'draft-dispatch-ready',
      feature_id: 'TEST-1', reviewer_source: { root: linkedRoot, path: 'original-plan.md', sha256: sha256('original plan\n') } })
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/EVIDENCE_ROOT_UNSAFE/)
    await expect(readFile(join(root, 'reviewer', 'original-plan.md'))).rejects.toThrow()
  })

it('archives malformed prior receipt bytes under their exact digest without reidentifying derived evidence', async () => {
    const root = await workspace()
    const { verifyReviewReplay } = await import("../../lib/reviewReplay/verify.mjs")
    await verifyReviewReplay({ outputDir: root })
    const derivedBefore = await readFile(join(root, 'derived', 'qa_plan_final.md'))
    const malformedPrior = '{malformed prior receipt\n'
    await writeFile(join(root, 'verification.json'), malformedPrior)

    await expect(verifyReviewReplay({ outputDir: root })).rejects.toThrow(/prior verification|malformed/i)

    expect(await readFile(join(root, 'verification.json'), 'utf8')).toBe(malformedPrior)
    expect(await readFile(join(root, 'derived', 'qa_plan_final.md'))).toEqual(derivedBefore)
    const archiveKey = sha256(malformedPrior)
    expect(await readFile(join(root, 'history', archiveKey, 'verification.json'), 'utf8')).toBe(malformedPrior)
    const provenance = JSON.parse(await readFile(join(root, 'history', archiveKey, 'provenance.json'), 'utf8'))
    expect(provenance).toMatchObject({ raw_sha256: archiveKey, identity_basis: 'raw-verification-bytes',
      derived_disposition: 'retained-current' })
  })
})

it('replay mechanics consumes the same exact scoped decision projection', async () => {
  const { excludedFixture } = await import("../spineEvidence/fixtures/projectionFixture.mjs")
  const { verifyCandidateMechanics } = await import("../../lib/reviewReplay/verify.mjs")
  const input = excludedFixture()
  const result = verifyCandidateMechanics({ ...input, featureId: 'FIX-1', spineReceipt: input.receipt, mapping: {} })
  expect(result.spineProof.status).toBe('pass')
})

it('replay wording accepts only the exact classified supporting pair after complete strict proof', async () => {
  const { technicalOccupancyFixture } = await import("../spineEvidence/fixtures/projectionFixture.mjs")
  const { verifyCandidateMechanics } = await import("../../lib/reviewReplay/verify.mjs")
  const x = technicalOccupancyFixture()
  const original = x.planText
  const result = verifyCandidateMechanics({ ...x, featureId: 'FIX-1', spineReceipt: x.receipt })
  expect(result.spineProof.status).toBe('pass')
  expect(result.failures.filter(value => value.includes('Filter shortcut request body'))).toEqual([])
  expect(x.planText).toBe(original)
})
