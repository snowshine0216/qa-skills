// "By feature" table for one function, with the "(no feature key)" bucket split by job.
import { dur, esc, ratioText, usd } from '../format.js';
import { modelChips } from './primitives.js';

const cell = (row, [key, , kind]) => (kind === 'rate' ? `<td class="num">${ratioText(row[key])}</td>` : `<td class="num">${row[key] ?? '—'}</td>`);

const featureRow = (fn, row) => `<tr>
    <th scope="row" class="mono">${esc(row.key)}</th>
    ${fn.featureColumns.map((col) => cell(row, col)).join('')}
    <td class="num">${usd(row.usd)}</td>
    <td class="num">${dur(row.activeMs)}</td>
    <td>${modelChips(row.models)}</td>
    <td><button type="button" class="row-action" data-filter-feature="${esc(row.key)}">Filter to this</button></td>
  </tr>`;

const noFeatureRow = (fn) => {
  const b = fn.noFeature;
  if (!b) return '';
  const jobs = b.jobs.map(([name, n]) => `<li><span class="mono">${esc(name)}</span> ${n}</li>`).join('');
  return `<tr class="no-key">
    <th scope="row">(no feature key)</th>
    <td colspan="${fn.featureColumns.length + 4}">
      <details><summary>${b.units} units without a Jira key</summary><p class="note">${esc(b.why)}</p><ul class="job-split">${jobs}</ul></details>
    </td>
  </tr>`;
};

export const featureTable = (fn) => `
  <section class="section" aria-labelledby="h-${fn.id}-features">
    <div class="section-head"><h2 id="h-${fn.id}-features">By feature</h2>
      <p>Feature = the Jira key (TC id prefix, plan / run / author key, defect feature links). “Filter to this” applies it to every tab.</p></div>
    <div class="table-scroll"><table class="feature-table">
      <thead><tr>
        <th scope="col">Feature</th>
        ${fn.featureColumns.map(([, label]) => `<th scope="col" class="num">${esc(label)}</th>`).join('')}
        <th scope="col" class="num">Spend</th><th scope="col" class="num">Active</th><th scope="col">Models</th><th scope="col"><span class="visually-hidden">Action</span></th>
      </tr></thead>
      <tbody>${fn.features.map((row) => featureRow(fn, row)).join('')}${noFeatureRow(fn)}</tbody>
    </table></div>
  </section>`;
