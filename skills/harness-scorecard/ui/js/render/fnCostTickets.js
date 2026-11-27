// The Defect verify variant of the Cost · time · model block (SPEC defect-verify-auto-mode C1-C4). Pure HTML from
// /api/functions. A tab whose function carries a defectVerify block counts tickets, not records: its Spend names
// how many distinct Jira keys it covers, and "Tickets behind this" holds the Cost by defect → run → stage table.
// Model chips name the thinking effort each model ran at (costSteps.models), else the model alone.
import { esc, plural } from '../format.js';
import { defectVerifyBody } from './fnDefectVerify.js';

/** fn → true when the tab counts tickets (Defect verify). */
export const isTicketed = (fn) => Boolean(fn.defectVerify);

/** fn → the distinct Jira keys of its defect-verify runs in the span. */
export const ticketCount = (fn) => new Set((fn.defectVerify?.defects ?? []).map((d) => d.key).filter(Boolean)).size;

/** { model, efforts } → "model · high" (efforts joined), or the model alone with no effort recorded. */
export const modelChipText = ({ model, efforts = [] }) => (efforts.length ? `${model} · ${efforts.join(', ')}` : model);

const effortsOf = (fn) => new Map((fn.costSteps?.models ?? []).map((m) => [m.model, m.efforts]));

/** fn, model names → the chip texts, each with its efforts when the steps record any. */
export const modelTexts = (fn, models) => {
  const efforts = effortsOf(fn);
  return models.map((model) => modelChipText({ model, efforts: efforts.get(model) ?? [] }));
};

/** fn → the Spend stat's ticket line. */
export const ticketsDetail = (fn) => `<span class="stat-detail spend-tickets">${esc(plural(ticketCount(fn), 'ticket'))}</span>`;

/** fn → "Tickets behind this (n)": the Cost by defect → run → stage table, collapsed. */
export const ticketsBlock = (fn) =>
  `<details class="cost-sessions dv-tickets"><summary>Tickets behind this (${ticketCount(fn)})</summary>${defectVerifyBody(fn.defectVerify)}</details>`;
