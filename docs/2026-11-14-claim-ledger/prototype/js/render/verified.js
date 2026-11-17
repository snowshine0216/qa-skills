// RTT verify: one row per AI-verified defect.
import { esc } from '../format.js';
import { chip } from './primitives.js';

const resultChip = (result) => (result === 'pass' ? chip('AI verify pass', 'ok') : chip('AI verify block', 'block'));

const verifiedRow = (r) => `<tr>
    <th scope="row" class="mono">${esc(r.key)}</th>
    <td class="mono">${esc(r.resolved)}</td>
    <td class="mono">${esc(r.verified)}</td>
    <td>${resultChip(r.result)}</td>
    <td>${chip(r.outcome, r.tone)}${r.reason ? `<br><span class="note">${esc(r.reason)}</span>` : ''}</td>
  </tr>`;

export const verifiedTable = (rows) => `
  <section class="section" aria-labelledby="h-rtt-verified">
    <div class="section-head"><h2 id="h-rtt-verified">AI-verified defects</h2>
      <p>Every defect the AI verified in this span. A pass counts toward precision once it is 30 days old; a block is a fallback.</p></div>
    <div class="table-scroll"><table class="verified-table">
      <thead><tr><th scope="col">Defect</th><th scope="col">Resolved</th><th scope="col">AI verified</th><th scope="col">AI result</th><th scope="col">Outcome</th></tr></thead>
      <tbody>${rows.map(verifiedRow).join('')}</tbody>
    </table></div>
  </section>`;
