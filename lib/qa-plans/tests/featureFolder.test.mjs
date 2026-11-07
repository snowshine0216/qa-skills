import { expect, it } from 'vitest';
import { featureFolderKey, featureFolderPattern } from '../featureFolder.mjs';

it.each([
  ['BCIN-1140', 'BCIN-1140'],
  ['BCIN-1140-web', 'BCIN-1140'],
  ['BCIN-1140-ios', 'BCIN-1140'],
  ['BCIN-1140-authoring', 'BCIN-1140'],
  ['BCIN-1140-web-2', 'BCIN-1140'],
  ['QA_X-7-android', 'QA_X-7'],
])('reads the Jira key of feature folder %s', (folder, key) => {
  expect(featureFolderKey(folder)).toBe(key);
});

it.each([
  'BCIN-1140-', 'BCIN-1140-Web', 'BCIN-1140-2', 'BCIN-1140_web', 'BCIN-1140--web', 'BCIN-1140-web-',
  'BCIN-1140-we b', '../BCIN-1140-web', 'BCIN-1140-web/..', 'bcin-1140', 'BCIN', '', undefined,
])('rejects malformed feature folder %s', folder => {
  expect(featureFolderKey(folder)).toBeNull();
});

it('keeps a caller-specific key pattern while still accepting the slug', () => {
  const strict = '[A-Z][A-Z0-9]+-\\d+';
  expect(featureFolderKey('BCIN-1140-web', strict)).toBe('BCIN-1140');
  expect(featureFolderKey('A-1-web', strict)).toBeNull();
  const lenient = '[A-Za-z][A-Za-z0-9_]*-\\d+';
  expect(featureFolderKey('bcin-1140-web', lenient)).toBe('bcin-1140');
});

it('exposes the folder pattern it matches so a reader can record and replay it', () => {
  const pattern = new RegExp(featureFolderPattern());
  expect(['BCIN-1140', 'BCIN-1140-web'].every(folder => pattern.test(folder))).toBe(true);
  expect(['BCIN-1140-Web', 'BCIN-1140-2', '../x'].some(folder => pattern.test(folder))).toBe(false);
  expect(new RegExp(featureFolderPattern('[A-Z][A-Z0-9]+-\\d+')).test('A-1-web')).toBe(false);
});
