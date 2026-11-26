// The Feature delivery tab and its Overview card (SPEC-feature-delivery §6, plan T2). Pure HTML from
// /api/functions (the card) and /api/delivery (the tab, loaded as the tab's extras). The release
// picker stands in for the page's time span on this tab; there is no cost, time or model panel.
import { days, esc, plural } from '../format.js';
import { INTRO, LABELS } from './fnConfig.js';
import { deliveryTableSection } from './deliveryTable.js';
import { closeReasonCell, customerCell, fixerCell, wastedCell } from './deliveryRework.js';
import { releasesPanel } from './deliveryReleases.js';
import { checkedCell, samplePanel } from './deliverySample.js';
import { partialBadge, resultCell, unitsLink } from './result.js';

const SUBTITLES = Object.freeze({
  'delivery.lead-time': 'first In Progress → first Done or Validated',
  'delivery.stage-time.dev': 'In Progress → Ready For Validation',
  'delivery.stage-time.wait': 'Ready For Validation → Validation In Progress',
  'delivery.stage-time.validation': 'Validation In Progress → Done or Validated',
  'delivery.loop-backs': 'moves from validation back to In Progress or To Do',
  'rework.count': 'family defects resolved Done (linked or parented)',
  'regression.during-test': 'Regression = Yes among defects found before delivery',
  'rework.time': 'defect created → latest merged fix PR (Jira resolution date when no PR)',
  'rework.by-fixer': 'Done defects by who fixed them: MOSS, by hand, both, no PR found',
  'moss.wasted': 'MOSS PRs on defects resolved anything but Done',
  'moss.close-reason': 'closed MOSS PRs by reason; the rest are asked in Needs your input',
  'regression.after-delivery': 'delivered features with an attributed Regression = Yes defect created after delivery',
  'customer.by-feature': 'customer defects mapped by a validated introducing PR (causation), a Jira link (jira) or the fix PR\'s blame (blame)',
  'attribution.checked': 'sampled R2 and customer attributions you marked right, per method',
});
// The defect tiles (T3 to T6) get their own section; every other result is a time tile.
const DEFECT_IDS = new Set(['rework.count', 'rework.time', 'rework.by-fixer', 'moss.wasted', 'moss.close-reason', 'regression.during-test', 'regression.after-delivery', 'customer.by-feature', 'attribution.checked']);
const LOWER_IS_BETTER = new Set(['regression.during-test', 'moss.wasted', 'regression.after-delivery']);

const counted = (r) => r && (r.state === 'ok' || r.state === 'partial');
const pendingNote = (r) => (r.pending ? ` · ${r.pending} pending` : '');

// Rework: Done defects, unresolved ones, and how many features have any (byFeature).
const reworkCell = (r) => {
  const counts = Object.values(r.byFeature ?? {});
  const facts = `resolved Done · ${r.pending ?? 0} unresolved · in ${counts.filter((c) => c > 0).length} of ${plural(counts.length, 'feature')}`;
  return `<b>${esc(r.count)}</b> <span class="note">${esc(facts)}</span> ${partialBadge(r)}`;
};

// A duration shows median, p75, n and pending; a count its total and how many features it is spread
// over; rework its own facts; a rate (R1) the shared rate cell.
export const deliveryCell = (r) => {
  if (r?.metricId === 'attribution.checked' && r.state !== 'error') return checkedCell(r);
  if (counted(r) && r.metricId === 'moss.wasted') return wastedCell(r);
  if (!counted(r) || r.kind === 'rate') return resultCell(r);
  if (r.metricId === 'rework.count') return reworkCell(r);
  if (r.metricId === 'rework.by-fixer') return fixerCell(r);
  if (r.metricId === 'moss.close-reason') return closeReasonCell(r);
  if (r.metricId === 'customer.by-feature') return customerCell(r);
  if (r.kind === 'count') return `<b>${esc(r.count)}</b> <span class="note">in ${esc(r.k)} of ${esc(plural(r.n, 'feature'))}</span> ${partialBadge(r)}`;
  return `<b>${esc(days(r.median))}</b> <span class="note">median · p75 ${esc(days(r.p75))} · n ${esc(r.n)}${pendingNote(r)}${r.tooFew ? ' · too few to compare' : ''}</span> ${partialBadge(r)}`;
};

