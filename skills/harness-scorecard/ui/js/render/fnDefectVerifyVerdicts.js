// Defect verify verdict vocabulary (SPEC defect-verify-verdicts V1.1, V1.2, V5 NO_ENV): the latest-verdict and Jira-settle
// chips with words, the verdict legend under the table and the mix strip above it. Pure HTML. Tones are the
// components.css chips; muted (Not AI-testable: out of scope, never retried) is defectVerify.css's.
import { esc } from '../format.js';
import { NOT_RECORDED } from './formalSvg.js';
import { chip } from './primitives.js';

const VERDICTS = Object.freeze({
  FIXED: ['Fixed', 'ok'], NOT_FIXED: ['Not fixed', 'fail'], BLOCKED: ['Blocked', 'block'],
  NOT_TESTABLE: ['Not AI-testable', 'muted'], SKIPPED: ['Skipped · fix not in env', 'pending'],
  NO_ENV: ['No env · not configured', 'pending'],
});
const SETTLES = Object.freeze({
  'awaiting-owner': ['Awaiting owner', 'pending'], 'owner-rejected': ['Owner rejected', 'fail'],
  held: ['Held 30 days', 'ok'], reopened: ['Reopened within 30 days', 'fail'], 'window-open': ['Holding · 30-day window open', 'pending'],
  'still-reproduces': ['Still reproduces', 'fail'], 'fell-back': ['Fell back to a person', 'block'], 'not-testable': ['Not AI-testable', 'muted'],
});

const note = (text) => `<span class="note">${esc(text)}</span>`;
const toneChip = (table, id) => {
  const [text, tone] = table[id] ?? [id, 'pending'];
  return chip(text, tone);
};

export const verdictChip = (verdict) => (verdict === null || verdict === undefined ? note(NOT_RECORDED) : toneChip(VERDICTS, verdict));
export const settleChip = (settle) => (settle?.outcome ? toneChip(SETTLES, settle.outcome) : note('not settled'));

const LEGEND = Object.freeze([
  ['FIXED', 'every case passed on an env that has the fix (label ai-verify-pass).'],
  ['awaitingOwner', 'a pass still Ready For Validation: auto-close is off, so its owner closes it.'],
  ['NOT_FIXED', 'the defect still reproduces; re-verified on the next fix.'],
  ['BLOCKED', 'attempted but could not run (credentials, fixture, data, unknown inclusion) after the workarounds; a person unblocks it.'],
  ['NOT_TESTABLE', 'the AI can never verify it (native mobile, desktop, third-party, hardware, human judgement); never retried.'],
  ['SKIPPED', 'not attempted: the fix is not in the env yet; no Jira write, the next run re-checks it.'],
  ['NO_ENV', "not attempted: no env with this ticket's repro host is configured (QA_ENV_<SLOT> keys) and the fallback is off; no Jira write."],
]);
const AWAITING = ['Awaiting owner', 'pending'];
const termChip = (id) => (id === 'awaitingOwner' ? chip(...AWAITING) : verdictChip(id));

export const verdictLegend = () => `<dl class="dv-verdict-legend" aria-label="What each verdict means">${LEGEND
  .map(([id, text]) => `<div><dt>${termChip(id)}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>`;

const MIX_ORDER = Object.freeze(['FIXED', 'awaitingOwner', 'NOT_FIXED', 'BLOCKED', 'NOT_TESTABLE', 'SKIPPED', 'NO_ENV']);

const mixLabel = (id) => (id === 'other' ? 'Other' : (id === 'awaitingOwner' ? AWAITING[0] : VERDICTS[id]?.[0] ?? id));

// mix: defectVerify.mjs verdictMix. Other (a pilot verdict, none) shows only when there is one. Each entry is a
// toggle button (data-dv-verdict, aria-pressed) that filters the defect table (defectVerifyFilterController.js).
export const verdictMixStrip = (mix) => {
  if (!mix) return '';
  const ids = mix.other ? [...MIX_ORDER, 'other'] : MIX_ORDER;
  const item = (id) => `<li><button type="button" class="dv-verdict-toggle" data-dv-verdict="${esc(id)}" aria-pressed="false" aria-label="Show only ${esc(mixLabel(id))}">${id === 'other' ? chip('Other', 'pending') : termChip(id)} <b>${esc(mix[id] ?? 0)}</b></button></li>`;
  return `<ul class="dv-verdict-mix" aria-label="Defects by latest verdict; pick one or more to filter the table">${ids.map(item).join('')}</ul>`;
};
