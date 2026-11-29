// Open folds survive a repaint (SPEC areview-tab-disclosure D3): a table sort, filter or page rebuilds the panel's
// HTML, so the open <details data-fold> are read before it and opened again after. DOM only.
const openFolds = (root) => new Set([...root.querySelectorAll('details[data-fold][open]')].map((d) => d.dataset.fold));

/** root: the element whose innerHTML is replaced; html: the new HTML; extra: folds to open as well. */
export const paintKeepingFolds = (root, html, extra = []) => {
  const open = new Set([...openFolds(root), ...extra]);
  root.innerHTML = html;
  root.querySelectorAll('details[data-fold]').forEach((d) => { if (open.has(d.dataset.fold)) d.open = true; });
};
