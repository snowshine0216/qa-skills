// "What PBT did" (SPEC-scorecard-formal-tab §3): one row per Bombadil run. The actions bar (clicks, then
// inputs) is scaled to the busiest run. Beside it, one marker per violated property, coloured by its triage
// (real, noise, tool, lead, untriaged): filled when user-visible, outlined when not. A summary records how
// many onsets a property had, not where, so markers carry no position. The run's verdict and replay result
// read as text. The D6 runs are surface runs (no feature key). Pure HTML + inline SVG.
import { esc, whole } from '../format.js';
import { NOT_RECORDED, empty, figure, isNum, legend, notRecorded, tableFallback } from './formalSvg.js';

const TRIAGES = ['real', 'noise', 'tool', 'lead', 'untriaged'];
const actionsOf = (run) => (isNum(run.clicks) || isNum(run.inputs) ? (run.clicks ?? 0) + (run.inputs ?? 0) : null);
const onsetsText = (v) => (isNum(v.onsets) ? `${whole(v.onsets)} ${v.onsets === 1 ? 'onset' : 'onsets'}` : 'onsets not recorded');

// "430 clicks", or "clicks not recorded" when the count is unknown (never 0).
const countText = (n, unit) => (isNum(n) ? `${whole(n)} ${unit}` : `${unit} not recorded`);
const actionParts = (run) => `${countText(run.clicks, 'clicks')}, ${countText(run.inputs, 'inputs')}`;

const actionsSvg = (run, max) => {
  const total = actionsOf(run);
  const width = total && max ? (total / max) * 100 : 0;
  const clicks = total ? ((run.clicks ?? 0) / total) * width : 0;
  const label = `${run.target ?? run.run}: ${total === null ? 'actions not recorded' : actionParts(run)}`;
  return `<svg class="fv-bar" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${esc(label)}" focusable="false">
    <rect class="fv-track" x="0" y="0" width="100" height="10"></rect>
    <rect class="fv-clicks" x="0" y="0" width="${clicks.toFixed(3)}" height="10"><title>${esc(countText(run.clicks, 'clicks'))}</title></rect>
    <rect class="fv-inputs" x="${clicks.toFixed(3)}" y="0" width="${(width - clicks).toFixed(3)}" height="10"><title>${esc(countText(run.inputs, 'inputs'))}</title></rect>
  </svg>`;
};

const marker = (v, i) => `<rect class="fv-mark fv-triage-${esc(v.triage)}${v.userVisible ? '' : ' fv-mark-hidden'}" data-triage="${esc(v.triage)}" data-user-visible="${v.userVisible}" x="${i * 14 + 1}" y="1" width="10" height="10" rx="2"><title>${esc(`${v.property}: ${v.triage}, ${onsetsText(v)}${v.userVisible ? ', user-visible' : ''}`)}</title></rect>`;

const marksSvg = (run) => (run.violations.length
  ? `<svg class="fv-marks" viewBox="0 0 ${run.violations.length * 14} 12" width="${run.violations.length * 14}" height="12" role="img" aria-label="${esc(`${run.violations.length} violated properties: ${run.violations.map((v) => `${v.property} ${v.triage}`).join(', ')}`)}" focusable="false">${run.violations.map(marker).join('')}</svg>`
  : '');

const replayText = (run) => {
  if (run.replay) return `replay ${run.replay.reproduced}/${run.replay.attempts}: ${run.replay.passed ? 'passed' : 'did not pass'}`;
  return run.violations.some((v) => v.userVisible && v.triage === 'lead') ? 'lead not replayed' : '';
};

const verdictChip = (run) => (run.verdict ? `<span class="chip fv-verdict"><i class="fv-swatch fv-triage-${esc(run.verdict)}" aria-hidden="true"></i>verdict: ${esc(run.verdict)}</span>` : '');

const violationItem = (v) => `<li class="fv-violation"><i class="fv-swatch fv-triage-${esc(v.triage)}${v.userVisible ? '' : ' fv-mark-hidden'}" aria-hidden="true"></i>${esc(v.property)} · ${esc(v.triage)} · ${onsetsText(v)}${v.userVisible ? ' · user-visible' : ''}</li>`;

const countHtml = (n, unit) => (isNum(n) ? `<b>${whole(n)}</b> ${unit}` : notRecorded(`${unit} not recorded`));
const actionsText = (run) => (actionsOf(run) === null ? notRecorded('actions not recorded') : `${countHtml(run.clicks, 'clicks')} · ${countHtml(run.inputs, 'inputs')}`);

const runRow = (max) => (run) => `<div class="fv-pbt-row">
    <div class="fv-pbt-head"><span class="fv-run-name">${esc(run.target ?? run.run)}</span>
      ${run.surfaceRun ? '<span class="chip fv-surface-run">surface run</span>' : `<span class="chip chip-model">${esc(run.featureKey)}</span>`}
      ${verdictChip(run)}<span class="note">${esc(run.run)}</span></div>
    <div class="fv-pbt-bars">${actionsSvg(run, max)}${marksSvg(run)}</div>
    <p class="fv-value">${actionsText(run)}${run.stop ? ` · stop: ${esc(run.stop)}` : ''}${replayText(run) ? ` · <b class="fv-replay">${esc(replayText(run))}</b>` : ''}</p>
    ${run.violations.length ? `<ul class="fv-violations">${run.violations.map(violationItem).join('')}</ul>` : '<p class="note">no violation</p>'}
  </div>`;

const cellOf = (v) => (isNum(v) ? whole(v) : NOT_RECORDED);
const violationsCell = (run) => run.violations.map((v) => `${esc(v.property)}: ${esc(v.triage)}, ${onsetsText(v)}${v.userVisible ? ', user-visible' : ''}`).join('<br>') || 'none';
const tableRows = (runs) => runs.map((r) => [esc(r.run), esc(r.target ?? NOT_RECORDED), esc(r.featureKey ?? 'surface run'), cellOf(r.clicks), cellOf(r.inputs), esc(r.stop ?? NOT_RECORDED), violationsCell(r), esc(r.verdict ?? NOT_RECORDED), esc(replayText(r) || 'not replayed')]);

const LEGEND = [{ cls: 'fv-clicks', label: 'clicks' }, { cls: 'fv-inputs', label: 'inputs' }, ...TRIAGES.map((t) => ({ cls: `fv-triage-${t}`, label: t })), { cls: 'fv-mark-hidden fv-triage-untriaged', label: 'outlined: not user-visible' }];

export const formalPbtVisual = (formal) => {
  const runs = formal?.runs ?? [];
  if (!runs.length) return empty('No PBT run in this span.');
  const max = Math.max(...runs.map((r) => actionsOf(r) ?? 0), 1);
  return figure('fv-pbt', 'PBT runs: actions explored and violations by triage',
    `${legend(LEGEND, 'Actions and triage colours')}<div class="fv-pbt">${runs.map(runRow(max)).join('')}</div>`,
    tableFallback('PBT runs', ['Run', 'Target', 'Feature', 'Clicks', 'Inputs', 'Stop', 'Violations', 'Verdict', 'Replay'], tableRows(runs)),
    'Bars share one scale: the busiest run fills the row. Triage, verdict and replay are the owner\'s verdicts.');
};
