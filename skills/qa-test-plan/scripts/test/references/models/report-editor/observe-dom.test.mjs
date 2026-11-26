// observe-dom.js on jsdom pages built from the selectors the R6 Bombadil spec uses. jsdom has no layout, so the
// tests pass a visibility check (the third argument); the default one needs a real browser.
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { observeReportEditor } from '../../../../../references/models/report-editor/observe-dom.js';

const EDIT = 'https://h/MicroStrategyLibrary/app/config/A/P/D/K53--K46/edit';
const shown = el => !el.closest('[hidden]');
const page = (body, url = EDIT) => {
  const { window } = new JSDOM(`<!doctype html><body>${body}</body>`, { url });
  return [window.document, window.location];
};
const chip = name => `<div class="object-card-item-unit">${name}<span class="clear-icon"></span></div>`;
const zones = ({ rows = [], columns = [], metrics = [] }) => [
  `<div class="template-editor-content-rows">${rows.map(chip).join('')}</div>`,
  `<div class="template-editor-content-columns">${columns.map(chip).join('')}</div>`,
  `<div class="template-editor-content-metrics">${metrics.map(chip).join('')}</div>`,
].join('');
const reportObjects = (names, { query = '', type = 'All' } = {}) => `<div class="reportObjectsContainer">
  <input value="${query}"><span class="search-type">${type}</span>
  <div role="listbox" aria-label="Press Enter to browse Report Objects">${names.map(n => `<div role="option">${n}</div>`).join('')}</div>
</div>`;

describe('observeReportEditor', () => {
  it('reads the editor screen, the grid chips by zone and the Report Objects list', () => {
    const [document, location] = page(zones({ rows: ['Quarter'], columns: ['Metric Names'], metrics: ['Unit Cost'] })
      + reportObjects(['Quarter', 'Region', 'Unit Cost']));
    expect(observeReportEditor(document, location, shown)).toEqual({
      screen: 'author', grid: ['Metric Names', 'Quarter', 'Unit Cost'], ro: ['Quarter', 'Region', 'Unit Cost'],
    });
  });

  it('reads an empty grid when the dropzones are shown with no chip (unlike the R6 featureTargets list)', () => {
    const [document, location] = page(zones({}));
    expect(observeReportEditor(document, location, shown).grid).toEqual([]);
  });

  it('leaves the grid out when no dropzone is shown', () => {
    const [document, location] = page(`<div hidden>${zones({ rows: ['Quarter'] })}</div>`);
    expect(observeReportEditor(document, location, shown)).toEqual({ screen: 'author' });
  });

  it('leaves Report Objects out while its search box or type control filters the list', () => {
    const [d1, l1] = page(reportObjects(['Quarter'], { query: 'Qu' }));
    const [d2, l2] = page(reportObjects(['Quarter'], { type: 'Metrics' }));
    expect(observeReportEditor(d1, l1, shown).ro).toBeUndefined();
    expect(observeReportEditor(d2, l2, shown).ro).toBeUndefined();
  });

  it('ignores a listbox inside a tab panel (the All Objects browser), as the R6 spec does', () => {
    const [document, location] = page(`<div role="tabpanel">${reportObjects(['Category'])}</div>`);
    expect(observeReportEditor(document, location, shown).ro).toBeUndefined();
  });

  it('gives nothing on the login page', () => {
    const [document, location] = page(zones({ rows: ['Quarter'] }), 'https://h/MicroStrategyLibrary/auth/login.jsp');
    expect(observeReportEditor(document, location, shown)).toEqual({});
  });

  it('runs from its source text alone, inside the page (as Playwright page.evaluate and Bombadil need)', () => {
    const { window } = new JSDOM(`<!doctype html><body>${zones({ rows: ['Quarter'] })}</body>`, { url: EDIT, runScripts: 'outside-only' });
    const obs = window.eval(`(${observeReportEditor})(document, location, el => true)`);
    expect(JSON.parse(JSON.stringify(obs))).toEqual({ screen: 'author', grid: ['Quarter'] });
  });

  // UNVERIFIED selectors: these tests pin the code's reading of the guessed markup, not the product.
  it('UNVERIFIED: reads paused from a shown Resume Data Retrieval button and live from Pause Data Retrieval', () => {
    const [d1, l1] = page('<span role="button" aria-label="Resume Data Retrieval"></span>');
    const [d2, l2] = page('<span role="button" aria-label="Pause Data Retrieval"></span>');
    const [d3, l3] = page('');
    expect(observeReportEditor(d1, l1, shown).retrieval).toBe('paused');
    expect(observeReportEditor(d2, l2, shown).retrieval).toBe('live');
    expect(observeReportEditor(d3, l3, shown).retrieval).toBeUndefined();
  });

  it('UNVERIFIED: reads Undo enabled from the toolbar button without a disabled marker', () => {
    const undo = attrs => page(`<span data-feature-id="report-authoring-toolbar-undo" ${attrs}></span>`);
    expect(observeReportEditor(...undo('class="icon"'), shown).undo).toBe(true);
    expect(observeReportEditor(...undo('class="icon disabled"'), shown).undo).toBe(false);
    expect(observeReportEditor(...undo('aria-disabled="true"'), shown).undo).toBe(false);
  });

  it('UNVERIFIED: reads the save question from a shown dialog that asks it', () => {
    const [document, location] = page('<div role="dialog">Do you want to save your report?</div>');
    expect(observeReportEditor(document, location, shown).screen).toBe('ask');
  });

  it('UNVERIFIED: reads consumption from the Edit entry on a report URL that is not /edit', () => {
    const url = 'https://h/MicroStrategyLibrary/app/config/A/P/D/K53--K46';
    const [document, location] = page('<button data-feature-id="navbar-authoring-enter">Edit</button>', url);
    expect(observeReportEditor(document, location, shown).screen).toBe('consume');
  });
});
