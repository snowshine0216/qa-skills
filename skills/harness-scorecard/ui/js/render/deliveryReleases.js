// The Releases panel at the top of the Feature delivery tab (SPEC-feature-delivery §3.1). Pure HTML from
// /api/delivery `releasePanel`: one line per tracked release (release date, state, last sync and its counts), with
// Sync now, Remove and the Add box only for a viewer who may write (GET /api/access). releaseOutcome
// turns a server answer into the plain-English line the panel shows.
import { esc, plural } from '../format.js';

const STATE_TONE = Object.freeze({ live: 'ok', frozen: 'block', 'never synced': 'pending' });

const instant = (iso) => (typeof iso === 'string' && iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : 'at an unknown time');

const syncText = (sync) => {
  if (!sync) return 'Not synced yet';
  if (sync.status === 'error') return `Last sync ${instant(sync.at)} failed (${sync.error ?? 'error'})`;
  const counts = [
    plural(sync.features, 'feature'), plural(sync.erStories, 'ER story', 'ER stories'),
    plural(sync.defects, 'defect'), plural(sync.prs, 'PR'), plural(sync.warnings, 'warning'),
  ];
  return `Last sync ${instant(sync.at)} · ${sync.status} · ${counts.join(' · ')}`;
};

const actions = (release) => `<span class="release-actions">
      <button type="button" class="ghost-button" data-release-sync="${esc(release)}">Sync now</button>
      <button type="button" class="ghost-button" data-release-remove="${esc(release)}">Remove</button>
    </span>`;

const line = (readOnly) => (l) => `<li class="release-line" data-release-line="${esc(l.release)}">
    <span class="release-name"><b>${esc(l.release)}</b> <span class="chip chip-${STATE_TONE[l.state] ?? 'pending'}">${esc(l.state)}</span></span>
    <span class="release-facts">${l.releaseDate ? `Release date ${esc(l.releaseDate)}` : 'Release date unknown'} · ${esc(syncText(l.lastSync))}</span>
    ${readOnly ? '' : actions(l.release)}
  </li>`;

const addForm = `<form class="release-add" data-release-add novalidate>
    <label for="release-add-input">Add a release</label>
    <span class="release-add-row">
      <input id="release-add-input" name="release" type="text" inputmode="decimal" autocomplete="off" placeholder="27.1" aria-describedby="release-add-help">
      <button type="submit" class="ghost-button">Add</button>
    </span>
    <span class="note" id="release-add-help">A name like 26.12 or 27.1. Jira must list at least one feature for it; it is synced straight away.</span>
  </form>`;

// lines: the releasePanel array; readOnly: this viewer may not write.
export const releasesPanel = (lines = [], { readOnly = true } = {}) => `<section class="section releases-panel" data-releases-panel aria-labelledby="h-delivery-releases">
    <div class="section-head"><h2 id="h-delivery-releases">Releases</h2>
      <p>Tracked releases. Each is re-read on every collect until 90 days after its release date, then frozen; Sync now re-reads one release, frozen or not.</p></div>
    ${lines.length ? `<ul class="release-lines">${lines.map(line(readOnly)).join('')}</ul>` : '<p class="note">No release is tracked.</p>'}
    ${readOnly ? '' : addForm}
    <p class="note releases-status" role="status" aria-live="polite" data-releases-status></p>
  </section>`;

const REFUSALS = Object.freeze({
  NO_FEATURES: (r) => `No features for ${r}. Nothing was stored.`,
  BAD_RELEASE: (r) => `“${r}” is not a release name. Use a name like 26.12 or 27.1.`,
  BAD_ACTION: () => 'The server did not understand the request.',
  ALREADY_TRACKED: (r) => `${r} is already tracked.`,
  NOT_TRACKED: (r) => `${r} is not tracked.`,
  UNTRACKED_RELEASE: (r) => `${r} is not tracked.`,
  JIRA_UNREACHABLE: (r, body) => `Jira could not be reached (${body.code ?? 'error'}). Nothing was stored.`,
  COLLECT_RUNNING: () => 'A collect is already running. Try again when it finishes.',
  READ_ONLY: () => 'This page is read-only here. Releases change only on the machine that runs the scorecard.',
  CONFIG_INVALID: () => 'The Feature delivery config is invalid, so nothing was changed.',
  INVALID_JSON: () => 'The server did not understand the request.',
});

const failed = (text) => ({ ok: false, reload: false, text });
const done = (text) => ({ ok: true, reload: true, text });

const refusalText = (kind, status, body, release) => {
  const known = REFUSALS[body?.error];
  if (known) return known(release, body);
  if (kind === 'sync' && status === 500) return `The sync of ${release} failed (${body?.error ?? `exit ${body?.exitCode}`}).`;
  if (String(body?.error ?? '').startsWith('FORBIDDEN_')) return 'The server refused the change from this page.';
  return `The server answered ${status}${body?.error ? ` (${body.error})` : ''}.`;
};

const addedText = (release, sync) => {
  if (sync?.exitCode === 0) return `Added ${release} and synced it.`;
  if (sync?.error === 'COLLECT_RUNNING') return `Added ${release}. A collect is already running, so it is not synced yet: use Sync now later.`;
  return `Added ${release}, but the sync failed (${sync?.error ?? `exit ${sync?.exitCode}`}).`;
};

const SUCCESS = Object.freeze({
  add: (release, body) => addedText(release, body.sync),
  remove: (release) => `Stopped tracking ${release}. Its rows stay in the ledger.`,
  sync: (release) => `Synced ${release}.`,
});

// kind: 'add' | 'remove' | 'sync'; status, body: the server's answer → { ok, reload, text }.
export const releaseOutcome = (kind, status, body, release) =>
  (status === 200 ? done(SUCCESS[kind](release, body ?? {})) : failed(refusalText(kind, status, body, release)));
