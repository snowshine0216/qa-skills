// What one qa-test-explore invocation runs against: its id, the Save As prefix, the start URL and URL boundary of a run
// copy, Bombadil's arguments, and the STOP file. Pure.
const pad = n => String(n).padStart(2, '0');

export const runIdOf = date => `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-`
  + `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;

// A --run-id must be one runIdOf printed (by the dry run), so it can never leave output/qa-test-explore/<x>/.
export const isRunId = v => typeof v === 'string' && /^\d{8}-\d{6}$/.test(v);

export const prefixOf = runId => `XPL_${runId}`;

const trimmed = lib => lib.replace(/\/+$/, '');

// The report-mode app's direct editor URL (the pilot's start; K53--K46 is the editor's page key).
export const startUrl = ({ lib, app, project, objectId }) => `${trimmed(lib)}/app/config/${app}/${project}/${objectId}/K53--K46/edit`;

// The boundary is the project under the app: a Save As moves the editor to the new object's id (probe 2026-11-27).
// The postflight's objects-touched check covers what this widens.
export const allowPrefix = ({ lib, app, project }) => `${trimmed(lib)}/app/config/${app}/${project}/`;

export const bombadilArgs = ({ port, minutes, allow, output, start }) => [
  'browser', 'test-external', '--remote-debugger', `http://127.0.0.1:${port}`, `--time-limit=${minutes}m`,
  '--instrument-javascript', 'inline', '--allow-url', `${allow}*`, '--output-path', output, start, 'spec.ts',
];

// Bombadil runs in the spec run copy, so a relative --output-path would point inside it (X9 attempt 2: run.bin never
// written). Maps that value through toAbs; every other argument is kept.
export const absOutputPath = (args, toAbs) => args.map((a, i) =>
  (i > 0 && args[i - 1] === '--output-path' && !a.startsWith('/') ? toAbs(a) : a));

// One STOP file per environment: a failed safety check writes it, and no run starts on that account until a human
// removes it.
export const stopFilePath = (mainRoot, envId) => `${trimmed(mainRoot)}/output/qa-test-explore/STOP-${envId}`;

// The admin account the connection sweep logs in with (run/deps.mjs).
export const ADMIN_VARS = Object.freeze({ user: 'QA_LIBRARY_ADMINISTRATOR_USER', pass: 'QA_LIBRARY_ADMINISTRATOR_PASS' });

// The variables a live run reads, by name only: the account's (an empty password is valid) and the admin's (both set).
export const envVarProblems = (env, vars) => [
  ...[vars.user, vars.pass, vars.libraryUrl].filter(name => !(name in env)),
  ...[ADMIN_VARS.user, ADMIN_VARS.pass].filter(name => !env[name]),
].map(name => `ENV_FILE has no ${name}`);
