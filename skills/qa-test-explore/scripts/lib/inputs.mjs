// Exploration inputs from a finished qa-test-run folder or from CLI flags. Pure.
import { tableCells } from '../../../../lib/qa-plans/tableCells.mjs';

const HEX_32 = /\b[0-9A-Fa-f]{32}\b/g;
const LIBRARY = '/MicroStrategyLibrary';

export function envIdOf(urlOrId) {
  if (!urlOrId) return null;
  if (!/^https?:\/\//.test(urlOrId)) return urlOrId;
  return new URL(urlOrId).hostname.split('.')[0];
}

export function accountVars(envId) {
  const slug = envId.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  const gatePrefix = `QA_EXPLORE_${slug}_LIBRARY`;
  return { user: `${gatePrefix}_USER`, pass: `${gatePrefix}_PASS`, libraryUrl: `QA_ENV_${slug}_LIBRARY_URL`, gatePrefix };
}

function libraryUrl(text) {
  const url = /https:\/\/[^\s)]+/.exec(text ?? '')?.[0];
  if (!url) return null;
  const cut = url.indexOf(LIBRARY);
  return cut < 0 ? url.replace(/\/$/, '') : url.slice(0, cut + LIBRARY.length);
}

function runHeader(text) {
  const line = text.split('\n').find(row => row.startsWith('Run:'));
  if (!line) return null;
  const fields = line.split(' · ').map(part => /^(\w+):\s*(.*)$/.exec(part.trim())).filter(Boolean);
  return Object.fromEntries(fields.map(([, name, value]) => [name, value.trim()]));
}

// A key names a folder under output/qa-test-explore/: a plain name, never a path (review F7).
const KEY = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const keyProblem = key => `bad key "${key}": letters, digits, _ and - only, starting with a letter or digit`;
const checkedKey = key => (key === null || key === undefined ? { key: null, problems: [] }
  : KEY.test(key) ? { key, problems: [] } : { key: null, problems: [keyProblem(key)] });

function runDirParts(runDir) {
  const match = /\/qa-test-run\/([^/]+)\/runs\/([^/]+)\/?$/.exec(runDir ?? '');
  return { key: match?.[1] ?? null, runId: match?.[2] ?? null };
}

function sectionLines(text, heading) {
  const lines = text.split('\n');
  const start = lines.findIndex(line => line.trim() === heading);
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => /^#{1,2} /.test(line));
  return end < 0 ? rest : rest.slice(0, end);
}

function rowObjects(cells) {
  const names = [...(cells[0] ?? '').matchAll(/`([^`]+)`/g)].map(match => match[1]);
  const ids = (cells[3] ?? '').match(HEX_32) ?? [];
  const paired = names.length === ids.length;
  return ids.map((id, index) => ({ name: paired ? names[index] : null, id }));
}

function testObjects(text) {
  const rows = sectionLines(text, '## Test objects').filter(line => line.trim().startsWith('|')).slice(2);
  return rows.flatMap(row => rowObjects(tableCells(row)));
}

function runProblems({ header, envUrl, objects }) {
  return [
    ...(header ? [] : ['no Run line']),
    ...(envUrl ? [] : ['no env URL']),
    ...(objects.length ? [] : ['no objects']),
  ];
}

export function inputsFromRunText({ text, runDir }) {
  const normalized = text.replace(/\r\n?/g, '\n');
  const header = runHeader(normalized);
  const envUrl = libraryUrl(header?.Env);
  const objects = testObjects(normalized);
  const parts = runDirParts(runDir);
  const key = checkedKey(parts.key);
  return {
    source: 'run', ...parts, key: key.key, runDir, envUrl, envId: envIdOf(envUrl),
    build: header?.Build ?? null,
    projectId: (header?.Project ?? '').match(HEX_32)?.[0] ?? null,
    objects, problems: [...runProblems({ header, envUrl, objects }), ...key.problems],
  };
}

export function inputsFromFlags({ env, reports = [], key, project } = {}) {
  const envUrl = /^https?:\/\//.test(env ?? '') ? libraryUrl(env) : null;
  const objects = reports.map(id => ({ name: null, id }));
  const checked = checkedKey(key);
  return {
    source: 'flags', key: checked.key, runId: null, runDir: null, envUrl, envId: envIdOf(env),
    build: null, projectId: project ?? null, objects,
    problems: [...(env ? [] : ['no env']), ...(objects.length ? [] : ['no objects']), ...checked.problems],
  };
}
