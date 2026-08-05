import { describe, expect, it } from 'vitest'
import {
  BCIN8194_ARTIFACT_EXPECTATIONS,
  verifyBcin8194DashboardDetail,
} from '../../verification/bcin8194DashboardAcceptance.mjs'

const artifact = ({ relPath, owner, origin = 'producer-attributed', direction = 'out' }) => ({
  rel_path: relPath,
  path: `/run/${relPath}`,
  origin,
  present: true,
  missing: false,
  relocated_to: null,
  relocation_present: false,
  touched_by: [{ key: `${owner}::1`, direction }],
})

const expectedArtifacts = ({ path, owner, relocated }) => {
  if (!relocated) return [artifact({ relPath: path, owner })]
  const destination = `/run/${path}.rejected-20260804_160841Z`
  return [{
    ...artifact({ relPath: path, owner, origin: 'declared' }),
    rel_path: null,
    path: `/run/${path}`,
    present: false,
    relocated_to: destination,
    relocation_present: true,
  }, artifact({
    relPath: `${path}.rejected-20260804_160841Z`, owner, origin: 'referenced',
  })]
}

const passingDetail = () => ({
  artifact_totals: { total: BCIN8194_ARTIFACT_EXPECTATIONS.length + 12, undeclared: 0, missing: 0 },
  completeness: { evaluated: true, verdict: 'pass', violations: [] },
  artifacts: [
    ...BCIN8194_ARTIFACT_EXPECTATIONS.flatMap(expectedArtifacts),
    ...Array.from({ length: 12 }, (_, index) => artifact({
      relPath: `context/figma_frames/frame-${index + 1}.png`, owner: 'phase0', direction: 'in',
    })),
  ],
  llm_calls: [{
    stage: 'phase6', agent_name: 'qa-quality-refactor', model: null,
    model_source: 'unknown_runtime', receipt_status: null, output_path: '/run/phase6_output_r3.md',
  }],
})

describe('BCIN-8194 dashboard acceptance', () => {
  it('accepts the complete owner projection including relocated Phase 5a round 1 files', () => {
    expect(verifyBcin8194DashboardDetail(passingDetail())).toMatchObject({ ok: true, failures: [] })
  })

  it('reports every independent dashboard regression', () => {
    const detail = passingDetail()
    detail.artifact_totals.undeclared = 1
    detail.completeness.violations = ['undeclared artifact']
    detail.artifacts = detail.artifacts.filter((row) => (
      row.rel_path !== 'qa_plan_final.xmind'
      && !row.rel_path?.startsWith('context/review_notes_BCIN-8194_phase5a_r1.md')
      && !row.rel_path?.startsWith('context/figma_frames/frame-1.png')
    ))
    detail.artifacts.find((row) => row.rel_path === 'context/risk_traceability_BCIN-8194.json').touched_by[0].key = 'phase5a::1'
    detail.llm_calls[0].model_source = 'declared'

    const ids = verifyBcin8194DashboardDetail(detail).failures.map((failure) => failure.id)

    expect(ids).toEqual(expect.arrayContaining([
      'artifact-totals', 'completeness', 'requested-artifacts', 'phase0-figma-frames',
      'historical-runtime-gap',
    ]))
  })

  it.each([
    ['missing canonical relocation source', (detail) => {
      detail.artifacts = detail.artifacts.filter((row) => row.path !== '/run/context/review_notes_BCIN-8194_phase5a_r1.md')
    }],
    ['dangling relocation destination', (detail) => {
      detail.artifacts.find((row) => row.path === '/run/context/review_notes_BCIN-8194_phase5a_r1.md').relocation_present = false
    }],
    ['canonical source incorrectly marked present', (detail) => {
      detail.artifacts.find((row) => row.path === '/run/context/review_notes_BCIN-8194_phase5a_r1.md').present = true
    }],
  ])('rejects %s', (_, corrupt) => {
    const detail = passingDetail()
    corrupt(detail)
    expect(verifyBcin8194DashboardDetail(detail).failures.map((row) => row.id)).toContain('requested-artifacts')
  })

  it('requires supplied Figma frames to be Phase 0 inputs', () => {
    const detail = passingDetail()
    detail.artifacts.filter((row) => row.rel_path?.startsWith('context/figma_frames/'))
      .forEach((row) => { row.touched_by[0].direction = 'out' })
    expect(verifyBcin8194DashboardDetail(detail).failures.map((row) => row.id)).toContain('phase0-figma-frames')
  })

  it('rejects any corrupt historical unknown-runtime row instead of accepting one good row', () => {
    const detail = passingDetail()
    detail.llm_calls[0] = { ...detail.llm_calls[0], model: 'gpt-invented', model_source: 'declared' }
    expect(verifyBcin8194DashboardDetail(detail).failures.map((row) => row.id)).toContain('historical-runtime-gap')
  })

  it('rejects an extra supplied frame that is not a Phase 0 input', () => {
    const detail = passingDetail()
    detail.artifacts.push(artifact({
      relPath: 'context/figma_frames/extra.png', owner: 'phase7', direction: 'out',
    }))
    expect(verifyBcin8194DashboardDetail(detail).failures.map((row) => row.id)).toContain('phase0-figma-frames')
  })

  it('requires an explicit allowed origin for requested artifacts', () => {
    const detail = passingDetail()
    detail.artifacts.find((row) => row.rel_path === 'qa_plan_final.xmind').origin = undefined
    expect(verifyBcin8194DashboardDetail(detail).failures.map((row) => row.id)).toContain('requested-artifacts')
  })

  it('does not accept a merely referenced normal output as producer ownership', () => {
    const detail = passingDetail()
    detail.artifacts.find((row) => row.rel_path === 'qa_plan_final.xmind').origin = 'referenced'
    expect(verifyBcin8194DashboardDetail(detail).failures.map((row) => row.id)).toContain('requested-artifacts')
  })
})
