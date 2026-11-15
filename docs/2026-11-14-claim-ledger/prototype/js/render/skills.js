// Individual skill calls table + model mix. Rows are registry metrics.
import { ciLabel, esc, pct, rate } from '../format.js';
import { modelKnownShare } from '../model/aggregate.js';
import { barList, ciStrip, panel } from './primitives.js';

export const SKILL_ROWS = Object.freeze([
  { skill: 'qa-test-plan', metric: 'plan-accept', unit: 'scenario' },
  { skill: 'qa-test-run', metric: 'run-finding', unit: 'finding' },
  { skill: 'qa-test-run', metric: 'run-defect', unit: 'filed defect' },
  { skill: 'qa-wdio-fix-jobs (direct)', metric: 'fix-direct', unit: 'TC' },
  { skill: 'qa-wdio-author', metric: 'author-ci', unit: 'PR' },
  { skill: 'fix-confirmation (RTT verify)', metric: 'verify-precision', unit: 'ai-verify-pass' },
  { skill: 'fix-confirmation (RTT verify)', metric: 'verify-block', unit: 'verification' },
  { skill: 'Escapes', metric: 'escape-rate', unit: 'defect' },
]);

const valueCell = (stat) =>
  stat.r
    ? `<b>${pct(stat.r.value)}</b> <span class="note">${stat.k} / ${stat.n}</span>${ciStrip(stat.r)}<span class="note">${ciLabel(stat.r)}</span>`
    : '<span class="note">unavailable (n = 0)</span>';

const skillRow = ({ skill, unit, metric, stat, units }) => {
  const share = modelKnownShare(units);
  return `<tr>
    <th scope="row">${esc(skill)}</th>
    <td>${esc(metric.title)}${metric.better === 'lower' ? ' <span class="note">↓ lower is better</span>' : ''}<br><span class="note">unit: ${esc(unit)}</span></td>
    <td class="cell-wide">${valueCell(stat)}</td>
    <td class="num">${stat.pending}</td>
    <td class="num">${share.known} / ${share.total}</td>
  </tr>`;
};

export const renderSkills = (rows) => `<div class="table-scroll"><table>
    <caption>Each rate counts settled items only; pending items are listed separately.</caption>
    <thead><tr><th scope="col">Skill</th><th scope="col">Metric</th><th scope="col">Value</th><th scope="col" class="num">Pending</th><th scope="col" class="num">Model known</th></tr></thead>
    <tbody>${rows.map(skillRow).join('')}</tbody></table></div>`;

export const renderModels = (mix) => {
  const known = mix.filter((m) => m.recorded).reduce((s, m) => s + m.runs, 0);
  const total = mix.reduce((s, m) => s + m.runs, 0);
  const cov = rate(known, total);
  return `<div class="two-col">
    ${panel('Runs by model', barList(mix.map((m) => ({ label: m.model, n: m.runs, tone: m.recorded ? 'accent' : 'mute' })), { label: 'Runs by model' }), 'Grey = model not recorded in the run evidence.')}
    ${panel(
      'Model coverage',
      cov
        ? `<p class="big-number">${pct(cov.value)}<small>${cov.k} / ${cov.n} runs</small></p>${ciStrip(cov)}`
        : '<p class="note">No runs in this range.</p>',
      'Stage 2 adds a receipt (model, tokens, cost, time) to every run; this panel then becomes cost per success by model.',
    )}
  </div>`;
};
