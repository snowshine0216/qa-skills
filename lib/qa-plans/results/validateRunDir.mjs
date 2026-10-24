import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { readRun } from '../readRun.mjs';
import { runSections } from './sections.mjs';
import { checkRun } from './runChecks.mjs';
import { BLOCKER_PATH, ISSUE_PATH, isOutside, readIndex, runLinks } from './runLinks.mjs';

const escapes = (root, actual) => {
  const local = relative(root, actual);
  return local === '..' || local.startsWith('../') || isAbsolute(local);
};

async function loadFinding(root, path) {
  if (isOutside(path)) return { outside: true };
  try {
    const actual = await realpath(join(root, path));
    if (escapes(root, actual)) return { outside: true };
    return { text: await readFile(actual, 'utf8') };
  } catch {
    return { missing: true };
  }
}

async function loadFindings(runDir, paths) {
  const root = await realpath(runDir);
  const wanted = paths.filter(path => isOutside(path) || ISSUE_PATH.test(path) || BLOCKER_PATH.test(path));
  return Object.fromEntries(await Promise.all(wanted.map(async path => [path, await loadFinding(root, path)])));
}

export async function validateRunDir(runDir) {
  const run = await readRun(runDir);
  const text = (await readFile(run.filePath, 'utf8')).replace(/\r\n?/g, '\n');
  const index = readIndex(runSections(text, run.filePath).sections);
  const files = await loadFindings(runDir, runLinks(run, index));
  const problems = checkRun({ run, index, files });
  return { ok: problems.length === 0, filePath: run.filePath, problems };
}
