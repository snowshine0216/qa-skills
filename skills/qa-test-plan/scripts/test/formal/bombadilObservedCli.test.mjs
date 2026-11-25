// Subprocess tests of bombadil-observed.mjs: usage, a bad observe.json, and a small conversion end to end.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseObserved } from '../../lib/formal/observedTrace.mjs';

const skillRoot = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const entry = join(skillRoot, 'scripts/bombadil-observed.mjs');
const run = args => spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', timeout: 30000 });

describe('bombadil-observed.mjs', () => {
  let tmp;
  beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'bombadil-observed-')); });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  it('prints the usage and exits 2 without arguments', () => {
    const result = run([]);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/^Usage: node skills\/qa-test-plan\/scripts\/bombadil-observed\.mjs/);
  });

  it('exits 2 on an observe.json without a unit map', () => {
    writeFileSync(join(tmp, 'b.jsonl'), '');
    writeFileSync(join(tmp, 'observe.json'), '{}');
    const result = run([join(tmp, 'b.jsonl'), join(tmp, 'observe.json'), join(tmp, 'o.jsonl')]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('units must be an object');
  });

  it('converts Bombadil states to an observed trace check-trace.mjs can read', () => {
    const state = (action, names) => JSON.stringify({ index: 0, metadata: { timestamp: 2000000, action,
      state: { url: 'https://h/MicroStrategyLibrary/app/x/edit' },
      snapshots: [{ name: 'featureTargets', value: names.map(name => ({ kind: 'x', name, point: {} })) }] } });
    writeFileSync(join(tmp, 'b.jsonl'), `${state(null, ['Quarter'])}\n${state('Wait', [])}\n`);
    writeFileSync(join(tmp, 'observe.json'), JSON.stringify({ units: { Quarter: 'A' }, startClosed: true }));
    const output = join(tmp, 'o.jsonl');
    const result = run([join(tmp, 'b.jsonl'), join(tmp, 'observe.json'), output]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ states: 2, lines: 3, withScreen: 3, withGrid: 1, withRo: 0, output });
    const { lines, problems } = parseObserved(readFileSync(output, 'utf8'));
    expect(problems).toEqual([]);
    expect(lines.map(line => line.obs)).toEqual([{ screen: 'closed' }, { screen: 'author', grid: ['A'] }, { screen: 'author' }]);
  });
});
