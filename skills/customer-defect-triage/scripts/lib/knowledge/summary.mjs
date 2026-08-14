const lessonLines = (title, items) => [
  `## ${title}`,
  ...(items.length ? items.map((item) => `- [${item.evidenceId}] ${item.excerpt}`) : ['- none']),
]

export const renderClosedSummary = (record) => [
  `# ${record.issueKey}`,
  '',
  `- lifecycleGeneration: ${record.lifecycleGeneration}`,
  `- closureRevision: ${record.closureRevision}`,
  `- closedAt: ${record.closedAt}`,
  `- status: ${record.jira.status}`,
  `- resolution: ${record.jira.resolution}`,
  `- primaryOwnerAccountId: ${record.jira.primaryOwnerAccountId}`,
  `- reproductionState: ${record.triage.reproductionState}`,
  `- informationState: ${record.triage.informationState}`,
  '',
  ...lessonLines('Root cause', record.lessons.rootCause),
  ...lessonLines('Workaround', record.lessons.workaround),
  ...lessonLines('Fix', record.lessons.fix),
  '',
  '## Provenance',
  ...record.provenance.map((item) => `- ${item.evidenceId}`),
].join('\n')
