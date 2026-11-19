// The golden example run validates end to end, and breaking any one
// invariant makes exactly that validation fail.
import { describe, expect, it } from 'vitest';
import { hasSecret, slug, toPublic, validateCase, validateRunSummary } from '../index.mjs';
import { edited, loadCases, loadSummary } from './fixtures/exampleRun.mjs';

const summary = loadSummary();
const cases = loadCases();

describe('example run: end to end', () => {
  it('has a case file for every summary case, named slug(caseId).json', () => {
    expect(cases.map(({ name }) => name).toSorted()).toEqual(
      summary.cases.map((c) => `${slug(c.caseId)}.json`).toSorted(),
    );
  });

  it('every case and the summary validate', () => {
    expect(cases.map(({ kase }) => validateCase(kase).errors)).toEqual(cases.map(() => []));
    expect(validateRunSummary(summary).errors).toEqual([]);
  });

  it('summary entries agree with their case files', () => {
    const byId = new Map(cases.map(({ kase }) => [kase.caseId, kase]));
    summary.cases.forEach((entry) => {
      const kase = byId.get(entry.caseId);
      expect([entry.caseKey, entry.tcId, entry.job, entry.build]).toEqual([kase.caseKey, kase.tcId, kase.job, kase.build.number]);
      expect([entry.class, entry.knownRef, entry.decidedBy, entry.handTo]).toEqual([
        kase.decision.class, kase.decision.knownRef, kase.decision.decidedBy, kase.decision.handTo,
      ]);
    });
  });

  it('covers POSSIBLE PROD with STR, SCRIPT, KNOWN, a job-level NOT ASSESSED case and an unresolved object GUID', () => {
    const classes = cases.map(({ kase }) => kase.decision.class).toSorted();
    expect(classes).toEqual(['KNOWN', 'NOT ASSESSED', 'POSSIBLE PROD', 'SCRIPT']);
    expect(cases.some(({ kase }) => kase.tcId.endsWith('#job'))).toBe(true);
    expect(cases.some(({ kase }) => kase.decision.class !== 'NOT ASSESSED' && 'unresolved' in kase.object.guid)).toBe(true);
  });

  it('the POSSIBLE PROD excerpt carries a real console frame with angle brackets', () => {
    const prod = cases.find(({ kase }) => kase.tcId === 'TC99187_04').kase;
    expect(prod.excerpt).toContain('at <Jasmine>');
    expect(validateCase(prod).errors).toEqual([]);
  });

  it('cases carry the secret password; the summary on disk is already public', () => {
    expect(cases.every(({ kase }) => kase.account.password.secret === true)).toBe(true);
    expect(hasSecret(summary)).toBe(false);
    expect(toPublic(summary)).toEqual(summary);
    expect(JSON.stringify(cases.map(({ kase }) => toPublic(kase)))).not.toContain('dummy-pass');
  });

  it('uses only role placeholder accounts', () => {
    const users = cases.flatMap(({ kase }) => Object.values(kase.account).filter((f) => 'value' in f && !f.secret).map((f) => f.value));
    expect(users.every((u) => /^[a-z]+-(user|admin)$/.test(u))).toBe(true);
  });
});

const prodIndex = cases.findIndex(({ kase }) => kase.tcId === 'TC99187_04');

describe('example run: each broken invariant fails exactly that validation', () => {
  const caseBreaks = [
    ['placeholder', (c) => { c.expected.value = 'Expect <widget>'; }, 'expected.value: contains an angle-bracket placeholder'],
    ['bad GUID', (c) => { c.object.guid.value = 'not-a-guid'; }, 'object.guid: GUID must be 32 hex characters'],
    ['openUrl without inputs', (c) => { c.baseUrl = { unresolved: 'need base URL' }; }, 'openUrl: resolved only when'],
    ['evidence escape', (c) => { c.evidence[0].path = '../console.txt'; }, 'evidence[0].path: must be relative'],
    ['decision versions', (c) => { c.decision.versions.judge = null; }, 'decision.versions.judge: required for llm:/guardrail:'],
  ];

  it.each(caseBreaks)('case: %s', (_, edit, expected) => {
    const broken = edited(cases[prodIndex].kase, edit);
    const results = cases.map(({ kase }, i) => validateCase(i === prodIndex ? broken : kase));
    expect(results.map((r) => r.ok)).toEqual(cases.map((_c, i) => i !== prodIndex));
    expect(results[prodIndex].errors).toHaveLength(1);
    expect(results[prodIndex].errors[0]).toContain(expected);
    expect(validateRunSummary(summary).ok).toBe(true);
  });

  const summaryBreaks = [
    ['overall count', (s) => { s.counts.overall = 3; }, 'counts.overall'],
    ['failed + unstable', (s) => { s.counts.unstable = 0; s.counts.passed = 2; }, 'counts: distinct failed jobs'],
    ['caseId prefix', (s) => { s.cases[0].caseId = `x:${s.cases[0].caseId}`; }, 'cases[0].caseId: must start with'],
    ['failed job has a case', (s) => { s.jobs[3].state = 'unstable'; }, 'jobs[3]: unstable job Subscription_WDIO has no case'],
    ['no secret', (s) => { s.cases[0].password = { value: 'dummy-pass', source: 'console:L41', secret: true }; }, 'cases[0].password: secret field'],
  ];

  it.each(summaryBreaks)('summary: %s', (_, edit, expected) => {
    const res = validateRunSummary(edited(summary, edit));
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain(expected);
    expect(cases.every(({ kase }) => validateCase(kase).ok)).toBe(true);
  });
});
