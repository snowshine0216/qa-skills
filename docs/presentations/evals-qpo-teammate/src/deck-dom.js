const INTERACTIVE_SELECTOR = [
  'a[href]', 'button', 'input', 'select', 'textarea', 'summary', '[tabindex]', '[contenteditable]',
  'audio[controls]', 'video[controls]', '[role="button"]', '[role="link"]', '[role="textbox"]',
  '[role="combobox"]', '[role="menuitem"]', '[role="menuitemcheckbox"]', '[role="menuitemradio"]',
  '[role="checkbox"]', '[role="radio"]', '[role="switch"]', '[role="slider"]', '[role="spinbutton"]',
  '[role="tab"]', '[role="option"]', '[role="treeitem"]', '[role="gridcell"]', '[role="listbox"]',
].join(',');

export const isInteractive = (element) => element?.closest?.(INTERACTIVE_SELECTOR);

export const actionForKey = (key) => ({
  ArrowRight: 'NEXT',
  ArrowDown: 'NEXT',
  PageDown: 'NEXT',
  ' ': 'NEXT',
  Spacebar: 'NEXT',
  ArrowLeft: 'PREVIOUS',
  ArrowUp: 'PREVIOUS',
  PageUp: 'PREVIOUS',
  Home: 'FIRST',
  End: 'LAST',
}[key]);

export const readAction = (target) => {
  const control = target.closest?.('[data-deck-action]');
  if (!control) return null;
  return control.dataset.deckAction === 'GOTO'
    ? { type: 'GOTO', slideNumber: Number(control.dataset.slideNumber) }
    : { type: control.dataset.deckAction };
};

const overviewButton = (document, destination) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = destination.querySelector('h1, h2')?.textContent
    ?? destination.id;
  if (destination.matches('[data-slide]')) {
    button.dataset.deckAction = 'GOTO';
    button.dataset.slideNumber = destination.dataset.slide;
  } else {
    button.dataset.overviewFragment = destination.id;
  }
  return button;
};

export const buildOverview = (document, overview, destinations) => {
  if (!overview) return;
  const list = document.createElement('ol');
  destinations.forEach((destination) => {
    const item = document.createElement('li');
    item.append(overviewButton(document, destination));
    list.append(item);
  });
  overview.replaceChildren(list);
};

export const overviewFragmentFromTarget = (target) => (
  target.closest?.('[data-overview-fragment]')?.dataset.overviewFragment ?? null
);

export const scrollSelectedSlide = (slides, slideNumber) => {
  slides[slideNumber - 1]?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
};
