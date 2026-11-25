// "Check a sample" behaviour (SPEC-feature-delivery §5.3, T7): the button posts through the page's write
// helper (api.js); the box is busy while it runs, the answer is shown in plain English, and a drawn sample
// reloads the page so its cards appear in Needs your input and the tile shows the new sample.
import { drawDeliverySample } from './api.js';
import { sampleOutcome } from './render/deliverySample.js';

const say = (text, isError) => {
  const status = document.querySelector('[data-sample-status]');
  if (!status) return;
  status.textContent = text;
  status.classList.toggle('range-error', isError);
};

const outcomeOf = async (release) => {
  try {
    const { status, body } = await drawDeliverySample(release);
    return sampleOutcome(status, body, release);
  } catch {
    return { ok: false, reload: false, text: 'The server could not be reached.' };
  }
};

// reload: repaints the page from fresh data (main.js).
const check = (reload) => async (button) => {
  button.disabled = true;
  say(`Drawing a sample of ${button.dataset.sampleCheck}…`, false);
  const outcome = await outcomeOf(button.dataset.sampleCheck);
  if (outcome.reload) await reload().catch(() => {});
  button.disabled = false;
  say(outcome.text, !outcome.ok);
};

export const bindDeliverySample = (reload) => {
  const run = check(reload);
  document.body.addEventListener('click', (e) => {
    const button = e.target.closest('[data-sample-check]');
    if (button) run(button);
  });
};
