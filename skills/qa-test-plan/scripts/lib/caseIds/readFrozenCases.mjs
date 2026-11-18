// I/O boundary: the frozen draft's case ids (draft.frozen.json) and titles (draft.frozen.md).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FROZEN_DRAFT_JSON, FROZEN_DRAFT_MD } from '../freeze/frozenDraft.mjs';
import { draftCases } from './caseTitles.mjs';

async function readOptional(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// A broken record is a problem to report, not a crash: the markdown titles still get checked.
function parseFrozenIds(json) {
  if (json === null) return { frozenIds: [], problems: [] };
  try {
    return { frozenIds: JSON.parse(json)?.caseIds ?? [], problems: [] };
  } catch {
    return { frozenIds: [], problems: [`${FROZEN_DRAFT_JSON} is not valid JSON`] };
  }
}

// No freeze yields empty lists, so the reused-id check has nothing to compare.
export async function readFrozenCases(featureDir) {
  const markdown = await readOptional(join(featureDir, FROZEN_DRAFT_MD));
  const json = await readOptional(join(featureDir, FROZEN_DRAFT_JSON));
  const { frozenIds, problems } = parseFrozenIds(json);
  return { frozenCases: markdown === null ? [] : draftCases(markdown), frozenIds, problems };
}
