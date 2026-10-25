import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { parseRun } from './parseRun.mjs';
import { planError } from './errors.mjs';

export { parseRun } from './parseRun.mjs';
export { realDefectRows, approvedAutomationRows } from './gates.mjs';
export { lintIssueReport } from './results/issueReport.mjs';
export { validateRunDir } from './results/validateRunDir.mjs';

export async function readRun(runDir) {
  return parseRun(await readRunText(runDir));
}

// Reuse the same containment boundary before inspecting a header or parsing the full run.
export async function readRunText(runDir) {
  const filePath = resolve(runDir, 'test-results.md');
  try {
    const root = await realpath(runDir);
    const actual = await realpath(filePath);
    const local = relative(root, actual);
    if (local === '..' || local.startsWith('../') || isAbsolute(local)) {
      throw planError(filePath, 'file resolves outside run folder');
    }
    return { text: await readFile(actual, 'utf8'), filePath };
  } catch (error) {
    if (error.problem) throw error;
    throw planError(filePath, `cannot read file (${error.code ?? error.message})`);
  }
}
