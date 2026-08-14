import { describe, expect, it } from 'vitest'
import { verifyErrorDashboardWikiAcceptance } from '../../verification/errorDashboardWikiAcceptance.mjs'

const WIKI_SNAPSHOT = 'context/wiki_article_BCIN-9122.md'
const RECOVERY_PATH = 'context/recovery/pre-capability-adoption-spine/coverage_spine.json'

const attempt = (stage, n, extras = {}) => ({
  attempt: n,
  key: `${stage}::${n}`,
  outcome: extras.outcome ?? 'closed',
  lifecycle_source: extras.lifecycle_source ?? 'trace',
})

const phase = (stage, extras = {}) => ({
  stage,
  ran: extras.ran ?? true,
  disposition: extras.disposition ?? 'closed_clean',
  attempts: extras.attempts ?? [attempt(stage, 1, extras)],
})

const artifact = ({ relPath, origin = 'producer-attributed', present = true, owner = 'phase2_5' }) => ({
  rel_path: relPath,
  path: `/run/${relPath}`,
  origin,
  present,
  missing: false,
  touched_by: owner ? [{ key: `${owner}::1`, direction: 'out' }] : [],
})

const passing9016 = () => ({
  detail: {
    phases: [
      phase('phase6', { lifecycle_source: 'trace' }),
      phase('phase7', { lifecycle_source: 'cost+trace' }),
    ],
  },
})

const passing9122 = () => ({
  detail: {
    artifact_totals: { total: 3, undeclared: 0 },
    phases: [phase('phase7', { disposition: 'closed_clean' })],
    run: {
      wiki_generation: {
        status: 'compiled',
        article_snapshot_path: WIKI_SNAPSHOT,
        recovered_from_legacy_pending: true,
      },
    },
    artifacts: [
      artifact({ relPath: WIKI_SNAPSHOT, owner: 'phase7' }),
      artifact({ relPath: RECOVERY_PATH, owner: 'phase2_5' }),
    ],
  },
})

const passing = () => ({ bcin9016: passing9016(), bcin9122: passing9122() })

const failureIds = (payload) => verifyErrorDashboardWikiAcceptance(payload).failures.map((row) => row.id)

describe('error dashboard wiki acceptance', () => {
  it('accepts executed BCIN-9016 phases and a recovered compiled BCIN-9122 wiki', () => {
    expect(verifyErrorDashboardWikiAcceptance(passing())).toMatchObject({ ok: true, failures: [] })
  })

  it('accepts unwrapped /api/run detail objects', () => {
    expect(verifyErrorDashboardWikiAcceptance({
      bcin9016: passing9016().detail,
      bcin9122: passing9122().detail,
    })).toMatchObject({ ok: true, failures: [] })
  })

  it('rejects BCIN-9016 Phase 6/7 that are not_run', () => {
    const payload = passing()
    payload.bcin9016.detail.phases[0].disposition = 'not_run'
    payload.bcin9016.detail.phases[0].ran = false
    payload.bcin9016.detail.phases[0].attempts = []
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9016-phase6-executed']))
  })

  it('rejects a non-terminal BCIN-9016 Phase 7', () => {
    const payload = passing()
    payload.bcin9016.detail.phases[1].disposition = 'not_run'
    payload.bcin9016.detail.phases[1].ran = false
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9016-phase7-terminal']))
  })

  it('rejects Phase 6/7 attempts without a trace-backed lifecycle_source', () => {
    const payload = passing()
    payload.bcin9016.detail.phases[0].attempts[0].lifecycle_source = 'cost'
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9016-lifecycle-source']))
  })

  it('rejects duplicate attempt rows for the same phase/attempt', () => {
    const payload = passing()
    payload.bcin9016.detail.phases[1].attempts = [
      attempt('phase7', 1),
      attempt('phase7', 1),
    ]
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9016-duplicate-attempts']))
  })

  it('rejects a non-zero undeclared artifact count on BCIN-9122', () => {
    const payload = passing()
    payload.bcin9122.detail.artifact_totals.undeclared = 2
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9122-undeclared']))
  })

  it('rejects a non-terminal BCIN-9122 Phase 7', () => {
    const payload = passing()
    payload.bcin9122.detail.phases[0].disposition = 'not_run'
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9122-phase7-terminal']))
  })

  it('rejects a wiki that is not compiled', () => {
    const payload = passing()
    payload.bcin9122.detail.run.wiki_generation.status = 'pending'
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9122-wiki-compiled']))
  })

  it('rejects a missing or unopenable wiki snapshot path', () => {
    const payload = passing()
    payload.bcin9122.detail.run.wiki_generation.article_snapshot_path = null
    payload.bcin9122.detail.artifacts = payload.bcin9122.detail.artifacts.filter(
      (row) => row.rel_path !== WIKI_SNAPSHOT,
    )
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9122-wiki-snapshot']))
  })

  it('rejects recovery that is not marked recovered_from_legacy_pending', () => {
    const payload = passing()
    payload.bcin9122.detail.run.wiki_generation.recovered_from_legacy_pending = false
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9122-legacy-recovery']))
  })

  it('rejects undeclared recovery-family artifacts', () => {
    const payload = passing()
    payload.bcin9122.detail.artifacts[1].origin = 'undeclared'
    payload.bcin9122.detail.artifacts[1].touched_by = []
    expect(failureIds(payload)).toEqual(expect.arrayContaining(['bcin9122-recovery-producers']))
  })
})
