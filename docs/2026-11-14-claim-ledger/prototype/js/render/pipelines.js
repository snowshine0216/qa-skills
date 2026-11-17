// Automation review "By pipeline": pipeline → Jenkins job → TC, as nested disclosure rows.
import { esc, ratioText, usd } from '../format.js';
import { chip } from './primitives.js';

const COLS = [['units', 'Failed TCs'], ['triaged', 'Triaged'], ['prodPrecision', 'Prod precision'], ['handConclusive', 'Hand conclusive'], ['fixSuccess', 'Fix success']];

const numbers = (row) =>
  `${COLS.map(([key]) => `<span class="num">${Array.isArray(row[key]) ? ratioText(row[key]) : row[key]}</span>`).join('')}<span class="num">${usd(row.usd)}</span>`;

const tcTable = (tcs) => `<div class="table-scroll"><table class="tc-table">
    <thead><tr><th scope="col">TC</th><th scope="col">Review day</th><th scope="col">First call</th><th scope="col">Hand verdict</th><th scope="col">Jira / PR</th><th scope="col">Outcome</th></tr></thead>
    <tbody>${tcs.map((t) => `<tr>
      <th scope="row" class="mono">${esc(t.id)}</th><td class="mono">${esc(t.day)}</td><td>${esc(t.call)}</td>
      <td>${esc(t.hand)}</td><td class="mono">${esc(t.link)}</td><td>${chip(t.outcome, t.tone)}</td></tr>`).join('')}</tbody>
  </table></div>`;

const jobRow = (job) => `<details class="drill drill-job">
    <summary><span class="drill-name mono">${esc(job.name)}</span>${numbers(job)}</summary>
    ${tcTable(job.tcs)}
  </details>`;

const pipelineRow = (p) => `<details class="drill drill-pipeline">
    <summary><span class="drill-name">${esc(p.name)}</span>${numbers(p)}</summary>
    <div class="drill-children">${p.jobs.map(jobRow).join('')}</div>
  </details>`;

const header = () =>
  `<div class="drill-head" aria-hidden="true"><span>Pipeline · job · TC</span>${COLS.map(([, label]) => `<span class="num">${esc(label)}</span>`).join('')}<span class="num">Spend</span></div>`;

export const pipelineDrill = (list) => `
  <section class="section" aria-labelledby="h-automation-pipelines">
    <div class="section-head"><h2 id="h-automation-pipelines">By pipeline</h2>
      <p>Open a pipeline for its Jenkins jobs, and a job for its failed TCs: first call, hand verdict, Jira or PR, and outcome.</p></div>
    <div class="drill-table">${header()}${list.map(pipelineRow).join('')}</div>
  </section>`;
