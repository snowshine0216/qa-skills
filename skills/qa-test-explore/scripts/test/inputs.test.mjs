import { describe, it, expect } from 'vitest';
import { inputsFromRunText, inputsFromFlags, envIdOf, accountVars } from '../lib/inputs.mjs';

const ID1 = '5C158B2449D326B59FDC3EA8953E8888';
const ID2 = 'FBC224EEE743582483CA76902ADC5BFA';
const ID3 = 'D5DEF430BE4917266D0C23AF3FF7F2B7';
const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const RUN_DIR = '/main/output/qa-test-run/BCVE-1/runs/20261118-1132';

const HEADER = [
  '# Test Results: BCVE-1 Something',
  '',
  'Plan: [test-plan.md](../test-plan.md) (Status at run: approved)',
  `Run: 2026-11-18T11:32:04+08:00 · Env: https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary (via proxy, per process) · Build: web 11.6.1200.00554J, IServer 11.6.1200.00494 · Project: MicroStrategy Tutorial (${PROJECT}); project ab (E8DCF814A44EEC23C5EB77A32C59716B) · Browser: Chrome`,
].join('\n');

const OBJECTS = [
  '## Test objects',
  '| Object | Plan status | What happened | Verified | In inventory |',
  '| --- | --- | --- | --- | --- |',
  `| \`RPT_Odd\` (O4) | existing | Opened read-only | partly (${ID1}) | no |`,
  `| \`RPT_A\` (O8c), \`RPT_B\` (O8d) | existing | Opened | yes (${ID2}, ${ID3}) | no |`,
  '| `RPT_None` (O1) | existing | Preflight only | no | no |',
  '',
  '## Defect candidates',
  `| x | y | z | ${'A'.repeat(32)} | w |`,
].join('\n');

const text = `${HEADER}\n\n${OBJECTS}\n`;

describe('inputsFromRunText', () => {
  it('reads env, build, project, key, run id and objects', () => {
    const result = inputsFromRunText({ text, runDir: RUN_DIR });
    expect(result).toEqual({
      source: 'run', key: 'BCVE-1', runId: '20261118-1132', runDir: RUN_DIR,
      envUrl: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary',
      envId: 'tec-l-1183620',
      build: 'web 11.6.1200.00554J, IServer 11.6.1200.00494',
      projectId: PROJECT,
      objects: [{ name: 'RPT_Odd', id: ID1 }, { name: 'RPT_A', id: ID2 }, { name: 'RPT_B', id: ID3 }],
      problems: [],
    });
  });

  it('keeps ids with a null name when name and id counts differ', () => {
    const row = `| \`RPT_LinkedA\` / LinkedB (O9) | existing | Opened | yes (${ID2}, ${ID3}) | no |`;
    const table = OBJECTS.split('\n').slice(0, 3).concat(row).join('\n');
    const result = inputsFromRunText({ text: `${HEADER}\n\n${table}\n`, runDir: RUN_DIR });
    expect(result.objects).toEqual([{ name: null, id: ID2 }, { name: null, id: ID3 }]);
  });

  it('cuts the env URL after /MicroStrategyLibrary', () => {
    const header = HEADER.replace('MicroStrategyLibrary (via', 'MicroStrategyLibrary/app/x (via');
    expect(inputsFromRunText({ text: `${header}\n\n${OBJECTS}`, runDir: RUN_DIR }).envUrl)
      .toBe('https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary');
  });

  it('reports a missing Run line and missing objects', () => {
    const result = inputsFromRunText({ text: '# Test Results\n\nnothing here\n', runDir: RUN_DIR });
    expect(result.envUrl).toBeNull();
    expect(result.objects).toEqual([]);
    expect(result.problems).toEqual(['no Run line', 'no env URL', 'no objects']);
  });

  it('reports a Run line without an https env URL', () => {
    const header = HEADER.replace(/Env: https:\/\/\S+/, 'Env: local');
    const result = inputsFromRunText({ text: `${header}\n\n${OBJECTS}`, runDir: RUN_DIR });
    expect(result.problems).toEqual(['no env URL']);
    expect(result.envId).toBeNull();
  });

  it('leaves key and run id null for a folder outside qa-test-run', () => {
    const result = inputsFromRunText({ text, runDir: '/tmp/somewhere' });
    expect([result.key, result.runId]).toEqual([null, null]);
  });

  it('rejects a run folder whose key could leave output/ (review F7)', () => {
    const result = inputsFromRunText({ text, runDir: '/main/output/qa-test-run/../runs/20261118-1132' });
    expect(result.key).toBeNull();
    expect(result.problems).toContain('bad key "..": letters, digits, _ and - only, starting with a letter or digit');
  });
});

describe('inputsFromFlags', () => {
  it('builds inputs from an env id and report ids', () => {
    expect(inputsFromFlags({ env: 'tec-l-1183620', reports: [ID1, ID2], key: 'BCVE-1', project: PROJECT })).toEqual({
      source: 'flags', key: 'BCVE-1', runId: null, runDir: null, envUrl: null, envId: 'tec-l-1183620',
      build: null, projectId: PROJECT,
      objects: [{ name: null, id: ID1 }, { name: null, id: ID2 }],
      problems: [],
    });
  });

  it('accepts a Library URL as env', () => {
    const result = inputsFromFlags({ env: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/', reports: [ID1] });
    expect(result.envUrl).toBe('https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary');
    expect(result.envId).toBe('tec-l-1183620');
    expect([result.key, result.projectId]).toEqual([null, null]);
  });

  it('reports a missing env and missing reports', () => {
    expect(inputsFromFlags({}).problems).toEqual(['no env', 'no objects']);
  });

  it('rejects a --key that is not a plain name, so it cannot leave output/ (review F7)', () => {
    for (const key of ['../../../../tmp/evil', 'a/b', '.hidden', '-x', '']) {
      const result = inputsFromFlags({ env: 'tec-l-1183620', reports: [ID1], key });
      expect(result.problems).toEqual([`bad key "${key}": letters, digits, _ and - only, starting with a letter or digit`]);
      expect(result.key).toBeNull();
    }
    expect(inputsFromFlags({ env: 'tec-l-1183620', reports: [ID1], key: 'BCIN-1_a' }).problems).toEqual([]);
  });
});

describe('envIdOf', () => {
  it('takes the first host label of a URL', () => {
    expect(envIdOf('https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary')).toBe('tec-l-1183620');
  });
  it('passes an id through', () => {
    expect(envIdOf('tec-l-1183620')).toBe('tec-l-1183620');
  });
  it('returns null for nothing', () => {
    expect(envIdOf(null)).toBeNull();
    expect(envIdOf('')).toBeNull();
  });
});

describe('accountVars', () => {
  it('names the account, URL and gate variables', () => {
    expect(accountVars('tec-l-1183620')).toEqual({
      user: 'QA_EXPLORE_TEC_L_1183620_LIBRARY_USER',
      pass: 'QA_EXPLORE_TEC_L_1183620_LIBRARY_PASS',
      libraryUrl: 'QA_ENV_TEC_L_1183620_LIBRARY_URL',
      gatePrefix: 'QA_EXPLORE_TEC_L_1183620_LIBRARY',
    });
  });
});
