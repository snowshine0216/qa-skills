import { mkdir, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs';
import { canonicalFeatureDir } from './lib/featureDir/canonicalFeatureDir.mjs';
import { copyFiles, digestFiles } from './lib/featureDir/featureFiles.mjs';
import { planCopy } from './lib/featureDir/planCopy.mjs';

const USAGE = [
  'Usage: node skills/qa-test-plan/scripts/feature-dir.mjs <KEY>                      print + create the canonical folder',
  '       node skills/qa-test-plan/scripts/feature-dir.mjs <KEY> --sync-from <dir>    copy a clone folder into it',
  '       node skills/qa-test-plan/scripts/feature-dir.mjs <KEY> --seed-to <dir>      copy it into a clone folder',
].join('\n');

class UsageError extends Error {}

function parseArgs(args) {
  const [key, flag, dir, ...rest] = args;
  if (!key || rest.length || (flag && !dir)) throw new UsageError(USAGE);
  if (flag && flag !== '--sync-from' && flag !== '--seed-to') throw new UsageError(USAGE);
  return { key, mode: flag === '--seed-to' ? 'seed' : flag ? 'sync' : null, other: dir && resolve(dir) };
}

function resolveCanonical(key) {
  try {
    return canonicalFeatureDir({ mainRoot: resolveMainRepoRoot(), key });
  } catch (error) {
    if (/feature key/.test(error.message)) throw new UsageError(`${error.message}\n${USAGE}`);
    throw error;
  }
}

async function realOrSelf(path) {
  try {
    return await realpath(path);
  } catch (error) {
    if (error.code === 'ENOENT') return path;
    throw error;
  }
}

async function transfer({ canonical, other, mode }) {
  if ((await realOrSelf(other)) === (await realOrSelf(canonical))) {
    throw new UsageError(`${other} is already the canonical folder`);
  }
  const [fromDir, toDir] = mode === 'sync' ? [other, canonical] : [canonical, other];
  const plan = planCopy({ source: await digestFiles(fromDir), dest: await digestFiles(toDir), mode });
  if (plan.conflicts.length) {
    throw new Error(`refusing ${mode}: ${toDir} already has a different ${plan.conflicts.join(', ')}; nothing copied`);
  }
  await copyFiles({ fromDir, toDir, paths: plan.copy });
  return `${mode === 'sync' ? 'Synced' : 'Seeded'} ${plan.copy.length} file(s), ${plan.unchanged.length} unchanged: ${fromDir} -> ${toDir}\n`;
}

async function main(args) {
  const { key, mode, other } = parseArgs(args);
  const canonical = resolveCanonical(key);
  await mkdir(canonical, { recursive: true });
  if (!mode) return `${canonical}\n`;
  return `${await transfer({ canonical, other, mode })}${canonical}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
    .then(text => process.stdout.write(text))
    .catch(error => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = error instanceof UsageError ? 2 : 1;
    });
}
