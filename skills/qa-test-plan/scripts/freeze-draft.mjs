import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freezeDraft } from './lib/freeze/freezeDraft.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/freeze-draft.mjs <feature-dir> [draft-path-in-feature-dir]';

function describe(featureDir, result) {
  if (result.status === 'frozen') {
    const target = resolve(featureDir, 'draft.frozen.md');
    return `Froze ${result.record.source} -> ${target} (${result.record.caseIds.length} cases)\n`;
  }
  const changed = result.note.changedSinceFreeze ? 'draft changed since' : 'draft unchanged';
  return `Draft already frozen at ${result.note.frozenAt}; kept the first freeze (${changed}); note recorded\n`;
}

async function main(args) {
  if (args.length < 1 || args.length > 2) throw new Error(USAGE);
  const [featureDir, source] = args;
  const result = await freezeDraft({ featureDir, ...(source ? { source } : {}) });
  process.stdout.write(describe(featureDir, result));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
