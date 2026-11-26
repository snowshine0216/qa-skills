// "Check a sample" and the attribution.checked tile value (SPEC-feature-delivery §5.3, §6, T7). Pure HTML
// from the /api/delivery attribution.checked result: its latestSample { at, answered, total } beside the
// button (the button only for a viewer who may write), and k / n right overall and per method.
// sampleOutcome turns the server's answer to POST /api/delivery/sample into the line the box shows.
import { esc, plural } from '../format.js';
import { resultCell } from './result.js';

const counted = (r) => r && (r.state === 'ok' || r.state === 'partial');
const waiting = (r) => (r?.pending ? `${r.pending} waiting for your answer` : '');

const lastText = (latest) => (latest
  ? `Last sample ${String(latest.at).slice(0, 10)} · ${latest.answered} of ${plural(latest.total, 'card')} answered`
  : 'No sample yet');

// checked: the attribution.checked result (or undefined); release: the tab's release.
export const samplePanel = (checked, { release, readOnly = true } = {}) => `<div class="delivery-sample" data-sample-panel>
    <p class="note">The attributions are not confirmed one by one: a sample of 5 features is checked, every attribution of each one a card in Needs your input.</p>
    <p class="note sample-last">${esc(lastText(checked?.latestSample ?? null))}</p>
    ${readOnly ? '' : `<button type="button" class="ghost-button" data-sample-check="${esc(release)}">Check a sample</button>`}
    <p class="note sample-status" role="status" aria-live="polite" data-sample-status></p>
  </div>`;

// A method with nothing checked yet (n = 0) says nothing, so it is not listed (T8 added blame).
const methodsText = (r) => Object.entries(r.byMethod ?? {}).filter(([, c]) => c.n > 0).map(([method, c]) => `${method} ${c.k} / ${c.n}`);

// attribution.checked: the shared rate cell, then each method and the cards still waiting.
export const checkedCell = (r) => {
  const parts = [...(counted(r) ? methodsText(r) : []), waiting(r)].filter(Boolean);
  return `${resultCell(r)}${parts.length ? `<span class="note delivery-methods">${esc(parts.join(' · '))}</span>` : ''}`;
};

const REFUSALS = Object.freeze({
  UNANSWERED_SAMPLE: (r) => `The last sample of ${r} still has unanswered cards. Answer them in Needs your input first.`,
  NO_ATTRIBUTIONS: (r) => `No feature of ${r} has an attribution yet, so there is nothing to sample.`,
  READ_ONLY: () => 'This page is read-only here. Samples are drawn only on the machine that runs the scorecard.',
  UNTRACKED_RELEASE: (r) => `${r} is not tracked.`,
  BAD_RELEASE: (r) => `“${r}” is not a release name.`,
});

const drawnText = (sample) => `Drew ${plural(sample?.features?.length ?? 0, 'feature')} with ${plural(sample?.attributions?.length ?? 0, 'attribution')}. Their cards are in Needs your input.`;

const refusalText = (status, body, release) => {
  const known = Object.hasOwn(REFUSALS, body?.error ?? '') ? REFUSALS[body.error] : null;
  if (known) return known(release);
  if (String(body?.error ?? '').startsWith('FORBIDDEN_')) return 'The server refused the sample from this page.';
  return `The server answered ${status}${body?.error ? ` (${body.error})` : ''}.`;
};

// status, body: the server's answer → { ok, reload, text }.
export const sampleOutcome = (status, body, release) => (status === 200
  ? { ok: true, reload: true, text: drawnText(body?.sample) }
  : { ok: false, reload: false, text: refusalText(status, body, release) });
