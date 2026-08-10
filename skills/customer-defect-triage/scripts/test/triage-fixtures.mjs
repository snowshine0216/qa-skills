export const observation = (overrides = {}) => ({
  evidenceId: 'e1', authorKind: 'human', sourceKind: 'jira_comment',
  createdAt: '2026-08-10T00:00:00.000Z', environment: 'customer',
  outcome: 'confirmed', confidence: 0.9, excerpt: 'Sanitized observation.', ...overrides,
})

export const observations = (...items) => items.map((item, index) => observation({ evidenceId: `e${index + 1}`, ...item }))
