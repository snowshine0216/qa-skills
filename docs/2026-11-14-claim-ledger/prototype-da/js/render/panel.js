// The New feature test panel for the prototype: rate tiles with "Show the N behind this", the
// paginated defect table, and sample Needs-your-input cards. Pure HTML.
import { esc, jiraLink, newBadge, pct } from '../format.js';
import { pagedTable } from './pagedTable.js';
import { matchCard, restepCard } from './cards.js';

const tileValue = (m) => `<span class="big-number">${m.n ? pct(m.k / m.n) : '—'}</span>
  <small>${m.k} / ${m.n}${m.pending ? ` · ${m.pending} pending` : ''}${m.corrected ? ` · <span title="Units whose outcome your answer changed">${m.corrected} corrected</span>` : ''}</small>`;

export const metricTile = (m) => `<article class="tile proto-new">
    <div class="tile-head"><span>${esc(m.id)}</span><span>${newBadge('CHANGED')}</span></div>
    <h3>${esc(m.label)}</h3>
    <div class="tile-value">${tileValue(m)}</div>
    <p class="proto-change">${esc(m.change)} <span class="muted">· today: ${esc(m.before)}</span></p>
    <button type="button" class="link-button units-link" data-units="${esc(m.id)}">Show the ${m.total} behind this</button>
  </article>`;

const DEFECT_COLS = [{ label: 'Defect' }, { label: 'Summary', cls: 'proto-summary' }, { label: 'Feature' }, { label: 'Status' },
  { label: 'AI labels' }, { label: 'Escape' }, { label: 'Updated ▼' }, { label: '' }];

const defectRow = (bundles) => (d) => `<tr>
    <th scope="row">${jiraLink(d.key)}</th>
    <td class="proto-summary" title="${esc(d.summary)}">${esc(d.summary)}</td>
    <td class="mono">${esc(d.feature)}</td>
    <td>${esc(d.status)}</td>
    <td class="mono">${esc(d.labels || '—')}</td>
    <td>${esc(d.state ?? '—')}</td>
    <td class="mono">${esc(d.updated)}</td>
    <td>${bundles[d.key] ? `<button type="button" class="ghost-button small" data-evidence="${esc(d.key)}">Evidence</button>` : '<span class="note">Evidence</span>'}</td>
  </tr>`;

export const newFeaturePanel = ({ metrics, defectRows, bundles, issues, pages }) => {
  const sorted = [...defectRows].sort((a, b) => b.updated.localeCompare(a.updated) || a.key.localeCompare(b.key));
  const strong = issues.find((i) => i.issue === 'I-01' && i.run.startsWith('BCIN-10482'));
  const ambiguous = issues.find((i) => i.issue === 'I-09' && i.run.startsWith('BCIN-9416'));
  return `<section class="fn-section">
      <h2>Test run: rates you can check</h2>
      <p class="note">Every rate gets a link to the units behind it. Each unit says why it counts, and opens its evidence.</p>
      <div class="tiles">${metrics.map(metricTile).join('')}</div>
    </section>
    <section class="fn-section proto-new">
      <h2>Defects on tested features ${newBadge('PAGED')}</h2>
      <p class="note">10 per page, newest update first (Jira <code>updated</code>; here the resolved or created date stands in until the collect fetches it). A header sort replaces the default order; the page survives a reload.</p>
      ${pagedTable({ id: 'defects', columns: DEFECT_COLS, rows: sorted, page: pages.defects ?? 1, rowHtml: defectRow(bundles) })}
    </section>
    <section class="fn-section">
      <h2>Needs your input: new cards</h2>
      <p class="note">${issues.filter((i) => !i.jiraKey && i.candidates.length).length} issues get a match card with candidates, and ${issues.filter((i) => !i.jiraKey && !i.candidates.length).length} get a plain card. Two examples:</p>
      <div class="cards">${matchCard(strong)}${matchCard(ambiguous)}${restepCard({ key: 'BCFR-6572', issue: 'I-09', run: 'BCIN-9416 · 20261023-1959-rerender' })}</div>
    </section>`;
};
