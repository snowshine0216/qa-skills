// Subprocess tests of check-fixture-catalog.mjs: the committed T3.1 catalog validates and every inventory source
// resolves through the strategy-object-inventory query verb; a broken or unresolvable catalog exits 1.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';
import { validateCatalog } from '../../lib/formal/fixtureCatalog.mjs';

const skillRoot = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const repoRoot = resolve(skillRoot, '../..');
const entry = join(skillRoot, 'scripts/check-fixture-catalog.mjs');
const committed = join(repoRoot, 'docs/plans/2026-11-25-formal-integration/fixtures/catalog.json');

describe('check-fixture-catalog.mjs', () => {
  let tmp;
  beforeEach(() => { tmp = realpathSync(mkdtempSync(join(tmpdir(), 'fixture-catalog-'))); });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  const run = (args, env = {}) => spawnSync(process.execPath, [entry, ...args], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_REPO_ROOT: repoRoot, ...env },
  });
  const summaryOf = result => JSON.parse(result.stdout.trim().split('\n').at(-1));

  it('the committed catalog is valid', () => {
    expect(validateCatalog(JSON.parse(readFileSync(committed, 'utf8')))).toEqual([]);
  });

  it('validates the committed catalog and resolves every inventory source (default path)', () => {
    const result = run([]);
    expect(result.status, result.stderr).toBe(0);
    const summary = summaryOf(result);
    expect(summary).toMatchObject({ fixtures: 8, problems: [], unresolved: [] });
    expect(summary.resolved).toBeGreaterThan(0);
    expect(summary.builtin).toEqual(['Blank Report']);
  });

  it('exits 1 with the problems of a broken catalog (no inventory read with --no-resolve)', () => {
    const broken = { ...JSON.parse(readFileSync(committed, 'utf8')), fixtures: [] };
    const path = join(tmp, 'catalog.json');
    writeFileSync(path, JSON.stringify(broken));
    const result = run([path, '--no-resolve']);
    expect(result.status).toBe(1);
    expect(summaryOf(result).problems).toContain('fixture ids must be F1..F8, each once');
  });

  it('exits 1 when a source is not in the inventory of the repo it reads', () => {
    const result = run([committed], { QA_SKILLS_REPO_ROOT: tmp });
    expect(result.status).toBe(1);
    const summary = summaryOf(result);
    expect(summary.problems).toEqual([]);
    expect(summary.unresolved.length).toBeGreaterThan(0);
    expect(summary.unresolved[0].reason).toBe('not in the inventory');
  });

  it('exits 2 on an unknown option or an unreadable catalog', () => {
    expect(run(['--nope']).status).toBe(2);
    const missing = run([join(tmp, 'absent.json')]);
    expect(missing.status).toBe(2);
    expect(missing.stderr).toMatch(/cannot read/);
  }, 50000);
});
