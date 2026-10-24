import { inWindow } from '../../../../../lib/qa-plans/run-reader/readRuns.mjs';

export function counts(runs) {
  const candidates = runs.flatMap(run => run.defectCandidates);
  const count = verdict => candidates.filter(row => row.verdict === verdict).length;
  const real = count('real');
  const duplicate = count('duplicate');
  const falseAlarm = count('false-alarm');
  return { numerator: real + duplicate, denominator: real + duplicate + falseAlarm,
    needsInfo: count('needs-info'), awaiting: count(''),
    heldBack: runs.flatMap(run => run.findings).filter(row => row.kind === 'product (suspected)' && row.verdict === 'real').length };
}

function grouped(runs, key) {
  const groups = Map.groupBy(runs, key);
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, group]) => ({ name, ...counts(group) }));
}

function reasonCounts(candidates) {
  return [...Map.groupBy(candidates.filter(row => row.verdict === 'false-alarm'), row => row.reasonCategory ?? 'unspecified')]
    .map(([name, rows]) => ({ name, count: rows.length })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
function lastJudged(runs, end) {
  const ordered = runs.filter(run => run.time <= end).toSorted((a, b) => a.time - b.time
    || a.feature.localeCompare(b.feature) || a.name.localeCompare(b.name));
  const candidates = ordered.flatMap(run => run.defectCandidates).filter(row => ['real', 'duplicate', 'false-alarm'].includes(row.verdict));
  const last = candidates.slice(-10);
  return { ...counts([{ defectCandidates: last, findings: [] }]), available: candidates.length,
    reasons: reasonCounts(last) };
}
function awaitingCandidates(runs, end) {
  return runs.filter(run => run.time <= end).toSorted((a, b) => a.time - b.time
    || a.feature.localeCompare(b.feature) || a.name.localeCompare(b.name))
    .flatMap(run => run.defectCandidates.filter(row => row.verdict === '').map(row => ({
      feature: run.feature, run: run.name, id: row.id, sourcePath: run.sourcePath,
    })));
}

export function summarize(runs, now) {
  const end = now.getTime();
  const start = end - 30 * 24 * 60 * 60 * 1000;
  const dated = runs;
  // Inclusive 30-day view expressed as the shared {start, end} window (end exclusive, so +1 ms).
  const recent = dated.filter(run => inWindow(run.time, { start: new Date(start).toISOString(), end: new Date(end + 1).toISOString() }));
  return { start, end, overall: counts(recent), reasons: reasonCounts(recent.flatMap(run => run.defectCandidates)), last: lastJudged(dated, end),
    awaitingCandidates: awaitingCandidates(dated, end),
    runs: grouped(recent, run => `${run.feature}/${run.name}`), features: grouped(recent, run => run.feature),
    runners: grouped(recent, run => `${run.header.runner} / ${run.header.model ?? '(not recorded)'}`) };
}
