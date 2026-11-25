import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const entry = join(skillRoot, 'scripts/check-ac-map.mjs');
const withModel = join(skillRoot, 'scripts/test/contract/fixtures/with-model');
const run = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
const scratch = mkdtempSync(join(tmpdir(), 'ac-map-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

// AC2b maps to a base rule (INV_ASK, defined in ReportWorkingInstance and checked in the feature cfg).
const AC_MAP = [
  'Source: fixture spec §1, AC1..AC3', '',
  '| AC | Text (short) | Maps to | Note |', '|---|---|---|---|',
  '| AC1 | the DE editor opens | YouOpenTheDEEditor, TC-01 | |',
  '| AC2 | consumption shows the saved DE | INV_DE_CONSUME | |',
  '| AC2b | close asks when unsaved | INV_ASK | base rule |',
  '| AC3 | DE strings localized | not modelled: static text, no state | |', '',
].join('\n');

const feature = (name, acMap = AC_MAP) => {
  const dir = join(scratch, name);
  cpSync(withModel, dir, { recursive: true });
  if (acMap !== null) writeFileSync(join(dir, 'model/ac-map.md'), acMap);
  return dir;
};

describe('check-ac-map.mjs', () => {
  it('prints usage and exits 2 without a folder', () => {
    const result = run();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Usage');
  });

  it('exits 2 on a folder with no feature module', () => {
    const empty = join(scratch, 'empty');
    mkdirSync(empty);
    expect(run(empty).status).toBe(2);
  });

  it('exits 2 when model/ac-map.md is missing', () => {
    const result = run(feature('no-map', null));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('model/ac-map.md is missing');
  });

  it('passes a complete map and prints a one-line JSON summary', () => {
    const result = run(feature('ok'));
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stdout.trim().split('\n')).toHaveLength(1);
    expect(JSON.parse(result.stdout)).toEqual({ ok: true, acs: 4, notModelled: 1, casesChecked: true, problems: [] });
  });

  it('fails on an AC the briefing mentions without a row and on a name the module does not define', () => {
    const dir = feature('unmapped', AC_MAP.replace('INV_DE_CONSUME', 'INV_DE_GONE'));
    appendFileSync(join(dir, 'briefing.md'), '\nThe spec adds AC4c for templates.\n');
    const result = run(dir);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout).problems).toEqual([
      'AC4c appears in briefing.md but has no row in model/ac-map.md',
      'ac-map.md line 6 (AC2): INV_DE_GONE is not defined in the module or its base',
    ]);
  });
});
