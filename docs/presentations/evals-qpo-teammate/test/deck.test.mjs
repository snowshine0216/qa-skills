import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createDeckState,
  hashForSlide,
  initDeck,
  reduceDeckState,
  slideNumberFromHash,
} from '../src/deck.js';

const realHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');

const installResponsiveViewport = (window, initialMatches) => {
  let matches = initialMatches;
  const listeners = new Set();
  const mediaQuery = {
    media: '(max-width: 760px)',
    get matches() { return matches; },
    addEventListener: (type, listener) => { if (type === 'change') listeners.add(listener); },
    removeEventListener: (type, listener) => { if (type === 'change') listeners.delete(listener); },
  };
  Object.defineProperty(window, 'matchMedia', { value: () => mediaQuery });

  return Object.freeze({
    listenerCount: () => listeners.size,
    setMatches: (nextMatches) => {
      matches = nextMatches;
      listeners.forEach((listener) => listener({ matches, media: mediaQuery.media }));
    },
  });
};

const makeDocument = ({ mobile = false } = {}) => {
  const dom = new JSDOM(`<!doctype html>
  <html><body>
    <main id="deck" class="slide-deck">
      <article id="one" class="slide" data-slide="1"><h1>One</h1><aside class="speaker-notes">Note one</aside></article>
      <article id="two" class="slide" data-slide="2"><h2>Two</h2><aside class="speaker-notes">Note two</aside></article>
      <article id="three" class="slide" data-slide="3"><h2>Three</h2><aside class="speaker-notes">Note three</aside></article>
      <section id="appendix-one" data-appendix><h2>Appendix One</h2></section>
      <section id="appendix-two" data-appendix><h2>Appendix Two</h2></section>
    </main>
    <nav class="deck-controls" aria-label="Presentation controls" hidden>
      <button type="button" data-deck-action="PREVIOUS" aria-label="Previous slide">Previous</button>
      <span data-slide-counter aria-live="polite"></span>
      <progress data-deck-progress aria-label="Slide progress"></progress>
      <button type="button" data-deck-action="NEXT" aria-label="Next slide">Next</button>
      <button type="button" data-deck-action="TOGGLE_OVERVIEW">Overview</button>
      <button type="button" data-deck-action="TOGGLE_NOTES">Notes</button>
      <button type="button" data-deck-help>Keyboard help</button>
    </nav>
    <nav id="slide-overview" aria-label="Slide overview" hidden></nav>
    <dialog id="keyboard-help" aria-labelledby="keyboard-help-title"><h2 id="keyboard-help-title">Keyboard help</h2><button type="button" data-deck-help-close>Close help</button></dialog>
  </body></html>`, { url: 'https://example.test/#slide=2' });
  const viewport = installResponsiveViewport(dom.window, mobile);
  const scrollCalls = [];
  dom.window.HTMLElement.prototype.scrollIntoView = function scrollIntoView(options) {
    scrollCalls.push({ id: this.id, options });
  };

  return Object.assign(dom, { scrollCalls, viewport });
};

const keydown = (window, key, target = window.document) => {
  target.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }));
};

const sessions = [];

afterEach(() => {
  sessions.splice(0).forEach((session) => session.destroy());
});

