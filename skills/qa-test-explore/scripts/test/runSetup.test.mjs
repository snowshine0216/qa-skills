import { describe, it, expect } from 'vitest';
import { ADMIN_VARS, absOutputPath, allowPrefix, bombadilArgs, envVarProblems, isRunId, prefixOf, runIdOf, startUrl, stopFilePath } from '../lib/runSetup.mjs';

const LIB = 'https://h.example.test/MicroStrategyLibrary/';
const APP = '6B59ABCDB05047AB8692F7C756A46ADA';
const PRJ = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const ID = '2077EB09EB4C62C849138E958B2DCC89';

describe('runIdOf and prefixOf', () => {
  it('stamps the UTC time as YYYYMMDD-HHMMSS', () => {
    expect(runIdOf(new Date('2026-11-27T03:04:05.678Z'))).toBe('20261127-030405');
  });

  it('isRunId accepts only the runIdOf form (a --run-id from the dry run)', () => {
    expect(isRunId('20261127-030405')).toBe(true);
    expect(['2026112-030405', '20261127-0304', '20261127-030405/..', '../x', '', undefined].map(isRunId)).toEqual([false, false, false, false, false, false]);
  });
  it('prefixes Save As names and copies with XPL_<runId>', () => {
    expect(prefixOf('20261127-030405')).toBe('XPL_20261127-030405');
  });
});

describe('startUrl and allowPrefix', () => {
  it('opens a copy in the report-mode app editor (direct /edit, page key K53--K46)', () => {
    expect(startUrl({ lib: LIB, app: APP, project: PRJ, objectId: ID })).toBe(`https://h.example.test/MicroStrategyLibrary/app/config/${APP}/${PRJ}/${ID}/K53--K46/edit`);
  });
  it('bounds the run to the project under the app (Save As moves the URL to the new object)', () => {
    expect(allowPrefix({ lib: LIB.replace(/\/$/, ''), app: APP, project: PRJ })).toBe(`https://h.example.test/MicroStrategyLibrary/app/config/${APP}/${PRJ}/`);
  });
});

describe('bombadilArgs', () => {
  it('attaches to the logged-in Chrome with the time limit, inline instrumentation, the boundary and the output', () => {
    expect(bombadilArgs({ port: 9361, minutes: 10, allow: 'https://x/p/', output: '/o/run.bin', start: 'https://x/p/i/edit' })).toEqual([
      'browser', 'test-external', '--remote-debugger', 'http://127.0.0.1:9361', '--time-limit=10m',
      '--instrument-javascript', 'inline', '--allow-url', 'https://x/p/*', '--output-path', '/o/run.bin', 'https://x/p/i/edit', 'spec.ts',
    ]);
  });
});

// X9 attempt 2: Bombadil runs in the spec run copy, so a relative --output-path pointed inside it and run.bin was
// never written ("failed to create output/qa-test-explore/.../run.bin").
describe('absOutputPath', () => {
  const args = bombadilArgs({ port: 1, minutes: 1, allow: 'https://x/p/', output: 'output/x/run-1/run.bin', start: 'https://x/p/i/edit' });
  const toAbs = p => `/main/${p}`;

  it('makes a relative --output-path absolute and leaves every other argument as it was', () => {
    const out = absOutputPath(args, toAbs);
    expect(out[out.indexOf('--output-path') + 1]).toBe('/main/output/x/run-1/run.bin');
    expect(out.filter((a, i) => a !== args[i])).toEqual(['/main/output/x/run-1/run.bin']);
    expect(args).toContain('output/x/run-1/run.bin');
  });

  it('keeps an absolute --output-path, and arguments with none', () => {
    const absolute = bombadilArgs({ port: 1, minutes: 1, allow: 'a', output: '/o/run.bin', start: 's' });
    expect(absOutputPath(absolute, toAbs)).toEqual(absolute);
    expect(absOutputPath(['trace', '--json', 'x'], toAbs)).toEqual(['trace', '--json', 'x']);
  });
});

describe('stopFilePath', () => {
  it('is one STOP file per environment under the skill output', () => {
    expect(stopFilePath('/main', 'tec-l-1183620')).toBe('/main/output/qa-test-explore/STOP-tec-l-1183620');
  });
});

describe('envVarProblems (review F5)', () => {
  const vars = { user: 'U', pass: 'P', libraryUrl: 'L' };
  const full = { U: 'u', P: '', L: 'https://h', QA_LIBRARY_ADMINISTRATOR_USER: 'a', QA_LIBRARY_ADMINISTRATOR_PASS: 'b' };
  it('is empty with the account variables (an empty account password is valid) and the admin variables', () => {
    expect(envVarProblems(full, vars)).toEqual([]);
  });
  it('names a missing account variable and a missing or empty admin variable (the connection sweep needs both)', () => {
    const { U, QA_LIBRARY_ADMINISTRATOR_USER, ...rest } = full;
    expect(envVarProblems({ ...rest, QA_LIBRARY_ADMINISTRATOR_PASS: '' }, vars))
      .toEqual(['ENV_FILE has no U', 'ENV_FILE has no QA_LIBRARY_ADMINISTRATOR_USER', 'ENV_FILE has no QA_LIBRARY_ADMINISTRATOR_PASS']);
  });
  it('names the admin variables the sweep uses', () => {
    expect(ADMIN_VARS).toEqual({ user: 'QA_LIBRARY_ADMINISTRATOR_USER', pass: 'QA_LIBRARY_ADMINISTRATOR_PASS' });
  });
});
