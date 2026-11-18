// Evidence dialog behaviour (SPEC-data-accuracy §4.7): the DOM and network side of the evidence
// panel. `data-evidence` opens #evidence-dialog with a row's bundle; `data-evidence-open` toggles a
// viewer under the button; `data-copy` copies a value. File text is only ever set as textContent.
// Closing (Esc, Close or the backdrop) returns focus to the button that opened the dialog.
import { fetchEvidenceBundle, fetchEvidenceText } from './api.js';
import { onBackdrop } from './dialogs.js';
import { esc } from './format.js';
import { evidencePanel } from './render/evidencePanel.js';
import { isImagePath, viewerHtml } from './render/evidenceViewer.js';

const COPIED_MS = 1500;
const dialogEl = () => document.getElementById('evidence-dialog');

const shell = (body) => `<header class="dialog-head">
    <div><p class="eyebrow">Evidence</p><h2 id="evidence-title">Evidence</h2></div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>${body}`;

const showModal = (dialog, opener) => {
  if (dialog.open) return;
  dialog.showModal();
  dialog.addEventListener('close', () => { if (opener.isConnected) opener.focus(); }, { once: true });
};

const openEvidence = async (button) => {
  const dialog = dialogEl();
  const id = button.dataset.evidence;
  dialog.dataset.evidenceFor = id;
  dialog.innerHTML = shell('<p class="note" role="status">Loading…</p>');
  showModal(dialog, button);
  dialog.querySelector('[data-close]').focus();
  try {
    const bundle = await fetchEvidenceBundle(id);
    if (dialog.dataset.evidenceFor !== id) return; // another row was opened meanwhile
    dialog.innerHTML = evidencePanel(bundle);
  } catch (e) {
    if (dialog.dataset.evidenceFor !== id) return;
    dialog.innerHTML = shell(`<p class="note evidence-error" role="alert">Could not load the evidence: ${esc(e.message)}</p>`);
  }
  dialog.querySelector('[data-close]')?.focus();
};

const imageFailed = (img) => {
  const note = document.createElement('p');
  note.className = 'note evidence-error';
  note.textContent = `Could not load ${img.alt}`;
  img.replaceWith(note);
};

const fill = (viewer, path, result) => {
  viewer.innerHTML = viewerHtml(path, result);
  const pre = viewer.querySelector('[data-evidence-text]');
  if (pre) pre.textContent = result.text; // never innerHTML: file text stays text
  viewer.querySelectorAll('[data-evidence-img]').forEach((img) => img.addEventListener('error', () => imageFailed(img), { once: true }));
};

const toggleViewer = async (button) => {
  const path = button.dataset.evidenceOpen;
  const host = button.closest('li') ?? button.parentElement;
  const open = host.querySelector(`:scope > [data-viewer-for="${CSS.escape(path)}"]`);
  if (open) { open.remove(); button.setAttribute('aria-expanded', 'false'); return; }
  const viewer = document.createElement('div');
  viewer.className = 'evidence-viewer';
  viewer.dataset.viewerFor = path;
  viewer.innerHTML = '<p class="note" role="status">Loading…</p>';
  host.append(viewer);
  button.setAttribute('aria-expanded', 'true');
  fill(viewer, path, isImagePath(path) ? { status: 200 } : await fetchEvidenceText(path));
};

const copy = async (button) => {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(button.dataset.copy);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copy failed';
  }
  setTimeout(() => { button.textContent = label; }, COPIED_MS);
};

const onClick = (e) => {
  const dialog = dialogEl();
  if (onBackdrop(dialog, e)) { dialog.close(); return; }
  const evidence = e.target.closest('[data-evidence]');
  if (evidence) { openEvidence(evidence); return; }
  const file = e.target.closest('[data-evidence-open]');
  if (file) { toggleViewer(file); return; }
  const copyButton = e.target.closest('[data-copy]');
  if (copyButton) { copy(copyButton); return; }
  if (e.target.closest('#evidence-dialog [data-close]')) dialog.close();
};

export const bindEvidence = () => document.body.addEventListener('click', onClick);
