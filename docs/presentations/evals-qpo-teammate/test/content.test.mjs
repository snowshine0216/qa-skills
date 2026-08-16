import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import {
  EVIDENCE_LABELS,
  LEADERBOARD_ROWS,
  QPO_RESULT_ROOTS,
  REQUIRED_LINKS,
  SLIDES,
} from '../src/content.js';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8').catch(() => '');
const styleModuleNames = [
  'tokens.css',
  'base.css',
  'layout.css',
  'components.css',
  'diagrams.css',
  'overlays.css',
  'responsive.css',
  'print.css',
];
const styleModules = await Promise.all(styleModuleNames.map(async (name) => ({
  name,
  source: await readFile(new URL(`../styles/${name}`, import.meta.url), 'utf8').catch(() => ''),
})));
const moduleCss = styleModules.map(({ source }) => source).join('\n');
const visualCss = styleModules.every(({ source }) => source !== '') ? moduleCss : css;
const responsiveCss = styleModules.find(({ name }) => name === 'responsive.css')?.source ?? '';
const { document } = new JSDOM(html).window;
const slides = [...document.querySelectorAll('article[data-slide]')];
const appendices = [...document.querySelectorAll('section[data-appendix]')];

const expectedSlides = [
  ['from-runs-to-reliable-decisions', 'From Runs to Reliable Decisions'],
  ['todays-route', 'Today’s Route'],
  ['why-we-built-this', 'Why We Built This'],
  ['observation-loop', 'The Observation Loop'],
  ['run-trace', 'Run Trace: What Happened?'],
  ['check-a-run', 'How to Check a Run'],
  ['knowledge-ops', 'Knowledge Ops: What Do We Know?'],
  ['check-knowledge', 'How to Check Knowledge'],
  ['analyze-a-result', 'How to Analyze a Result'],
  ['evals-product-discipline', 'Evals as a Product Discipline'],
  ['measure-the-judge', 'LLM-as-a-Judge: Measure the Judge'],
  ['qpo-current-workflow', 'QPO: Why the Current Workflow Exists'],
  ['consolidated-leaderboard', 'Consolidated Leaderboard'],
  ['simplification-lessons', 'What Each Simplification Taught Us'],
  ['v5-reference-candidate', 'Why Dynamic Template v5 Is the Reference Candidate'],
  ['per-document-model-comparison', 'Per-Document DeepSeek Pro + Grok 4.6'],
  ['deepseek-harness-analogy', 'DeepSeek Harness: The Organizing Analogy'],
  ['practical-team-workflow', 'A Practical Team Workflow'],
  ['takeaways', 'Takeaways and Discussion'],
];

const requiredLinks = [
  'http://127.0.0.1:4317/',
  'http://127.0.0.1:4319/',
  'https://hamel.dev/blog/posts/evals-faq/',
  'https://hamel.dev/blog/posts/llm-judge/',
  'https://mp.weixin.qq.com/s/xkC1aenHFNSH2BxyzLDfcA',
];

const resultRoots = [
  'output/qa-plan-orchestrator-static-streamlined-v6',
  'output/qa-plan-orchestrator-ablation-v4',
  'output/qa-plan-orchestrator-dynamic-template-v5',
];

const expectedLeaderboard = [
  ['Production control', '100% reference', '97/100', '20', '1h 59m 25s', '60,049', 'Official control'],
  ['Dynamic template v5', '72.12% median', '85/100', '4', '31m 02.675s', '31,597 median', 'Reference candidate'],
  ['Static S4 v6', '56.60%', '52.94/100', '4 generation + 2 evaluation', '56m 12.656s', '75,009 median', 'Simplified candidate'],
  ['Dynamic ablation v4', '48.98%', '62/100', '2', '7m 20s', 'Unmeasured', 'Ablation'],
  ['Template-only', '46.10%', '55/100', '1', '5m 37s', 'Unmeasured', 'Title gate failed'],
];

