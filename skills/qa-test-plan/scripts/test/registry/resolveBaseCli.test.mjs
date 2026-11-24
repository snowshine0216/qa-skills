// Subprocess tests of resolve-base.mjs, the resolver the shared bash tools call (models/resolve-base.sh).
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const repoRoot = resolve(skillRoot, '../..');
const modelsDir = join(skillRoot, 'references/models');
const entry = join(skillRoot, 'scripts/resolve-base.mjs');
const b3 = join(repoRoot, 'docs/plans/2026-11-24-formal-coverage-base-model/b3-bcin-152/DerivedElementsOnBase.tla');
const run = (args, env = {}) => spawnSync(process.execPath, [entry, ...args], {
  encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_MODELS_REGISTRY: '', ...env },
});
const scratch = mkdtempSync(join(tmpdir(), 'resolve-base-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe('resolve-base.mjs', () => {
  it('resolves a feature module to the report-editor base through its EXTENDS line', () => {
    const result = run([b3]);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(`report-editor\t${join(modelsDir, 'report-editor')}\tReportWorkingInstance\tview.ts\tactive\tR1\n`);
    expect(result.stderr).toBe('');
  });

  it('resolves the base module itself', () => {
    const result = run([join(modelsDir, 'report-editor/ReportWorkingInstance.tla')]);
    expect(result.status).toBe(0);
    expect(result.stdout.split('\t')[0]).toBe('report-editor');
  });

  it('exits 2 on a module whose EXTENDS names no registered base', () => {
    const feature = join(scratch, 'Nope.tla');
    writeFileSync(feature, '---- MODULE Nope ----\nEXTENDS Naturals, SomethingElse\n====\n');
    const result = run([feature]);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('EXTENDS names no registered base (ReportWorkingInstance)');
  });

  it('warns on stderr for a candidate base and still resolves it (QA_MODELS_REGISTRY)', () => {
    const registry = JSON.parse(readFileSync(join(modelsDir, 'registry.json'), 'utf8'));
    const candidate = { ...registry, surfaces: registry.surfaces.map(s => ({ ...s, dir: 'alt', status: 'candidate' })) };
    cpSync(join(modelsDir, 'report-editor'), join(scratch, 'alt'), { recursive: true });
    writeFileSync(join(scratch, 'registry.json'), JSON.stringify(candidate));
    const result = run([b3], { QA_MODELS_REGISTRY: join(scratch, 'registry.json') });
    expect(result.status).toBe(0);
    expect(result.stdout.split('\t').slice(0, 2)).toEqual(['report-editor', join(scratch, 'alt')]);
    expect(result.stderr).toContain('base report-editor is a candidate');
  });

  it.each(['../report-editor', '/etc', '..', 'a/b'])('exits 2 on a registry dir that is not a plain folder name (%s)', (dir) => {
    const registry = JSON.parse(readFileSync(join(modelsDir, 'registry.json'), 'utf8'));
    writeFileSync(join(scratch, 'unsafe.json'), JSON.stringify({ ...registry, surfaces: registry.surfaces.map(s => ({ ...s, dir })) }));
    const result = run([b3], { QA_MODELS_REGISTRY: join(scratch, 'unsafe.json') });
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('is not a plain folder name');
  });

  it('exits 2 with usage without a module', () => {
    const result = run([]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Usage');
  });
});

describe('check-base-registry.mjs on the real registry', () => {
  it('exits 0', () => {
    const result = spawnSync(process.execPath, [join(skillRoot, 'scripts/check-base-registry.mjs'), b3], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    });
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({ ok: true, surfaces: 1, problems: [], warnings: [] });
    expect(result.status).toBe(0);
  });
});
