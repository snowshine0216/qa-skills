// bombadilObserved: `bombadil trace --json` states to formal-observed/v1 lines, through a fixture unit map.
import { describe, expect, it } from 'vitest';
import { actionLabel, bombadilObserved, observeConfigProblems } from '../../lib/formal/bombadilObserved.mjs';

const EDIT = 'https://host/MicroStrategyLibrary/app/config/APP/PROJ/DOC/K53--K46/edit';
const state = ({ url = EDIT, timestamp = 1795576583542168, action = 'Wait', snapshots = [] } = {}) => ({
  index: 0, metadata: { timestamp, action, state: { url }, snapshots }, payload_bytes: 1,
});
const xs = names => ({ name: 'featureTargets', value: names.map(name => ({ kind: 'x', name, point: { x: 1, y: 1 } })) });
const config = { units: { Quarter: 'A', 'Metric Names': 'M', 'Unit Cost': 'M' }, startClosed: false };

describe('bombadilObserved, from the snapshots the R6 run recorded', () => {
  it('reads author from an /edit URL and the grid from the chip "x" names, mapped to model units', () => {
    const [line] = bombadilObserved([state({ snapshots: [xs(['Category', 'Quarter', 'Metric Names', 'Unit Cost'])] })], config);
    expect(line).toEqual({ i: 0, t: 1795576583542, action: 'Wait', obs: { screen: 'author', grid: ['A', 'M'] } });
  });

  it('leaves the grid out when no chip "x" is visible: hidden chips and an empty grid look the same', () => {
    const [line] = bombadilObserved([state({ snapshots: [xs([])] })], config);
    expect(line.obs).toEqual({ screen: 'author' });
  });

  it('leaves the screen out on a URL it cannot place', () => {
    const [line] = bombadilObserved([state({ url: 'https://host/MicroStrategyLibrary/auth/login' })], config);
    expect(line.obs).toEqual({});
  });

  it('ignores chip names the unit map does not list', () => {
    const [line] = bombadilObserved([state({ snapshots: [xs(['Category', 'Unit Cost'])] })], config);
    expect(line.obs.grid).toEqual(['M']);
  });
});

describe('bombadilObserved, from a modelObs snapshot', () => {
  it('prefers modelObs and maps its grid and Report Objects names to units', () => {
    const modelObs = { name: 'modelObs', value: { screen: 'author', retrieval: 'paused', grid: ['Quarter', 'Unit Cost'], ro: ['Quarter', 'Metric Names', 'Region'], undo: null } };
    const [line] = bombadilObserved([state({ snapshots: [xs(['Category']), modelObs] })], config);
    expect(line.obs).toEqual({ screen: 'author', retrieval: 'paused', grid: ['A', 'M'], ro: ['A', 'M'] });
  });

  it('drops a modelObs field with a value outside the contract', () => {
    const modelObs = { name: 'modelObs', value: { screen: 42, undo: true } };
    const [line] = bombadilObserved([state({ snapshots: [modelObs] })], config);
    expect(line.obs).toEqual({ undo: true });
  });
});

describe('bombadilObserved, start and numbering', () => {
  it('prepends a closed start when the run began by opening the editor URL, and numbers lines from 0', () => {
    const lines = bombadilObserved([state(), state({ action: 'Reload' })], { ...config, startClosed: true });
    expect(lines.map(l => [l.i, l.action, l.obs.screen])).toEqual([
      [0, 'start: the run opens the editor URL', 'closed'], [1, 'Wait', 'author'], [2, 'Reload', 'author'],
    ]);
  });
});

describe('actionLabel', () => {
  it('names the Bombadil action', () => {
    expect(actionLabel(null)).toBeNull();
    expect(actionLabel('Wait')).toBe('Wait');
    expect(actionLabel({ Click: { fingerprint: { accessible_name: 'Undo' }, point: {} } })).toBe('Click: Undo');
    expect(actionLabel({ Click: { fingerprint: { tag: 'span' } } })).toBe('Click: span');
    expect(actionLabel({ DoubleClick: {} })).toBe('DoubleClick');
  });
});

describe('observeConfigProblems', () => {
  it('accepts a unit map of names to model units', () => {
    expect(observeConfigProblems(config)).toEqual([]);
  });

  it('reports a missing unit map, a unit that is not a string and a startClosed that is not a boolean', () => {
    expect(observeConfigProblems({})).toEqual(['units must be an object of real object name -> model unit']);
    expect(observeConfigProblems({ units: { Quarter: 1 }, startClosed: 'yes' })).toEqual([
      'units.Quarter must be a string', 'startClosed must be a boolean',
    ]);
  });
});
