// "Base health" (SPEC-scorecard-formal-tab §3): one card per surface: contract, status, probe age, build
// recorded or not, and the backlog open / closed by kind as two small stacked bars on one scale, with the
// open rows listed. Pure HTML + inline SVG.
import { esc, plural } from '../format.js';
import { NOT_RECORDED, barRow, empty, figure, isNum, legend, notRecorded, stackedSvg, tableFallback } from './formalSvg.js';

const KINDS = [
  { key: 'base-gap', cls: 'fv-kind-gap' }, { key: 'unreachable-escape', cls: 'fv-kind-escape' }, { key: 'probe-drift', cls: 'fv-kind-drift' },
  { key: 'open-constant', cls: 'fv-kind-constant' }, { key: 'open-question', cls: 'fv-kind-question' },
];

const probeText = (s) => (s.probedOn ? `probed ${s.probedOn}${isNum(s.probeAgeDays) ? ` · ${plural(s.probeAgeDays, 'day')} ago` : ''}` : `probe date ${NOT_RECORDED}`);

const statusParts = (backlog, status) => KINDS.map((k) => ({ value: backlog.byKind[k.key]?.[status] ?? 0, cls: k.cls, data: { kind: k.key }, label: `${k.key}: ${backlog.byKind[k.key]?.[status] ?? 0} ${status}` }));

const backlogBars = (s) => {
  if (!s.backlog) return `<p>${notRecorded('backlog not readable')}</p>`;
  const scale = Math.max(s.backlog.open, s.backlog.closed, 1);
  return ['open', 'closed'].map((status) => barRow(status === 'open' ? 'Open' : 'Closed',
    stackedSvg(statusParts(s.backlog, status), { label: `${s.id} backlog ${status} by kind: ${statusParts(s.backlog, status).map((p) => p.label).join(', ')}`, scale }),
    `<b>${s.backlog[status]} ${status}</b>`)).join('');
};

const openItem = (i) => `<li><span class="fv-swatch ${esc(KINDS.find((k) => k.key === i.itemKind)?.cls ?? '')}" aria-hidden="true"></span><b>${esc(i.id)}</b> <span class="note">${esc(i.itemKind)} · ${esc(i.opened)}</span> ${esc(i.item)}</li>`;

const card = (s) => `<article class="fv-surface">
    <header><h3>${esc(s.id)}</h3><span class="chip chip-model">${esc(s.status)}</span></header>
    <dl class="fv-facts">
      <div><dt>Contract</dt><dd>${esc(s.contract)}</dd></div>
      <div><dt>Module</dt><dd>${esc(s.module)}</dd></div>
      <div><dt>Probes</dt><dd>${esc(probeText(s))}</dd></div>
      <div><dt>Build</dt><dd>${s.buildRecorded ? 'build recorded' : 'build not recorded'}</dd></div>
    </dl>
    ${backlogBars(s)}
    <details class="fv-open"${s.openItems.length <= 5 ? ' open' : ''}><summary>${plural(s.openItems.length, 'open row')}</summary>
      <ul class="fv-open-items">${s.openItems.map(openItem).join('')}</ul></details>
  </article>`;

const tableRows = (surfaces) => surfaces.flatMap((s) => KINDS.map((k) => [
  `${esc(s.id)}: ${esc(k.key)}`, s.backlog ? String(s.backlog.byKind[k.key]?.open ?? 0) : NOT_RECORDED, s.backlog ? String(s.backlog.byKind[k.key]?.closed ?? 0) : NOT_RECORDED,
]));

export const formalBaseVisual = (formal) => {
  const surfaces = formal?.surfaces ?? [];
  if (!surfaces.length) return empty('No base surface registered (references/models/registry.json not collected).');
  return figure('fv-base', 'Base backlog and health per surface',
    `${legend(KINDS.map((k) => ({ cls: k.cls, label: k.key })), 'Backlog kind colours')}<div class="fv-surfaces">${surfaces.map(card).join('')}</div>`,
    tableFallback('Base backlog by kind', ['Surface: kind', 'Open', 'Closed'], tableRows(surfaces)));
};
