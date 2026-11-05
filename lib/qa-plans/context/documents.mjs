import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { planError } from '../errors.mjs';
import { planCaseLinks } from '../links.mjs';

export async function readDocument(filePath, rootDir, relativeBaseDir = rootDir) {
  try {
    const [root, actual] = await Promise.all([realpath(rootDir), realpath(filePath)]);
    const local = relative(root, actual);
    if (local === '..' || local.startsWith('../') || isAbsolute(local)) {
      throw planError(filePath, 'file resolves outside source folder');
    }
    return { filePath, relativePath: relative(relativeBaseDir, filePath), text: await readFile(actual, 'utf8') };
  } catch (error) {
    if (error.problem) throw error;
    throw planError(filePath, `cannot read file (${error.code ?? error.message})`);
  }
}

function isEvidence(target) {
  return /^evidence\/(?:[^/\\?#%]+\/)*[^/\\?#%]+$/.test(target)
    && !target.split('/').some(segment => segment === '.' || segment === '..');
}

export function findingPaths(run) {
  const cells = [...run.results, ...run.findings, ...run.defectCandidates].map(row => row.finding);
  const paths = cells.flatMap(cell => [...cell.matchAll(/(?<!!)\[[^\]]*\]\(([^)]+)\)/g)].map(match => match[1])).filter(target => !isEvidence(target));
  for (const target of paths) {
    if (!/^findings\/(?:[^/\\?#%]+\/)*[^/\\?#%]+\.md$/.test(target)
      || target.split('/').some(segment => segment === '.' || segment === '..')) {
      throw planError(run.filePath, `finding link must be confined under findings/: ${target}`);
    }
  }
  return [...new Set(paths)];
}

export async function contextDocuments({ plan, run, planDir, runDir }) {
  const index = await readDocument(plan.filePath, planDir, planDir);
  const plans = await Promise.all(planCaseLinks(index.text, plan.filePath)
    .map(target => readDocument(resolve(planDir, target), planDir, planDir)));
  const results = await readDocument(run.filePath, runDir, runDir);
  const findings = await Promise.all(findingPaths(run).map(target => readDocument(resolve(runDir, target), runDir, runDir)));
  return [index, ...plans, results, ...findings];
}
