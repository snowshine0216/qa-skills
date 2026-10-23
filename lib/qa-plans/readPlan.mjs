import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { parsePlan } from './parsePlan.mjs';
import { planCaseLinks } from './links.mjs';
import { planError } from './errors.mjs';

export { parsePlan } from './parsePlan.mjs';
export { isPlanApproved } from './gates.mjs';

async function readText(filePath, featureDir) {
  try {
    const root = await realpath(featureDir);
    const actual = await realpath(filePath);
    const local = relative(root, actual);
    if (local === '..' || local.startsWith('../') || isAbsolute(local)) {
      throw planError(filePath, 'file resolves outside feature folder');
    }
    return await readFile(actual, 'utf8');
  } catch (error) {
    if (error.problem) throw error;
    throw planError(filePath, `cannot read file (${error.code ?? error.message})`);
  }
}

export async function readPlan(featureDir) {
  const filePath = resolve(featureDir, 'test-plan.md');
  const text = await readText(filePath, featureDir);
  const paths = planCaseLinks(text, filePath);
  const caseFiles = Object.fromEntries(await Promise.all(paths.map(async target => [
    target, await readText(resolve(featureDir, target), featureDir),
  ])));
  return parsePlan({ text, filePath, caseFiles });
}
