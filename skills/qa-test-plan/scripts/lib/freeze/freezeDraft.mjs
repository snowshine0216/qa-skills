// I/O boundary: freeze the raw AI draft once, beside the plan, before owner review.
import { appendFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planCaseLinks } from '../../../../../lib/qa-plans/links.mjs';
import {
  FROZEN_DRAFT_JSON, FROZEN_DRAFT_MD, FROZEN_DRAFT_NOTES,
  alreadyFrozenNote, buildFrozenRecord, draftSha256,
} from './frozenDraft.mjs';
import { BASE_MODEL_FILES, modelHashes } from './modelHashes.mjs';

const BASE_DIR = fileURLToPath(new URL('../../../references/models/', import.meta.url));

function draftPath(featureDir, source) {
  const path = resolve(featureDir, source);
  const local = relative(resolve(featureDir), path);
  if (!local || local === '..' || local.startsWith('../') || isAbsolute(local)) {
    throw new Error(`${source}: draft resolves outside the feature folder`);
  }
  return { path, local };
}

async function readDraft(path, source) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    throw new Error(`${source}: cannot read draft (${error.code ?? error.message})`);
  }
}

async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

// Linked cases/<category>.md contents keyed as the shared plan reader expects; missing links stay out.
export async function linkedCaseFiles(text, path) {
  let targets;
  try {
    targets = planCaseLinks(text, path);
  } catch {
    return {};
  }
  const entries = await Promise.all(targets.map(async target =>
    [target, await readIfPresent(resolve(dirname(path), target))]));
  return Object.fromEntries(entries.filter(([, content]) => content !== undefined));
}

async function readJsonIfPresent(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

const readFiles = (dir, names) => Promise.all(names.map(async name => ({ name, content: await readFile(join(dir, name)) })));

// The files directly in <feature-dir>/model/ (not run output in subfolders) and the base files; none without model/.
async function readModelHashes(featureDir) {
  const modelDir = resolve(featureDir, 'model');
  const entries = await readdir(modelDir, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  });
  if (!entries) return undefined;
  const names = entries.filter(entry => entry.isFile()).map(entry => entry.name);
  const [feature, base] = await Promise.all([readFiles(modelDir, names), readFiles(BASE_DIR, BASE_MODEL_FILES)]);
  return modelHashes({ feature, base });
}

async function currentRevision(featureDir) {
  const record = await readJsonIfPresent(resolve(featureDir, 'CURRENT-REVISION.json'));
  return record?.revision ?? null;
}

async function recordSkip({ featureDir, frozen, text, source, revision, at }) {
  const note = alreadyFrozenNote({ frozen, currentSha256: draftSha256(text), source, revision, at });
  await appendFile(resolve(featureDir, FROZEN_DRAFT_NOTES), `${JSON.stringify(note)}\n`);
  return { status: 'already-frozen', note };
}

export async function freezeDraft({ featureDir, source = 'test-plan.md', now = () => new Date() }) {
  const { path, local } = draftPath(featureDir, source);
  const text = await readDraft(path, local);
  const revision = await currentRevision(featureDir);
  const at = now().toISOString();
  const jsonPath = resolve(featureDir, FROZEN_DRAFT_JSON);
  const frozen = await readJsonIfPresent(jsonPath);
  if (frozen) return recordSkip({ featureDir, frozen, text, source: local, revision, at });

  const [caseFiles, model] = await Promise.all([linkedCaseFiles(text, path), readModelHashes(featureDir)]);
  const record = buildFrozenRecord({ text, source: local, revision, frozenAt: at, filePath: path, caseFiles, model });
  await writeFile(resolve(featureDir, FROZEN_DRAFT_MD), text);
  await writeFile(jsonPath, `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' });
  return { status: 'frozen', record };
}
