// replayOracle: the violated property's reading at the onset, and its check against what a replay session saw.
import { describe, expect, it } from 'vitest';
import { evaluateOracle, oracleFor } from '../../lib/formal/replayOracle.mjs';

const st = snapshots => ({ index: 0, metadata: { timestamp: 1, action: 'Wait', state: { url: 'u' }, snapshots, violations: [] } });
const snap = (name, value) => ({ name, value });
const tracker = (gone, undoArmed = []) => snap('tracker', { gone, undoArmed, stats: {}, watch: [] });
const obs = over => ({
  xClicked: [], removeAllClicked: 0, roSamples: [], roAtEnd: null, undoEnabled: null, dialogs: [], consoleErrors: [],
  gridNotInReport: [], staleGrid: [], panelsGone: false, spinnerSeconds: 0, ...over,
});

describe('oracleFor', () => {
  it('reads INV_GONE_STAYS_GONE from the tracker: object, form and how it was removed', () => {
    const o = oracleFor([st([tracker(['Year stayed (x)', 'Cost back (removeAll)'])])], 'INV_GONE_STAYS_GONE', 0);
    expect(o).toMatchObject({ kind: 'goneStaysGone', objects: [{ name: 'Year', how: 'stayed', via: 'x' }, { name: 'Cost', how: 'back', via: 'removeAll' }] });
    expect(o.text).toMatch(/Year still in REPORT OBJECTS after x/);
    expect(o.holdMs).toBeGreaterThanOrEqual(10000);
  });

  it('reads INV_RFR_RESETS_UNDO as "Undo enabled after removing" the named objects', () => {
    const o = oracleFor([st([tracker([], ['Undo enabled after removing Year, Year, Region'])])], 'INV_RFR_RESETS_UNDO', 0);
    expect(o).toMatchObject({ kind: 'undoArmed', objects: ['Year', 'Region'] });
  });

  it('keeps the error dialog text past its title line, up to "Show Details"', () => {
    const o = oracleFor([st([snap('errorDialog', 'Notification\nAn unknown error has occurred.\nShow Details\nOK')])], 'INV_ERR_noServerErrorDialog', 0);
    expect(o.text).toBe('Notification An unknown error has occurred.');
  });

  it('reads the error dialog and console texts', () => {
    expect(oracleFor([st([snap('errorDialog', 'An unknown error has occurred')])], 'INV_ERR_noServerErrorDialog', 0))
      .toMatchObject({ kind: 'errorDialog', text: 'An unknown error has occurred' });
    expect(oracleFor([st([snap('consoleErrors', ['Invariant Violation: Expected drag drop context'])])], 'noConsoleErrors', 0))
      .toMatchObject({ kind: 'consoleError', text: 'Invariant Violation: Expected drag drop context' });
    expect(oracleFor([st([snap('uncaughtExceptions', ['Uncaught (in promise) Canceled: Canceled\n  at x'])])], 'noUnhandledPromiseRejections', 0))
      .toMatchObject({ kind: 'consoleError', text: 'Uncaught (in promise) Canceled: Canceled' });
  });

  it('reads the product oracles', () => {
    expect(oracleFor([st([snap('gridNotInReport', ['Cost'])])], 'INV_GRID_IN_REPORT', 0)).toMatchObject({ kind: 'gridNotInReport', objects: ['Cost'] });
    expect(oracleFor([st([snap('staleGrid', ['no header for chip Cost'])])], 'INV_STALE_GRID', 0)).toMatchObject({ kind: 'staleGrid', readings: ['no header for chip Cost'] });
    expect(oracleFor([st([snap('panelsGone', true)])], 'INV_PANELS_STAY', 0)).toMatchObject({ kind: 'panelsGone' });
    expect(oracleFor([st([snap('loading', true)])], 'INV_LOAD_spinnerClears', 0)).toMatchObject({ kind: 'spinner' });
  });

  it('refuses the run guards: losing the session or a stuck page is a run problem, not a finding', () => {
    expect(() => oracleFor([st([])], 'INV_SESSION_kept', 0)).toThrow(/run guard/);
    expect(() => oracleFor([st([])], 'INV_BUSY_clears', 0)).toThrow(/run guard/);
  });
});

