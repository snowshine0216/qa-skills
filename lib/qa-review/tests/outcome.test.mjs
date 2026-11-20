import { describe, expect, it } from 'vitest';
import {
  CLEARANCE_ATTRIBUTIONS,
  OUTCOME_EVENTS,
  attributionOf,
  baselineUpdatedOf,
  clearanceSettles,
  isHandVerdict,
  validateOutcome,
} from '../outcome.mjs';

const RUN_1 = 'reporteditor:2026-11-18';
const RUN_2 = 'reporteditor:2026-11-19';
const KEY = 'wdio-jenkins:Menubar:TC85654';
const CALL = `${RUN_1}:${KEY}`;
const SPEC = 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js';

const clearanceValue = (over = {}) => ({
  call: CALL,
  callClass: 'POSSIBLE PROD',
  failRun: RUN_1,
  passRun: RUN_2,
  failCommit: '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e',
  passCommit: '1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e',
  specChanged: [SPEC],
  productVersion: { from: '11.6.1100.01311', to: '11.6.1100.01311' },
  attribution: 'test-changed-only',
  ...over,
});

const outcome = (over = {}) => ({
  apiVersion: 'qa-review/v1',
  kind: 'Outcome',
  caseKey: KEY,
  settles: CALL,
  event: 'clearance',
  value: clearanceValue(),
  observedAt: '2026-11-19T05:00:00Z',
  source: { kind: 'review-run', ref: RUN_2 },
  ...over,
});

const hand = (value = {}, over = {}) => outcome({
  event: 'hand-verdict',
  value: { verdict: 'FAIL PRODUCT', when: '2026-11-18', ...value },
  source: { kind: 'person', ref: 'outcome add' },
  ...over,
});

const jiraLinked = (value = {}) => outcome({
  event: 'jira-linked',
  value: {
    jira: 'BCIN-10526', url: 'https://strategyagile.atlassian.net/browse/BCIN-10526', mode: 'filed', commented: false,
    approval: '2026-11-19T04:00:00Z', evidence: ['hand/tc85654/REPRO.md'], ...value,
  },
  source: { kind: 'areview-file', ref: 'session-c-1' },
});

const fixOpened = (value = {}) => outcome({
  event: 'fix-opened',
  value: {
    pr: 'https://github.com/mstr-kiai/web-dossier/pull/25357', branch: 'areview/reporteditor/TC85654', repo: 'web-dossier',
    specs: [SPEC], proposals: [{ kind: 'assertion', summary: 'expect the new label' }, { kind: 'flag', flag: 'timeout_increased', summary: 'wait 30 s' }],
    draft: true, ...value,
  },
  source: { kind: 'areview-fix', ref: 'session-d-1' },
});

describe('vocabularies', () => {
  it('names the six event kinds (fix-green reserved) and four attributions', () => {
    expect(OUTCOME_EVENTS).toEqual(['hand-verdict', 'jira-linked', 'clearance', 'known-promoted', 'fix-opened', 'fix-green']);
    expect(CLEARANCE_ATTRIBUTIONS).toEqual(['test-changed-only', 'product-changed-only', 'both', 'neither']);
  });

  it('isHandVerdict accepts the Test Bot verdicts only', () => {
    expect(['PASS', 'FAIL PRODUCT', 'FAIL SCRIPT', 'BLOCKED (owner stop)', 'INCONCLUSIVE (login)'].every(isHandVerdict)).toBe(true);
    expect(['pass', 'FAIL', 'BLOCKED', 'product', null].some(isHandVerdict)).toBe(false);
  });
});

describe('attributionOf (pure)', () => {
  const same = { from: '11.6.1', to: '11.6.1' };
  const moved = { from: '11.6.1', to: '11.6.2' };
  it.each([
    ['spec changed, product same', [SPEC], same, 'test-changed-only'],
    ['spec same, product changed', [], moved, 'product-changed-only'],
    ['both changed', [SPEC], moved, 'both'],
    ['neither changed', [], same, 'neither'],
    ['spec change unknown', null, same, null],
    ['product from unknown', [SPEC], { from: null, to: '11.6.1' }, null],
    ['product to unknown', [], { from: '11.6.1', to: null }, null],
    ['no product versions', [], null, null],
  ])('%s', (_, specChanged, productVersion, expected) => {
    expect(attributionOf(specChanged, productVersion)).toBe(expected);
  });
});

describe('clearanceSettles (pure)', () => {
  it.each([
    ['test-changed-only', 'POSSIBLE PROD', 'false-prod-call'],
    ['test-changed-only', 'SCRIPT', 'correct-call'],
    ['test-changed-only', 'IMAGE', null],
    ['both', 'POSSIBLE PROD', null],
    ['product-changed-only', 'SCRIPT', null],
    ['neither', 'POSSIBLE PROD', null],
    [null, 'POSSIBLE PROD', null],
  ])('%s on %s → %s', (attribution, callClass, expected) => {
    expect(clearanceSettles(attribution, callClass)).toBe(expected);
  });
});

