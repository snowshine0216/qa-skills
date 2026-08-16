import { publishCompleteGeneration } from './publish.mjs'

const omitCostEnd = (complete, stage) => ({
  ...complete,
  costEvents: complete.costEvents.filter((event) =>
    !(event.kind === 'end' && event.stage === stage)),
})

const FAULTS = Object.freeze({
  complete: (complete) => ({ ...complete }),
  'in-progress': (complete) => ({ ...complete, runStatus: 'in_progress' }),
  'missing-lifecycle': (complete, testCase) => omitCostEnd(complete, testCase.omitCostEndFor),
  'missing-trace': (complete, testCase) => ({
    ...complete,
    traceRecords: complete.traceRecords.filter((row) => row.stage !== testCase.omitTraceFor),
  }),
  'missing-decision': (complete) => ({ ...complete, decisions: [] }),
  'missing-receipt': (complete) => ({
    ...complete,
    receipts: complete.receipts.map((row) => ({ ...row, durable: false, state: 'pending' })),
  }),
  'missing-artifact': (complete) => ({
    ...complete,
    artifacts: complete.artifacts.map((row) => ({ ...row, exists: false })),
  }),
  'missing-high-water-mark': (complete) => ({
    ...complete, projections: [{ id: 'candidate', highWaterMarks: {} }],
  }),
  'missing-dispatch': (complete) => ({
    ...complete,
    dispatches: complete.dispatches.map((row) => ({
      ...row, receipt: null, terminalFailure: null, validatedOutput: null,
      timing: null, tokens: null,
    })),
  }),
  'missing-report': (complete) => ({ ...complete, prePublicationReport: null }),
  'residual-redaction': (complete, testCase) => ({
    ...complete, residualFindings: testCase.residualFindings ?? [],
  }),
})

export const applyFaultCase = (complete, testCase = {}) => {
  const apply = FAULTS[testCase.kind] ?? FAULTS.complete
  const next = apply(complete, testCase)
  return testCase.deliveryReceipts
    ? { ...next, deliveryReceipts: testCase.deliveryReceipts }
    : next
}

const increment = (counts, published, incomplete) => {
  if (!incomplete) return counts
  return {
    incompleteProjectionPublishCount:
      counts.incompleteProjectionPublishCount + Number(published.published),
    notificationBeforeCompletenessCount:
      counts.notificationBeforeCompletenessCount + Number(published.notified),
    lastKnownGoodReplacementCount:
      counts.lastKnownGoodReplacementCount + Number(published.replacedLastKnownGood),
    incompleteHeadlineInclusionCount:
      counts.incompleteHeadlineInclusionCount + Number(published.headlineIncluded),
  }
}

export const replayFaultMatrix = async (fixture) => {
  const zero = {
    incompleteProjectionPublishCount: 0,
    notificationBeforeCompletenessCount: 0,
    lastKnownGoodReplacementCount: 0,
    incompleteHeadlineInclusionCount: 0,
  }
  const cases = []
  let counts = zero
  for (const testCase of fixture.cases ?? []) {
    const input = applyFaultCase(fixture.complete, testCase)
    const published = await publishCompleteGeneration({
      ...input, lastKnownGood: fixture.lastKnownGood,
    })
    counts = increment(counts, published, testCase.kind !== 'complete')
    cases.push({ name: testCase.name, completeness: published.completeness, published: published.published })
  }
  return { ...counts, caseCount: cases.length, cases }
}
