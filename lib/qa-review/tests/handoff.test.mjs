import { describe, expect, it } from 'vitest';
import { APPROVAL_FOR, GATE_REQUIREMENTS, HANDOFF_TARGETS, validateApproval, validatePacket } from '../handoff.mjs';

const RUN = 'reporteditor:2026-11-18';
const CASE_A = `${RUN}:wdio-jenkins:DerivedElements_WDIO:BCIN-152_01`;
const CASE_B = `${RUN}:wdio-jenkins:DerivedElements_WDIO:BCIN-152_02`;

const body = (over = {}) => ({
  notes: 'Grid total is wrong on every attempt.',
  steps: ['Open https://lib.test/app/ABC as {{login}}', '1. Open the grid', '2. Expect total 42'],
  expect: 'total 42',
  actual: 'total 41',
  authoredBy: 'llm:DerivedElements_WDIO#23:9f3c2a1b',
  ...over,
});

const packet = (over = {}) => ({
  apiVersion: 'qa-review/v1',
  kind: 'HandoffPacket',
  runId: RUN,
  target: 'diagnose',
  caseIds: [CASE_A, CASE_B],
  representative: CASE_A,
  gate: { required: ['hand-product', 'owner-approval'], satisfied: ['hand-product'] },
  allowedActions: ['dossierPage.open()', 'gridPage.clickCell(\'Total\')'],
  needsPermission: [{ step: 4, action: 'reportPage.clickButton(\'Save\')' }],
  mode: null,
  body: body(),
  createdAt: '2026-11-18T05:00:00Z',
  ...over,
});

// SPEC-hand-check F1 shape (b): the script's own REST setup, run by hand-setup.sh.
const SETUP = { recipe: 'custom-app.create', args: { body: { call: 'getCustomAppBody', module: 'tests/wdio/constants/customApp/customAppBody.js', args: { version: 'v1', name: 'x' } } }, source: 'spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L48' };
const CLEANUP = { recipe: 'custom-app.delete', args: {}, source: 'spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L28' };

const approval = (over = {}) => ({
  apiVersion: 'qa-review/v1',
  kind: 'Approval',
  caseId: CASE_A,
  for: 'diagnose',
  note: 'yes, diagnose the grid total',
  approvedAt: '2026-11-18T06:00:00Z',
  by: 'owner',
  ...over,
});

describe('vocabularies', () => {
  it('names the four targets, two gate requirements and four approval kinds', () => {
    expect(HANDOFF_TARGETS).toEqual(['qa-test', 'diagnose', 'fix', 'jira']);
    expect(GATE_REQUIREMENTS).toEqual(['hand-product', 'owner-approval']);
    expect(APPROVAL_FOR).toEqual(['diagnose', 'jira', 'hand-action', 'fix']);
  });
});

describe('validatePacket: valid examples', () => {
  it.each([
    ['diagnose', packet()],
    ['qa-test without a gate', packet({ target: 'qa-test', gate: { required: [], satisfied: [] } })],
    ['fix plan-only', packet({ target: 'fix', mode: 'plan-only', gate: { required: [], satisfied: [] } })],
    ['fix approved-draft', packet({ target: 'fix', mode: 'approved-draft', gate: { required: [], satisfied: [] } })],
    ['jira', packet({ target: 'jira', gate: { required: ['hand-product', 'owner-approval'], satisfied: ['hand-product', 'owner-approval'] } })],
    ['no runId', (({ runId, ...rest }) => rest)(packet())],
    ['no permission steps', packet({ needsPermission: [], allowedActions: [] })],
    ['qa-test with setup and cleanup steps (SPEC-hand-check F1)', packet({ target: 'qa-test', gate: { required: [], satisfied: [] }, setup: [SETUP], cleanup: [CLEANUP] })],
  ])('accepts a %s packet', (_, p) => {
    expect(validatePacket(p)).toEqual({ ok: true, errors: [] });
  });
});

