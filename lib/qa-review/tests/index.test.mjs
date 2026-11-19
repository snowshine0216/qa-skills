import { describe, expect, it } from 'vitest';
import * as qaReview from '../index.mjs';

describe('public exports', () => {
  it('exposes the contract surface (T1 core + T15 handoff)', () => {
    expect(Object.keys(qaReview).toSorted()).toEqual([
      'API_VERSION',
      'APPROVAL_FOR',
      'BADGE_COLORS',
      'CASE_FIELD_PATHS',
      'CLASS_ORDER',
      'CLASS_TOKENS',
      'FIX_MODES',
      'GATE_REQUIREMENTS',
      'GUID_PATTERN',
      'HANDOFF_TARGETS',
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
      'runIdOfCaseId',
      'secretPaths',
      'sha8',
      'slug',
      'toPublic',
      'unresolved',
      'validateApproval',
      'validateCase',
      'validateDecision',
      'validateField',
      'validatePacket',
      'validateRunSummary',
    ]);
  });

  it('exports functions as functions', () => {
    expect(typeof qaReview.validateRunSummary).toBe('function');
    expect(qaReview.API_VERSION).toBe('qa-review/v1');
  });
});
