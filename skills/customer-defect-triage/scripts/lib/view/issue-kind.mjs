export const isStoryIssue = (row) => row?.issueType === 'Story'
  || row?.customerIssueKind === 'enhancement'

export const issueKindLabel = (row) => isStoryIssue(row) ? 'Story' : 'Defect'

export const isChannelOnlyIssue = (row) => isStoryIssue(row) || row?.escalated === true