const compactText = (element) => element.textContent.replace(/\s+/g, ' ').trim();
const accessibleName = (element) => {
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    return labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim();
  }
  return element.getAttribute('aria-label')?.trim()
    || element.getAttribute('title')?.trim()
    || compactText(element);
};

describe('semantic presentation contract', () => {
  it('keeps the approved 19-slide order readable in the document', () => {
    expect(slides).toHaveLength(19);
    expect(slides.map((slide) => slide.dataset.slide)).toEqual(
      Array.from({ length: 19 }, (_, index) => String(index + 1)),
    );
    expect(slides.map((slide) => [slide.id, compactText(slide.querySelector('h1, h2'))]))
      .toEqual(expectedSlides);
  });

  it('provides four separately addressable appendix views', () => {
    expect(appendices).toHaveLength(4);
    expect(appendices.map(({ id }) => id)).toEqual([
      'appendix-statistics',
      'appendix-run-trace',
      'appendix-knowledge-ops',
      'appendix-evidence-map',
    ]);
  });

  it('gives every slide an accessible heading, kicker, and presenter notes', () => {
    const ids = slides.map(({ id }) => id);

    expect(new Set(ids).size).toBe(19);
    slides.forEach((slide) => {
      expect(slide.id).not.toBe('');
      expect(compactText(slide.querySelector('h1, h2'))).not.toBe('');
      expect(compactText(slide.querySelector('.kicker'))).not.toBe('');
      expect(slide.querySelector('[role="note"][aria-label="Presenter notes"]')).not.toBeNull();
    });
  });

  it('repeats every required live source in the narrative and appendix', () => {
    expect(REQUIRED_LINKS.map(({ url }) => url)).toEqual(requiredLinks);

    requiredLinks.forEach((url) => {
      const narrativeLinks = slides.flatMap((slide) => [
        ...slide.querySelectorAll(`a[href="${url}"]`),
      ]);
      const appendixLinks = appendices.flatMap((appendix) => [
        ...appendix.querySelectorAll(`a[href="${url}"]`),
      ]);

      expect(narrativeLinks.length, `${url} missing from narrative`).toBeGreaterThanOrEqual(1);
      expect(appendixLinks.length, `${url} missing from appendix`).toBeGreaterThanOrEqual(1);
      [...narrativeLinks, ...appendixLinks].forEach((link) => {
        expect(compactText(link)).not.toBe('');
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toContain('noopener');
      });
    });
  });

  it('preserves the three result roots as visible, non-navigating coordinates', () => {
    expect(QPO_RESULT_ROOTS).toEqual(resultRoots);

    resultRoots.forEach((root) => {
      expect(document.body.textContent).toContain(root);
      const coordinates = [...document.querySelectorAll('[data-result-root]')]
        .filter((element) => compactText(element) === root);
      expect(coordinates.length, `${root} is not exposed`).toBeGreaterThanOrEqual(1);
      expect(coordinates.every((element) => element.tagName !== 'A')).toBe(true);
    });
  });

  it('exposes an allowed source or status label on every evidence card', () => {
    const allowed = new Set([
      'Measured evidence',
      'Derived statistic',
      'Provisional judgment',
      'Proposed experiment',
      'External source',
      'Operational guidance',
    ]);
    const evidenceCards = [...document.querySelectorAll('[data-evidence]')];

    expect(EVIDENCE_LABELS).toEqual([...allowed]);
    expect(evidenceCards.length).toBeGreaterThanOrEqual(19);
    evidenceCards.forEach((card) => {
      expect(allowed.has(card.dataset.status)).toBe(true);
      expect(compactText(card.querySelector('.evidence-label'))).toBe(card.dataset.status);
    });
  });

  it('keeps narrative prose, evidence, and source links in static HTML', () => {
    expect(document.querySelector('main')).not.toBeNull();
    expect(document.querySelectorAll('h1, h2, h3').length).toBeGreaterThan(30);
    expect(document.querySelectorAll('p').length).toBeGreaterThan(35);
    expect(document.querySelectorAll('[data-evidence]').length).toBeGreaterThanOrEqual(19);
    expect(document.querySelectorAll('a[href]').length).toBeGreaterThan(20);
    expect(document.querySelector('nav[aria-label="Persistent sources"]')).not.toBeNull();
  });

  it('does not fetch executable, visual, or font resources from external URLs', () => {
    const resourceAttributes = [...document.querySelectorAll(
      'script[src], link[href], iframe[src], img[src], source[src], video[src], audio[src]',
    )].map((element) => element.getAttribute('src') ?? element.getAttribute('href'));

    expect(resourceAttributes.every((value) => !/^(?:https?:)?\/\//.test(value))).toBe(true);
    expect(document.querySelectorAll('iframe, img').length).toBe(0);
  });

  it('keeps browser-loaded assets inside the standalone presentation server root', async () => {
    const fontUrls = [...visualCss.matchAll(/src: url\("(.+?)"\)/g)].map((match) => match[1]);

    expect(fontUrls).toHaveLength(4);
    expect(fontUrls.every((url) => url.startsWith('../assets/fonts/'))).toBe(true);
    const fontBytes = await Promise.all(fontUrls.map((url) => (
      readFile(new URL(`../styles/${url}`, import.meta.url))
    )));
    expect(fontBytes.every(({ byteLength }) => byteLength > 0)).toBe(true);
    expect(document.querySelector('link[rel="icon"]')?.getAttribute('href')).toMatch(/^data:/);
  });
});

describe('visual-system accessibility contract', () => {
  it('loads one repository-local stylesheet for the presentation', () => {
    const stylesheets = [...document.querySelectorAll('link[rel="stylesheet"]')];

    expect(stylesheets).toHaveLength(1);
    expect(stylesheets[0].getAttribute('href')).toBe('styles.css');
    expect(visualCss).toContain('--paper: #f6f4ed');
  });

  it('keeps the stylesheet entry point and focused modules within their contracts', () => {
    const imports = [...css.matchAll(/@import url\("(.+?)"\);/g)].map((match) => match[1]);

    expect(imports).toEqual(styleModuleNames.map((name) => `./styles/${name}`));
    expect(css.replaceAll(/@import url\(".+?"\);/g, '').trim()).toBe('');
    styleModules.forEach(({ name, source }) => {
      expect(source, `${name} is missing`).not.toBe('');
      expect(source.split(/\r?\n/).length, `${name} exceeds 200 lines`).toBeLessThanOrEqual(200);
    });
  });

  it('leaves every slide and appendix readable before JavaScript enhancement', () => {
    const noJsDom = new JSDOM(html);
    const style = noJsDom.window.document.createElement('style');
    style.textContent = visualCss;
    noJsDom.window.document.head.append(style);

    noJsDom.window.document.querySelectorAll('[data-slide], [data-appendix]').forEach((view) => {
      expect(noJsDom.window.getComputedStyle(view).display, view.id).not.toBe('none');
    });
  });

  it('hides presenter-only notes in the no-JavaScript document', () => {
    expect(slides.map((slide) => slide.querySelector('.speaker-notes').hidden))
      .toEqual(Array(19).fill(true));
    expect(slides.every((slide) => compactText(slide.querySelector('.evidence-card')) !== ''))
      .toBe(true);
  });

  it('reserves signal orange for accents instead of small text or focus rings', () => {
    const blocksContaining = (selector) => visualCss
      .split('}')
      .filter((block) => block.includes(selector))
      .join('}');

    expect(blocksContaining(':focus-visible')).not.toContain('var(--signal-orange)');
    expect(blocksContaining('.speaker-notes::before')).not.toContain('color: var(--signal-orange)');
    expect(blocksContaining('#qpo-leaderboard tbody tr:last-child')).not.toContain(
      'color: var(--signal-orange)',
    );
  });

  it('keeps the deck landmarks singular and explicitly named', () => {
    expect(document.querySelectorAll('main')).toHaveLength(1);
    expect(document.querySelectorAll('main.slide-deck')).toHaveLength(1);
    expect(document.querySelectorAll('nav.source-rail[aria-label="Persistent sources"]')).toHaveLength(1);
    expect(document.querySelectorAll('nav.deck-controls[aria-label="Presentation controls"]')).toHaveLength(1);
  });

  it('gives every presentation control an accessible name', () => {
    const controls = [...document.querySelectorAll(
      '.deck-controls button, .deck-controls progress, #keyboard-help button',
    )];

    expect(controls.length).toBeGreaterThan(0);
    controls.forEach((control) => expect(accessibleName(control)).not.toBe(''));
  });

  it('keeps compact mobile controls visible with tap-sized targets', () => {
    const mobileCss = responsiveCss.match(/@media \(max-width: 760px\) \{([\s\S]*)/)?.[1] ?? '';

    expect(mobileCss).not.toMatch(/\.source-rail,\s*\.deck-controls,/);
    expect(mobileCss).toMatch(/\.deck-controls\s*\{[^}]*display:\s*grid\s*!important/s);
    expect(mobileCss).toMatch(/\.deck-controls button\s*\{[^}]*min-height:\s*2\.75rem/s);
    expect(mobileCss).toMatch(/\.deck-controls progress\s*\{[^}]*display:\s*none/s);
    expect(mobileCss).toMatch(/body\s*\{[^}]*padding-bottom:\s*4rem/s);
    expect(mobileCss).toMatch(/\.speaker-notes:not\(\[hidden\]\)\s*\{[^}]*display:\s*block\s*!important/s);
  });

  it('distinguishes decorative and meaningful SVGs accessibly', () => {
    const decorative = [...document.querySelectorAll('svg[data-decorative]')];
    const meaningful = [...document.querySelectorAll('svg:not([data-decorative])')];

    decorative.forEach((svg) => expect(svg.getAttribute('aria-hidden')).toBe('true'));
    meaningful.forEach((svg) => {
      const title = svg.querySelector('title')?.textContent.trim();
      expect(svg.getAttribute('aria-label')?.trim() || title).toBeTruthy();
    });
  });

  it('expresses every evidence status as text instead of color alone', () => {
    document.querySelectorAll('[data-status]').forEach((element) => {
      expect(compactText(element.querySelector('.evidence-label'))).toBe(element.dataset.status);
    });
    document.querySelectorAll('.status-vocabulary li').forEach((status) => {
      expect(compactText(status)).not.toBe('');
    });
  });
});

describe('immutable content registry', () => {
  it('matches the IDs and titles consumed by navigation', () => {
    expect(SLIDES.map(({ id, title }) => [id, title])).toEqual(expectedSlides);
    expect(SLIDES.map(({ id }) => id)).toEqual(slides.map(({ id }) => id));
  });

  it('freezes every exported collection and registry record', () => {
    [SLIDES, LEADERBOARD_ROWS, REQUIRED_LINKS, QPO_RESULT_ROOTS, EVIDENCE_LABELS]
      .forEach((value) => expect(Object.isFrozen(value)).toBe(true));
    [...SLIDES, ...LEADERBOARD_ROWS, ...REQUIRED_LINKS]
      .forEach((value) => expect(Object.isFrozen(value)).toBe(true));
  });

  it('keeps exact leaderboard facts and their provisional status visible', () => {
    const registryRows = LEADERBOARD_ROWS.map((row) => [
      row.candidate,
      row.coverage,
      row.quality,
      row.calls,
      row.runtime,
      row.tokens,
      row.status,
    ]);
    const tableRows = [...document.querySelectorAll('#qpo-leaderboard tbody tr')]
      .map((row) => [...row.querySelectorAll('th, td')].map(compactText));

    expect(registryRows).toEqual(expectedLeaderboard);
    expect(tableRows).toEqual(expectedLeaderboard);
    expect(compactText(document.querySelector('#leaderboard-caveat'))).toMatch(
      /provisional.*candidate reference.*unscored.*not silently averaged/i,
    );
  });
});
