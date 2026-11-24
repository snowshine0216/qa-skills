// I/O boundary: freeze the raw AI draft once, beside the plan, before owner review.
import { appendFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { planCaseLinks } from '../../../../../lib/qa-plans/links.mjs';
import {
  FROZEN_DRAFT_JSON, FROZEN_DRAFT_MD, FROZEN_DRAFT_NOTES,
  alreadyFrozenNote, buildFrozenRecord, draftSha256,
} from './frozenDraft.mjs';
import { featureModules } from '../model/modelFiles.mjs';
import { readRegistry, registryPath, surfaceDir } from '../registry/readRegistry.mjs';
import { baseModelFiles, modelHashes } from './modelHashes.mjs';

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

// The registered base the model's feature module EXTENDS, or null with a reason when model/ holds .tla files but
// none (or more than one) of them EXTENDS a registered base.
function surfaceOf(feature, registry) {
  const tla = feature.filter(f => f.name.endsWith('.tla'));
  const modules = featureModules(tla.map(f => ({ name: f.name, text: f.content.toString('utf8') })), registry);
  if (modules.length === 1) return { surface: modules[0].surface };
  if (tla.length === 0) return { surface: null };
  const bases = registry.surfaces.map(s => s.module).join(', ');
  return {
    surface: null,
    surfaceReason: modules.length
      ? `more than one .tla module in model/ EXTENDS a registered base (${modules.map(m => m.name).join(', ')})`
      : `no .tla module in model/ EXTENDS a registered base (${bases})`,
  };
}

const surfaceWarnings = model => (model?.surfaceReason
  ? [`model/ has .tla files but no registered surface: ${model.surfaceReason}; the freeze records surface null`] : []);

// The files directly in <feature-dir>/model/ (not run output in subfolders), the surface and contract of the base
// the module EXTENDS (registry.json) and that base's files; none without model/.
async function readModelHashes(featureDir) {
  const modelDir = resolve(featureDir, 'model');
  const entries = await readdir(modelDir, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  });
  if (!entries) return undefined;
  const names = entries.filter(entry => entry.isFile()).map(entry => entry.name);
  const [feature, registry] = await Promise.all([readFiles(modelDir, names), readRegistry()]);
  const { surface, surfaceReason } = surfaceOf(feature, registry);
  const base = surface ? await readFiles(surfaceDir(registryPath(), surface), baseModelFiles(surface)) : [];
  return modelHashes({ surface, surfaceReason, feature, base });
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
  return { status: 'frozen', record, warnings: surfaceWarnings(model) };
}
