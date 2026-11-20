import { describe, expect, it } from 'vitest';
import { FIX_REPO, JIRA_LINK_MODES, fixOpenedErrors, isGithubPr, isJiraKey, jiraLinkedErrors } from '../actionOutcome.mjs';

const SPEC = 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js';

const jira = (over = {}) => ({
  jira: 'BCIN-10526', url: 'https://strategyagile.atlassian.net/browse/BCIN-10526', mode: 'filed', commented: false,
  approval: '2026-11-19T04:00:00Z', evidence: ['hand/tc85654/REPRO.md'], ...over,
});

const fix = (over = {}) => ({
  pr: 'https://github.com/mstr-kiai/web-dossier/pull/25357', branch: 'areview/reporteditor/TC85654', repo: 'web-dossier',
  specs: [SPEC], proposals: [{ kind: 'assertion', summary: 'expect the new label' }, { kind: 'flag', flag: 'timeout_increased', summary: 'wait 30 s' }],
  draft: true, ...over,
});

describe('vocabularies and key / URL checks', () => {
  it('names the link modes and the fix repo', () => {
    expect(JIRA_LINK_MODES).toEqual(['filed', 'linked-existing']);
    expect(FIX_REPO).toBe('web-dossier');
  });

  it('isJiraKey takes Jira keys only (no registry id, no "prod")', () => {
    expect(['BCIN-1234', 'DE2-7'].every(isJiraKey)).toBe(true);
    expect(['K-0007', 'bcin-1', 'PROD-1', 'BCIN', null].some(isJiraKey)).toBe(false);
  });

  it('isGithubPr takes https://github.com/<owner>/<repo>/pull/<n> only', () => {
    expect(isGithubPr('https://github.com/mstr-kiai/web-dossier/pull/567')).toBe(true);
    expect(['web-dossier#1', 'https://evil.test/a/b/pull/1', 'http://github.com/a/b/pull/1', 'https://github.com/a/b/pull/x'].some(isGithubPr)).toBe(false);
  });
});

describe('jiraLinkedErrors (jira-linked value, F4 writes it)', () => {
  it.each([
    ['filed', jira()],
    ['linked to an existing ticket, commented', jira({ mode: 'linked-existing', commented: true })],
  ])('accepts %s', (_, v) => expect(jiraLinkedErrors(v)).toEqual([]));

  it.each([
    ['without a key', jira({ jira: 'x' }), /^value\.jira/],
    ['with a registry id', jira({ jira: 'K-0007' }), /^value\.jira/],
    ['url not the key', jira({ url: 'https://jira.test/browse/BCIN-1' }), /^value\.url/],
    ['url not https', jira({ url: 'http://strategyagile.atlassian.net/browse/BCIN-10526' }), /^value\.url/],
    ['unknown mode', jira({ mode: 'created' }), /^value\.mode/],
    ['commented not a boolean', jira({ commented: 'yes' }), /^value\.commented/],
    ['without its approval', jira({ approval: undefined }), /^value\.approval/],
    ['evidence not paths', jira({ evidence: 'hand/x/REPRO.md' }), /^value\.evidence/],
  ])('refuses %s', (_, v, pattern) => expect(jiraLinkedErrors(v).some((e) => pattern.test(e))).toBe(true));
});

describe('fixOpenedErrors (fix-opened value, F5 writes it)', () => {
  it.each([
    ['a draft PR', fix()],
    ['with a CI build (http Jenkins)', fix({ ciBuild: 'http://ci.test/job/web_dossier_ci/job/X/7/' })],
    ['without proposals', fix({ proposals: [] })],
  ])('accepts %s', (_, v) => expect(fixOpenedErrors(v)).toEqual([]));

  it.each([
    ['pr not a GitHub PR', fix({ pr: 'web-dossier#1' }), /^value\.pr/],
    ['without a branch', fix({ branch: '' }), /^value\.branch/],
    ['another repo', fix({ repo: 'qa-skills' }), /^value\.repo/],
    ['without specs', fix({ specs: [] }), /^value\.specs/],
    ['ciBuild not a URL', fix({ ciBuild: 'build 7' }), /^value\.ciBuild/],
    ['proposals not a list', fix({ proposals: 'x' }), /^value\.proposals/],
    ['a proposal without a summary', fix({ proposals: [{ kind: 'assertion' }] }), /^value\.proposals\[0\]\.summary/],
    ['a proposal with an empty flag', fix({ proposals: [{ kind: 'flag', flag: '', summary: 's' }] }), /^value\.proposals\[0\]\.flag/],
    ['not a draft', fix({ draft: false }), /^value\.draft/],
  ])('refuses %s', (_, v, pattern) => expect(fixOpenedErrors(v).some((e) => pattern.test(e))).toBe(true));
});
