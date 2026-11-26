import { describe, expect, it } from 'vitest';
import { toPublic } from '../redact.mjs';
import { validateRunSummary } from '../summary.mjs';
import { edited, loadSummary } from './fixtures/exampleRun.mjs';

const summary = loadSummary();

describe('validateRunSummary: optional pipeline and round fields (SPEC D1, D2)', () => {
  const round = { pipeline: 'grid', platformVersion: '11.6.1200.0167', roundId: 'grid@11.6.1200.0167', pending: [{ job: 'A', build: 3, reason: 'building', startedAt: 1 }], stragglers: [{ job: 'S', reason: 'no-version' }] };
  it('accepts a summary with every new field, and every case entry with view and pipeline', () => {
    const next = edited(summary, (s) => { Object.assign(s, round); s.cases.forEach((c) => { c.view = 'Grid'; c.pipeline = 'grid'; }); });
    expect(validateRunSummary(next).errors).toEqual([]);
  });

  it('accepts the example summary without them (old runs)', () => {
    expect(validateRunSummary(summary).errors).toEqual([]);
  });

  it.each([
    [{ pipeline: '' }, 'pipeline'],
    [{ platformVersion: 7 }, 'platformVersion'],
    [{ roundId: '' }, 'roundId'],
    [{ pending: 'x' }, 'pending'],
    [{ stragglers: {} }, 'stragglers'],
  ])('rejects %j', (patch, path) => {
    expect(validateRunSummary(edited(summary, (s) => { Object.assign(s, patch); })).errors.join('\n')).toContain(`${path}:`);
  });

  it('rejects a case entry with an empty view or pipeline', () => {
    expect(validateRunSummary(edited(summary, (s) => { s.cases[0].view = ''; })).errors.join('\n')).toContain('cases[0].view');
    expect(validateRunSummary(edited(summary, (s) => { s.cases[0].pipeline = 3; })).errors.join('\n')).toContain('cases[0].pipeline');
  });

  it('platformVersion and roundId may be null (a run with no round)', () => {
    expect(validateRunSummary(edited(summary, (s) => { s.platformVersion = null; s.roundId = null; })).errors).toEqual([]);
  });
});

describe('validateRunSummary: valid examples', () => {
  it('accepts the example run summary and its public form', () => {
    expect(validateRunSummary(summary)).toEqual({ ok: true, errors: [] });
    expect(validateRunSummary(toPublic(summary))).toEqual({ ok: true, errors: [] });
  });

  it('accepts a second run on the same day', () => {
    const second = edited(summary, (s) => {
      s.runId = 'afternoon:2026-11-20-2';
      s.cases.forEach((c) => { c.caseId = c.caseId.replace('afternoon:2026-11-20:', 'afternoon:2026-11-20-2:'); });
      s.patternNotes = [];
      s.handoff = { qaTest: [], fix: [], diagnose: [], jira: [] };
    });
    expect(validateRunSummary(second).errors).toEqual([]);
  });

  it('accepts a case entry without actions (summaries written before F3)', () => {
    expect(validateRunSummary(edited(summary, (s) => { delete s.cases[0].actions; })).errors).toEqual([]);
  });

  it('accepts every ticket and fix state (SPEC-actions F3)', () => {
    const states = (ticket, fix) => edited(summary, (s) => { s.cases[0].actions = { ticket: { state: ticket }, fix: { state: fix } }; });
    const tickets = ['not-needed', 'pending-hand', 'awaiting-approval', 'approved', 'filed', 'linked', 'failed'];
    const fixes = ['not-needed', 'held', 'awaiting-approval', 'approved', 'proposal-only', 'draft-pr', 'failed', 'fixed'];
    tickets.forEach((t) => expect(validateRunSummary(states(t, 'not-needed')).errors).toEqual([]));
    fixes.forEach((f) => expect(validateRunSummary(states('not-needed', f)).errors).toEqual([]));
  });

  it('accepts an undecided case entry (decidedBy null, pending judgment)', () => {
    const pending = edited(summary, (s) => { s.cases[1] = { ...s.cases[1], class: 'NOT ASSESSED', decidedBy: null, handTo: null }; });
    expect(validateRunSummary(pending).errors).toEqual([]);
  });

  it('returns a frozen result and never throws on junk', () => {
    expect(Object.isFrozen(validateRunSummary(summary))).toBe(true);
    expect(validateRunSummary(null)).toEqual({ ok: false, errors: ['summary: must be an object'] });
    expect(validateRunSummary(edited(summary, (s) => { s.jobs = 'x'; s.cases = 3; })).ok).toBe(false);
  });

  it('does not mutate the summary', () => {
    const before = structuredClone(summary);
    validateRunSummary(summary);
    expect(summary).toEqual(before);
  });
});

