import { describe, expect, it } from 'vitest'
import { CATALOG, SOURCES, catalogEntry } from '../../lib/metrics/catalog.mjs'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'

describe('metric catalog registry', () => {
  it('has unique ids and only known kinds, stages, sources and dimensions', () => {
    const ids = CATALOG.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    CATALOG.forEach((entry) => {
      expect(['rate', 'count', 'ratio', 'total', 'duration', 'view']).toContain(entry.kind)
      expect([1, 2, 3]).toContain(entry.stage)
      ;[...entry.requiredSources, ...entry.optionalSources].forEach((s) => expect(SOURCES).toContain(s))
      entry.dims.forEach((d) => expect(['project', 'view', 'job', 'model', 'week', 'feature', 'pipeline', 'platform-version', 'attempt', 'layer', 'rule', 'origin', 'kind', 'ai-tested']).toContain(d))
      if (!['count', 'view'].includes(entry.kind)) expect(['higher', 'lower']).toContain(entry.better)
    })
  })

  it('covers every per-skill scorecard cell named in METRICS-CATALOG §2 plus the Stage 2 cost metrics', () => {
    // The Grok review.* / hand.* / fallback / misclassified metrics were removed 2026-11-22
    // (SPEC-verify-areview-cost D6): their automation-review forms are the areview.* / areviewhand.* ids.
    // fix.* covers both fix origins and fixdirect.* is retired (D8).
    const expected = [
      'defect.precision', 'defect.count', 'defect.discovery-coverage',
      'fix.success', 'fix.precision', 'fix.false-fix', 'fix.unauthorized',
      'plan.approved', 'plan.coverage.precision', 'plan.coverage.recall',
      'run.detection.precision', 'run.detection.recall-observed',
      'author.merged', 'author.first-ci-green', 'author.contract-coverage',
      'verify.decided', 'verify.fallback', 'verify.not-testable', 'verify.precision', 'verify.coverage', 'escape.rate',
      // Stage 3 (SPEC-stage-3 §2): escapes on New feature test; defect.recall is removed.
      'escape.recall', 'escape.by-step', 'escape.by-code',
      // automation-review families by origin (SPEC-scorecard-areview §3, §4 rows 1 and 7).
      'areview.coverage', 'areview.prod-precision', 'areview.unchecked-prod', 'areview.prod-recall-observed', 'areview.misclassified',
      // SPEC-scorecard-areview §4 rows 2 and 3 (T20).
      'areview.script-precision', 'areview.image-precision',
      'areviewhand.conclusive', 'areviewhand.product-precision',
      // SPEC-scorecard-areview §4 rows 4, 5, 6 and 8 (T21).
      // areview.on-schedule was removed 2026-11-22 (owner, SPEC-verify-areview-cost D4).
      'areview.field-completeness', 'areview.rule-share', 'areviewhand.blocked-by-scope',
      // Owner answer 5 to Checkpoint E (T22c).
      'areviewhand.product-recall-observed',
      // Grok fallback adapted (SPEC-verify-areview-cost §4.2, D6).
      'areview.fallback',
      // Task-metric metrics and the TC frequency view (SPEC D6, T12-T13). areview.cost-usd is cost.total:automation-review.
      'areview.attempts-mean', 'areview.retry-cost-share', 'areview.human-minutes', 'areview.tc-fail-frequency',
      // Formal verification (SPEC-scorecard-formal-tab §2).
      'formal.tla.plans', 'formal.tla.arrow-coverage', 'formal.tla.results-placed', 'formal.tla.able-to-fail',
      'formal.pbt.runs', 'formal.pbt.replayed', 'formal.cost.model-share', 'formal.base.backlog-open',
      // qa-test-explore outcomes (X7b, exploreFamily.mjs): explore_run task-metric records.
      'explore.candidates', 'explore.bombadil-only', 'explore.replay-rate', 'explore.live-minutes',
    ]
    const cost = ['fixareview', 'fixdirect', 'plan', 'author', 'run', 'verify', 'areview', 'areviewhand', 'areviewfile']
      .flatMap((skill) => ['cost.coverage', 'cost.per-success', 'tokens.per-success', 'cost.per-run', 'time.active-per-success', 'time.active-per-run'].map((m) => `${m}:${skill}`))
    // By function (SPEC-by-function): totals per function and the turnarounds.
    const byFunction = ['automation-review', 'automation-fix', 'defect-verify', 'new-feature-test', 'formal-verification'].flatMap((fn) => [`cost.total:${fn}`, `time.active-total:${fn}`])
    const turnaround = ['turnaround.hand-verdict:areview', 'turnaround.fix-merge', 'turnaround.verify', 'turnaround.author-merge', 'duration.per-run:areview']
    // Feature delivery (SPEC-feature-delivery §5, T2): lead time, one stage time per stage, loop-backs.
    // T3: rework.count and regression.during-test (R1). T4: rework.time, rework.by-fixer, moss.wasted. T5: moss.close-reason. T6: R2 and customer.by-feature. T7: attribution.checked.
    const delivery = ['delivery.lead-time', 'delivery.stage-time.dev', 'delivery.stage-time.wait', 'delivery.stage-time.validation', 'delivery.loop-backs', 'rework.count', 'regression.during-test', 'rework.time', 'rework.by-fixer', 'moss.wasted', 'moss.close-reason', 'regression.after-delivery', 'customer.by-feature', 'attribution.checked']
    expect(CATALOG.map((e) => e.id).sort()).toEqual([...expected, ...cost, ...byFunction, ...turnaround, ...delivery].sort())
  })

  it('the Feature delivery entries read their per-release receipt themselves and break down by project, kind and AI tested', () => {
    CATALOG.filter((e) => e.id.startsWith('delivery.') || ['rework.count', 'regression.during-test', 'rework.time', 'rework.by-fixer', 'moss.wasted', 'moss.close-reason', 'regression.after-delivery', 'customer.by-feature', 'attribution.checked'].includes(e.id)).forEach((e) =>
      expect(e).toMatchObject({ stage: 1, requiredSources: [], optionalSources: [], dims: ['project', 'kind', 'ai-tested'] }))
    expect(catalogEntry('delivery.lead-time')).toMatchObject({ kind: 'duration', better: 'lower' })
    expect(catalogEntry('delivery.loop-backs')).toMatchObject({ kind: 'count', better: null })
    expect(catalogEntry('rework.count')).toMatchObject({ kind: 'count', better: null })
    expect(catalogEntry('regression.during-test')).toMatchObject({ kind: 'rate', better: 'lower' })
    expect(catalogEntry('rework.time')).toMatchObject({ kind: 'duration', better: 'lower' })
    expect(catalogEntry('rework.by-fixer')).toMatchObject({ kind: 'count', better: null })
    expect(catalogEntry('moss.wasted')).toMatchObject({ kind: 'rate', better: 'lower' })
    expect(catalogEntry('moss.close-reason')).toMatchObject({ kind: 'count', better: null })
    expect(catalogEntry('regression.after-delivery')).toMatchObject({ kind: 'rate', better: 'lower' })
    expect(catalogEntry('customer.by-feature')).toMatchObject({ kind: 'count', better: null })
    expect(catalogEntry('attribution.checked')).toMatchObject({ kind: 'rate', better: 'higher' })
  })

  it('defect.recall is gone (SPEC-stage-3 decision 2), and no catalog entry is later-stage', () => {
    expect(() => catalogEntry('defect.recall')).toThrow('UNKNOWN_METRIC')
    expect(() => catalogEntry('areview.on-schedule')).toThrow('UNKNOWN_METRIC') // D4, SPEC-verify-areview-cost
    ;['review.coverage', 'misclassified', 'fallback', 'hand.conclusive', 'fixdirect.success', 'turnaround.fix-merge:fixdirect', 'turnaround.hand-verdict', 'cost.per-success:review']
      .forEach((id) => expect(() => catalogEntry(id)).toThrow('UNKNOWN_METRIC')) // D6
    expect(SOURCES.filter((s) => s.startsWith('grok-'))).toEqual([])
    expect(CATALOG.filter((e) => e.stage > 3)).toEqual([])
  })

  it('the escape metrics read jira and qa-test-run, with the lane dimensions', () => {
    ;['escape.recall', 'escape.by-step', 'escape.by-code'].forEach((id) =>
      expect(catalogEntry(id)).toMatchObject({ stage: 3, requiredSources: ['jira', 'qa-test-run'], dims: ['project', 'model', 'week', 'feature'] }))
    expect(catalogEntry('escape.recall')).toMatchObject({ kind: 'rate', better: 'higher', title: 'Escape recall (against escapes)' })
    expect(catalogEntry('escape.by-step')).toMatchObject({ kind: 'count', title: 'Confirmed escapes by step' })
    expect(catalogEntry('escape.by-code')).toMatchObject({ kind: 'count', title: 'Confirmed escapes by code' })
  })

  it('script- and image-precision read the areview receipts including outcomes (clearance), fix and Jira evidence optional', () => {
    ;['areview.script-precision', 'areview.image-precision'].forEach((id) => expect(catalogEntry(id)).toMatchObject({
      kind: 'rate', better: 'higher', stage: 1, requiredSources: ['areview-summary', 'areview-hand', 'areview-outcomes'], optionalSources: ['qa-wdio-fix-jobs', 'areview-fix', 'jira'],
    }))
  })

  it('every areview.* rate breaks down by layer and rule (SPEC-scorecard-areview §4), and so do the areview cost ids that reuse areview.coverage; no other entry does', () => {
    const taskMetric = ['areview.attempts-mean', 'areview.retry-cost-share', 'areview.human-minutes', 'areview.tc-fail-frequency'] // read task-metric rows: no decision layer or rule
    CATALOG.forEach((e) => expect(e.dims.includes('layer') && e.dims.includes('rule')).toBe((e.id.startsWith('areview.') && !taskMetric.includes(e.id)) || /^(cost|tokens|time)\.[a-z-]+:areview$/.test(e.id)))
  })

  it('the task-metric metrics read the taskmetrics source and break down by pipeline, platform version and attempt', () => {
    expect(SOURCES).toContain('taskmetrics')
    ;['areview.attempts-mean', 'areview.retry-cost-share', 'areview.human-minutes'].forEach((id) =>
      expect(catalogEntry(id)).toMatchObject({ stage: 1, requiredSources: ['taskmetrics'], optionalSources: [] }))
    expect(catalogEntry('areview.attempts-mean')).toMatchObject({ kind: 'ratio', better: 'lower' })
    expect(catalogEntry('areview.human-minutes')).toMatchObject({ kind: 'total', better: 'lower' })
    expect(catalogEntry('areview.tc-fail-frequency')).toMatchObject({ kind: 'view', better: null, requiredSources: ['areview-summary'], optionalSources: ['taskmetrics'], dims: ['pipeline', 'platform-version'] })
  })

  it('the explore outcome metrics read the taskmetrics source only, with the task-metric dimensions (X7b)', () => {
    ;['explore.candidates', 'explore.bombadil-only', 'explore.replay-rate', 'explore.live-minutes'].forEach((id) =>
      expect(catalogEntry(id)).toMatchObject({ stage: 1, requiredSources: ['taskmetrics'], optionalSources: [], dims: expect.arrayContaining(['feature', 'attempt']) }))
    expect(catalogEntry('explore.candidates')).toMatchObject({ kind: 'count', better: null, title: 'Confirmed explore candidates (CONFIRMED auto-reduced)' })
    expect(catalogEntry('explore.bombadil-only')).toMatchObject({ kind: 'total', better: 'higher', title: 'Bombadil-only findings the owner triaged real (scripted run missed)' })
    expect(catalogEntry('explore.replay-rate')).toMatchObject({ kind: 'rate', better: 'higher', title: 'Explore replays confirmed ÷ replays gated' })
    expect(catalogEntry('explore.live-minutes')).toMatchObject({ kind: 'total', better: 'lower', title: 'Explore invocation live minutes (setup, Bombadil runs, replays, postflight)' })
  })

  it('cost.total:new-feature-test reads the taskmetrics source only, the qa-test-explore records included (X7b, T37)', () => {
    ;['cost.total:new-feature-test', 'time.active-total:new-feature-test'].forEach((id) =>
      expect(catalogEntry(id)).toMatchObject({ requiredSources: ['taskmetrics'], optionalSources: [] }))
  })

  it('every areview.* metric breaks down by pipeline and platform version', () => {
    CATALOG.filter((e) => (/^(areview|areviewhand)\./.test(e.id) || /:(areview|areviewhand|areviewfile|fixareview)$/.test(e.id)) && !e.id.startsWith('duration.')).forEach((e) =>
      expect(e.dims, e.id).toEqual(expect.arrayContaining(['pipeline', 'platform-version'])))
    // The run wall time reads areview-run rows, which have no platform version: pipeline only (from the profile).
    expect(catalogEntry('duration.per-run:areview').dims).toContain('pipeline')
  })

  it('catalogEntry throws on an unknown id', () => {
    expect(() => catalogEntry('nope')).toThrow('UNKNOWN_METRIC')
  })

  it('every implemented metric function has a catalog entry (no metric outside the catalog)', () => {
    Object.keys(METRIC_FUNCTIONS).forEach((id) => expect(() => catalogEntry(id)).not.toThrow())
  })

  it('every catalog id has a metric function (no catalog entry without code)', () => {
    expect(Object.keys(METRIC_FUNCTIONS).sort()).toEqual(CATALOG.map((e) => e.id).sort())
  })
})
