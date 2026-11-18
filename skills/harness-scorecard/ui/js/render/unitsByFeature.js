// The units dialog's "By feature" table (SPEC-data-accuracy §4.9): hit, miss, pending and left out
// per feature, and the rate (hits ÷ hits + misses). Each feature is a button that filters every
// group to it; units with no feature are counted on a plain row. Pure HTML.
import { esc, pct } from '../format.js';

const GROUPS = Object.freeze(['hits', 'misses', 'pending', 'leftOut']);
const ZERO = Object.freeze({ hits: 0, misses: 0, pending: 0, leftOut: 0 });

const bump = (counts, feature, field) => {
  const current = counts.get(feature) ?? ZERO;
  return new Map(counts).set(feature, { ...current, [field]: current[field] + 1 });
};

// rows: the /api/rows body → [{ feature, hits, misses, pending, leftOut }], features A→Z, none last.
export const featureCounts = (rows) => {
  const counts = GROUPS.reduce((acc, field) => (rows[field] ?? []).reduce((m, u) => bump(m, u.feature ?? null, field), acc), new Map());
  return [...counts].map(([feature, c]) => ({ feature, ...c }))
    .sort((a, b) => (a.feature === null) - (b.feature === null) || String(a.feature).localeCompare(String(b.feature), 'en', { numeric: true }));
};

const rate = (c) => (c.hits + c.misses ? pct(c.hits / (c.hits + c.misses)) : '—');

const featureCell = (feature, chosen) => (feature === null
  ? '<span class="muted">no feature</span>'
  : `<button type="button" class="link-button" data-units-feature="${esc(feature)}" aria-pressed="${feature === chosen}">${esc(feature)}</button>`);

const rowHtml = (chosen) => (c) => `<tr><th scope="row">${featureCell(c.feature, chosen)}</th><td>${c.hits}</td><td>${c.misses}</td><td>${c.pending}</td><td>${c.leftOut}</td><td>${rate(c)}</td></tr>`;

// chosen: the feature every group is filtered to, or null.
export const byFeatureTable = (rows, chosen) => {
  const counts = featureCounts(rows);
  if (!counts.length) return '';
  return `<section class="units-group units-by-feature" aria-labelledby="units-by-feature-h">
      <h3 id="units-by-feature-h">By feature</h3>
      ${chosen ? `<p class="note">Showing ${esc(chosen)} only. <button type="button" class="bar-button" data-units-feature-all>All features</button></p>` : ''}
      <div class="table-scroll"><table class="data-table units-feature-table" aria-labelledby="units-by-feature-h">
        <thead><tr><th scope="col">Feature</th><th scope="col">Hit</th><th scope="col">Miss</th><th scope="col">Pending</th><th scope="col">Left out</th><th scope="col">Rate</th></tr></thead>
        <tbody>${counts.map(rowHtml(chosen)).join('')}</tbody></table></div>
    </section>`;
};
