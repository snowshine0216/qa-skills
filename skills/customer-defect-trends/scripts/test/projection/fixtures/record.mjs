import { emptyOverlay, normalizeRecord } from '../../../lib/record/schema.mjs'

export function trendsRecord(overrides = {}) {
  const rcaClass = Object.hasOwn(overrides, 'rcaClass') ? overrides.rcaClass : null
  const rcaGist = Object.hasOwn(overrides, 'rcaGist')
    ? overrides.rcaGist
    : rcaClass === null
      ? null
      : 'coverage note'
  return normalizeRecord({
    key: 'BCFR-T001',
    project: 'BCFR',
    defectRelease: 'Never',
    escalated: false,
    regression: false,
    issueCategory: null,
    created: '2026-01-01T00:00:00.000Z',
    firstToDoneAt: '2026-01-11T00:00:00.000Z',
    statusCategory: 'done',
    ...overrides,
    rcaClass,
    rcaGist,
    deliverySurface: [...(overrides.deliverySurface ?? [])],
    capability: [...(overrides.capability ?? [])],
    overlay: {
      ...emptyOverlay(),
      ...(overrides.overlay ?? {}),
    },
  })
}
