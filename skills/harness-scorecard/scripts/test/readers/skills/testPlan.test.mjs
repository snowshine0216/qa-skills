import { describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { buildPlanRows, planDate, planKeyOf, planStatus } from '../../../lib/readers/skills/testPlan.mjs'

const READ_AT = '2026-11-14T10:00:00Z'
const header = (status, extra = '') => `# Feature\nOwner: QA owner · Jira: BCIN-1\n${status}\n\n## Context\n${extra}\n`

describe('planStatus', () => {
  it.each([
    ['Status: approved', 'approved', 'approved'],
    ['Status: **approved**  ', 'approved', 'approved'],
    ['Status: detailed', 'active', 'detailed'],
    ['Status: skeleton', 'active', 'skeleton'],
    ['Status: skeleton-approved', 'active', 'skeleton-approved'],
    ['Status: abandoned (owner dropped the feature)', 'abandoned', 'abandoned'],
    ['Status: superseded', 'abandoned', 'superseded'],
    ['Status: mystery', null, 'mystery'],
  ])('%s → %s', (line, status, statusRaw) => {
    expect(planStatus({ planText: header(line) })).toEqual({ status, statusRaw })
  })

  it('prefers CURRENT-REVISION plan_status over the markdown header', () => {
    expect(planStatus({ planText: header('Status: detailed'), currentRevision: { plan_status: 'approved' } })).toEqual({ status: 'approved', statusRaw: 'approved' })
  })

  it('falls back to a skeleton approval file when no plan file exists', () => {
    expect(planStatus({ planText: null, skeletonApproval: { recordedAt: '2026-10-23 13:28 +08:00' } })).toEqual({ status: 'active', statusRaw: 'skeleton-approved' })
  })

  it('has no status when nothing records one', () => {
    expect(planStatus({ planText: null })).toEqual({ status: null, statusRaw: null })
  })
})

describe('planDate', () => {
  it('takes the earliest of draft folder, skeleton approval, revision and approval lines', () => {
    const planText = header('Status: approved', '- Approval: owner approved in chat on 2026-11-03.\n- Jira created 2026-06-19.')
    expect(planDate({ folder: 'BCIN-1', planText, fallbackDate: '2026-11-10' })).toBe('2026-11-03')
    expect(planDate({ folder: 'BCIN-1', planText, draftDir: 'detailed-20261023-150835', fallbackDate: '2026-11-10' })).toBe('2026-10-23')
    expect(planDate({ folder: 'BCIN-1', planText: null, skeletonApproval: { recordedAt: '2026-10-21 13:28 +08:00' }, fallbackDate: '2026-11-10' })).toBe('2026-10-21')
    expect(planDate({ folder: 'BCIN-1', planText: null, currentRevision: { revision: '20261025-r2' }, fallbackDate: '2026-11-10' })).toBe('2026-10-25')
    expect(planDate({ folder: 'blind-BCIN-9-20261020', planText: null, fallbackDate: '2026-11-10' })).toBe('2026-10-20')
  })

  it('uses the fallback date when nothing in the plan is dated', () => {
    expect(planDate({ folder: 'BCIN-1', planText: header('Status: skeleton'), fallbackDate: '2026-11-10' })).toBe('2026-11-10')
  })
})

describe('planKeyOf', () => {
  it.each([['BCIN-1140-web', 'BCIN-1140'], ['BCVE-11350', 'BCVE-11350'], ['blind-BCIN-9416-20261020', 'BCIN-9416'], ['notes', null]])('%s → %s', (folder, key) => {
    expect(planKeyOf(folder)).toBe(key)
  })
})

const basePlan = {
  folder: 'BCIN-1140-web',
  plan: { ref: 'qa-test-plan/BCIN-1140-web/test-plan.md', hash: 'sha256:abc', text: header('Status: approved', '- Approved for execution by the owner on 2026-11-07.') },
  currentRevision: null, skeletonApproval: null,
  approvedCases: [{ id: 'TC-01', title: 'Smoke' }, { id: 'TC-02', title: 'Menus' }],
  draft: null, fallbackDate: '2026-11-12',
}

describe('buildPlanRows', () => {
  it('reads "Superseded by" only from the header, also after " · ", never from the body', () => {
    const inline = { ...basePlan, plan: { ...basePlan.plan, text: '# F\nOwner: QA · Superseded by: BCIN-1-web\nStatus: superseded\n\n## Context\nx\n' } }
    expect(buildPlanRows(inline, READ_AT).rows[0].facts.supersededBy).toBe('BCIN-1-web')
    const body = { ...basePlan, plan: { ...basePlan.plan, text: header('Status: approved', 'Superseded by: BCIN-9-old') } }
    expect(buildPlanRows(body, READ_AT).rows[0].facts.supersededBy).toBeNull()
  })

  it('records the folder a superseded plan names (SPEC-no-silent-pending §4.2)', () => {
    const plan = { ...basePlan, plan: { ...basePlan.plan, text: header('Status: superseded\nSuperseded by: BCIN-1-web') } }
    expect(buildPlanRows(plan, READ_AT).rows[0].facts).toMatchObject({ statusRaw: 'superseded', supersededBy: 'BCIN-1-web' })
    expect(buildPlanRows(basePlan, READ_AT).rows[0].facts.supersededBy).toBeNull()
  })

  it('emits one plan row and no scenario rows without a frozen draft', () => {
    const out = buildPlanRows(basePlan, READ_AT)
    expect(out.noFrozenDraft).toBe(true)
    expect(out.rows).toHaveLength(1)
    expect(out.rows[0]).toMatchObject({
      id: 'plan-scenario:BCIN-1140-web:plan', lane: 'plan-scenario', date: '2026-11-07', project: 'BCIN', model: null,
      facts: { kind: 'plan', key: 'BCIN-1140', folder: 'BCIN-1140-web', status: 'approved', statusRaw: 'approved', caseCount: 2, hasFrozenDraft: false },
      source: { kind: 'qa-test-plan', ref: 'qa-test-plan/BCIN-1140-web/test-plan.md', hash: 'sha256:abc', readAt: READ_AT },
    })
    expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
  })

  it('emits scenario rows when a frozen draft exists: matched, noise and missing', () => {
    const draft = { ref: 'qa-test-plan/BCIN-1140-web/detailed-20261105-101010/main-draft.md', dir: 'detailed-20261105-101010', cases: [{ id: 'TC-01', title: 'Smoke' }, { id: 'TC-05', title: 'menus' }, { id: 'TC-06', title: 'Dropped' }] }
    const out = buildPlanRows({ ...basePlan, draft }, READ_AT)
    expect(out.noFrozenDraft).toBe(false)
    const scen = out.rows.filter((r) => r.facts.kind === 'scenario').map((r) => [r.id, r.facts.inDraft, r.facts.inApproved, r.facts.planApproved, r.facts.matchedBy, r.facts.matchUnclear])
    expect(scen).toEqual([
      ['plan-scenario:BCIN-1140-web:scenario:TC-01', true, true, true, 'id', false],
      ['plan-scenario:BCIN-1140-web:scenario:TC-05', true, true, true, 'title', false],
      ['plan-scenario:BCIN-1140-web:scenario:TC-06', true, false, true, null, true],
    ])
    expect(out.rows.find((r) => r.facts.kind === 'plan').date).toBe('2026-11-05')
    expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
  })

  it('marks approved cases the draft never had as missing (not in draft)', () => {
    const draft = { ref: 'd/main-draft.md', dir: 'detailed-20261105-101010', cases: [{ id: 'TC-01', title: 'Smoke' }] }
    const missing = buildPlanRows({ ...basePlan, draft }, READ_AT).rows.find((r) => r.id.endsWith(':scenario:TC-02'))
    expect(missing.facts).toMatchObject({ inDraft: false, inApproved: true, planApproved: true, matchUnclear: true, title: 'Menus' })
  })

  it('a frozen draft matches TC ids by id only: no title pairs, nothing unclear (decision 1)', () => {
    const draft = { ref: 'qa-test-plan/BCIN-1140-web/draft.frozen.md', dir: '.', frozen: true, cases: [{ id: 'TC-01', title: 'Smoke' }, { id: 'TC-05', title: 'menus' }, { id: 'TC-06', title: 'Dropped' }] }
    const scen = buildPlanRows({ ...basePlan, draft }, READ_AT).rows.filter((r) => r.facts.kind === 'scenario')
      .map((r) => [r.facts.caseId, r.facts.inDraft, r.facts.inApproved, r.facts.matchedBy, r.facts.matchUnclear])
    expect(scen).toEqual([
      ['TC-01', true, true, 'id', false],
      ['TC-02', false, true, null, false],
      ['TC-05', true, false, null, false],
      ['TC-06', true, false, null, false],
    ])
  })

  it('a frozen draft keeps the title fallback for T-numbered cases', () => {
    const draft = { ref: 'qa-test-plan/BCIN-1140-web/draft.frozen.md', dir: '.', frozen: true, cases: [{ id: 'T01', title: 'Smoke' }, { id: 'T02', title: 'Gone' }] }
    const scen = buildPlanRows({ ...basePlan, draft }, READ_AT).rows.filter((r) => r.facts.kind === 'scenario')
      .map((r) => [r.facts.caseId, r.facts.matchedBy, r.facts.matchUnclear])
    expect(scen).toEqual([['T01', 'title', false], ['T02', null, true], ['TC-02', null, true]])
  })

  it('titles an id-only draft case from its approved match', () => {
    const draft = { ref: 'qa-test-plan/BCIN-1140-web/draft.frozen.json', dir: '.', cases: [{ id: 'TC-01', title: null }, { id: 'TC-07', title: null }] }
    const rows = buildPlanRows({ ...basePlan, draft }, READ_AT).rows
    expect(rows.find((r) => r.id.endsWith(':scenario:TC-01')).facts.title).toBe('Smoke')
    expect(rows.find((r) => r.id.endsWith(':scenario:TC-07')).facts.title).toBeNull()
  })

  it('keeps inApproved unknown when the folder has a draft but no approved plan', () => {
    const draft = { ref: 'qa-test-plan/blind-BCIN-9-20261020/detailed-drafts/core.md', dir: 'detailed-drafts', cases: [{ id: 'TC-01', title: 'Smoke' }] }
    const out = buildPlanRows({ ...basePlan, folder: 'blind-BCIN-9-20261020', plan: null, approvedCases: null, skeletonApproval: { recordedAt: '2026-10-23 13:28 +08:00' }, draft }, READ_AT)
    expect(out.rows.map((r) => [r.facts.kind, r.facts.status ?? null, r.facts.inApproved ?? null, r.facts.planApproved ?? null])).toEqual([['plan', 'active', null, null], ['scenario', null, null, false]])
    expect(out.rows[0].source.ref).toBe('qa-test-plan/blind-BCIN-9-20261020')
    expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
  })

  it('puts a valid freeze provenance kind on the plan row and null otherwise', () => {
    const draft = { ref: 'qa-test-plan/BCIN-1140-web/draft.frozen.md', dir: '.', cases: [{ id: 'TC-01', title: 'Smoke' }] }
    const kindOf = (freezeProvenance) => buildPlanRows({ ...basePlan, draft, freezeProvenance }, READ_AT).rows[0].facts.freezeProvenance
    expect(kindOf('rebuilt-from-transcript')).toBe('rebuilt-from-transcript')
    expect(buildPlanRows(basePlan, READ_AT).rows[0].facts.freezeProvenance).toBeNull()
    for (const bad of [undefined, null, '', 'Rebuilt', 'rebuilt from transcript', 'x'.repeat(41), 7, { kind: 'rebuilt' }, ['rebuilt']]) expect(kindOf(bad)).toBeNull()
    expect(buildPlanRows({ ...basePlan, draft, freezeProvenance: 'rebuilt-from-transcript' }, READ_AT).rows.every((r) => validateRow(r).ok)).toBe(true)
  })

  it('quarantines a folder with no plan status anywhere', () => {
    const out = buildPlanRows({ ...basePlan, plan: null, approvedCases: null }, READ_AT)
    expect(out.rows).toEqual([])
    expect(out.quarantine).toEqual([{ ref: 'qa-test-plan/BCIN-1140-web', reason: 'NO_PLAN_STATUS', detail: null }])
  })
})
