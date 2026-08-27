import { describe, expect, it } from 'vitest'
import {
  LIVE_UNSCHEDULED_EXCLUDE_LABELS,
  LIVE_UNSCHEDULED_RELEASE_NAMES,
  evaluateSourceMembership,
} from '../lib/source-policy.mjs'
import { LIVE_SOURCE_PROJECTS } from '../lib/source-scope.mjs'

const APPROVED_POLICY = Object.freeze({
  issueType: 'Defect',
  projects: Object.freeze(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN']),
  affectedCustomersField: 'customfield_10355',
  executiveEscalationField: 'customfield_10126',
  releaseField: 'customfield_10422',
  supportActorRegistry: Object.freeze({ supportActorAccountIds: Object.freeze(['support-1']) }),
  supportApproval: Object.freeze({
    decision: 'approved',
    registryHash: 'a3d3d54eb9bb86e286a0e70fab6989457cf0d160dcf8badeccfdcfddb89860c8',
    approvedBy: 'xuyin',
    approvedAt: '2026-08-09T00:00:00.000Z',
    activeAccountIds: Object.freeze(['support-1']),
  }),
})

const issue = ({ fields: fieldOverrides = {}, ...overrides } = {}) => ({
  fields: {
    issuetype: { name: 'Defect' },
    status: { statusCategory: { key: 'indeterminate' } },
    project: { key: 'BCDA' },
    customfield_10355: { type: 'doc', content: [{ type: 'paragraph' }] },
    customfield_10126: { value: 'No' },
    customfield_10422: { name: 'Unscheduled' },
    ...fieldOverrides,
  },
  ...overrides,
})

const comments = [{ author: { accountId: 'support-1' } }]

describe('evaluateSourceMembership', () => {
  it('[A1-policy-unavailable] fails closed when its policy boundary is unavailable', () => {
    expect(evaluateSourceMembership({ issue: issue(), comments, policy: null }))
      .toMatchObject({ customerDefect: false, inTriage: false, supportOnly: false })
  })

  it.each([
    ['a forged bare approval', { approved: true, activeAccountIds: ['support-1'] }],
    ['a registry hash mismatch', { ...APPROVED_POLICY.supportApproval, registryHash: 'wrong' }],
    ['an active-account mismatch', { ...APPROVED_POLICY.supportApproval, activeAccountIds: ['other-account'] }],
  ])('fails closed for %s', (_label, supportApproval) => {
    const policy = { ...APPROVED_POLICY, supportApproval }
    expect(evaluateSourceMembership({ issue: issue(), comments, policy }))
      .toMatchObject({ supportOnly: false, inTriage: false, reason: 'not_triage_eligible' })
  })

  it('fails closed for a partial policy without projects', () => {
    const { projects, ...partialPolicy } = APPROVED_POLICY
    expect(evaluateSourceMembership({ issue: issue(), comments, policy: partialPolicy }))
      .toMatchObject({ customerDefect: false, inTriage: false })
  })

  it.each([
    ['a missing required status category', { status: { name: 'Open' } }],
    ['a missing release field', { customfield_10422: undefined }],
  ])('fails closed for %s', (_label, fields) => {
    const altered = issue({ fields })
    expect(evaluateSourceMembership({ issue: altered, comments, policy: APPROVED_POLICY }))
      .toMatchObject({ customerDefect: false, unscheduled: false, inTriage: false })
  })

  it('rejects arbitrary projects from source membership', () => {
    const altered = issue({ fields: { project: { key: 'BCXX' } } })
    expect(evaluateSourceMembership({ issue: altered, comments, policy: APPROVED_POLICY }))
      .toMatchObject({ customerDefect: false, inTriage: false })
  })

  it('fails closed when a caller supplies only a partial exact-five policy', () => {
    expect(evaluateSourceMembership({ issue: issue(), comments, policy: { ...APPROVED_POLICY, projects: ['BCFR'] } }))
      .toMatchObject({ customerDefect: false, inTriage: false })
  })

  it('[A1-unscheduled-support-only] includes an untouched unscheduled customer defect with support-only comments', () => {
    expect(evaluateSourceMembership({ issue: issue(), comments, policy: APPROVED_POLICY })).toEqual({
      customerDefect: true, escalated: false, unscheduled: true,
      supportOnly: true, inTriage: true, unscheduledOverlayExcluded: false,
      reason: 'untouched_unscheduled',
    })
  })

  it('uses statusCategory.key rather than the status display name', () => {
    const closed = issue({ fields: { status: { name: 'Open', statusCategory: { key: 'done' } } } })
    expect(evaluateSourceMembership({ issue: closed, comments, policy: APPROVED_POLICY })).toMatchObject({
      customerDefect: false, inTriage: false, reason: 'not_customer_defect',
    })
  })

  it('[A1-escalation] lets escalation bypass zero comments and support approval', () => {
    const escalated = issue({ fields: { customfield_10126: { value: 'Yes' } } })
    expect(evaluateSourceMembership({
      issue: escalated, comments: [], policy: { ...APPROVED_POLICY, supportApproval: { decision: 'deferred' } },
    })).toMatchObject({ escalated: true, supportOnly: false, inTriage: true, reason: 'escalated' })
  })

  it.each([null, { name: 'Unscheduled' }])('treats release %j as unscheduled', (release) => {
    const candidate = issue({ fields: { customfield_10422: release } })
    expect(evaluateSourceMembership({ issue: candidate, comments, policy: APPROVED_POLICY }))
      .toMatchObject({ unscheduled: true, inTriage: true })
  })

  it('keeps present null escalation and release values as a non-escalated unscheduled customer defect', () => {
    const candidate = issue({ fields: { customfield_10126: null, customfield_10422: null } })

    expect(evaluateSourceMembership({ issue: candidate, comments, policy: APPROVED_POLICY })).toEqual({
      customerDefect: true, escalated: false, unscheduled: true,
      supportOnly: true, inTriage: true, unscheduledOverlayExcluded: false,
      reason: 'untouched_unscheduled',
    })
  })

  it('rejects scheduled non-escalated defects even with support-only comments', () => {
    const scheduled = issue({ fields: { customfield_10422: { name: '2026 Update 1' } } })
    expect(evaluateSourceMembership({ issue: scheduled, comments, policy: APPROVED_POLICY }))
      .toMatchObject({ unscheduled: false, supportOnly: true, inTriage: false, reason: 'not_triage_eligible' })
  })

  it('[A1-reject-BCEN] rejects BCEN from source and triage membership', () => {
    const candidate = issue({ fields: { project: { key: 'BCEN' }, customfield_10126: { value: 'Yes' } } })
    expect(evaluateSourceMembership({ issue: candidate, comments: [], policy: APPROVED_POLICY }))
      .toMatchObject({ customerDefect: false, inTriage: false, reason: 'not_customer_defect' })
  })

  it('[A1-reject-BHDE] rejects BHDE from source and triage membership', () => {
    const candidate = issue({ fields: { project: { key: 'BHDE' }, customfield_10126: { value: 'Yes' } } })
    expect(evaluateSourceMembership({ issue: candidate, comments: [], policy: APPROVED_POLICY }))
      .toMatchObject({ customerDefect: false, inTriage: false, reason: 'not_customer_defect' })
  })

  it.each(['BCEN', 'BHDE'])('excludes %s from source and triage membership', (projectKey) => {
    const candidate = issue({ fields: { project: { key: projectKey }, customfield_10126: { value: 'Yes' } } })
    expect(evaluateSourceMembership({ issue: candidate, comments: [], policy: APPROVED_POLICY }))
      .toMatchObject({ customerDefect: false, inTriage: false, reason: 'not_customer_defect' })
  })

  it('keeps BCSA out of a five-project policy', () => {
    const candidate = issue({ fields: { project: { key: 'BCSA' } } })
    expect(evaluateSourceMembership({ issue: candidate, comments, policy: APPROVED_POLICY }))
      .toMatchObject({ customerDefect: false, inTriage: false, reason: 'not_customer_defect' })
  })

  it('includes a BCSA unscheduled customer defect under the live-seven policy', () => {
    const livePolicy = {
      ...APPROVED_POLICY,
      projects: LIVE_SOURCE_PROJECTS,
    }
    const candidate = issue({ fields: { project: { key: 'BCSA' } } })
    expect(evaluateSourceMembership({ issue: candidate, comments, policy: livePolicy }))
      .toMatchObject({ customerDefect: true, unscheduled: true, inTriage: true })
  })

  it('treats Urgent Research as scheduled when extra unscheduled names are absent', () => {
    const candidate = issue({ fields: { customfield_10422: { name: 'Urgent Research' } } })
    expect(evaluateSourceMembership({ issue: candidate, comments, policy: APPROVED_POLICY }))
      .toMatchObject({ unscheduled: false, inTriage: false, reason: 'not_triage_eligible' })
  })

  it('treats Urgent Research as unscheduled on the live overlay extra-name list', () => {
    const livePolicy = {
      ...APPROVED_POLICY,
      projects: LIVE_SOURCE_PROJECTS,
      extraUnscheduledReleaseNames: LIVE_UNSCHEDULED_RELEASE_NAMES,
    }
    const candidate = issue({ fields: { customfield_10422: { name: 'Urgent Research' } } })
    expect(evaluateSourceMembership({ issue: candidate, comments, policy: livePolicy }))
      .toMatchObject({
        customerDefect: true, unscheduled: true, inTriage: true,
        unscheduledOverlayExcluded: false, reason: 'untouched_unscheduled',
      })
  })

  it('keeps unlabeled Unscheduled on the live overlay and drops listed Q3 labels', () => {
    const livePolicy = {
      ...APPROVED_POLICY,
      projects: LIVE_SOURCE_PROJECTS,
      extraUnscheduledReleaseNames: LIVE_UNSCHEDULED_RELEASE_NAMES,
      excludeUnscheduledLabels: LIVE_UNSCHEDULED_EXCLUDE_LABELS,
    }
    expect(LIVE_UNSCHEDULED_EXCLUDE_LABELS).toEqual([
      'lizhu_Q3', 'yaoli_Q3', 'shuanwang_Q3', 'sxiong_Q3', 'pchen_Q3', 'xuyin_Q3',
      'xuezhang_Q3', 'bizhu_Q3', 'bxu_Q3', 'yatong_Q3', 'miyan_Q3', 'yihu_Q3',
    ])
    expect(LIVE_UNSCHEDULED_EXCLUDE_LABELS).not.toContain('nwang_Q3')
    const unlabeled = issue({ fields: { labels: [] } })
    const q3 = issue({ fields: { labels: ['yaoli_Q3'] } })
    const nwangQ3 = issue({ fields: { labels: ['nwang_Q3'] } })
    expect(evaluateSourceMembership({ issue: unlabeled, comments, policy: livePolicy }))
      .toMatchObject({ unscheduled: true, inTriage: true, unscheduledOverlayExcluded: false })
    expect(evaluateSourceMembership({ issue: q3, comments, policy: livePolicy }))
      .toMatchObject({
        unscheduled: true, inTriage: false, unscheduledOverlayExcluded: true,
        reason: 'not_triage_eligible',
      })
    expect(evaluateSourceMembership({ issue: nwangQ3, comments, policy: livePolicy }))
      .toMatchObject({ unscheduled: true, inTriage: true, unscheduledOverlayExcluded: false })
  })

  it('keeps Escalated membership when a listed Q3 label is present', () => {
    const livePolicy = {
      ...APPROVED_POLICY,
      projects: LIVE_SOURCE_PROJECTS,
      excludeUnscheduledLabels: LIVE_UNSCHEDULED_EXCLUDE_LABELS,
    }
    const candidate = issue({
      fields: { customfield_10126: { value: 'Yes' }, labels: ['yaoli_Q3'] },
    })
    expect(evaluateSourceMembership({ issue: candidate, comments: [], policy: livePolicy }))
      .toMatchObject({
        escalated: true, inTriage: true, unscheduledOverlayExcluded: false, reason: 'escalated',
      })
  })

  it('includes a QAC unscheduled customer defect under the live-seven policy', () => {
    const livePolicy = {
      ...APPROVED_POLICY,
      projects: LIVE_SOURCE_PROJECTS,
    }
    const candidate = issue({ fields: { project: { key: 'QAC' } } })
    expect(evaluateSourceMembership({ issue: candidate, comments, policy: livePolicy }))
      .toMatchObject({ customerDefect: true, unscheduled: true, inTriage: true })
  })
})
