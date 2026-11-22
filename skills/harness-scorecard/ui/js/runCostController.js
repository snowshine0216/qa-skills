// Per-run cost panel behaviour (SPEC-verify-areview-cost §4.1): a `data-run-cost` button opens
// #evidence-dialog with the panel rendered beside its row (<template data-run-cost-for>). The data is
// already on the page, so there is no fetch. Close, Esc and the backdrop are the evidence
// controller's; closing returns focus to the button that opened the panel.
const dialogEl = () => document.getElementById('evidence-dialog');

// key: `<runtime>:<sessionId>|<run key>` (fnCostSteps.js), so one run in two sessions opens the right panel.
const templateFor = (key) => [...document.querySelectorAll('template[data-run-cost-for]')].find((t) => t.dataset.runCostFor === key);

const openPanel = (button) => {
  const template = templateFor(button.dataset.runCost);
  const dialog = dialogEl();
  if (!template || !dialog) return;
  dialog.dataset.evidenceFor = `run-cost:${button.dataset.runCost}`; // a pending evidence load will not overwrite it
  dialog.replaceChildren(template.content.cloneNode(true));
  if (!dialog.open) {
    dialog.showModal();
    dialog.addEventListener('close', () => { if (button.isConnected) button.focus(); }, { once: true });
  }
  dialog.querySelector('[data-close]')?.focus();
};

const onClick = (e) => {
  const button = e.target.closest('[data-run-cost]');
  if (button) openPanel(button);
};

export const bindRunCost = () => document.body.addEventListener('click', onClick);
