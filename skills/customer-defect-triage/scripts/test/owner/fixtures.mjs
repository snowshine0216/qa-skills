import policy from '../../../config/comment-author-policy.json' with { type: 'json' }

export const CANDIDATE_COMMIT = 'a'.repeat(40)
export const CANDIDATE_TREE = 'b'.repeat(40)
export const AS_OF_CUTOFF = '2026-08-06T00:00:00.000Z'
export const OBSERVED_AT = '2026-08-06T00:00:00.000Z'
export const SOURCE_REVISION = '2026-08-05T06:00:00.000Z'
export const SOURCE_POLICY = 'customer-defect-source-v2'
export const REDACTION_PROFILE = 'customer-defect-redaction-v2'
export const EXACT_PROJECTS = Object.freeze(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'])
export const CANDIDATE_ORDER = Object.freeze([
  'yaolli', 'xuyin', 'pchen', 'sxiong', 'lizhu', 'shuanwang',
  'xuezhang', 'bxu', 'yatong', 'yihu', 'miyan', 'bizhu',
])
export const CANDIDATE_ACCOUNT_IDS = Object.freeze({
  yaolli: '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40',
  xuyin: '5c6689ca27daf22edc5dc5be',
  pchen: '557058:68e32e34-94c8-4c62-8932-f4c221985b06',
  sxiong: '557058:94d57215-29f6-4706-b1be-6325e0f12fc0',
  lizhu: '557058:65fbcfd5-7a9a-49f4-998d-298bfa908a5b',
  shuanwang: '5c6678e5bc6e9876e6842057',
  xuezhang: '5c82655262a2f76817b7f689',
  bxu: '557058:dece6a53-d9c8-48f9-8f81-17a4b498d7a1',
  yatong: '61ba51a91baa2b0069e93f95',
  yihu: '5b72cdcee6230705b624d9c6',
  miyan: '557058:5adfb8b4-5972-4b2f-80cf-f8f9529b379f',
  bizhu: '557058:335cdb7e-3bd0-45ab-95e5-0f7d506533ec',
})

export const comment = ({
  id, accountId, accountType = 'atlassian', created,
  displayName = 'Sensitive Name', body = 'customer body must not survive',
}) => ({
  id,
  author: {
    accountId,
    accountType,
    displayName,
    emailAddress: 'sensitive@example.test',
  },
  created,
  updated: created,
  body,
  bodyText: body,
})

const sixteenComments = Array.from({ length: 16 }, (_, index) => comment({
  id: `comment-${index + 1}`,
  accountId: index % 2 === 0 ? CANDIDATE_ACCOUNT_IDS.xuyin : CANDIDATE_ACCOUNT_IDS.pchen,
  created: `2026-08-05T05:${String(index + 1).padStart(2, '0')}:00.000Z`,
}))

const assignmentIssue = {
  issueKey: 'BCFR-100',
  lifecycleGeneration: 2,
  sourceRevision: SOURCE_REVISION,
  sourcePolicyVersion: SOURCE_POLICY,
  redactionProfileVersion: REDACTION_PROFILE,
  comments: [
    comment({
      id: 'missing-author',
      accountId: null,
      accountType: null,
      created: '2026-08-05T04:00:00.000Z',
    }),
    comment({
      id: 'after-cutoff',
      accountId: CANDIDATE_ACCOUNT_IDS.yaolli,
      created: '2026-08-07T00:00:00.000Z',
    }),
  ],
  changelog: [
    {
      id: 'hist-assign',
      created: '2026-08-05T03:00:00.000Z',
      author: { accountId: 'actor-1', accountType: 'atlassian', displayName: 'Hidden Actor' },
      items: [{
        field: 'assignee',
        fieldId: 'assignee',
        from: 'old-assignee',
        to: CANDIDATE_ACCOUNT_IDS.sxiong,
        fromString: 'Old Owner',
        toString: 'Hidden Assignee',
      }],
    },
    {
      id: 'hist-work',
      created: '2026-08-05T03:10:00.000Z',
      author: { accountId: 'actor-2', accountType: 'atlassian' },
      items: [{ field: 'status', fieldId: 'status', from: '1', to: '3' }],
    },
    {
      id: 'hist-label',
      created: '2026-08-05T03:20:00.000Z',
      author: { accountId: 'actor-3', accountType: 'atlassian' },
      items: [{ field: 'labels', fieldId: 'labels', from: null, to: 'ops' }],
    },
    {
      id: 'hist-close',
      created: '2026-08-05T03:30:00.000Z',
      author: { accountId: 'actor-4', accountType: 'atlassian' },
      items: [{ field: 'resolution', fieldId: 'resolution', from: null, to: '10000' }],
    },
    {
      id: 'hist-late',
      created: '2026-08-08T00:00:00.000Z',
      author: { accountId: 'actor-5', accountType: 'atlassian' },
      items: [{ field: 'assignee', fieldId: 'assignee', from: CANDIDATE_ACCOUNT_IDS.sxiong, to: 'late' }],
    },
  ],
  fields: {
    customfield_10520: CANDIDATE_ACCOUNT_IDS.lizhu,
    qaOwner: 'Lizhu',
  },
}

export const SANITIZED_HISTORY = Object.freeze({
  candidateCommit: CANDIDATE_COMMIT,
  candidateTree: CANDIDATE_TREE,
  asOfCutoff: AS_OF_CUTOFF,
  observedAt: OBSERVED_AT,
  projects: EXACT_PROJECTS,
  policy,
  issues: Object.freeze([
    Object.freeze({
      issueKey: 'BCDA-10700',
      lifecycleGeneration: 1,
      sourceRevision: SOURCE_REVISION,
      sourcePolicyVersion: SOURCE_POLICY,
      redactionProfileVersion: REDACTION_PROFILE,
      comments: sixteenComments,
      changelog: [],
      fields: { customfield_10520: CANDIDATE_ACCOUNT_IDS.xuyin },
    }),
    assignmentIssue,
  ]),
})
