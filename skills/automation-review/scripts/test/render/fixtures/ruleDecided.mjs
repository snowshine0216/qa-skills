// A synthetic Case decided by a pack rule (decision + rule prose), as decidePhase writes it.
export const ruleDecided = (kase, { cls = 'ENV', ruleId = 'R-ENV-NETWORK', note = 'Base URL unreachable on every attempt.' } = {}) => ({
  ...kase,
  decision: {
    class: cls, knownRef: null, decidedBy: `rule:${ruleId}`, prior: null, rulesFired: [ruleId], llm: null, guardrails: [],
    handTo: null, couldBeProduct: false, doubt: null, versions: { pack: '0a1b2c3d', judge: null, synth: null, model: null },
    decidedAt: '2026-11-18T02:00:00Z',
  },
  prose: { notes: note, steps: [], expect: '', actual: '', authoredBy: `rule:${ruleId}` },
})

export const pendingFor = (kase, prior, rulesFired) => ({ caseId: kase.caseId, prior, rulesFired })
