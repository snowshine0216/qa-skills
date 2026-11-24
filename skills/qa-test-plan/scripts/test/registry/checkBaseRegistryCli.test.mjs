// Subprocess smoke tests of check-base-registry.mjs: the real registry, and crafted breaks in real temp folders.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const entry = join(skillRoot, 'scripts/check-base-registry.mjs');
const run = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
const report = result => JSON.parse(result.stdout);

const BACKLOG_HEAD = '| ID | Opened | Kind | Item | Source | Status |\n|---|---|---|---|---|---|\n';
const REGISTRY = {
  contracts: { R1: { hooks: ['Denied(_)'] } },
  surfaces: [{
    id: 'report-editor', module: 'Base', dir: 'report-editor', view: 'view.ts', contract: 'R1', status: 'active',
    build: { env: 'e', probedOn: '2026-11-24', build: null }, probes: 'probes.md', backlog: 'backlog.md',
  }],
};

describe('check-base-registry.mjs on crafted registries', () => {
  let root;
  const write = (rel, text) => writeFileSync(join(root, rel), text);
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'base-registry-'));
    mkdirSync(join(root, 'report-editor'));
    write('registry.json', JSON.stringify(REGISTRY));
    write('report-editor/Base.tla', '---- MODULE Base ----\nCONSTANTS Denied(_)\n====\n');
    write('report-editor/view.ts', 'export const state = () => [];\n');
    write('report-editor/probes.md', '# probes\n');
    write('report-editor/backlog.md', `${BACKLOG_HEAD}| BG-1 | 2026-11-24 | base-gap | a | s | open |\n`);
    write('report-editor/README.md', 'Contract version **R1** (2026-11-24)\n');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const check = (...args) => run('--registry', join(root, 'registry.json'), ...args);

  it('exits 0 on a complete registry', () => {
    const result = check();
    expect(result.status).toBe(0);
    expect(report(result)).toEqual({ ok: true, surfaces: 1, problems: [], warnings: [] });
  });

  it('fails on a missing file', () => {
    rmSync(join(root, 'report-editor/view.ts'));
    const result = check();
    expect(result.status).toBe(1);
    expect(report(result).problems).toEqual(['report-editor: report-editor/view.ts is missing']);
  });

  it('fails on a duplicate BG id', () => {
    write('report-editor/backlog.md', `${BACKLOG_HEAD}| BG-1 | 2026-11-24 | base-gap | a | s | open |\n| BG-1 | 2026-11-24 | base-gap | b | s | open |\n`);
    const result = check();
    expect(result.status).toBe(1);
    expect(report(result).problems).toEqual(['report-editor: backlog: duplicate id BG-1']);
  });

  it('fails on a bad kind', () => {
    write('report-editor/backlog.md', `${BACKLOG_HEAD}| BG-1 | 2026-11-24 | wish | a | s | open |\n`);
    const result = check();
    expect(result.status).toBe(1);
    expect(report(result).problems[0]).toMatch(/^report-editor: backlog BG-1: kind "wish"/);
  });

  it('fails on a contract mismatch', () => {
    write('report-editor/README.md', 'Contract version **R2** (2026-12-01)\n');
    const result = check();
    expect(result.status).toBe(1);
    expect(report(result).problems).toEqual(['report-editor: README contract version R2 differs from the registry (R1)']);
  });

  it('fails on a feature module whose EXTENDS names no registered base', () => {
    write('Feature.tla', '---- MODULE Feature ----\nEXTENDS Naturals, Nope\n====\n');
    write('Good.tla', '---- MODULE Good ----\nEXTENDS Base\n====\n');
    const result = check(join(root, 'Feature.tla'), join(root, 'Good.tla'));
    expect(result.status).toBe(1);
    expect(report(result).problems).toEqual([`${join(root, 'Feature.tla')}: EXTENDS names no registered base (Base)`]);
  });

  it('warns about a feature module on a candidate base', () => {
    write('registry.json', JSON.stringify({ ...REGISTRY, surfaces: [{ ...REGISTRY.surfaces[0], status: 'candidate' }] }));
    write('Good.tla', '---- MODULE Good ----\nEXTENDS Base\n====\n');
    const result = check(join(root, 'Good.tla'));
    expect(result.status).toBe(0);
    expect(report(result).warnings).toEqual([`${join(root, 'Good.tla')}: base report-editor is a candidate; plans use active bases only`]);
  });

  it('exits 2 on an unreadable or malformed registry', () => {
    expect(run('--registry', join(root, 'none.json')).status).toBe(2);
    write('registry.json', '{ nope');
    const result = check();
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/registry\.json does not parse/);
  }, 45000);

  it('exits 2 with usage on an unknown flag', () => {
    const result = run('--nope');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Usage');
  });
});
