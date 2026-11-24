// I/O boundary for check-model-coverage.mjs: a feature folder's formal/ files and the surface's base rules.
// The logic lives in runsIndex.mjs, baseRules.mjs, resultsTable.mjs and coverageRecord.mjs.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { cfgInvariants } from './baseRules.mjs';
import { validateCoverage } from './coverageRecord.mjs';
import { resultsProblems } from './resultsTable.mjs';
import { parseRunsIndex } from './runsIndex.mjs';

const readOptional = path => readFile(path, 'utf8').catch(() => null);

// The Results rows checked against <feature-dir>/formal/runs.jsonl and the base cfg's INVARIANTs.
// spec: the feature module file now in model/; only that module's check runs count.
export async function formalProblems({ featureDir, baseDir, surface, spec, rows, caseIds }) {
  const [index, cfg] = await Promise.all([
    readOptional(join(featureDir, 'formal/runs.jsonl')), readOptional(join(baseDir, `${surface.module}.cfg`)),
  ]);
  if (cfg === null) return [`cannot read the base cfg ${surface.module}.cfg of surface ${surface.id}`];
  const { runs, problems } = parseRunsIndex(index);
  const module = spec ? basename(spec, '.tla') : undefined;
  return [...problems, ...resultsProblems({ rows, runs, baseRules: new Set(cfgInvariants(cfg)), caseIds, module })];
}

export async function writeCoverageRecord(featureDir, record) {
  const problems = validateCoverage(record);
  if (problems.length > 0) throw new Error(`coverage.json: ${problems.join('; ')}`);
  await mkdir(join(featureDir, 'formal'), { recursive: true });
  await writeFile(join(featureDir, 'formal/coverage.json'), `${JSON.stringify(record, null, 2)}\n`);
}
