import { it, expect } from 'vitest'

import { deriveRouteDecision } from '../../lib/run-planning/classify_input.mjs';

it('routes bug issue keys to issue_class', () => {
  const result = deriveRouteDecision({ rawInput: 'BCIN-5809', jiraIssueType: 'Bug' });
  expect(result.route_kind).toBe('issue_class');
  expect(result.run_key).toBe('BCIN-5809');
});

it('routes feature issue keys to reporter scope', () => {
  const result = deriveRouteDecision({ rawInput: 'BCIN-5809', jiraIssueType: 'Feature' });
  expect(result.route_kind).toBe('reporter_scope_single_key');
  expect(result.delegates_to).toBe(null);
});

it('routes release versions to release scope', () => {
  const result = deriveRouteDecision({ rawInput: '26.03' });
  expect(result.route_kind).toBe('reporter_scope_release');
  expect(result.run_key).toBe('release_26.03');
  expect(result.release_version).toBe('26.03');
  expect(result.release_scope).toBe(null);
});

it('adds scoped release run key when qa_owner targets current user', () => {
  const result = deriveRouteDecision({
    rawInput: '26.04',
    releaseVersion: '26.04',
    qaOwner: 'current_user',
  });
  expect(result.route_kind).toBe('reporter_scope_release');
  expect(result.run_key).toMatch(/^release_26\.04__scope_[a-f0-9]{8}$/);
  expect(result.release_scope).toEqual({
    release_version: '26.04',
    qa_owner_field: 'QA Owner',
    qa_owner_mode: 'current_user',
    qa_owner_value: null,
  });
});

it('normalizes qa_owner aliases and custom qa_owner_field', () => {
  const result = deriveRouteDecision({
    rawInput: '26.04',
    releaseVersion: '26.04',
    qaOwner: 'me',
    qaOwnerField: 'QA Owner Custom',
  });
  expect(result.route_kind).toBe('reporter_scope_release');
  expect(result.release_scope).toEqual({
    release_version: '26.04',
    qa_owner_field: 'QA Owner Custom',
    qa_owner_mode: 'current_user',
    qa_owner_value: null,
  });
});

it('rejects explicit invalid release versions', () => {
  expect(() =>
    deriveRouteDecision({
      rawInput: 'run defects analysis',
      releaseVersion: 'foo',
    })
  ).toThrow(/Invalid release version: foo/);
});

it('routes jql queries to jql scope', () => {
  const result = deriveRouteDecision({ rawInput: 'project = BCIN AND issuetype = Defect' });
  expect(result.route_kind).toBe('reporter_scope_jql');
  expect(result.run_key).toMatch(/^jql_[a-f0-9]{12}$/);
});
