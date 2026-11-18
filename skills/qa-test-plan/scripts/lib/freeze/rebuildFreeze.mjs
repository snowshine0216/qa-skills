// I/O boundary: write a freeze after the fact from a recovered first draft (e.g. a planning
// transcript). Owner/coordinator recovery only. Write-once: refuses if any freeze file exists.
import { readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { linkedCaseFiles } from './freezeDraft.mjs';
import { FROZEN_DRAFT_JSON, FROZEN_DRAFT_MD, buildRebuiltRecord } from './frozenDraft.mjs';

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function assertFeatureDir(featureDir) {
  const info = await stat(featureDir).catch(() => null);
  if (!info?.isDirectory()) throw new Error(`${featureDir}: feature folder does not exist`);
}

async function assertNoFreeze(featureDir) {
  const found = await Promise.all([FROZEN_DRAFT_MD, FROZEN_DRAFT_JSON]
    .map(async name => ((await exists(resolve(featureDir, name))) ? name : null)));
  const existing = found.find(Boolean);
  if (existing) throw new Error(`${resolve(featureDir, existing)} already exists; a freeze is never overwritten`);
}

// → { bytes, text }. Bytes are written verbatim; non-UTF-8 is refused so the sha256 is the file's.
async function readSource(path) {
  let bytes;
  try {
    bytes = await readFile(path);
  } catch (error) {
    throw new Error(`--rebuilt-from ${path}: cannot read (${error.code ?? error.message})`);
  }
  if (!bytes.length) throw new Error(`--rebuilt-from ${path}: file is empty`);
  const text = bytes.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(bytes)) throw new Error(`--rebuilt-from ${path}: file is not UTF-8`);
  return { bytes, text };
}

// The md and json are one freeze: if the json cannot be written, the md this call created is
// removed, so a provenance-less draft.frozen.md never passes for a normal freeze.
async function writePair({ featureDir, bytes, record, write }) {
  const mdPath = resolve(featureDir, FROZEN_DRAFT_MD);
  await write(mdPath, bytes, { flag: 'wx' });
  try {
    await write(resolve(featureDir, FROZEN_DRAFT_JSON), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' });
  } catch (error) {
    await unlink(mdPath).catch(() => {});
    throw error;
  }
}

// `writeFile` is injectable so a test can fail the second write; production uses node:fs.
export async function rebuildFreeze({
  featureDir, rebuiltFrom, frozenAt, provenance, now = () => new Date(), writeFile: write = writeFile,
}) {
  await assertFeatureDir(featureDir);
  await assertNoFreeze(featureDir);
  const path = resolve(rebuiltFrom);
  const { bytes, text } = await readSource(path);
  const caseFiles = await linkedCaseFiles(text, path);
  const record = buildRebuiltRecord({ text, frozenAt, filePath: path, caseFiles, provenance, rebuiltAt: now().toISOString() });
  await writePair({ featureDir, bytes, record, write });
  return { status: 'rebuilt', record };
}
