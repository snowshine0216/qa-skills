import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const repoRoot = resolve(skillRoot, '../..');
const XF_ID = 'xf_operation_after_unsaved_executed_template_change';
const coverage = () => readFile(resolve(skillRoot, 'references/coverage.md'), 'utf8');
const section = (text, heading) => text.split('\n## ').find(part => part.startsWith(heading)) ?? '';

describe('coverage guide — prior session state (BCFR-6858 escape)', () => {
  it('asks what happened earlier in the same working instance before the feature action', async () => {
    const lens = section(await coverage(), 'Prior session state');
    expect(lens).toContain('clean saved open');
    expect(lens).toMatch(/unsaved template edit, not executed/i);
    expect(lens).toMatch(/unsaved template edit, then executed/i);
    expect(lens).toMatch(/added in this session/i);
    expect(lens).toMatch(/undo\/redo/i);
    expect(lens).toContain('BCFR-6858');
  });

  it('adds a dirty executed working instance row to the mode-state bank', async () => {
    const bank = section(await coverage(), 'Conditional mode-state bank');
    expect(bank).toMatch(/\| Dirty executed working instance \|/);
  });

  it('requires one E2E journey that builds its state in the session instead of from a prepared fixture', async () => {
    const journey = section(await coverage(), 'Journey sizing');
    expect(journey).toMatch(/builds its state in the session/i);
    expect(journey).toMatch(/prepared fixture/i);
  });

  it('points at a cross-functional pattern that exists in the knowledge corpus', async () => {
    expect(await coverage()).toContain(XF_ID);
    const article = await readFile(resolve(repoRoot, `knowledge/cross_functional/${XF_ID}.md`), 'utf8');
    expect(article).toContain(`pattern_id: ${XF_ID}`);
    expect(article).toContain('BCFR-6858');
  });
});
