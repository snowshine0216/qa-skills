import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { matchKnown, validateSignatures } from '../lib/known.mjs';

const KNOWN_DIR = fileURLToPath(new URL('../../profiles/report-editor/known/', import.meta.url));
const loadKnown = name => JSON.parse(readFileSync(`${KNOWN_DIR}${name}`, 'utf8'));

const sig = over => ({ id: 's1', property: 'INV_ERR', match: '^Boom$', kind: 'defect', ref: 'BCIN-1', note: 'doc', ...over });
const cls = (property, item) => ({ id: `${property}:x`, property, item, first: 0, firstAtMs: 0, occurrences: 1, last: 0 });

describe('matchKnown', () => {
  it('marks a class whose property and item match a signature', () => {
    const [out] = matchKnown([cls('INV_ERR', 'Boom')], [sig()]);
    expect(out.known).toEqual({ id: 's1', kind: 'defect', ref: 'BCIN-1' });
    expect(out.item).toBe('Boom');
  });

  it('gives null when the property differs or the regex does not match', () => {
    const out = matchKnown([cls('INV_ASK', 'Boom'), cls('INV_ERR', 'Boom later')], [sig()]);
    expect(out.map(c => c.known)).toEqual([null, null]);
  });

  it('takes the first matching signature in list order', () => {
    const [out] = matchKnown([cls('INV_ERR', 'Boom')], [sig({ id: 'a', kind: 'noise', ref: null }), sig({ id: 'b' })]);
    expect(out.known).toEqual({ id: 'a', kind: 'noise', ref: null });
  });

  it('does not mutate the classes', () => {
    const classes = Object.freeze([Object.freeze(cls('INV_ERR', 'Boom'))]);
    expect(matchKnown(classes, [sig()])[0]).not.toBe(classes[0]);
  });
});

describe('validateSignatures', () => {
  it('accepts a good list', () => {
    expect(validateSignatures([sig(), sig({ id: 's2', kind: 'tool', ref: null })])).toEqual([]);
  });

  it('rejects a list that is not an array', () => {
    expect(validateSignatures({})).toEqual(['signatures must be an array']);
  });

  it('reports missing fields, unknown kind, bad regex and duplicate ids', () => {
    const { note, ...noNote } = sig({ id: 'n' });
    const problems = validateSignatures([noNote, sig({ id: 'k', kind: 'bug' }), sig({ id: 'r', match: '(' }), sig({ id: 'r' })]);
    expect(problems).toEqual([
      'n: missing note',
      'k: unknown kind bug',
      expect.stringMatching(/^r: bad regex/),
      'r: duplicate id',
    ]);
    expect(note).toBe('doc');
  });

  it('names an entry with no id by its position', () => {
    expect(validateSignatures([sig({ id: '' })])).toContain('#0: missing id');
  });
});

describe('seeded signatures', () => {
  const any = loadKnown('any.json');
  const env = loadKnown('tec-l-1183620.json');

  it('are valid, with unique ids across both files', () => {
    expect(validateSignatures([...any, ...env])).toEqual([]);
  });

  it('match the documented BCIN-6386 defects', () => {
    const classes = [
      cls('INV_RFR_RESETS_UNDO', 'Undo enabled after removing DMCost111'),
      cls('INV_ASK', 'Close left the editor with no save question after # unsaved changes'),
      cls('CLICK_DROPPED', 'x on Metric Names: no request, still in the grid # s later'),
      cls('INV_PANELS_STAY', 'true'),
    ];
    const refs = matchKnown(classes, any).map(c => c.known?.ref);
    expect(refs).toEqual(['BCIN-10870', 'BCIN-10868 BCIN-10888', 'BCIN-10935', 'BCIN-10869']);
  });

  it('do not match the documented controls and leads', () => {
    const classes = [
      cls('INV_RFR_RESETS_UNDO', 'Undo enabled after removing Year'),
      cls('INV_RFR_RESETS_UNDO', 'Undo enabled after removing Revenue, Cost, Profit, Category, Region'),
      cls('INV_ERR_noServerErrorDialog', 'Notification An unknown error has occurred. Show Details OK'),
    ];
    expect(matchKnown(classes, [...any, ...env]).map(c => c.known)).toEqual([null, null, null]);
  });

  it('match the BCIN-10869 analytical-engine refusal dialog, with or without Show Details', () => {
    const classes = [
      cls('INV_ERR_noServerErrorDialog', 'Server Error The analytical engine failed to process this report. Show Details OK'),
      cls('INV_ERR_noServerErrorDialog', 'Server Error The analytical engine failed to process this report. OK'),
    ];
    expect(matchKnown(classes, any).map(c => c.known?.ref)).toEqual(['BCIN-10869', 'BCIN-10869']);
  });
});
