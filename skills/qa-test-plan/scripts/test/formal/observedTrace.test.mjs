// observedTrace: parsing and checking formal-observed/v1 lines (one observed screen state per JSON line).
import { describe, expect, it } from 'vitest';
import { parseObserved, serializeObserved } from '../../lib/formal/observedTrace.mjs';

const line = (i, obs, extra = {}) => JSON.stringify({ i, t: null, action: null, obs, ...extra });

describe('parseObserved', () => {
  it('reads well-formed lines in order', () => {
    const text = [line(0, { screen: 'closed' }), line(1, { screen: 'author', grid: ['A', 'M'], undo: false },
      { t: 1200, action: 'you open the editor URL' })].join('\n');
    expect(parseObserved(text)).toEqual({
      lines: [
        { i: 0, t: null, action: null, obs: { screen: 'closed' } },
        { i: 1, t: 1200, action: 'you open the editor URL', obs: { screen: 'author', grid: ['A', 'M'], undo: false } },
      ],
      problems: [],
    });
  });

  it('skips blank lines and treats a missing t or action as null', () => {
    const text = `\n${JSON.stringify({ i: 0, obs: {} })}\n\n`;
    expect(parseObserved(text)).toEqual({ lines: [{ i: 0, t: null, action: null, obs: {} }], problems: [] });
  });

  it('reports an empty trace', () => {
    expect(parseObserved('').problems).toEqual(['the observed trace has no lines']);
  });

  it('reports a line that is not JSON, with its line number', () => {
    expect(parseObserved(`${line(0, {})}\n{nope`).problems).toEqual(['line 2: not JSON']);
  });

  it('requires i to count from 0 in order', () => {
    expect(parseObserved([line(0, {}), line(2, {})].join('\n')).problems).toEqual(['line 2: i must be 1']);
  });

  it('requires obs to be an object', () => {
    expect(parseObserved(JSON.stringify({ i: 0, obs: ['screen'] })).problems).toEqual(['line 1: obs must be an object']);
  });

  it('rejects a field name TLA+ cannot hold and a value that is not a string, boolean or string list', () => {
    const text = [line(0, { 'bad-name': 'x' }), line(1, { grid: [1] }), line(2, { screen: { a: 1 } })].join('\n');
    expect(parseObserved(text).problems).toEqual([
      'line 1: obs field "bad-name" is not a TLA+ identifier',
      'line 2: obs.grid must be a string, a boolean or a list of strings',
      'line 3: obs.screen must be a string, a boolean or a list of strings',
    ]);
  });

  it('rejects a string with a control character', () => {
    expect(parseObserved(line(0, { screen: 'a\nb' })).problems).toEqual(['line 1: obs.screen has a control character']);
  });

  it('rejects a t that is not a number and an action that is not a string', () => {
    expect(parseObserved(line(0, {}, { t: 'soon', action: 3 })).problems).toEqual([
      'line 1: t must be a number or null', 'line 1: action must be a string or null',
    ]);
  });
});

describe('serializeObserved', () => {
  it('writes one JSON line per state, which parseObserved reads back', () => {
    const lines = [{ i: 0, t: 5, action: 'Wait', obs: { screen: 'author', grid: ['M'] } }];
    const text = serializeObserved(lines);
    expect(text).toBe('{"i":0,"t":5,"action":"Wait","obs":{"screen":"author","grid":["M"]}}\n');
    expect(parseObserved(text)).toEqual({ lines, problems: [] });
  });
});
