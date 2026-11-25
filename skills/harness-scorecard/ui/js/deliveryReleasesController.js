// The Releases panel's behaviour (SPEC-feature-delivery §3.1): Sync now, Remove and Add post through
// the page's write helpers (api.js). The panel is busy while a request runs (a sync waits for its
// collect); the answer is shown inline in plain English, and a success reloads the tab's data first.
import { changeDeliveryRelease, syncDeliveryRelease } from './api.js';
import { releaseOutcome } from './render/deliveryReleases.js';

const panel = () => document.querySelector('[data-releases-panel]');

const say = (text, isError) => {
  const status = document.querySelector('[data-releases-status]');
  if (!status) return;
  status.textContent = text;
  status.classList.toggle('range-error', isError);
};

const setBusy = (busy) => {
  const el = panel();
  if (!el) return;
  el.setAttribute('aria-busy', String(busy));
  el.querySelectorAll('button, input').forEach((c) => { c.disabled = busy; });
};

const BUSY = Object.freeze({
  sync: (r) => `Syncing ${r}… This can take a few minutes.`,
  add: (r) => `Checking Jira for ${r}, then syncing it… This can take a few minutes.`,
  remove: (r) => `Removing ${r}…`,
});

const REQUESTS = Object.freeze({
  sync: (r) => syncDeliveryRelease(r),
  add: (r) => changeDeliveryRelease('add', r),
  remove: (r) => changeDeliveryRelease('remove', r),
});

const answerOf = async (kind, release) => {
  try {
    const { status, body } = await REQUESTS[kind](release);
    return releaseOutcome(kind, status, body, release);
  } catch {
    return { ok: false, reload: false, text: 'The server could not be reached.' };
  }
};

// reloadTab: repaints the Feature delivery tab from fresh data (main.js).
const act = (reloadTab) => async (kind, release) => {
  setBusy(true);
  say(BUSY[kind](release), false);
  const outcome = await answerOf(kind, release);
  if (outcome.reload) await reloadTab().catch(() => {});
  setBusy(false);
  say(outcome.text, !outcome.ok);
};

const onSubmit = (run) => (e) => {
  const form = e.target.closest('form[data-release-add]');
  if (!form) return;
  e.preventDefault();
  const input = form.querySelector('input');
  const release = input.value.trim();
  if (!release) { say('Type a release first, such as 27.1.', true); input.focus(); return; }
  run('add', release);
};

const onClick = (run) => (e) => {
  const sync = e.target.closest('[data-release-sync]');
  if (sync) { run('sync', sync.dataset.releaseSync); return; }
  const remove = e.target.closest('[data-release-remove]');
  if (remove) run('remove', remove.dataset.releaseRemove);
};

export const bindDeliveryReleases = (reloadTab) => {
  const run = act(reloadTab);
  document.body.addEventListener('click', onClick(run));
  document.body.addEventListener('submit', onSubmit(run));
};
