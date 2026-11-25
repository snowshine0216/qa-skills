// Check the Bombadil backtest fixture catalog (formal-fixture-catalog/v1, integration-plan T3.1).
// Usage: node skills/qa-test-plan/scripts/check-fixture-catalog.mjs [catalog.json] [--no-resolve]
// Default catalog: docs/plans/2026-11-25-formal-integration/fixtures/catalog.json in the repo. Validates the catalog,
// then resolves every inventory source through the strategy-object-inventory query verb (read-only) for env.id of the
// catalog in the repo root (QA_SKILLS_REPO_ROOT overrides it, as in the inventory CLI). Builtin sources are listed.
// Prints one JSON line: { catalog, fixtures, problems, resolved, unresolved, builtin }.
// Exit 0 valid and resolved, 1 problems or unresolved sources, 2 usage or an unreadable catalog.
// I/O only; the logic lives in lib/formal/fixtureCatalog.mjs and lib/formal/fixtureSources.mjs.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { queryVerb } from '../../strategy-object-inventory/scripts/lib/verbs.mjs';
import { validateCatalog } from './lib/formal/fixtureCatalog.mjs';
import { resolveSources, sourceRefs } from './lib/formal/fixtureSources.mjs';

const USAGE = 'Usage: check-fixture-catalog.mjs [catalog.json] [--no-resolve]';
const DEFAULT_CATALOG = 'docs/plans/2026-11-25-formal-integration/fixtures/catalog.json';
const QUERY_LIMIT = 10000;

const usageError = message => Object.assign(new Error(message), { exitCode: 2 });

function parseArgs(args) {
  const unknown = args.filter(arg => arg.startsWith('--') && arg !== '--no-resolve');
  const paths = args.filter(arg => !arg.startsWith('--'));
  if (unknown.length > 0 || paths.length > 1) throw usageError(USAGE);
  return { catalog: paths[0] ?? null, resolve: !args.includes('--no-resolve') };
}

function repoRoot() {
  const here = dirname(fileURLToPath(import.meta.url));
  return process.env.QA_SKILLS_REPO_ROOT
    ?? execFileSync('git', ['-C', here, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
}

async function readCatalog(path) {
  const text = await readFile(path, 'utf8').catch(() => { throw usageError(`cannot read ${path}`); });
  try { return JSON.parse(text); } catch { throw usageError(`${path} is not JSON`); }
}

// One query per source, one after another: each query takes the inventory's per-environment lock.
async function resolveAll(refs, root, envId) {
  const rows = await refs.reduce(async (pending, ref) => [
    ...(await pending),
    ...(await queryVerb({ repoRoot: root, envId, filter: { type: ref.object_type, keywords: ref.name, limit: QUERY_LIMIT } })),
  ], Promise.resolve([]));
  return resolveSources(refs, rows);
}

async function main(args) {
  const options = parseArgs(args);
  const root = repoRoot();
  const path = resolve(options.catalog ?? join(root, DEFAULT_CATALOG));
  const catalog = await readCatalog(path);
  const problems = validateCatalog(catalog);
  const refs = sourceRefs({ fixtures: Array.isArray(catalog.fixtures) ? catalog.fixtures : [] });
  const sources = options.resolve && problems.length === 0
    ? await resolveAll(refs.inventory, root, catalog.env.id)
    : { resolved: [], unresolved: [] };
  const summary = {
    catalog: path, fixtures: Array.isArray(catalog.fixtures) ? catalog.fixtures.length : 0, problems,
    resolved: sources.resolved.length, unresolved: sources.unresolved, builtin: refs.builtin.map(ref => ref.name),
  };
  process.stdout.write(`${JSON.stringify(summary)}\n`);
  return problems.length === 0 && sources.unresolved.length === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = error.exitCode ?? 2;
  });
}
