import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  FROZEN_DRAFT_SCHEMA, REBUILT_KIND, alreadyFrozenNote, buildFrozenRecord, buildRebuiltRecord, extractCaseIds,
} from '../../lib/freeze/frozenDraft.mjs';

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const skeleton = () => readFile(resolve(skillRoot, 'scripts/test/contract/fixtures/skeleton.md'), 'utf8');
const SKELETON_IDS = ['TC-01', 'TC-07', 'TC-02', 'TC-08', 'TC-04', 'TC-06', 'TC-05', 'TC-03'];

describe('extractCaseIds', () => {
  it('returns the case ids the shared plan reader sees, in plan order', async () => {
    expect(extractCaseIds(await skeleton(), 'test-plan.md')).toEqual({
      caseIds: SKELETON_IDS,
      caseIdSource: 'plan-reader',
    });
  });

  it('falls back to case-list lines when the reader rejects the draft', () => {
    const text = '# Draft\n\n## Cases\n### Functional\n- TC-01 [P1] First\n- TC-02 [P2] Second\n- TC-01 [P1] dup\nSee TC-09 in prose\n';
    expect(extractCaseIds(text, 'test-plan.md')).toEqual({
      caseIds: ['TC-01', 'TC-02'],
      caseIdSource: 'case-lines',
      parseError: 'test-plan.md: missing Status',
    });
  });
});

describe('buildFrozenRecord', () => {
  it('records schema, sha256 of the verbatim text, revision, case ids and source', async () => {
    const text = await skeleton();
    const record = buildFrozenRecord({
      text, source: 'test-plan.md', revision: '20261025-r2', frozenAt: '2026-11-14T00:00:00.000Z',
    });
    expect(record).toEqual({
      schema: FROZEN_DRAFT_SCHEMA,
      sha256: createHash('sha256').update(text).digest('hex'),
      frozenAt: '2026-11-14T00:00:00.000Z',
      revision: '20261025-r2',
      caseIds: SKELETON_IDS,
      caseIdSource: 'plan-reader',
      source: 'test-plan.md',
    });
    expect(FROZEN_DRAFT_SCHEMA).toBe('qa-test-plan-frozen-draft/v1');
  });

  it('adds the model hashes only when a model is given', () => {
    const model = { feature: { 'DE.tla': 'aa' }, base: { 'view.ts': 'bb' } };
    const args = { text: 'x', source: 'test-plan.md', revision: null, frozenAt: 't' };
    expect(buildFrozenRecord({ ...args, model }).model).toEqual(model);
    expect(buildFrozenRecord(args)).not.toHaveProperty('model');
  });

  it('keeps revision null and case ids empty when there is nothing to read', () => {
    const record = buildFrozenRecord({ text: 'x', source: 'test-plan.md', revision: null, frozenAt: 't' });
    expect(record.revision).toBeNull();
    expect(record.caseIds).toEqual([]);
  });
});

describe('alreadyFrozenNote', () => {
  it('describes a skipped re-freeze and whether the draft changed since', () => {
    const frozen = { sha256: 'aaa', frozenAt: 't0', revision: 'r1', source: 'test-plan.md' };
    expect(alreadyFrozenNote({
      frozen, currentSha256: 'bbb', source: 'test-plan.md', revision: 'r2', at: 't1',
    })).toEqual({
      at: 't1',
      event: 'freeze-skipped',
      reason: 'draft.frozen.json already exists; the first freeze is kept',
      frozenAt: 't0', frozenSha256: 'aaa', frozenRevision: 'r1',
      currentSource: 'test-plan.md', currentSha256: 'bbb', currentRevision: 'r2',
      changedSinceFreeze: true,
    });
  });
});

describe('buildRebuiltRecord', () => {
  it('keeps its own kind and rebuiltAt over the caller-supplied provenance', () => {
    const record = buildRebuiltRecord({
      text: '- TC-01 Smoke\n', frozenAt: '2026-11-13T00:00:00.000Z', filePath: 'first.md',
      provenance: { kind: 'normal', rebuiltAt: 'forged', line: 3 }, rebuiltAt: '2026-11-17T00:00:00.000Z',
    });
    expect(record.provenance).toEqual({ kind: REBUILT_KIND, line: 3, rebuiltAt: '2026-11-17T00:00:00.000Z' });
    expect(REBUILT_KIND).toBe('rebuilt-from-transcript');
  });
});