describe('validateOutcome: valid examples', () => {
  it.each([
    ['clearance on an areview call', outcome()],
    ['clearance with unknown commits (attribution null)', outcome({ value: clearanceValue({ failCommit: null, specChanged: null, attribution: null }) })],
    ['clearance on a Grok call (settles null)', outcome({ settles: null, value: clearanceValue({ call: 'pipeline-tc:2026-11-17:Menubar:TC85654', failRun: 'grok:2026-11-17' }) })],
    ['hand verdict by a person', hand({ jira: 'BCIN-10526', note: 'reproduced on the dev env' })],
    ['hand verdict, settles null', hand({}, { settles: null })],
    ['hand verdict qualified', hand({ verdict: 'BLOCKED (owner stop)' })],
    ['known promoted', outcome({ event: 'known-promoted', value: { ref: 'K-0007', reason: 'acceptable' }, source: { kind: 'known-add', ref: 'K-0007' } })],
    ['jira-linked, filed', jiraLinked()],
    ['jira-linked, linked to an existing ticket', jiraLinked({ mode: 'linked-existing', commented: true })],
    ['fix-opened, draft PR', fixOpened()],
    ['fix-opened with a CI build', fixOpened({ ciBuild: 'https://ci.test/job/web_dossier_ci/job/X/7/' })],
    ['fix-green (reserved, shape only)', outcome({ event: 'fix-green', value: { pr: 'web-dossier#1' } })],
  ])('%s', (_, o) => {
    expect(validateOutcome(o).errors).toEqual([]);
  });
});

describe('validateOutcome: one failing example per rule', () => {
  it.each([
    ['not an object', null, /outcome: must be an object/],
    ['wrong apiVersion', outcome({ apiVersion: 'qa-review/v0' }), /^apiVersion/],
    ['wrong kind', outcome({ kind: 'Case' }), /^kind/],
    ['bad caseKey', outcome({ caseKey: 'Menubar:TC85654' }), /^caseKey/],
    ['unknown event', outcome({ event: 'owner-answer' }), /^event/],
    ['settles not a caseId', outcome({ settles: 'TC85654' }), /^settles/],
    ['settles another TC', outcome({ settles: `${RUN_1}:wdio-jenkins:Menubar:TC1` }), /^settles: must be a call on wdio-jenkins:Menubar:TC85654/],
    ['observedAt not UTC', outcome({ observedAt: '2026-11-19 05:00' }), /^observedAt/],
    ['source missing ref', outcome({ source: { kind: 'review-run' } }), /^source\.ref/],
    ['value not an object', outcome({ event: 'fix-green', value: null }), /^value: must be an object/],
    ['secret field', hand({ note: { value: 'pw', secret: true } }), /secret/],
    ['hand verdict outside the vocabulary', hand({ verdict: 'looks fine' }), /^value\.verdict/],
    ['hand when not a date', hand({ when: '18/11/2026' }), /^value\.when/],
    ['hand jira not a key', hand({ jira: 'see ticket' }), /^value\.jira/],
    ['hand note empty', hand({ note: '  ' }), /^value\.note/],
    ['known-promoted without a ref', outcome({ event: 'known-promoted', value: { reason: 'acceptable' } }), /^value\.ref/],
    ['jira-linked without a key', jiraLinked({ jira: 'x' }), /^value\.jira/],
    ['jira-linked with a registry id', jiraLinked({ jira: 'K-0007' }), /^value\.jira/],
    ['jira-linked url not the key', jiraLinked({ url: 'https://jira.test/browse/BCIN-1' }), /^value\.url/],
    ['jira-linked unknown mode', jiraLinked({ mode: 'created' }), /^value\.mode/],
    ['jira-linked commented not a boolean', jiraLinked({ commented: 'yes' }), /^value\.commented/],
    ['jira-linked without its approval', jiraLinked({ approval: undefined }), /^value\.approval/],
    ['jira-linked evidence not paths', jiraLinked({ evidence: 'hand/x/REPRO.md' }), /^value\.evidence/],
    ['fix-opened pr not a GitHub PR', fixOpened({ pr: 'web-dossier#1' }), /^value\.pr/],
    ['fix-opened without a branch', fixOpened({ branch: '' }), /^value\.branch/],
    ['fix-opened another repo', fixOpened({ repo: 'qa-skills' }), /^value\.repo/],
    ['fix-opened without specs', fixOpened({ specs: [] }), /^value\.specs/],
    ['fix-opened ciBuild not a URL', fixOpened({ ciBuild: 'build 7' }), /^value\.ciBuild/],
    ['fix-opened proposal without a summary', fixOpened({ proposals: [{ kind: 'assertion' }] }), /^value\.proposals\[0\]\.summary/],
    ['fix-opened not a draft', fixOpened({ draft: false }), /^value\.draft/],
    ['clearance passRun not a runId', outcome({ value: clearanceValue({ passRun: 'today' }) }), /^value\.passRun/],
    ['clearance failRun empty', outcome({ value: clearanceValue({ failRun: '' }) }), /^value\.failRun/],
    ['clearance commit not a sha', outcome({ value: clearanceValue({ passCommit: 'HEAD' }) }), /^value\.passCommit/],
    ['clearance specChanged not a list', outcome({ value: clearanceValue({ specChanged: SPEC }) }), /^value\.specChanged/],
    ['clearance productVersion missing', outcome({ value: clearanceValue({ productVersion: undefined, attribution: null }) }), /^value\.productVersion/],
    ['clearance attribution outside the enum', outcome({ value: clearanceValue({ attribution: 'spec-only' }) }), /^value\.attribution: must be one of/],
    ['clearance attribution disagreeing with its inputs', outcome({ value: clearanceValue({ attribution: 'both' }) }), /^value\.attribution: disagrees with specChanged and productVersion \(they give test-changed-only\)/],
    ['clearance without the call it is about', outcome({ value: clearanceValue({ call: undefined }) }), /^value\.call/],
    ['clearance call differs from settles', outcome({ value: clearanceValue({ call: `${RUN_2}:${KEY}` }) }), /^value\.call: must equal settles/],
    ['clearance callClass not a class', outcome({ value: clearanceValue({ callClass: 'prod' }) }), /^value\.callClass/],
  ])('%s', (_, o, pattern) => {
    const r = validateOutcome(o);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => pattern.test(e)), r.errors.join(' | ')).toBe(true);
  });
});