describe('evaluateOracle, goneStaysGone', () => {
  const oracle = { kind: 'goneStaysGone', objects: [{ name: 'Year', how: 'stayed', via: 'x' }] };

  it('reproduces when the replay clicked the object\'s "x" and it is still in REPORT OBJECTS at the end', () => {
    const r = evaluateOracle(oracle, obs({ xClicked: ['Year'], roAtEnd: ['Year', 'Region'] }));
    expect(r.reproduced).toBe(true);
    expect(r.note).toMatch(/Year stayed/);
  });

  it('reproduces "back": it left REPORT OBJECTS after the x and returned', () => {
    const roSamples = [{ xSoFar: [], ro: ['Region'] }, { xSoFar: ['Year'], ro: ['Region'] }, { xSoFar: ['Year'], ro: ['Year', 'Region'] }];
    expect(evaluateOracle(oracle, obs({ xClicked: ['Year'], roSamples, roAtEnd: ['Year', 'Region'] })).reproduced).toBe(true);
  });

  it('a gap in REPORT OBJECTS before the "x" on the object is not "back"', () => {
    const roSamples = [{ xSoFar: [], ro: ['Region'] }, { xSoFar: ['Year'], ro: ['Year', 'Region'] }];
    expect(evaluateOracle(oracle, obs({ xClicked: ['Year'], roSamples, roAtEnd: ['Region'] })).reproduced).toBe(false);
  });

  it('negative control: the object in REPORT OBJECTS without an "x" on it is not a reproduction', () => {
    const r = evaluateOracle(oracle, obs({ xClicked: ['Region'], roAtEnd: ['Year', 'Region'] }));
    expect(r.reproduced).toBe(false);
    expect(r.note).toMatch(/no "x" on Year/);
  });

  it('does not reproduce when the object left REPORT OBJECTS for good, or the list was unreadable', () => {
    expect(evaluateOracle(oracle, obs({ xClicked: ['Year'], roAtEnd: ['Region'] })).reproduced).toBe(false);
    expect(evaluateOracle(oracle, obs({ xClicked: ['Year'], roAtEnd: null })).reproduced).toBe(false);
  });

  it('counts a Remove All click for a removeAll reading', () => {
    const ra = { kind: 'goneStaysGone', objects: [{ name: 'Cost', how: 'stayed', via: 'removeAll' }] };
    expect(evaluateOracle(ra, obs({ removeAllClicked: 1, roAtEnd: ['Cost'] })).reproduced).toBe(true);
  });
});

describe('evaluateOracle, the other kinds', () => {
  it('undoArmed: a replayed removal of a named object and an enabled Undo', () => {
    const o = { kind: 'undoArmed', objects: ['Year'] };
    expect(evaluateOracle(o, obs({ xClicked: ['Year'], undoEnabled: true })).reproduced).toBe(true);
    expect(evaluateOracle(o, obs({ xClicked: ['Year'], undoEnabled: false })).reproduced).toBe(false);
    expect(evaluateOracle(o, obs({ xClicked: [], undoEnabled: true })).reproduced).toBe(false);
  });

  it('errorDialog and consoleError: the same text, digits and spacing aside; a different error is noted, not counted', () => {
    const e = { kind: 'errorDialog', text: 'An unknown error has occurred (code 123)' };
    expect(evaluateOracle(e, obs({ dialogs: ['An  unknown error has occurred (code 456) OK'] })).reproduced).toBe(true);
    const other = evaluateOracle(e, obs({ dialogs: ['Cannot remove attribute Category'] }));
    expect(other.reproduced).toBe(false);
    expect(other.note).toMatch(/other/);
    const c = { kind: 'consoleError', text: 'Invariant Violation: Expected drag drop context' };
    expect(evaluateOracle(c, obs({ consoleErrors: ['Invariant Violation: Expected drag drop context at https://h/a.js:1:2'] })).reproduced).toBe(true);
  });

  it('gridNotInReport, staleGrid, panelsGone, spinner: the held reading', () => {
    expect(evaluateOracle({ kind: 'gridNotInReport', objects: ['Cost'] }, obs({ gridNotInReport: ['Cost'] })).reproduced).toBe(true);
    expect(evaluateOracle({ kind: 'staleGrid', readings: ['no header for chip Cost'] }, obs({ staleGrid: ['no header for chip Cost'] })).reproduced).toBe(true);
    expect(evaluateOracle({ kind: 'panelsGone' }, obs({ panelsGone: true })).reproduced).toBe(true);
    expect(evaluateOracle({ kind: 'spinner' }, obs({ spinnerSeconds: 30 })).reproduced).toBe(false);
  });
});
