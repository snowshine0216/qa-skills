import { initJudgeEvidence } from './evidence.js';
const ACTIONS = new Set(['NEXT', 'PREVIOUS', 'FIRST', 'LAST', 'GOTO', 'TOGGLE_OVERVIEW', 'TOGGLE_NOTES', 'CLOSE_OVERLAYS']);
const clamp = (value, lower, upper) => Math.min(Math.max(value, lower), upper);
const validSlideCount = (slideCount) => Number.isInteger(slideCount) && slideCount > 0;
const validSlideNumber = (slideNumber, slideCount) => (
  Number.isInteger(slideNumber) && slideNumber >= 1 && slideNumber <= slideCount
);
const freezeState = (state) => Object.freeze({ ...state });
export const createDeckState = ({ slideCount, initialSlide = 1 }) => {
  if (!validSlideCount(slideCount)) throw new TypeError('slideCount must be a positive integer');
  return freezeState({
    slideCount,
    slideNumber: validSlideNumber(initialSlide, slideCount) ? initialSlide : 1,
    isOverviewOpen: false,
    isNotesOpen: false,
  });
};

export const reduceDeckState = (state, action) => {
  if (!state || !validSlideCount(state.slideCount) || !action || !ACTIONS.has(action.type)) {
    throw new TypeError('A valid deck state and action are required');
  }

  const slideNumber = action.type === 'NEXT' ? clamp(state.slideNumber + 1, 1, state.slideCount)
    : action.type === 'PREVIOUS' ? clamp(state.slideNumber - 1, 1, state.slideCount)
      : action.type === 'FIRST' ? 1
        : action.type === 'LAST' ? state.slideCount
          : action.type === 'GOTO' && Number.isInteger(action.slideNumber) ? clamp(action.slideNumber, 1, state.slideCount)
            : state.slideNumber;

  return freezeState({
    ...state,
    slideNumber,
    isOverviewOpen: action.type === 'TOGGLE_OVERVIEW' ? !state.isOverviewOpen
      : action.type === 'CLOSE_OVERLAYS' ? false
        : state.isOverviewOpen,
    isNotesOpen: action.type === 'TOGGLE_NOTES' ? !state.isNotesOpen
      : action.type === 'CLOSE_OVERLAYS' ? false
        : state.isNotesOpen,
  });
};
export const hashForSlide = (slideNumber) => `#slide=${slideNumber}`;
export const slideNumberFromHash = (hash, slideCount) => {
  const match = /^#slide=([1-9]\d*)$/.exec(hash);
  const slideNumber = match ? Number(match[1]) : Number.NaN;

  return validSlideNumber(slideNumber, slideCount) ? slideNumber : 1;
};
const isInteractive = (element) => element?.closest?.([
  'a[href]', 'button', 'input', 'select', 'textarea', 'summary', '[tabindex]', '[contenteditable]',
  'audio[controls]', 'video[controls]', '[role="button"]', '[role="link"]', '[role="textbox"]',
  '[role="combobox"]', '[role="menuitem"]', '[role="menuitemcheckbox"]', '[role="menuitemradio"]',
  '[role="checkbox"]', '[role="radio"]', '[role="switch"]', '[role="slider"]', '[role="spinbutton"]',
  '[role="tab"]', '[role="option"]', '[role="treeitem"]', '[role="gridcell"]', '[role="listbox"]',
].join(','));
const actionForKey = (key) => ({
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
const readAction = (target) => {
  const control = target.closest?.('[data-deck-action]');
  if (!control) return null;
  return control.dataset.deckAction === 'GOTO'
    ? { type: 'GOTO', slideNumber: Number(control.dataset.slideNumber) }
    : { type: control.dataset.deckAction };
};
export const initDeck = (document, window) => {
  const slides = [...document.querySelectorAll('[data-slide]')];
  const deck = document.querySelector('.slide-deck');
  const controls = document.querySelector('.deck-controls');
  const counter = document.querySelector('[data-slide-counter]');
  const progress = document.querySelector('[data-deck-progress]');
  const overview = document.querySelector('#slide-overview');
  const help = document.querySelector('#keyboard-help');
  const overviewControl = document.querySelector('[data-deck-action="TOGGLE_OVERVIEW"]');
  const notesControl = document.querySelector('[data-deck-action="TOGGLE_NOTES"]');
  const readingViewport = window.matchMedia?.('(max-width: 760px)') ?? null;

  if (!deck || slides.length === 0) throw new Error('Deck slides are required');
  let state = createDeckState({
    slideCount: slides.length,
    initialSlide: slideNumberFromHash(window.location.hash, slides.length),
  });
  const buildOverview = () => {
    const list = document.createElement('ol');
    slides.forEach((slide, index) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.deckAction = 'GOTO';
      button.dataset.slideNumber = String(index + 1);
      button.textContent = slide.querySelector('h1, h2')?.textContent ?? `Slide ${index + 1}`;
      item.append(button);
      list.append(item);
    });
    overview?.replaceChildren(list);
  };
  const closeDialog = () => {
    if (!help?.open) return;
    if (typeof help.close === 'function') help.close();
    else help.removeAttribute('open');
  };
  const openDialog = () => {
    if (!help || help.open) return;
    if (typeof help.showModal === 'function') help.showModal();
    else help.setAttribute('open', '');
  };

  const render = () => {
    const readingMode = readingViewport?.matches === true;
    slides.forEach((slide, index) => {
      const active = state.slideNumber === index + 1;
      slide.classList.toggle('is-active', active);
      if (readingMode) {
        slide.removeAttribute('aria-hidden');
        slide.hidden = false;
      } else {
        slide.setAttribute('aria-hidden', String(!active));
        slide.hidden = !active;
      }
      slide.querySelectorAll('.speaker-notes').forEach((note) => {
        note.hidden = readingMode || !(active && state.isNotesOpen);
      });
    });
    if (counter) counter.textContent = `${state.slideNumber} / ${state.slideCount}`;
    if (progress) {
      progress.max = state.slideCount;
      progress.value = state.slideNumber;
      progress.textContent = `${state.slideNumber} of ${state.slideCount}`;
    }
    if (overviewControl) overviewControl.setAttribute('aria-expanded', String(state.isOverviewOpen));
    if (notesControl) notesControl.setAttribute('aria-pressed', String(state.isNotesOpen));
    if (overview) {
      overview.hidden = !state.isOverviewOpen;
      overview.querySelectorAll('[data-slide-number]').forEach((button) => {
        button.setAttribute('aria-current', String(Number(button.dataset.slideNumber) === state.slideNumber));
      });
    }
  };

  const dispatch = (action, updateHash = true) => {
    state = reduceDeckState(state, action);
    render();
    if (updateHash) window.history.replaceState(null, '', hashForSlide(state.slideNumber));
  };

  const onClick = (event) => {
    if (event.target.closest?.('[data-deck-help-close]')) closeDialog();
    if (event.target.closest?.('[data-deck-help]')) openDialog();
    const action = readAction(event.target);
    if (action) dispatch(action);
  };
  const onKeydown = (event) => {
    if (isInteractive(event.target) || isInteractive(document.activeElement)) return;
    if (event.key === 'Escape') {
      dispatch({ type: 'CLOSE_OVERLAYS' }, false);
      closeDialog();
      return;
    }
    const action = actionForKey(event.key);
    if (!action) return;
    event.preventDefault();
    dispatch({ type: action });
  };
  const onHashchange = () => {
    if (/^#slide=[1-9]\d*$/.test(window.location.hash)) {
      dispatch({ type: 'GOTO', slideNumber: slideNumberFromHash(window.location.hash, slides.length) }, false);
    }
  };
  const onViewportChange = () => render();
  if (overview) buildOverview();
  document.documentElement.classList.add('js');
  if (controls) controls.hidden = false;
  render();
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeydown);
  window.addEventListener('hashchange', onHashchange);
  readingViewport?.addEventListener('change', onViewportChange);

  return Object.freeze({
    destroy: () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeydown);
      window.removeEventListener('hashchange', onHashchange);
      readingViewport?.removeEventListener('change', onViewportChange);
    },
  });
};
if (typeof globalThis.document !== 'undefined' && typeof globalThis.window !== 'undefined') {
  initDeck(globalThis.document, globalThis.window);
  initJudgeEvidence(globalThis.document);
}
