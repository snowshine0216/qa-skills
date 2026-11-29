// Automation review records as attempt rows (SPEC areview-tab-disclosure D3). Pure: /api/functions → records into
// one row per attempt with its pipeline, day, stage and whether it was a retry. The stage follows the attempt kind:
// hand… is the hand check, file… the file stage, anything else analyze. A retry is an attempt after an earlier
// one of the same record and stage (judge → judge-repair, hand → hand-retry, judge → re-review).
const stageOf = (kind) => {
  if (/^hand/.test(kind ?? '')) return 'hand check';
  if (/^file/.test(kind ?? '')) return 'file';
  return 'analyze';
};

const attemptRows = (r) => r.attempts.map((a, i) => {
  const stage = stageOf(a.kind);
  const retry = r.attempts.slice(0, i).some((b) => stageOf(b.kind) === stage);
  return {
    id: `${r.rowId}#${a.n ?? i + 1}`, pipeline: r.pipeline ?? '—', date: r.date ?? '—', subject: r.tcId ?? (r.taskType === 'review_run' ? 'run' : r.runId ?? '—'),
    run: r.runId ?? null, stage, attempt: retry ? 'retry' : 'first', n: a.n ?? i + 1, kind: a.kind ?? '—', outcome: a.outcome ?? null,
    model: a.model ?? r.model ?? null, effort: a.thinkingEffort ?? null, costUsd: a.costUsd, elapsedSeconds: a.elapsedSeconds, path: r.path,
  };
});

const byPipelineDay = (a, b) => a.pipeline.localeCompare(b.pipeline) || b.date.localeCompare(a.date)
  || String(a.subject).localeCompare(String(b.subject), 'en', { numeric: true }) || a.n - b.n;

/** records → attempt rows, by pipeline, then newest day first. */
export const recordAttemptRows = (records) => (records ?? []).flatMap(attemptRows).sort(byPipelineDay);

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** records → Map pipeline → { records, usd, k } (usd: the known costs' sum, null with none known). */
export const recordsByPipeline = (records) => new Map([...Map.groupBy(records ?? [], (r) => r.pipeline ?? '—')].map(([key, list]) => {
  const known = list.map((r) => r.costUsd).filter(isNum);
  return [key, { records: list.length, usd: known.length ? known.reduce((a, b) => a + b, 0) : null, k: known.length }];
}));
