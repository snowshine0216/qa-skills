// Test helper: loads the golden example run and builds edited copies of it.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXAMPLE_RUN_DIR = join(dirname(fileURLToPath(import.meta.url)), 'example-run');

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

export const loadSummary = () => readJson(join(EXAMPLE_RUN_DIR, 'review-summary.json'));

export const loadCases = () => {
  const dir = join(EXAMPLE_RUN_DIR, 'cases');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .toSorted()
    .map((name) => ({ name, kase: readJson(join(dir, name)) }));
};

export const loadCase = (tcId) => loadCases().find(({ kase }) => kase.tcId === tcId).kase;

// Copy of `obj` with `edit(copy)` applied; the original is never touched.
export const edited = (obj, edit) => {
  const copy = structuredClone(obj);
  edit(copy);
  return copy;
};
