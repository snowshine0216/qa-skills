// Pure feature-testing summary of already-read runs (addendum A2, feature-testing source).
const TRUE_FAIL = ['real', 'duplicate'];
const AWAITING = ['', 'needs-info'];
const BLOCKED_KINDS = ['blocker', 'setup', 'excluded'];
const TC_KEYS = ['pass', 'fail', 'blocked', 'notRun', 'total'];

const allRow = run => run.summary.find(row => row.priority === 'All') ?? { pass: 0, fail: 0, blocked: 0, notRun: 0, total: 0 };

function tcCounts(runs) {
  const zero = Object.fromEntries(TC_KEYS.map(key => [key, 0]));
  return runs.map(allRow).reduce((sum, row) => Object.fromEntries(TC_KEYS.map(key => [key, sum[key] + row[key]])), zero);
}

const candidates = (runs, verdicts) => runs.flatMap(run => run.defectCandidates
  .filter(row => verdicts.includes(row.verdict)).map(row => ({ feature: run.feature, run: run.name, row })));

export function summarizeRuns(runs) {
  const finished = runs.filter(run => !run.inProgress);
  return {
    handled: finished.length,
    inProgress: runs.length - finished.length,
    tc: tcCounts(runs),
    trueFails: candidates(runs, TRUE_FAIL).map(({ feature, run, row }) => ({ feature, run, id: row.id, verdict: row.verdict, jira: row.jira })),
    falseFails: candidates(runs, ['false-alarm']).map(({ feature, run, row }) =>
      ({ feature, run, id: row.id, reason: row.reason, reasonCategory: row.reasonCategory })),
    awaiting: candidates(runs, AWAITING).map(({ feature, run, row }) => ({ feature, run, id: row.id, verdict: row.verdict })),
    blocked: runs.flatMap(run => run.findings.filter(row => BLOCKED_KINDS.includes(row.kind))
      .map(row => ({ feature: run.feature, run: run.name, kind: row.kind, cases: row.cases, finding: row.finding, nextAction: row.nextAction }))),
  };
}
