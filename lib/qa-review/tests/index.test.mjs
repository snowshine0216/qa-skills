import { describe, expect, it } from 'vitest';
import * as qaReview from '../index.mjs';

describe('public exports', () => {
  it('exposes the T1 contract surface', () => {
    expect(Object.keys(qaReview).toSorted()).toEqual([
      'API_VERSION',
      'BADGE_COLORS',
      'CASE_FIELD_PATHS',
      'CLASS_ORDER',
      'CLASS_TOKENS',
      'GUID_PATTERN',
      'JOB_LEVEL_CLASSES',
      'KNOWN_REF_PATTERN',
      'PLACEHOLDER_PATTERN',
      'REDACTED',
      'TC_ID_PATTERN',
      'assertAdapter',
      'caseId',
      'caseKey',
      'compareClasses',
      'decidedByFamily',
      'derived',
      'display',
      'hasSecret',
      'isClassToken',
      'isJobLevelTcId',
      'isKnownRef',
      'isRedacted',
      'isResolved',
      'isSecret',
      'isValidRunId',
      'isValidTcId',
      'jobLevelTcId',
      'parseCaseKey',
      'parseRunId',
      'renderClassCell',
      'resolved',
      'runId',
      'secretPaths',
      'sha8',
      'slug',
      'toPublic',
      'unresolved',
      'validateCase',
      'validateDecision',
      'validateField',
      'validateRunSummary',
    ]);
  });

  it('exports functions as functions', () => {
    expect(typeof qaReview.validateRunSummary).toBe('function');
    expect(qaReview.API_VERSION).toBe('qa-review/v1');
  });
});
