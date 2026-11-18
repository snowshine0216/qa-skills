// The two tabs the spec changes: Overview (leaked count on the New feature test card) and New feature test.
import { DEFECTS } from '../data/defects.js';
import { FEATURES, NFT_COUNTS, NFT_SECTIONS } from '../data/scorecard.js';
import { esc } from '../format.js';
import { defectTable, featureTable } from './tables.js';
import { countStrip, tile } from './tiles.js';

const OTHER_CARDS = [
  { name: 'Automation review', id: 'automation-review', counts: [{ label: 'Regression defects found by AI', value: 12, sub: 'ai-discovered · Regression = Yes' }] },
  { name: 'RTT verify', id: 'rtt-verify', counts: [{ label: 'Defects verified: pass', value: 36, sub: 'ai-verify-pass' }] },
];

const card = (fn) => `<article class="fn-card">
    <header><h3>${esc(fn.name)}</h3><a class="fn-link" href="#${fn.id}">Open tab →</a></header>
    ${countStrip(fn.counts)}
    <p class="note">Headline rates, spend, active time and turnaround as today.</p>
  </article>`;

const NFT_CARD = { name: 'New feature test', id: 'new-feature-test', counts: NFT_COUNTS.slice(2) };

export const overviewPanel = () => `
  <section class="section" aria-labelledby="h-functions">
    <div class="section-head"><h2 id="h-functions">By function</h2>
      <p>Unchanged except the New feature test card, which now shows the leaked count beside the AI-found count.</p></div>
    <div class="fn-grid">${[...OTHER_CARDS, NFT_CARD].map(card).join('')}</div>
  </section>`;

const section = (s, i) => `<section class="section" aria-labelledby="h-nft-${i}">
    <div class="section-head"><h2 id="h-nft-${i}">${esc(s.title)}</h2><p>${esc(s.who)}</p></div>
    <div class="tile-grid">${s.tiles.map(tile).join('')}</div>
  </section>`;

const NEW_FEATURE = DEFECTS.filter((d) => d.aiNewFeature);
const ESCAPE_POPULATION = DEFECTS.filter((d) => d.escapeState === 'ai-found' || d.escapeState === 'confirmed');

// view: { filters, sorts } per table id.
export const newFeaturePanel = ({ filters, sorts }) => `
  <section class="section intro"><p class="lead">Testing new features: test plan, test run, new-feature automation (qa-wdio-author) and escaped issues.</p>
    <p class="note">Rates count settled outcomes only; pending items are shown beside them, never as right or wrong.</p>
    ${countStrip(NFT_COUNTS)}</section>
  ${NFT_SECTIONS.map(section).join('')}
  <section class="section" aria-labelledby="h-nft-lists"><div class="section-head"><h2 id="h-nft-lists">Defect lists</h2>
    <p>Every defect table gets Summary, Project, Release (Jira Fix Version/s), Assignee and Labels, each with a filter, and sortable columns.</p></div>
    ${defectTable({ id: 'escape-population', title: 'Defects on tested features: AI-found and leaked', note: 'The escape population: AI-found real defects and confirmed escapes, after the 5 ai-discovered relabels.', rows: ESCAPE_POPULATION, filters: filters['escape-population'], sort: sorts['escape-population'] })}
    ${defectTable({ id: 'new-feature', title: 'New-feature defects found by AI', note: 'ai-discovered and Jira Regression = Found by new feature testing, by created date.', rows: NEW_FEATURE, filters: filters['new-feature'], sort: sorts['new-feature'] })}
  </section>
  ${featureTable({ rows: FEATURES, filters: filters.features, sort: sorts.features })}`;