const tile = (r) => `<article class="tile">
    <div class="tile-head"><span>${esc(r.metricId)}</span><span>${r.kind === 'duration' || LOWER_IS_BETTER.has(r.metricId) ? '↓ lower is better' : ''}</span></div>
    <h3>${esc(LABELS[r.metricId] ?? r.metricId)}</h3>
    <p class="tile-sub">${esc(SUBTITLES[r.metricId] ?? '')}</p>
    <div class="tile-value">${deliveryCell(r)}</div>
    ${counted(r) ? unitsLink(r) : ''}
  </article>`;

const option = (current) => (release) => `<option value="${esc(release)}"${release === current ? ' selected' : ''}>${esc(release)}</option>`;

const picker = (body) => `<div class="filters delivery-controls">
    <label>Release <select data-delivery-release aria-describedby="delivery-release-note">${body.releases.map(option(body.release)).join('')}</select></label>
    <span class="note" id="delivery-release-note">This tab shows one release; the page's time span does not apply here.</span>
  </div>`;

const intro = (fn, inner = '') => `<section class="section intro"><p class="lead">${esc(INTRO[fn.id] ?? '')}</p>${inner}</section>`;

const tiles = (body) => `<section class="section" aria-labelledby="h-delivery-time">
    <div class="section-head"><h2 id="h-delivery-time">Lead time · ${esc(body.release)}</h2>
      <p>Days from the Jira status history, never estimated. Not yet delivered = pending; a feature that cannot be measured is left out with its reason.</p></div>
    <div class="tile-grid delivery-tiles">${body.metrics.filter((r) => !DEFECT_IDS.has(r.metricId)).map(tile).join('')}</div>
  </section>`;

// The defect section ends with the sample check (T7) beside the R2, customer and attribution.checked tiles.
const defectTiles = (body, readOnly) => {
  const shown = body.metrics.filter((r) => DEFECT_IDS.has(r.metricId));
  if (!shown.length) return '';
  const checked = shown.find((r) => r.metricId === 'attribution.checked');
  return `<section class="section" aria-labelledby="h-delivery-defects">
    <div class="section-head"><h2 id="h-delivery-defects">Defects · ${esc(body.release)}</h2>
      <p>Every defect linked to or parented by a feature or its stories. Rework = resolved Done; its PRs are the ones whose title carries the defect key; a MOSS PR is one MOSS opened. R1 = Regression Yes among those found before delivery. R2 and customer defects are attributed to a feature by a validated introducing PR (causation), a Jira parent or link (jira), or, for a customer defect, the code its fix PR changed: the change that last touched those lines carries a key of the feature or of one of its defects (blame); every one shows its method.</p></div>
    <div class="tile-grid delivery-defect-tiles">${shown.map(tile).join('')}</div>
    ${samplePanel(checked, { release: body.release, readOnly })}
  </section>`;
};

// extras.delivery: the /api/delivery body, or undefined while it loads; extras.access: GET /api/access.
// The Releases panel (SPEC-feature-delivery §3.1) comes first, writable only when access says so.
export const deliveryPanel = (fn, extras = {}, tables = {}) => {
  const body = extras.delivery;
  if (!body) return intro(fn, '<p class="note" role="status">Loading the release…</p>');
  const readOnly = extras.access?.readOnly !== false;
  const releases = releasesPanel(body.releasePanel ?? [], { readOnly });
  if (!body.release) return `${releases}${intro(fn, '<p class="empty">No release is tracked yet. Add one in Releases above, or with <code>run.sh delivery-release add &lt;release&gt;</code>.</p>')}`;
  return `${releases}${intro(fn, picker(body))}${tiles(body)}${defectTiles(body, readOnly)}${deliveryTableSection(body, tables)}`;
};

const headlineItem = (r) => `<li><span>${esc(LABELS[r.metricId] ?? r.metricId)}</span>${counted(r) ? `<b>${esc(r.kind === 'count' ? r.count : days(r.median))}</b>` : resultCell(r)}</li>`;
const CARD_IDS = Object.freeze(['delivery.lead-time', 'delivery.loop-backs']);

// The Overview card: the newest tracked release's lead time and loop-backs; no spend or model line.
export const deliveryCard = (fn) => {
  const byId = new Map(fn.metrics.map((r) => [r.metricId, r]));
  const release = fn.metrics[0]?.release;
  return `<article class="fn-card">
    <header><h3>${esc(fn.name)}</h3><a class="fn-link" href="#${esc(fn.id)}">Open tab →</a></header>
    <p class="note">${release ? `Release ${esc(release)}` : 'No release read yet'}</p>
    <ul class="fn-headline">${CARD_IDS.map((id) => byId.get(id)).filter(Boolean).map(headlineItem).join('')}</ul>
  </article>`;
};
