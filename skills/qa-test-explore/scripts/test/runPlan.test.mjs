import { describe, it, expect } from 'vitest';
import { runPlan } from '../lib/runPlan.mjs';

const ID1 = '5C158B2449D326B59FDC3EA8953E8888';
const ID2 = 'FBC224EEE743582483CA76902ADC5BFA';
const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';

const inputs = (overrides = {}) => ({
  source: 'flags', key: null, runId: null, runDir: null, envUrl: null, envId: 'tec-l-1183620',
  build: null, projectId: PROJECT,
  objects: [{ name: 'RPT_A', id: ID1 }, { name: null, id: ID2 }],
  problems: [], ...overrides,
});

describe('runPlan', () => {
  it('plans the default budget: 2 runs of 10 minutes, one per object', () => {
    expect(runPlan(inputs())).toEqual({
      envId: 'tec-l-1183620',
      vars: {
        user: 'QA_EXPLORE_TEC_L_1183620_LIBRARY_USER', pass: 'QA_EXPLORE_TEC_L_1183620_LIBRARY_PASS',
        libraryUrl: 'QA_ENV_TEC_L_1183620_LIBRARY_URL', gatePrefix: 'QA_EXPLORE_TEC_L_1183620_LIBRARY',
      },
      projectId: PROJECT,
      save: true,
      runs: [
        { n: 1, objectId: ID1, objectName: 'RPT_A', minutes: 10 },
        { n: 2, objectId: ID2, objectName: null, minutes: 10 },
      ],
      replay: { maxClasses: 2, liveCapMinutes: 90 },
      problems: [],
    });
  });

  it('puts both runs on a single object', () => {
    const plan = runPlan(inputs({ objects: [{ name: 'RPT_A', id: ID1 }] }));
    expect(plan.runs.map(run => run.objectId)).toEqual([ID1, ID1]);
  });

  it('dedupes objects before assigning runs', () => {
    const plan = runPlan(inputs({ objects: [{ name: 'RPT_A', id: ID1 }, { name: 'again', id: ID1.toLowerCase() }, { name: null, id: ID2 }] }));
    expect(plan.runs.map(run => run.objectId)).toEqual([ID1, ID2]);
  });

  it('applies lowered limits and save off', () => {
    const plan = runPlan(inputs(), { runs: 1, minutes: 3, replayClasses: 0, liveCapMinutes: 30, save: false });
    expect(plan.runs).toEqual([{ n: 1, objectId: ID1, objectName: 'RPT_A', minutes: 3 }]);
    expect(plan.replay).toEqual({ maxClasses: 0, liveCapMinutes: 30 });
    expect(plan.save).toBe(false);
    expect(plan.problems).toEqual([]);
  });

  it('refuses a raised budget without the owner', () => {
    const plan = runPlan(inputs(), { runs: 3, minutes: 11, replayClasses: 3, liveCapMinutes: 91 });
    expect(plan.problems).toEqual([
      'runs 3 is above 2 (raising needs the owner)',
      'minutes 11 is above 10 (raising needs the owner)',
      'replayClasses 3 is above 2 (raising needs the owner)',
      'liveCapMinutes 91 is above 90 (raising needs the owner)',
    ]);
  });

  it('accepts a raised budget when the owner raised it', () => {
    const plan = runPlan(inputs(), { runs: 3, minutes: 20, ownerRaised: true });
    expect(plan.problems).toEqual([]);
    expect(plan.runs.map(run => [run.n, run.objectId, run.minutes])).toEqual([[1, ID1, 20], [2, ID2, 20], [3, ID1, 20]]);
  });

  it('rejects values below the minimum or not whole numbers, even with the owner', () => {
    const plan = runPlan(inputs(), { runs: 0, minutes: 2.5, replayClasses: -1, liveCapMinutes: Number.NaN, ownerRaised: true });
    expect(plan.problems).toEqual([
      'runs must be a whole number of at least 1',
      'minutes must be a whole number of at least 1',
      'replayClasses must be a whole number of at least 0',
      'liveCapMinutes must be a whole number of at least 1',
    ]);
  });

  it('reports object ids that are not 32-hex and drops them', () => {
    const plan = runPlan(inputs({ objects: [{ name: null, id: 'abc' }, { name: null, id: ID2 }] }));
    expect(plan.problems).toEqual(['object id is not 32-hex: abc']);
    expect(plan.runs.map(run => run.objectId)).toEqual([ID2, ID2]);
  });

  it('reports no objects and plans no runs', () => {
    const plan = runPlan(inputs({ objects: [] }));
    expect(plan.runs).toEqual([]);
    expect(plan.problems).toEqual(['no objects']);
  });

  it('carries the input problems without repeating them', () => {
    const plan = runPlan(inputs({ objects: [], problems: ['no Run line', 'no objects'] }));
    expect(plan.problems).toEqual(['no Run line', 'no objects']);
  });

  it('derives the env id from the URL and reports a missing environment', () => {
    const fromUrl = runPlan(inputs({ envId: undefined, envUrl: 'https://tec-l-9.labs.microstrategy.com/MicroStrategyLibrary' }));
    expect(fromUrl.envId).toBe('tec-l-9');
    const none = runPlan(inputs({ envId: null, envUrl: null }));
    expect([none.envId, none.vars]).toEqual([null, null]);
    expect(none.problems).toEqual(['no environment']);
  });

  it('does not change its inputs', () => {
    const given = Object.freeze(inputs({ objects: Object.freeze([Object.freeze({ name: 'RPT_A', id: ID1 })]) }));
    expect(() => runPlan(given, Object.freeze({ runs: 1 }))).not.toThrow();
  });
});
