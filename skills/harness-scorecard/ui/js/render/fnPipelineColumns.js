// Pipeline column group (SPEC D6): per metric row, an "All pipelines" column and one column per pipeline.
// Pure HTML from { results, groups, pipelines } of api.js loadPipelineColumns. Scrolls sideways on a narrow screen.
import { esc } from '../format.js';
import { ALL_PIPELINES, COLUMN_LABELS } from './fnPipelineConfig.js';
import { LABELS } from './fnConfig.js';
import { resultCell } from './result.js';

export const labelOfMetric = (id) => COLUMN_LABELS[id] ?? LABELS[id] ?? id;

// Known pipelines first (their order), then any other group key the data carries.
export const pipelineColumns = (known, groups) => {
  const seen = [...new Set(Object.values(groups).flatMap((list) => list.map((g) => g.key)))].filter((k) => k !== '—');
  return [...known, ...seen.filter((k) => !known.includes(k))];
};

const cell = (groups, id, pipeline) => {
  const hit = (groups[id] ?? []).find((g) => g.key === pipeline);
  return hit ? resultCell(hit.result) : '<span class="note">—</span>';
};

const row = (results, groups, pipelines) => (id) => `<tr>
    <th scope="row">${esc(labelOfMetric(id))}<br><span class="note mono">${esc(id)}</span></th>
    <td class="cell-wide col-all">${results.has(id) ? resultCell(results.get(id)) : '<span class="note">—</span>'}</td>
    ${pipelines.map((p) => `<td class="cell-wide">${cell(groups, id, p)}</td>`).join('')}
  </tr>`;

export const pipelineColumnsTable = ({ id, title, caption, ids, data }) => {
  if (!data) return '';
  const results = new Map((data.results ?? []).map((r) => [r.metricId, r]));
  const pipelines = pipelineColumns(data.pipelines ?? [], data.groups ?? {});
  return `<section class="section" aria-labelledby="${esc(id)}">
    <div class="section-head"><h2 id="${esc(id)}">${esc(title)}</h2><p>${esc(caption)}</p></div>
    <div class="table-scroll"><table class="pipeline-columns">
      <thead><tr><th scope="col">Metric</th><th scope="col" class="col-all">${esc(ALL_PIPELINES)}</th>${pipelines.map((p) => `<th scope="col">${esc(p)}</th>`).join('')}</tr></thead>
      <tbody>${ids.map(row(results, data.groups ?? {}, pipelines)).join('')}</tbody></table></div>
  </section>`;
};
