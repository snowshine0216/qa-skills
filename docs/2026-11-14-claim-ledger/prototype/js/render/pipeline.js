// Grok automation pipeline panels. Input: filtered TC rows and health rows.
import { esc, pct, share, sum } from '../format.js';
import { defectOutcomes, fallbackReasons, flipMatrix, handFlipRate, triageCounts, viewHealth } from '../model/panels.js';
import { barList, panel, stackedBar } from './primitives.js';

const TRIAGE_TONE = { 'Possible prod': 'fail', Script: 'accent', 'Not assessed': 'mute' };

const triagePanel = (tcs) => {
  const counts = triageCounts(tcs);
  return panel(
    `Where ${tcs.length} failed TCs went (Review Bot triage)`,
    barList(counts.map((t) => ({ label: t.cls, n: t.n, tone: TRIAGE_TONE[t.cls] ?? 'block' })), {
      detail: (row) => pct(share(row.n, tcs.length)),
      label: 'Triage classes',
    }),
  );
};

const matrixRow = (row) =>
  `<tr><th scope="row">${esc(row.triage)}</th>${row.cells
    .map((n, col) => `<td class="num ${col === row.agreeCol ? 'agree' : ''}">${n}</td>`)
    .join('')}<td class="num">${row.cells.reduce((a, b) => a + b, 0)}</td></tr>`;

const flipPanel = (tcs) => {
  const matrix = flipMatrix(tcs);
  const flipRate = handFlipRate(matrix);
  const head = matrix.cols.map((c) => `<th scope="col" class="num">${esc(c)}</th>`).join('');
  return panel(
    'Triage vs hand repro (flip matrix)',
    `<div class="table-scroll"><table class="matrix">
      <caption>Rows: Review Bot triage · Columns: Test Bot hand verdict · Highlighted: agreement</caption>
      <thead><tr><th scope="col">Triage</th>${head}<th scope="col" class="num">Checked</th></tr></thead>
      <tbody>${matrix.rows.map(matrixRow).join('')}</tbody></table></div>`,
    flipRate ? `Hand flip rate ${pct(flipRate.value)} (${flipRate.k} / ${flipRate.n} conclusive checks disagree with triage)` : 'No conclusive hand checks in this range.',
  );
};

const defectPanel = (tcs) => {
  const d = defectOutcomes(tcs);
  return panel(
    `What happened to ${d.filed} AI-filed defects`,
    stackedBar(
      [
        { label: 'Confirmed real', n: d.confirmed, tone: 'ok' },
        { label: 'Won’t Fix (real)', n: d.wontFix, tone: 'accent' },
        { label: 'Rejected', n: d.rejected, tone: 'fail' },
        { label: 'Pending', n: d.pending, tone: 'pending' },
      ],
      'Outcome of AI-filed defects',
    ),
    'Rejected = Not a Defect, Works as Designed, Duplicate, Cannot Reproduce.',
  );
};

const fallbackPanel = (tcs) => {
  const reasons = fallbackReasons(tcs);
  return panel(
    `Fallback by reason (${sum(reasons)} TCs undecided)`,
    reasons.length ? barList(reasons.map((f) => ({ label: f.reason, n: f.n, tone: 'block' })), { label: 'Fallback reasons' }) : '<p class="note">No fallbacks in this range.</p>',
  );
};

const healthPanel = (health) =>
  panel(
    'Automation health per view (context, not a quality score)',
    barList(
      viewHealth(health).map((v) => ({ label: v.view, n: Math.round(share(v.passed, v.jobs) * 100), tone: 'mute', jobs: v.jobs })),
      { max: 100, value: (row) => `${row.n}%`, detail: (row) => `${row.jobs} runs`, label: 'Pass rate per view' },
    ),
  );

export const renderPipeline = (filtered) =>
  filtered.tcs.length
    ? `<div class="two-col">${triagePanel(filtered.tcs)}${flipPanel(filtered.tcs)}${defectPanel(filtered.tcs)}${fallbackPanel(filtered.tcs)}</div>
       <div class="two-col spaced">${healthPanel(filtered.health)}</div>`
    : '<p class="empty" role="status">No pipeline TCs match the current range and filters.</p>';