// T22b (SPEC-outcomes "Baseline updated"): an IMAGE call's clearance may carry the Spectre baseline
// records of its failing shots. Spectre test ids only increase: baselineTestId >= failTestId = the
// baseline was set at or after the failure.
describe('baselineUpdatedOf (pure)', () => {
  const shot = (failTestId, baselineTestId) => ({ key: `k-${failTestId}`, failTestId, baselineTestId, baselineUpdatedAt: baselineTestId ? '2026-11-19T01:00:00Z' : null });
  it.each([
    ['every shot set at or after the failure', [shot(100, 100), shot(101, 140)], true],
    ['one shot older than the failure', [shot(100, 120), shot(101, 90)], false],
    ['an older shot outranks an unknown one', [shot(100, 90), shot(101, null)], false],
    ['an unknown shot (record not read)', [shot(100, 120), shot(101, null)], null],
    ['no shots', [], null],
  ])('%s', (_, shots, expected) => expect(baselineUpdatedOf(shots)).toBe(expected));
});

describe('validateOutcome: clearance value.baseline (T22b)', () => {
  const baseline = (over = {}) => ({ updated: true, shots: [{ key: 'wdio_ci-reset-tc1-a-linux-chrome-1000-800px', failTestId: 8129783, baselineTestId: 8129783, baselineUpdatedAt: '2026-11-19T01:00:00Z' }], ...over });
  const imageClearance = (b) => outcome({ value: clearanceValue({ callClass: 'IMAGE', baseline: b }) });

  it('accepts a baseline that agrees with its shots, and an unknown one', () => {
    expect(validateOutcome(imageClearance(baseline())).ok).toBe(true);
    expect(validateOutcome(imageClearance(baseline({ updated: null, shots: [] }))).ok).toBe(true);
    expect(validateOutcome(imageClearance(baseline({ updated: null, shots: [{ key: null, failTestId: 5, baselineTestId: null, baselineUpdatedAt: null }] }))).ok).toBe(true);
  });

  it.each([
    ['not an object', 'yes', /^value\.baseline: must be/],
    ['updated disagreeing with its shots', { updated: false, shots: [{ key: 'k', failTestId: 5, baselineTestId: 9, baselineUpdatedAt: '2026-11-19T01:00:00Z' }] }, /^value\.baseline\.updated: disagrees with its shots \(they give true\)/],
    ['a shot without a failing test id', { updated: null, shots: [{ key: 'k', failTestId: null, baselineTestId: null, baselineUpdatedAt: null }] }, /^value\.baseline\.shots\[0\]\.failTestId/],
    ['a baseline test id that is not an integer', { updated: null, shots: [{ key: 'k', failTestId: 5, baselineTestId: '9', baselineUpdatedAt: null }] }, /^value\.baseline\.shots\[0\]\.baselineTestId/],
    ['an updatedAt that is not a timestamp', { updated: true, shots: [{ key: 'k', failTestId: 5, baselineTestId: 9, baselineUpdatedAt: 'yesterday' }] }, /^value\.baseline\.shots\[0\]\.baselineUpdatedAt/],
    ['more than three shots', { updated: null, shots: [1, 2, 3, 4].map((n) => ({ key: 'k', failTestId: n, baselineTestId: null, baselineUpdatedAt: null })) }, /^value\.baseline\.shots: at most 3/],
  ])('rejects %s', (_, b, pattern) => {
    const r = validateOutcome(imageClearance(b));
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(pattern);
  });

  it('only a clearance on an IMAGE call may carry it', () => {
    const r = validateOutcome(outcome({ value: clearanceValue({ baseline: baseline() }) }));
    expect(r.errors[0]).toMatch(/^value\.baseline: only an IMAGE call's clearance carries it/);
  });
});
