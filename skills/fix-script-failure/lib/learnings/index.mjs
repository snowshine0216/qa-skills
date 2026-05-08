import { readFileSync, writeFileSync, renameSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { listPatternFiles, readPattern } from './pattern.mjs';

const INDEX_KEYS = [
  'id', 'file', 'category', 'layer', 'tags', 'error_signatures',
  'spec_globs', 'severity', 'confidence', 'hits', 'verify_signal',
];

export function buildIndex(rootDir) {
  const files = listPatternFiles(rootDir);
  const patterns = files.map((file) => {
    const { data } = readPattern(file);
    const summary = { file: relative(rootDir, file) };
    for (const k of INDEX_KEYS) {
      if (k === 'file') continue;
      if (k in data) summary[k] = data[k];
    }
    return summary;
  });
  return { patterns, generated_at: new Date().toISOString() };
}

export function writeIndex(rootDir, indexObj) {
  const file = join(rootDir, 'index.json');
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(indexObj, null, 2) + '\n', 'utf8');
  renameSync(tmp, file);
}

function newestPatternMtime(rootDir) {
  const files = listPatternFiles(rootDir);
  if (files.length === 0) return 0;
  return Math.max(...files.map((f) => statSync(f).mtimeMs));
}

export function readIndexLazy(rootDir) {
  const indexFile = join(rootDir, 'index.json');
  const newestPattern = newestPatternMtime(rootDir);

  let needsRebuild = !existsSync(indexFile);
  if (!needsRebuild) {
    const indexMtime = statSync(indexFile).mtimeMs;
    if (indexMtime < newestPattern) needsRebuild = true;
  }

  if (needsRebuild) {
    const idx = buildIndex(rootDir);
    writeIndex(rootDir, idx);
    return idx;
  }
  return JSON.parse(readFileSync(indexFile, 'utf8'));
}
