import { describe, it, expect } from 'vitest';
import { chmod, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { interpretJiraResult, runJiraCli, JIRA_RUN } = await import('../../lib/planner-artifacts/jiraCli.mjs');

describe('interpretJiraResult', () => {
  it('accepts a zero-exit result with output', () => {
    const out = interpretJiraResult({ status: 0, stdout: '{"fields":{}}', stderr: '' });
    expect(out).toEqual({ ok: true, stdout: '{"fields":{}}', reason: null });
  });

  it('reports the exit code and stderr on a non-zero exit', () => {
    const out = interpretJiraResult({
      status: 1,
      stdout: '',
      stderr: 'Error: unknown flag: --output\n',
    });
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('jira CLI exited 1: Error: unknown flag: --output');
  });

  it('reports a non-zero exit even when stderr is empty', () => {
    const out = interpretJiraResult({ status: 2, stdout: '', stderr: '' });
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('jira CLI exited 2');
  });

  it('distinguishes empty output from a successful fetch', () => {
    const out = interpretJiraResult({ status: 0, stdout: '', stderr: '' });
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('jira CLI returned empty output');
  });

  it('names the signal when the process was killed', () => {
    const out = interpretJiraResult({ status: null, signal: 'SIGKILL', stdout: '', stderr: '' });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain('SIGKILL');
    expect(out.reason).not.toContain('exited null');
  });

  it('reports a spawn error', () => {
    const out = interpretJiraResult({ error: new Error('ENOENT'), status: null, stdout: '' });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain('ENOENT');
  });

  it('reports a missing result rather than throwing', () => {
    expect(interpretJiraResult(undefined).ok).toBe(false);
    expect(interpretJiraResult(null).reason).toBe('jira CLI produced no result');
  });
});

describe('runJiraCli', () => {
  it('invokes the jira-cli skill wrapper, not the bare binary', () => {
    const calls = [];
    const outcome = runJiraCli(['issue', 'view', 'FEAT-1', '--raw'], {
      spawnSync: (cmd, args) => {
        calls.push({ cmd, args });
        return { status: 0, stdout: '{"ok":true}', stderr: '' };
      },
    });
    expect(outcome.ok).toBe(true);
    expect(calls[0].cmd).toBe('bash');
    expect(calls[0].args[0]).toBe(JIRA_RUN);
    expect(calls[0].args[0]).toMatch(/jira-cli\/scripts\/jira-run\.sh$/);
    expect(calls[0].args.slice(1)).toEqual(['issue', 'view', 'FEAT-1', '--raw']);
  });

  it('returns a failure reason instead of throwing when the wrapper blows up', () => {
    const outcome = runJiraCli(['issue', 'view', 'FEAT-1'], {
      spawnSync: () => {
        throw new Error('boom');
      },
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toContain('boom');
  });

  it('surfaces a real non-zero exit end to end through the wrapper', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-jiracli-'));
    const binDir = join(root, 'bin');
    await mkdir(binDir, { recursive: true });
    const jiraPath = join(binDir, 'jira');
    await writeFile(
      jiraPath,
      ['#!/usr/bin/env bash', 'echo "Error: unknown flag: --output" >&2', 'exit 1'].join('\n'),
      'utf8'
    );
    await chmod(jiraPath, 0o755);

    const original = { ...process.env };
    process.env.PATH = `${binDir}:${process.env.PATH || ''}`;
    process.env.JIRA_API_TOKEN = 'test-token';
    process.env.JIRA_BASE_URL = 'https://jira.test';
    try {
      const outcome = runJiraCli(['issue', 'view', 'FEAT-1', '--output', 'json']);
      expect(outcome.ok).toBe(false);
      expect(outcome.reason).toContain('unknown flag');
    } finally {
      process.env.PATH = original.PATH;
      if (original.JIRA_API_TOKEN === undefined) delete process.env.JIRA_API_TOKEN;
      else process.env.JIRA_API_TOKEN = original.JIRA_API_TOKEN;
      if (original.JIRA_BASE_URL === undefined) delete process.env.JIRA_BASE_URL;
      else process.env.JIRA_BASE_URL = original.JIRA_BASE_URL;
      await rm(root, { recursive: true, force: true });
    }
  });
});
