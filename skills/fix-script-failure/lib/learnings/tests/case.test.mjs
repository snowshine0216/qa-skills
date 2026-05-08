import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { writeCase, buildCaseId } from '../case.mjs';

let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cases-test-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('buildCaseId', () => {
  it('formats <date>__<TC>__<status>__<sha7>', () => {
    const id = buildCaseId({ date: '2026-05-07', tcId: 'TC86187', status: 'PASS', commitSha: 'e06b39ec' });
    expect(id).toBe('2026-05-07__TC86187__PASS__e06b39e');
  });

  it('truncates the sha to 7 chars', () => {
    const id = buildCaseId({ date: '2026-05-07', tcId: 'TC1', status: 'FAIL', commitSha: 'abcdef0123456789' });
    expect(id).toBe('2026-05-07__TC1__FAIL__abcdef0');
  });
});

describe('writeCase', () => {
  it('writes a case file under cases/<id>.md', () => {
    const file = writeCase(root, {
      date: '2026-05-07',
      tcId: 'TC86187',
      status: 'PASS',
      commitSha: 'e06b39ec',
      specFile: 'reportEditor/foo.spec.js',
      iterations: 2,
      matchedPattern: 'non-determinism/value-swap-flip',
      verifySignal: '',
      errorMsg: 'Expected 12/19/1941 received 7/11/1969',
      diffSummary: 'Inserted sortAscendingRowsDropZoneForAttribute step.',
    });
    expect(existsSync(file)).toBe(true);
    const content = readFileSync(file, 'utf8');
    expect(content).toContain('id: 2026-05-07__TC86187__PASS__e06b39e');
    expect(content).toContain('matched_pattern: non-determinism/value-swap-flip');
    expect(content).toContain('# Error');
    expect(content).toContain('Expected 12/19/1941');
  });

  it('overwrites idempotently when called twice with same id', () => {
    const args = {
      date: '2026-05-07', tcId: 'TC1', status: 'PASS', commitSha: 'aaaaaaab',
      specFile: 'a.spec.js', iterations: 0, matchedPattern: '', verifySignal: '',
      errorMsg: 'first', diffSummary: 'd1',
    };
    const f1 = writeCase(root, args);
    const f2 = writeCase(root, { ...args, errorMsg: 'second' });
    expect(f1).toBe(f2);
    expect(readFileSync(f2, 'utf8')).toContain('second');
  });
});
