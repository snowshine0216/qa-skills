// Freeze the raw AI draft once, before owner review.
//
// Rebuild mode (owner/coordinator recovery, not part of the normal flow): when a plan was written
// without the freeze step, write the freeze from the recovered first draft. draft.frozen.md is the
// file's bytes verbatim; draft.frozen.json is the v1 record with frozenAt = the given time,
// source 'rebuilt', revision null, and provenance { kind: 'rebuilt-from-transcript', ...json,
// rebuiltAt }. It refuses, writing nothing, when draft.frozen.md or draft.frozen.json exists.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freezeDraft } from './lib/freeze/freezeDraft.mjs';
import { isRebuildMode, parseRebuildArgs } from './lib/freeze/rebuildArgs.mjs';
import { rebuildFreeze } from './lib/freeze/rebuildFreeze.mjs';

const USAGE = [
  'Usage: node skills/qa-test-plan/scripts/freeze-draft.mjs <feature-dir> [draft-path-in-feature-dir]',
  '   or: node skills/qa-test-plan/scripts/freeze-draft.mjs <feature-dir> --rebuilt-from <file>'
    + ' --frozen-at <ISO-8601 UTC> --provenance <json object>   (recovery only; never overwrites)',
].join('\n');

function describe(featureDir, result) {
  if (result.status === 'frozen') {
    const target = resolve(featureDir, 'draft.frozen.md');
    return `Froze ${result.record.source} -> ${target} (${result.record.caseIds.length} cases)\n`;
  }
  const changed = result.note.changedSinceFreeze ? 'draft changed since' : 'draft unchanged';
  return `Draft already frozen at ${result.note.frozenAt}; kept the first freeze (${changed}); note recorded\n`;
}

async function rebuild(args) {
  const parsed = parseRebuildArgs(args);
  const { record } = await rebuildFreeze(parsed);
  const target = resolve(parsed.featureDir, 'draft.frozen.md');
  return `Rebuilt ${parsed.rebuiltFrom} -> ${target} (${record.caseIds.length} cases, frozenAt ${record.frozenAt}, sha256 ${record.sha256})\n`;
}

async function main(args) {
  if (isRebuildMode(args)) {
    process.stdout.write(await rebuild(args));
    return;
  }
  if (args.length < 1 || args.length > 2) throw new Error(USAGE);
  const [featureDir, source] = args;
  const result = await freezeDraft({ featureDir, ...(source ? { source } : {}) });
  (result.warnings ?? []).forEach(warning => process.stderr.write(`freeze-draft: warning: ${warning}\n`));
  process.stdout.write(describe(featureDir, result));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