describe('validateRunSummary: breaking one invariant fails exactly that validation', () => {
  it.each([
    ['wrong apiVersion', (s) => { s.apiVersion = 'v1'; }, 'apiVersion: must be "qa-review/v1"'],
    ['wrong kind', (s) => { s.kind = 'Summary'; }, 'kind: must be "RunSummary"'],
    ['malformed runId', (s) => { s.runId = 'afternoon-2026-11-20'; }, 'runId: must be <profile>:<reviewDate>[-n]'],
    ['profile disagrees with runId', (s) => { s.profile = 'reporteditor'; }, 'profile: must match runId'],
    ['reviewDate disagrees with runId', (s) => { s.reviewDate = '2026-11-19'; }, 'reviewDate: must match runId'],
    ['bad adapter id', (s) => { s.adapter = 'WDIO Jenkins'; }, 'adapter: must match ^[a-z0-9-]+$'],
    ['missing timeZone', (s) => { delete s.timeZone; }, 'timeZone: must be a non-empty string'],
    ['generatedAt not ISO UTC', (s) => { s.generatedAt = '2026-11-20 10:10'; }, 'generatedAt: must be ISO-8601 UTC'],
    ['counts.overall not the number of jobs', (s) => { s.counts.overall = 5; }, 'counts.overall: must equal the number of jobs (4)'],
    ['negative count', (s) => { s.counts.running = -1; }, 'counts.running: must be a non-negative integer'],
    ['failed+unstable disagrees with distinct failed jobs', (s) => { s.counts.failed = 2; s.counts.notAssessed = 0; }, 'counts: distinct failed jobs among cases (2) must equal failed + unstable (3)'],
    ['caseId not under runId', (s) => { s.cases[1].caseId = s.cases[1].caseId.replace('afternoon:2026-11-20', 'afternoon:2026-11-19'); }, 'cases[1].caseId: must start with "afternoon:2026-11-20:"'],
    ['failed job without a case', (s) => { s.cases = s.cases.slice(0, 3); }, 'jobs[2]: failed job ReportEditor_WDIO has no case'],
    ['secret present', (s) => { s.environment.token = { value: 'x', source: 'spectre', secret: true }; }, 'environment.token: secret field in a summary'],
    ['unknown class token', (s) => { s.cases[0].class = 'Possible prod failure'; }, 'cases[0].class: must be one of'],
    ['KNOWN without ref', (s) => { s.cases[2].knownRef = null; }, 'cases[2].knownRef: KNOWN requires'],
    ['shorthand tcId', (s) => { s.cases[0].tcId = 'TC99187_*'; }, 'cases[0].tcId: must be a full TC id'],
    ['handTo mismatch', (s) => { s.cases[0].handTo = 'fix'; }, 'cases[0].handTo: fix requires class SCRIPT'],
    ['decidedBy outside the families', (s) => { s.cases[0].decidedBy = 'bot'; }, 'cases[0].decidedBy: family must be'],
    ['build not a number', (s) => { s.cases[0].build = '812'; }, 'cases[0].build: must be a positive integer'],
    ['job state outside enum', (s) => { s.jobs[3].state = 'green'; }, 'jobs[3].state: must be one of'],
    ['job without a name', (s) => { s.jobs[3].job = ''; }, 'jobs[3].job: must be a non-empty string'],
    ['missing quality block', (s) => { delete s.quality; }, 'quality: must be an object'],
    ['missing environment block', (s) => { s.environment = null; }, 'environment: must be an object'],
    ['sources not an array', (s) => { s.sources = {}; }, 'sources: must be an array'],
    ['phase outside enum', (s) => { s.phases[0].name = 'fetch'; }, 'phases[0].name: must be one of'],
    ['phase time not ISO', (s) => { s.phases[0].endedAt = 'later'; }, 'phases[0].endedAt: must be ISO-8601 UTC'],
    ['handoff list missing', (s) => { delete s.handoff.jira; }, 'handoff.jira: must be an array of caseIds'],
    ['rendered sha256 malformed', (s) => { s.rendered.sha256 = 'abc'; }, 'rendered.sha256: must be a sha256 hex digest'],
    ['actions not { ticket, fix }', (s) => { s.cases[0].actions = 'none'; }, 'cases[0].actions: must be { ticket, fix }'],
    ['ticket state outside the enum', (s) => { s.cases[0].actions.ticket.state = 'draft-pr'; }, 'cases[0].actions.ticket.state: must be one of'],
    ['fix state outside the enum', (s) => { s.cases[1].actions.fix.state = 'filed'; }, 'cases[1].actions.fix.state: must be one of'],
    ['action ref empty', (s) => { s.cases[1].actions.fix = { state: 'draft-pr', ref: '' }; }, 'cases[1].actions.fix.ref: must be a non-empty string when present'],
    ['action reason not text', (s) => { s.cases[1].actions.fix = { state: 'held', reason: 3 }; }, 'cases[1].actions.fix.reason: must be a non-empty string when present'],
    ['action with an unknown key', (s) => { s.cases[1].actions.fix = { state: 'held', why: 'x' }; }, 'cases[1].actions.fix: unknown key why'],
  ])('%s', (_, edit, expected) => {
    const res = validateRunSummary(edited(summary, edit));
    expect(res.ok).toBe(false);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain(expected);
  });

  it('a job-level case must be NOT ASSESSED or ENV', () => {
    const res = validateRunSummary(edited(summary, (s) => { s.cases[3].class = 'SCRIPT'; }));
    expect(res.errors).toContain('cases[3].class: a job-level case must be NOT ASSESSED or ENV');
  });

  // Owner 2026-11-18 (T6): a pipeline failure on a job (e.g. a MultiJob that cannot trigger a child)
  // is understood, so an ENV job-level case counts as a failed job, not as not assessed.
  it('accepts an ENV job-level case and counts its job as failed', () => {
    const res = validateRunSummary(edited(summary, (s) => {
      s.cases[3].class = 'ENV';
      s.counts.failed += 1;
      s.counts.notAssessed -= 1;
    }));
    expect(res).toEqual({ ok: true, errors: [] });
  });
});
