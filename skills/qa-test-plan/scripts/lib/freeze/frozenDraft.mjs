// Pure builders for the write-once frozen AI draft (draft.frozen.md + draft.frozen.json).
import { createHash } from 'node:crypto';
import { parsePlan } from '../../../../../lib/qa-plans/parsePlan.mjs';

export const FROZEN_DRAFT_SCHEMA = 'qa-test-plan-frozen-draft/v1';
export const FROZEN_DRAFT_MD = 'draft.frozen.md';
export const FROZEN_DRAFT_JSON = 'draft.frozen.json';
export const FROZEN_DRAFT_NOTES = 'draft.frozen.notes.jsonl';

const CASE_LINE = /^\s*[-*]\s+(TC-\d+)\b/gm;

export const draftSha256 = text => createHash('sha256').update(text).digest('hex');

function caseLineIds(text) {
  const ids = [...text.matchAll(CASE_LINE)].map(([, id]) => id);
  return [...new Set(ids)];
}

// Case ids as the shared plan reader sees them; case-list lines when the reader rejects the draft.
export function extractCaseIds(text, filePath, caseFiles = {}) {
  try {
    const { cases } = parsePlan({ text, filePath, caseFiles });
    return { caseIds: cases.map(({ id }) => id), caseIdSource: 'plan-reader' };
  } catch (error) {
    return { caseIds: caseLineIds(text), caseIdSource: 'case-lines', parseError: error.message };
  }
}

// filePath anchors linked case files and parse errors; source is the recorded relative path. model is the
// optional behavior-model hashes (modelHashes.mjs).
export function buildFrozenRecord({ text, source, revision, frozenAt, filePath = source, caseFiles = {}, model }) {
  const { caseIds, caseIdSource, parseError } = extractCaseIds(text, filePath, caseFiles);
  return {
    schema: FROZEN_DRAFT_SCHEMA,
    sha256: draftSha256(text),
    frozenAt,
    revision: revision ?? null,
    caseIds,
    caseIdSource,
    ...(parseError ? { parseError } : {}),
    source,
    ...(model ? { model } : {}),
  };
}

export function alreadyFrozenNote({ frozen, currentSha256, source, revision, at }) {
  return {
    at,
    event: 'freeze-skipped',
    reason: `${FROZEN_DRAFT_JSON} already exists; the first freeze is kept`,
    frozenAt: frozen.frozenAt ?? null,
    frozenSha256: frozen.sha256 ?? null,
    frozenRevision: frozen.revision ?? null,
    currentSource: source,
    currentSha256,
    currentRevision: revision ?? null,
    changedSinceFreeze: currentSha256 !== frozen.sha256,
  };
}

export const REBUILT_SOURCE = 'rebuilt';
export const REBUILT_KIND = 'rebuilt-from-transcript';

// A freeze rebuilt after the fact: the normal v1 record, but frozenAt is when the draft was really
// written, revision is unknown (today's revision would be a lie), and provenance says so. kind and
// rebuiltAt come last so caller-supplied provenance can never relabel the record.
export function buildRebuiltRecord({ text, frozenAt, filePath, caseFiles = {}, provenance, rebuiltAt }) {
  return {
    ...buildFrozenRecord({ text, source: REBUILT_SOURCE, revision: null, frozenAt, filePath, caseFiles }),
    provenance: { ...provenance, kind: REBUILT_KIND, rebuiltAt },
  };
}
