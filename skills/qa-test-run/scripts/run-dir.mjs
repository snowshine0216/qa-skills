import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs';
import { canonicalRunDir, mintRunId } from './lib/runDir/canonicalRunDir.mjs';

const USAGE = [
  'Usage: node skills/qa-test-run/scripts/run-dir.mjs <KEY>            mint, create + print a new run folder',
  '       node skills/qa-test-run/scripts/run-dir.mjs <KEY> <RUN_ID>   create (if missing) + print a resumed run folder',
].join('\n');

class UsageError extends Error {}

function parseArgs(args) {
  const [key, runId, ...rest] = args;
  if (!key || rest.length) throw new UsageError(USAGE);
  return { key, runId: runId ?? null };
}

function resolveCanonical({ key, runId }) {
  try {
    return canonicalRunDir({ mainRoot: resolveMainRepoRoot(), key, runId });
  } catch (error) {
    if (/feature key|run id/.test(error.message)) throw new UsageError(`${error.message}\n${USAGE}`);
    throw error;
  }
}

// A minted run must be new: a second session in the same minute must not share its folder.
async function createMinted(dir) {
  await mkdir(dirname(dir), { recursive: true });
  try {
    await mkdir(dir);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`run folder ${dir} already exists; resume it with run-dir.mjs <KEY> <RUN_ID> or mint again in a minute`);
  }
}

async function main(args) {
  const { key, runId } = parseArgs(args);
  const dir = resolveCanonical({ key, runId: runId ?? mintRunId(new Date()) });
  if (runId) await mkdir(dir, { recursive: true });
  else await createMinted(dir);
  return `${dir}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
    .then(text => process.stdout.write(text))
    .catch(error => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = error instanceof UsageError ? 2 : 1;
    });
}
