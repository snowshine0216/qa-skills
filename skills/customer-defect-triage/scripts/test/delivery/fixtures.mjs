export const XUYIN = '5c6689ca27daf22edc5dc5be'
export const YAOLLI = '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40'
export const PCHEN = '557058:68e32e34-94c8-4c62-8932-f4c221985b06'

export const TZ = 'Asia/Shanghai'
export const WED_HOURLY = '2026-08-12T03:00:00.000Z'
export const WED_DAILY = '2026-08-12T10:00:00.000Z'
export const WED_RETRY = '2026-08-12T10:05:00.000Z'
export const WED_LATE = '2026-08-12T10:30:00.000Z'
export const THU_DAILY = '2026-08-13T10:00:00.000Z'
export const THU_FEISHU = '2026-08-13T10:10:00.000Z'
export const SAT_DAILY = '2026-08-15T10:00:00.000Z'
export const SUN_DAILY = '2026-08-16T10:00:00.000Z'

export const WED_WINDOW = Object.freeze({
  start: Date.parse('2026-08-11T16:00:00.000Z'),
  end: Date.parse('2026-08-12T10:00:00.000Z'),
})

export const comment = (accountId, commentId) => ({ accountId, commentId })

export const issue = (overrides = {}) => ({
  issueKey: 'BCDA-3401',
  inTriage: true,
  lifecycleGeneration: 1,
  processedBy: [{ accountId: XUYIN }],
  processingEvidenceStatus: 'complete',
  comments: [comment(XUYIN, 'c1')],
  proposedAccountId: null,
  ...overrides,
})

export const assignment = (overrides = {}) => ({
  issueKey: 'BCDA-3401',
  actionId: 'assign-1',
  at: WED_HOURLY,
  ...overrides,
})

export const action = (overrides = {}) => ({
  actionId: 'act-1',
  issueKey: 'BCDA-3401',
  kind: 'membership',
  at: Date.parse(WED_HOURLY),
  ...overrides,
})

export const campaignIssues = () => [
  issue({
    comments: [comment(XUYIN, 'c1'), comment(XUYIN, 'c2')],
  }),
  issue({
    lifecycleGeneration: 2,
    processedBy: [{ accountId: PCHEN }],
    comments: [comment(PCHEN, 'c1b')],
  }),
  issue({
    issueKey: 'BCDA-3402',
    processedBy: [{ accountId: XUYIN }, { accountId: PCHEN }],
    comments: [comment(XUYIN, 'c3'), comment(PCHEN, 'c4')],
  }),
  issue({
    issueKey: 'BCDA-3403',
    processedBy: [],
    processingEvidenceStatus: 'unresolved',
    comments: [],
  }),
  issue({
    issueKey: 'BCDA-10700',
    inTriage: false,
    processedBy: [{ accountId: YAOLLI }],
    comments: [comment(YAOLLI, 'c5')],
  }),
  issue({
    issueKey: 'BCDA-3404',
    processedBy: [],
    comments: [],
  }),
  issue({
    issueKey: 'BCDA-3405',
    processedBy: [{ accountId: PCHEN }, { accountId: XUYIN }],
    comments: [comment(PCHEN, 'c6'), comment(XUYIN, 'c7')],
    proposedAccountId: XUYIN,
  }),
  issue({
    issueKey: 'BCDA-3406',
    processedBy: [{ accountId: PCHEN }],
    comments: [comment(PCHEN, 'c8')],
    proposedAccountId: XUYIN,
  }),
]

export const campaignAssignments = () => [
  assignment({ actionId: 'assign-1' }),
  assignment({ actionId: 'assign-2' }),
  assignment({ issueKey: 'BCDA-3405', actionId: 'assign-3' }),
]

export const expectedCampaignCounts = Object.freeze({
  assignedTicketCount: 2,
  assignmentActionCount: 3,
  processedIssueCount: 6,
  multiQeProcessedCount: 2,
  unresolvedCount: 1,
  noProcessingObservedCount: 1,
  perQeProcessedCounts: Object.freeze({
    [XUYIN]: 3,
    [PCHEN]: 4,
    [YAOLLI]: 1,
  }),
})
