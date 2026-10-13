const unknown = reason => ({ state: 'unknown', reason })

export function resumeDraft(input, receipt, recordedAt) {
  return { ...input, workId: input.resume.workId, sourceKind: 'imported-manual',
    lifecycle: 'not-started', verdict: null, review: { state: 'pending' },
    attemptId: unknown('Saved attempt identity not read'), attempts: unknown('Saved attempts not read'),
    checks: unknown('Saved agreed checks not read'), observations: unknown('Saved observations not read'),
    outstandingChecks: unknown('Saved outstanding checks not read'),
    target: unknown('Saved exact target not read'), scope: unknown('Saved scope not read'),
    symptom: unknown('Saved original symptom not read'), expectedBehavior: unknown('Saved oracle not read'),
    sources: [receipt], eventTime: unknown('Historical event time not read'),
    effort: input.effort ?? unknown('Historical effort not read'), usage: input.usage ?? unknown('Historical usage not read'),
    capturedAt: { value: recordedAt, provenance: 'injected-clock', timezone: 'offset-in-value' },
    questions: ['Reread saved work and reconcile the supplied revision before resuming'] }
}