describe('deck state', () => {
  it('clamps next and previous at the slide boundaries', () => {
    const first = createDeckState({ slideCount: 3, initialSlide: 1 });
    const last = createDeckState({ slideCount: 3, initialSlide: 3 });

    expect(reduceDeckState(first, { type: 'PREVIOUS' }).slideNumber).toBe(1);
    expect(reduceDeckState(last, { type: 'NEXT' }).slideNumber).toBe(3);
  });

  it('moves to first, last, and a requested in-range slide', () => {
    const middle = createDeckState({ slideCount: 3, initialSlide: 2 });

    expect(reduceDeckState(middle, { type: 'FIRST' }).slideNumber).toBe(1);
    expect(reduceDeckState(middle, { type: 'LAST' }).slideNumber).toBe(3);
    expect(reduceDeckState(middle, { type: 'GOTO', slideNumber: 3 }).slideNumber).toBe(3);
  });

  it('toggles overlays and closes them without changing the current slide', () => {
    const state = createDeckState({ slideCount: 3, initialSlide: 2 });
    const overview = reduceDeckState(state, { type: 'TOGGLE_OVERVIEW' });
    const notes = reduceDeckState(overview, { type: 'TOGGLE_NOTES' });
    const closed = reduceDeckState(notes, { type: 'CLOSE_OVERLAYS' });

    expect(overview).toMatchObject({ isOverviewOpen: true, isNotesOpen: false });
    expect(notes).toMatchObject({ isOverviewOpen: true, isNotesOpen: true });
    expect(closed).toMatchObject({ slideNumber: 2, isOverviewOpen: false, isNotesOpen: false });
  });

  it('keeps state and action inputs immutable', () => {
    const state = createDeckState({ slideCount: 3, initialSlide: 1 });
    const action = { type: 'GOTO', slideNumber: 3 };
    const originalState = structuredClone(state);
    const originalAction = structuredClone(action);
    const next = reduceDeckState(state, action);

    expect(state).toEqual(originalState);
    expect(action).toEqual(originalAction);
    expect(next).toEqual({ slideCount: 3, slideNumber: 3, isOverviewOpen: false, isNotesOpen: false });
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(next)).toBe(true);
  });
});

describe('slide hashes', () => {
  it('uses one canonical hash for each slide number', () => {
    expect(hashForSlide(12)).toBe('#slide=12');
    expect(slideNumberFromHash('#slide=12', 19)).toBe(12);
  });

  it.each(['', '#slide-', '#slide=0', '#slide=-1', '#slide=20', '#overview', '#slide=02', '#slide-2'])(
    'falls back to the first slide for invalid hash %s',
    (hash) => {
      expect(slideNumberFromHash(hash, 19)).toBe(1);
    },
  );
});

