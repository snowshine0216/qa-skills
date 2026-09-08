export const VALID_LIMITS = Object.freeze({
  source: 10,
  query: 20,
  attempt: 3,
  timeMs: 60_000,
})

export function complaint(overrides = {}) {
  return Object.freeze({
    scopeId: 'scope-1',
    complaintId: 'C-1',
    ...overrides,
  })
}

export function family(overrides = {}) {
  const complaints = Object.freeze(
    (overrides.complaints ?? [complaint({ complaintId: overrides.familyId ?? 'C-1' })]).map((row) => (
      Object.isFrozen(row) ? row : complaint(row)
    )),
  )
  return Object.freeze({
    familyId: 'fam-1',
    impact: 1,
    recurrence: 1,
    contradiction: 1,
    actionability: 1,
    evidenceRichness: 'adequate',
    hypothesisAlignment: 'supports-leading',
    ...overrides,
    complaints,
  })
}

export function freezeFamilies(rows) {
  return Object.freeze(rows.map((row) => (Object.isFrozen(row) ? row : family(row))))
}

export function eightRankedFamilies() {
  return freezeFamilies([
    family({ familyId: 'fam-6', impact: 30, recurrence: 3, contradiction: 3, actionability: 3 }),
    family({ familyId: 'fam-1', impact: 80, recurrence: 8, contradiction: 8, actionability: 8 }),
    family({
      familyId: 'fam-poor',
      impact: 10,
      recurrence: 1,
      contradiction: 1,
      actionability: 1,
      evidenceRichness: 'poor',
    }),
    family({ familyId: 'fam-3', impact: 60, recurrence: 6, contradiction: 6, actionability: 6 }),
    family({
      familyId: 'fam-challenge',
      impact: 20,
      recurrence: 2,
      contradiction: 2,
      actionability: 2,
      hypothesisAlignment: 'challenges-leading',
    }),
    family({ familyId: 'fam-5', impact: 40, recurrence: 4, contradiction: 4, actionability: 4 }),
    family({ familyId: 'fam-2', impact: 70, recurrence: 7, contradiction: 7, actionability: 7 }),
    family({ familyId: 'fam-4', impact: 50, recurrence: 5, contradiction: 5, actionability: 5 }),
  ])
}

export function investigationCase(overrides = {}) {
  return Object.freeze({
    id: 'case-1',
    familyId: 'fam-1',
    status: 'in-progress',
    stopped: false,
    nextAction: 'collect-evidence',
    ...overrides,
  })
}

export function freezeCases(rows) {
  return Object.freeze(rows.map((row) => (Object.isFrozen(row) ? row : investigationCase(row))))
}
