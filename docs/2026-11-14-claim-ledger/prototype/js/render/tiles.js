import { ciLabel, esc, pct } from '../format.js';
import { ciStrip } from './primitives.js';

const valueBlock = (stat) => {
  if (stat.kind === 'count') return `<p class="big-number">${stat.count}</p>`;
  if (!stat.r) return '<p class="big-number">—<small>unavailable (n = 0)</small></p>';
  return `<p class="big-number">${pct(stat.r.value)}<small>${stat.k} / ${stat.n}</small></p>${ciStrip(stat.r)}<p class="tile-facts">${ciLabel(stat.r)}</p>`;
};

const pendingLine = (stat) => (stat.kind === 'rate' && stat.pending ? `${stat.pending} pending (not counted yet)` : '');

export const renderTile = ({ metric, stat, facts }) => `
  <article class="tile ${stat.kind === 'rate' && !stat.r ? 'unavailable' : ''}">
    <div class="tile-head"><span>${esc(metric.group)}</span><span>${metric.better === 'lower' ? '↓ lower is better' : '↑ higher is better'}</span></div>
    <h3>${esc(metric.title)}</h3>
    ${valueBlock(stat)}
    <p class="tile-facts">${esc([pendingLine(stat), facts].filter(Boolean).join(' · '))}</p>
    <details><summary>How it’s calculated</summary><p>${esc(metric.how)}</p></details>
  </article>`;

export const renderTiles = (tiles) => tiles.map(renderTile).join('');