describe('deck DOM adapter', () => {
  it('builds the exact 19-slide plus four-appendix overview from real HTML', () => {
    const dom = new JSDOM(realHtml, { url: 'https://example.test/#slide=1' });
    installResponsiveViewport(dom.window, false);
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const buttons = [...dom.window.document.querySelectorAll('#slide-overview button')];

    expect(buttons).toHaveLength(23);
    expect(buttons.filter((button) => button.dataset.slideNumber)).toHaveLength(19);
    expect(buttons.filter((button) => button.dataset.overviewFragment)).toHaveLength(4);
    expect(buttons.at(-1).dataset.overviewFragment).toBe('appendix-evidence-map');
  });

  it('opens the overview with O or o when focus is not interactive', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);

    keydown(dom.window, 'o');
    expect(dom.window.document.querySelector('#slide-overview').hidden).toBe(false);
    keydown(dom.window, 'O');
    expect(dom.window.document.querySelector('#slide-overview').hidden).toBe(true);
  });

  it('lists every slide and appendix and closes after either kind of selection', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document, location } = dom.window;

    keydown(dom.window, 'o');
    expect(document.querySelectorAll('#slide-overview button')).toHaveLength(5);
    expect([...document.querySelectorAll('#slide-overview button')].map(({ textContent }) => textContent))
      .toEqual(['One', 'Two', 'Three', 'Appendix One', 'Appendix Two']);

    document.querySelector('#slide-overview [data-slide-number="1"]').click();
    expect(document.querySelector('#slide-overview').hidden).toBe(true);
    expect(location.hash).toBe('#slide=1');

    keydown(dom.window, 'o');
    document.querySelector('#slide-overview [data-overview-fragment="appendix-two"]').click();
    expect(document.querySelector('#slide-overview').hidden).toBe(true);
    expect(location.hash).toBe('#appendix-two');

    document.querySelector('[data-deck-action="TOGGLE_OVERVIEW"]').click();
    expect(document.querySelector('#slide-overview').hidden).toBe(false);
    expect(location.hash).toBe('#appendix-two');
  });

  it('initializes itself when loaded by the presentation page', async () => {
    const dom = makeDocument();
    const previousDocument = globalThis.document;
    const previousWindow = globalThis.window;
    globalThis.document = dom.window.document;
    globalThis.window = dom.window;

    try {
      await import('../src/deck.js?presentation');
      expect(dom.window.document.documentElement.classList.contains('js')).toBe(true);
      expect(dom.window.document.querySelector('#one').hidden).toBe(true);
      expect(dom.window.document.querySelector('#two').hidden).toBe(false);
    } finally {
      globalThis.document = previousDocument;
      globalThis.window = previousWindow;
    }
  });

  it('renders the hash-selected slide, controls, counter, and progress', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document, location } = dom.window;

    expect(document.documentElement.classList.contains('js')).toBe(true);
    expect(document.querySelector('[data-deck-action="NEXT"]').closest('nav').hidden).toBe(false);
    expect(document.querySelector('#two').classList.contains('is-active')).toBe(true);
    expect(document.querySelector('#one').getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelector('#two').getAttribute('aria-hidden')).toBe('false');
    expect(document.querySelector('[data-slide-counter]').textContent).toBe('2 / 3');
    expect(document.querySelector('[data-deck-progress]').value).toBe(2);
    expect(document.querySelector('[data-deck-progress]').textContent).toBe('2 of 3');
    expect(document.querySelector('[data-deck-action="TOGGLE_OVERVIEW"]').getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('[data-deck-action="TOGGLE_NOTES"]').getAttribute('aria-pressed')).toBe('false');
    expect(location.hash).toBe('#slide=2');
  });

  it('enters mobile reading mode and restores the active desktop slide', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const slides = [...dom.window.document.querySelectorAll('[data-slide]')];

    expect(slides.map(({ hidden }) => hidden)).toEqual([true, false, true]);
    dom.viewport.setMatches(true);

    slides.forEach((slide) => {
      expect(slide.hidden).toBe(false);
      expect(slide.hasAttribute('aria-hidden')).toBe(false);
    });

    dom.viewport.setMatches(false);

    expect(slides.map(({ hidden }) => hidden)).toEqual([true, false, true]);
    expect(slides.map((slide) => slide.getAttribute('aria-hidden'))).toEqual(['true', 'false', 'true']);
  });

  it('scrolls mobile Previous and Next destinations into view', () => {
    const dom = makeDocument({ mobile: true });
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document } = dom.window;

    document.querySelector('[data-deck-action="NEXT"]').click();
    document.querySelector('[data-deck-action="PREVIOUS"]').click();

    expect(dom.scrollCalls.map(({ id }) => id)).toEqual(['three', 'two']);
    expect(dom.scrollCalls.every(({ options }) => options.block === 'start')).toBe(true);
  });

  it('shows only the selected presenter note when Notes is toggled on mobile', () => {
    const dom = makeDocument({ mobile: true });
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document } = dom.window;

    document.querySelector('[data-deck-action="TOGGLE_NOTES"]').click();
    expect([...document.querySelectorAll('.speaker-notes')].map(({ hidden }) => hidden))
      .toEqual([true, false, true]);

    document.querySelector('[data-deck-action="NEXT"]').click();
    expect([...document.querySelectorAll('.speaker-notes')].map(({ hidden }) => hidden))
      .toEqual([true, true, false]);

    document.querySelector('[data-deck-action="TOGGLE_NOTES"]').click();
    expect([...document.querySelectorAll('.speaker-notes')].every(({ hidden }) => hidden)).toBe(true);
  });

  it('navigates with supported keys and keeps the URL synchronized', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document, location } = dom.window;

    keydown(dom.window, 'ArrowRight');
    expect(location.hash).toBe('#slide=3');
    keydown(dom.window, 'Home');
    expect(location.hash).toBe('#slide=1');
    keydown(dom.window, 'PageDown');
    expect(location.hash).toBe('#slide=2');
    keydown(dom.window, ' ');
    expect(location.hash).toBe('#slide=3');
    keydown(dom.window, 'End');
    keydown(dom.window, 'PageUp');
    expect(location.hash).toBe('#slide=2');
    expect(document.querySelector('#two').classList.contains('is-active')).toBe(true);
  });

  it('uses button controls, overlay actions, help, and Escape without moving the slide', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document } = dom.window;
    const click = (selector) => document.querySelector(selector).click();

    click('[data-deck-action="NEXT"]');
    click('[data-deck-action="TOGGLE_OVERVIEW"]');
    click('[data-deck-action="TOGGLE_NOTES"]');
    click('[data-deck-help]');

    expect(document.defaultView.location.hash).toBe('#slide=3');
    expect(document.querySelector('#slide-overview').hidden).toBe(false);
    expect(document.querySelector('#three .speaker-notes').hidden).toBe(false);
    expect(document.querySelector('[data-deck-action="TOGGLE_OVERVIEW"]').getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('[data-deck-action="TOGGLE_NOTES"]').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('#keyboard-help').open).toBe(true);

    keydown(dom.window, 'Escape');

    expect(document.defaultView.location.hash).toBe('#slide=3');
    expect(document.querySelector('#slide-overview').hidden).toBe(true);
    expect(document.querySelector('#three .speaker-notes').hidden).toBe(true);
  });

  it('closes keyboard help with its visible close button', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document } = dom.window;

    document.querySelector('[data-deck-help]').click();
    document.querySelector('[data-deck-help-close]').click();

    expect(document.querySelector('#keyboard-help').open).toBe(false);
  });

  it('closes keyboard help with Escape from its close control', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document } = dom.window;

    document.querySelector('[data-deck-help]').click();
    keydown(dom.window, 'Escape', document.querySelector('[data-deck-help-close]'));

    expect(document.querySelector('#keyboard-help').open).toBe(false);
  });

  it('responds to a browser hash change', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document, location } = dom.window;

    location.hash = '#slide=1';
    dom.window.dispatchEvent(new dom.window.HashChangeEvent('hashchange'));

    expect(document.querySelector('#one').classList.contains('is-active')).toBe(true);
    expect(document.querySelector('[data-slide-counter]').textContent).toBe('1 / 3');
  });

  it('closes open overlays with Escape even from their interactive controls', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document } = dom.window;
    document.querySelector('[data-deck-action="TOGGLE_OVERVIEW"]').click();
    document.querySelector('[data-deck-action="TOGGLE_NOTES"]').click();
    keydown(dom.window, 'Escape', document.querySelector('#slide-overview button'));

    expect(document.querySelector('#slide-overview').hidden).toBe(true);
    expect(document.querySelector('#two .speaker-notes').hidden).toBe(true);
  });

  it('leaves keyboard handling with interactive targets when no overlay is open', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    sessions.push(session);
    const { document, location } = dom.window;
    const targets = [
      '<a href="#detail">Link</a>',
      '<div tabindex="0">Tab stop</div>',
      '<div contenteditable="true">Editable</div>',
      '<audio controls></audio>',
      '<video controls></video>',
      '<div role="menuitem">Menu item</div>',
      '<div role="checkbox">Checkbox</div>',
    ];

    targets.forEach((markup) => {
      const wrapper = document.createElement('div');
      wrapper.innerHTML = markup;
      const target = wrapper.firstElementChild;
      document.querySelector('#two').append(target);
      keydown(dom.window, 'ArrowRight', target);
      keydown(dom.window, 'o', target);
      keydown(dom.window, 'Escape', target);
    });

    expect(location.hash).toBe('#slide=2');
    expect(document.querySelector('#slide-overview').hidden).toBe(true);
  });

  it('removes registered listeners during cleanup', () => {
    const dom = makeDocument();
    const session = initDeck(dom.window.document, dom.window);
    expect(dom.viewport.listenerCount()).toBe(1);
    session.destroy();
    expect(dom.viewport.listenerCount()).toBe(0);

    keydown(dom.window, 'ArrowRight');
    dom.window.location.hash = '#slide=1';
    dom.window.dispatchEvent(new dom.window.HashChangeEvent('hashchange'));

    expect(dom.window.location.hash).toBe('#slide=1');
    expect(dom.window.document.querySelector('#two').classList.contains('is-active')).toBe(true);
  });
});
