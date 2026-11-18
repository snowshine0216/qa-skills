import { describe, expect, it } from 'vitest';
import {
  caseId,
  caseKey,
  isJobLevelTcId,
  isValidRunId,
  isValidTcId,
  jobLevelTcId,
  parseCaseKey,
  parseRunId,
  runId,
  sha8,
  slug,
} from '../ids.mjs';

describe('tcId', () => {
  it.each(['TC99187', 'TC99187_04', 'BCIN-152_01', 'BCIN-152', 'DE1-42_3'])('accepts full id %s', (id) => {
    expect(isValidTcId(id)).toBe(true);
  });

  it.each([
    '_04/_05',
    'TC99187_04/_05',
    'TC99187_*',
    'BCIN-152_01-06',
    'BCIN-152_01..06',
    'BCIN-152_01~_06',
    'tc99187',
    'bcin-152',
    '',
    null,
  ])('rejects shorthand or malformed %s', (id) => {
    expect(isValidTcId(id)).toBe(false);
  });

  it('builds and recognises the job-level tcId', () => {
    expect(jobLevelTcId('LibraryHomePage_WDIO')).toBe('LibraryHomePage_WDIO#job');
    expect(isJobLevelTcId('LibraryHomePage_WDIO#job', 'LibraryHomePage_WDIO')).toBe(true);
    expect(isJobLevelTcId('Other_WDIO#job', 'LibraryHomePage_WDIO')).toBe(false);
    expect(isValidTcId('LibraryHomePage_WDIO#job')).toBe(false);
  });
});

describe('caseKey', () => {
  it('joins adapter, job and tcId', () => {
    expect(caseKey('wdio-jenkins', 'LibraryHomePage_WDIO', 'TC99187_04')).toBe(
      'wdio-jenkins:LibraryHomePage_WDIO:TC99187_04',
    );
  });

  it('parses back into its parts', () => {
    expect(parseCaseKey('wdio-jenkins:LibraryHomePage_WDIO:TC99187_04')).toEqual({
      adapter: 'wdio-jenkins',
      job: 'LibraryHomePage_WDIO',
      tcId: 'TC99187_04',
    });
    expect(parseCaseKey('Bad Adapter:job:TC1')).toBeNull();
    expect(parseCaseKey('wdio-jenkins:job')).toBeNull();
  });
});

describe('runId', () => {
  it('omits the suffix for the first run of the day and adds -n after', () => {
    expect(runId('afternoon', '2026-11-20')).toBe('afternoon:2026-11-20');
    expect(runId('afternoon', '2026-11-20', 1)).toBe('afternoon:2026-11-20');
    expect(runId('afternoon', '2026-11-20', 2)).toBe('afternoon:2026-11-20-2');
  });

  it('parses and validates', () => {
    expect(parseRunId('afternoon:2026-11-20-2')).toEqual({ profile: 'afternoon', reviewDate: '2026-11-20', n: 2 });
    expect(parseRunId('reporteditor:2026-11-20')).toEqual({ profile: 'reporteditor', reviewDate: '2026-11-20', n: 1 });
    expect(isValidRunId('afternoon:2026-11-20-1')).toBe(false);
    expect(isValidRunId('afternoon:2026-13-01')).toBe(false);
    expect(isValidRunId('Afternoon:2026-11-20')).toBe(false);
    expect(isValidRunId('afternoon')).toBe(false);
  });
});

describe('caseId', () => {
  it('prefixes the caseKey with the runId', () => {
    expect(caseId('afternoon:2026-11-20', 'wdio-jenkins:LibraryHomePage_WDIO:TC99187_04')).toBe(
      'afternoon:2026-11-20:wdio-jenkins:LibraryHomePage_WDIO:TC99187_04',
    );
  });
});

describe('slug', () => {
  it('replaces characters outside [A-Za-z0-9_.-]', () => {
    expect(slug('afternoon:2026-11-20:wdio-jenkins:Job A:TC1#job')).toBe('afternoon_2026-11-20_wdio-jenkins_Job_A_TC1_job');
  });

  it('keeps ids up to 120 characters intact', () => {
    const id = 'a'.repeat(120);
    expect(slug(id)).toBe(id);
  });

  it('truncates past 120 characters with a sha8 suffix of the original id', () => {
    const id = `run:${'x'.repeat(200)}`;
    const out = slug(id);
    expect(out).toHaveLength(120);
    expect(out.endsWith(`_${sha8(id)}`)).toBe(true);
    expect(out).toMatch(/^[A-Za-z0-9_.-]+$/);
    expect(slug(`run:${'x'.repeat(199)}y`)).not.toBe(out);
  });

  it('sha8 is the first 8 hex chars of sha256', () => {
    expect(sha8('abc')).toBe('ba7816bf');
  });
});
