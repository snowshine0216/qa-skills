import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  parseJiraBaseUrlFromEnvText,
  resolveJiraBaseUrl,
  JIRA_BASE_URL_FALLBACK,
} from '../../lib/report-review/resolve_jira_base_url.mjs';

describe('parseJiraBaseUrlFromEnvText', () => {
  it('reads JIRA_SERVER', () => {
    expect(parseJiraBaseUrlFromEnvText('JIRA_SERVER=https://jira.corp.com\n')).toBe(
      'https://jira.corp.com',
    );
  });

  it('reads JIRA_BASE_URL', () => {
    // The bug: only JIRA_SERVER was accepted, but this repo's .env defines
    // JIRA_BASE_URL, so resolution fell through to the placeholder host and every
    // defect link in the generated report pointed at jira.example.com.
    expect(parseJiraBaseUrlFromEnvText('JIRA_BASE_URL=https://strategyagile.atlassian.net\n')).toBe(
      'https://strategyagile.atlassian.net',
    );
  });

  it('prefers JIRA_SERVER when both keys are present', () => {
    const text = 'JIRA_BASE_URL=https://second.example.com\nJIRA_SERVER=https://first.example.com\n';
    expect(parseJiraBaseUrlFromEnvText(text)).toBe('https://first.example.com');
  });

  it('strips surrounding quotes and a trailing slash', () => {
    expect(parseJiraBaseUrlFromEnvText('JIRA_BASE_URL="https://q.example.com/"')).toBe(
      'https://q.example.com',
    );
    expect(parseJiraBaseUrlFromEnvText("JIRA_BASE_URL='https://s.example.com'")).toBe(
      'https://s.example.com',
    );
  });

  it('ignores commented-out and unrelated keys', () => {
    const text = '# JIRA_BASE_URL=https://commented.example.com\nOTHER_JIRA_BASE_URL=https://x.com\n';
    expect(parseJiraBaseUrlFromEnvText(text)).toBeNull();
  });

  it('ignores an empty assignment', () => {
    expect(parseJiraBaseUrlFromEnvText('JIRA_BASE_URL=\n')).toBeNull();
  });

  it('returns null for empty or non-string input', () => {
    expect(parseJiraBaseUrlFromEnvText('')).toBeNull();
    expect(parseJiraBaseUrlFromEnvText(null)).toBeNull();
  });
});

describe('resolveJiraBaseUrl', () => {
  let dir;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'jira-base-url-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('prefers the JIRA_SERVER environment variable above all files', () => {
    writeFileSync(join(dir, '.env'), 'JIRA_BASE_URL=https://from-file.example.com\n');
    const resolved = resolveJiraBaseUrl({
      env: { JIRA_SERVER: 'https://from-env.example.com/' },
      envFilePaths: [join(dir, '.env')],
    });
    expect(resolved).toBe('https://from-env.example.com');
  });

  it('accepts the JIRA_BASE_URL environment variable', () => {
    const resolved = resolveJiraBaseUrl({
      env: { JIRA_BASE_URL: 'https://from-env.example.com' },
      envFilePaths: [],
    });
    expect(resolved).toBe('https://from-env.example.com');
  });

  it('reads JIRA_BASE_URL from an env file when no variable is set', () => {
    writeFileSync(join(dir, '.env'), 'JIRA_BASE_URL=https://strategyagile.atlassian.net\n');
    const resolved = resolveJiraBaseUrl({ env: {}, envFilePaths: [join(dir, '.env')] });
    expect(resolved).toBe('https://strategyagile.atlassian.net');
  });

  it('uses the first env file that yields a value', () => {
    mkdirSync(join(dir, 'a'));
    mkdirSync(join(dir, 'b'));
    writeFileSync(join(dir, 'a', '.env'), 'UNRELATED=1\n');
    writeFileSync(join(dir, 'b', '.env'), 'JIRA_BASE_URL=https://second.example.com\n');
    const resolved = resolveJiraBaseUrl({
      env: {},
      envFilePaths: [join(dir, 'a', '.env'), join(dir, 'b', '.env')],
    });
    expect(resolved).toBe('https://second.example.com');
  });

  it('skips env files that do not exist', () => {
    writeFileSync(join(dir, '.env'), 'JIRA_BASE_URL=https://real.example.com\n');
    const resolved = resolveJiraBaseUrl({
      env: {},
      envFilePaths: [join(dir, 'missing', '.env'), join(dir, '.env')],
    });
    expect(resolved).toBe('https://real.example.com');
  });

  it('falls back to the placeholder only when nothing resolves', () => {
    const resolved = resolveJiraBaseUrl({ env: {}, envFilePaths: [join(dir, 'nope.env')] });
    expect(resolved).toBe(JIRA_BASE_URL_FALLBACK);
  });
});