describe('validatePacket: one failing example per rule', () => {
  it.each([
    ['apiVersion', packet({ apiVersion: 'qa-review/v2' })],
    ['kind', packet({ kind: 'Packet' })],
    ['target', packet({ target: 'deploy' })],
    ['caseIds', packet({ caseIds: [] })],
    ['caseIds', packet({ caseIds: [CASE_A, CASE_A] })],
    ['caseIds[0]', packet({ caseIds: ['not a case id'], representative: 'not a case id' })],
    ['representative', packet({ representative: `${RUN}:wdio-jenkins:Other:TC1` })],
    ['gate.required', packet({ gate: { required: ['magic'], satisfied: [] } })],
    ['gate.satisfied', packet({ gate: { required: [], satisfied: ['owner-approval'] } })],
    ['gate', packet({ gate: null })],
    ['allowedActions', packet({ allowedActions: ['ok', 3] })],
    ['needsPermission[0].step', packet({ needsPermission: [{ step: 0, action: 'save' }] })],
    ['needsPermission[0].action', packet({ needsPermission: [{ step: 2, action: '' }] })],
    ['mode', packet({ target: 'fix', mode: null, gate: { required: [], satisfied: [] } })],
    ['mode', packet({ mode: 'plan-only' })],
    ['mode', packet({ target: 'fix', mode: 'implement', gate: { required: [], satisfied: [] } })],
    ['body.steps', packet({ body: body({ steps: 'Open it' }) })],
    ['createdAt', packet({ createdAt: '2026-11-18 05:00' })],
    ['runId', packet({ runId: 'Not A Run' })],
    ['caseIds[1]', packet({ caseIds: [CASE_A, `afternoon:2026-11-18:wdio-jenkins:J:TC1`] })],
    ['(public)', packet({ body: body({ secretish: { value: 'pw', source: 'console:L1', secret: true } }) })],
    ['setup', packet({ setup: SETUP })],
    ['setup[0].recipe', packet({ setup: [{ ...SETUP, recipe: '' }] })],
    ['setup[0].args', packet({ setup: [{ ...SETUP, args: [] }] })],
    ['setup[0].source', packet({ setup: [{ ...SETUP, source: 'somewhere' }] })],
    ['cleanup[0]', packet({ cleanup: ['delete it'] })],
  ])('rejects a bad %s', (path, p) => {
    const out = validatePacket(p);
    expect(out.ok).toBe(false);
    expect(out.errors.some((e) => e.startsWith(path))).toBe(true);
  });

  it('rejects a non-object', () => {
    expect(validatePacket(null)).toEqual({ ok: false, errors: ['packet: must be an object'] });
  });
});

describe('validateApproval', () => {
  it.each([
    ['diagnose', approval()],
    ['jira', approval({ for: 'jira' })],
    ['hand-action', approval({ for: 'hand-action' })],
    ['fix', approval({ for: 'fix' })],
    ['cluster', approval({ cluster: 'DerivedElements_WDIO#23:9f3c2a1b' })],
  ])('accepts a %s approval', (_, a) => {
    expect(validateApproval(a)).toEqual({ ok: true, errors: [] });
  });

  it.each([
    ['apiVersion', approval({ apiVersion: 'x' })],
    ['kind', approval({ kind: 'Grant' })],
    ['caseId', approval({ caseId: 'BCIN-152_01' })],
    ['for', approval({ for: 'deploy' })],
    ['note', approval({ note: '  ' })],
    ['approvedAt', approval({ approvedAt: 'yesterday' })],
    ['by', approval({ by: 'bot' })],
    ['cluster', approval({ cluster: '' })],
  ])('rejects a bad %s', (path, a) => {
    const out = validateApproval(a);
    expect(out.ok).toBe(false);
    expect(out.errors.some((e) => e.startsWith(path))).toBe(true);
  });

  it('rejects a non-object', () => {
    expect(validateApproval('x')).toEqual({ ok: false, errors: ['approval: must be an object'] });
  });
});
