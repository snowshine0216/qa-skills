import { describe, it, expect } from 'vitest';
import { witnessItems, normaliseItem, classesOf, itemHash } from '../lib/classes.mjs';

const always = (condition, snapshots) => ({ Always: { violation: { False: { time: 1, condition, snapshots } } } });
const snap = (name, value) => ({ index: 1, name, value, time: 1 });
const tracker = (gone, undoArmed = []) => snap('tracker', { gone, undoArmed, stats: { xTrusted: 3 }, watch: ['Cost 10s ro'] });
const goneViolation = gone => ({ name: 'INV_GONE_STAYS_GONE', violation: always('() => tracker.current.gone.length === 0', [tracker(gone)]) });
const dialogViolation = text => ({ name: 'INV_ERR', violation: always('() => errorDialog.current === null', [snap('errorDialog', text)]) });
const state = (index, violations, timestamp = index * 1000) => ({ index, metadata: { timestamp, action: 'Wait', snapshots: [], violations } });

describe('witnessItems', () => {
  it('takes a string witness as one item', () => {
    expect(witnessItems(dialogViolation('Server Error\nBoom\nOK').violation)).toEqual(['Server Error\nBoom\nOK']);
  });

  it('takes each element of an array witness, JSON for non-strings', () => {
    const v = always('() => x', [snap('uncaughtExceptions', ['a', { b: 1 }])]);
    expect(witnessItems(v)).toEqual(['a', '{"b":1}']);
  });

  it('takes only the object field the condition names', () => {
    const v = goneViolation(['Revenue stayed (x)', 'Cost stayed (x)']).violation;
    expect(witnessItems(v)).toEqual(['Revenue stayed (x)', 'Cost stayed (x)']);
  });

  it('takes a named string field as itself', () => {
    const v = always('() => askReading.current.violation === null', [snap('askReading', { violation: 'Close left', changes: 0 })]);
    expect(witnessItems(v)).toEqual(['Close left']);
  });

  it('falls back to every array field of an object the condition does not name', () => {
    const v = always('() => ok()', [snap('reading', { a: ['x', 'y'], b: ['z'], n: 3 })]);
    expect(witnessItems(v)).toEqual(['x', 'y', 'z']);
  });

  it('uses the JSON of an object with no array field', () => {
    const v = always('() => ok()', [snap('reading', { n: 3 })]);
    expect(witnessItems(v)).toEqual(['{"n":3}']);
  });

  it('finds antecedent snapshots of other temporal shapes', () => {
    const v = { Always: { violation: { Implies: { left: {}, right: { Eventually: {} }, antecedent_snapshots: [snap('panelsGone', true)] } } } };
    expect(witnessItems(v)).toEqual(['true']);
  });

  it('uses the innermost snapshots array', () => {
    const v = { snapshots: [snap('outer', 'o')], inner: { condition: '() => x', snapshots: [snap('inner', 'i')] } };
    expect(witnessItems(v)).toEqual(['i']);
  });

  it('removes duplicate items and returns [] with no witness', () => {
    expect(witnessItems(always('() => x', [snap('e', ['a', 'a'])]))).toEqual(['a']);
    expect(witnessItems({ Always: { violation: {} } })).toEqual([]);
  });
});

describe('normaliseItem', () => {
  it('replaces 32-hex ids and UUIDs', () => {
    expect(normaliseItem("attribute (id='8D679D3711D3E4981000E787EC6DE8A4') used")).toBe("attribute (id='<id>') used");
    expect(normaliseItem('row 123e4567-e89b-12d3-a456-426614174000 gone')).toBe('row <uuid> gone');
  });

  it('keeps scheme, host and path of a URL, dropping the query', () => {
    expect(normaliseItem('at (https://h.example.com/Lib/x.js?v=17955:13392:337)')).toBe('at (https://h.example.com/Lib/x.js)');
  });

  it('replaces free-standing digit runs but keeps object names', () => {
    expect(normaliseItem('after 4 unsaved changes')).toBe('after # unsaved changes');
    expect(normaliseItem('Undo enabled after removing DMCost111')).toBe('Undo enabled after removing DMCost111');
  });

  it('collapses whitespace and cuts to 160 characters', () => {
    expect(normaliseItem('Server Error\nBoom \n OK')).toBe('Server Error Boom OK');
    expect(normaliseItem('a'.repeat(300))).toHaveLength(160);
  });

  it('normalises ids inside a URL path', () => {
    const url = 'https://h.com/Lib/app/config/6B59ABCDB05047AB8692F7C756A46ADA/K53--K46/edit:0:0';
    expect(normaliseItem(url)).toBe('https://h.com/Lib/app/config/<id>/K53--K46/edit:#:#');
  });
});

describe('itemHash', () => {
  it('is 8 hex and stable', () => {
    expect(itemHash('Cost stayed (x)')).toMatch(/^[0-9a-f]{8}$/);
    expect(itemHash('Cost stayed (x)')).toBe(itemHash('Cost stayed (x)'));
    expect(itemHash('Cost stayed (x)')).not.toBe(itemHash('Revenue stayed (x)'));
  });
});

describe('classesOf', () => {
  it('returns [] for no violations', () => {
    expect(classesOf([state(0, []), state(1, [])])).toEqual([]);
  });

  it('counts consecutive repeats as one occurrence', () => {
    const states = [state(0, []), state(1, [dialogViolation('E 1')]), state(2, [dialogViolation('E 2')]), state(3, [])];
    expect(classesOf(states)).toEqual([
      { id: `INV_ERR:${itemHash('E #')}`, property: 'INV_ERR', item: 'E #', first: 1, firstAtMs: 1, occurrences: 1, last: 2 },
    ]);
  });

  it('counts a new occurrence after the item went away', () => {
    const states = [state(5, [dialogViolation('E')]), state(6, []), state(7, [dialogViolation('E')])];
    expect(classesOf(states)[0]).toMatchObject({ first: 5, occurrences: 2, last: 7 });
  });

  it('splits a growing list witness into one class per item, sorted by first state', () => {
    const states = [
      state(10, [goneViolation(['Revenue stayed (x)'])]),
      state(11, [goneViolation(['Revenue stayed (x)', 'DM_RevShare stayed (x)'])]),
    ];
    expect(classesOf(states).map(c => [c.item, c.first, c.occurrences])).toEqual([
      ['Revenue stayed (x)', 10, 1],
      ['DM_RevShare stayed (x)', 11, 1],
    ]);
  });

  it('keeps properties apart and uses a no-witness item when there is none', () => {
    const bare = { name: 'P', violation: { Always: { violation: {} } } };
    const out = classesOf([state(1, [bare, dialogViolation('E')])]);
    expect(out.map(c => [c.property, c.item])).toEqual([['P', '(no witness)'], ['INV_ERR', 'E']]);
  });

  it('rounds the microsecond timestamp to milliseconds', () => {
    expect(classesOf([state(1, [dialogViolation('E')], 1795605477293982)])[0].firstAtMs).toBe(1795605477294);
  });

  it('does not mutate its input', () => {
    const states = Object.freeze([Object.freeze(state(1, [dialogViolation('E')]))]);
    expect(() => classesOf(states)).not.toThrow();
  });
});
