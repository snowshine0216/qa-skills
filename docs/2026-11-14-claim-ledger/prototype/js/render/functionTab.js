// One function tab: its metric sections, then cost · time · model, then the tab's own breakdown:
// Automation review → by pipeline (job, TC); RTT verify → the verified defects; New feature → by feature.
import { pipelines } from '../data/pipelines.js';
import { untagged } from '../data/untagged.js';
import { verified } from '../data/verified.js';
import { esc } from '../format.js';
import { costBlock } from './costBlock.js';
import { featureTable } from './features.js';
import { pipelineDrill } from './pipelines.js';
import { metricTile } from './primitives.js';
import { untaggedTable } from './untagged.js';
import { verifiedTable } from './verified.js';

const BREAKDOWNS = {
  pipeline: () => pipelineDrill(pipelines),
  verified: () => verifiedTable(verified),
  feature: (fn) => featureTable(fn),
};

// A section may end with a list (Defect filing → the tickets that name no TC).
const LISTS = { untagged: () => untaggedTable(untagged) };

const metricSection = (fn, section, i) => `
  <section class="section" aria-labelledby="h-${fn.id}-${i}">
    <div class="section-head">
      <h2 id="h-${fn.id}-${i}">${esc(section.title)}</h2>
      <p>${esc(section.who)}</p>
    </div>
    <div class="tile-grid">${section.metrics.map(metricTile).join('')}</div>
    ${section.list ? LISTS[section.list]() : ''}
  </section>`;

export const functionTab = (fn) => `
  <section class="section intro"><p class="lead">${esc(fn.blurb)}</p>
    <p class="note">Rates count settled outcomes only; pending items are shown beside them, never as right or wrong.</p></section>
  ${fn.sections.map((s, i) => metricSection(fn, s, i)).join('')}
  ${costBlock(fn)}
  ${BREAKDOWNS[fn.breakdown](fn)}`;
