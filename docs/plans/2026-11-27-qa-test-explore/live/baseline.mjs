#!/usr/bin/env node
// X9 operator script, read-only: the exploration account's QA_EXPLORE_RUNS contents, the originals' dateModified and
// version, and how many connections the (shared) account has open. Prints JSON with ids, names, dates and counts;
// never a credential. Credentials come only from ENV_FILE (default: the primary checkout's .env).
// Usage: node --use-system-ca docs/plans/2026-11-27-qa-test-explore/live/baseline.mjs <reportId>...
import { join } from 'node:path';
import { resolveMainRepoRoot } from '../../../../lib/run-trace/paths.mjs';
import { credentialsFor, readEnvFile, restLogin } from '../../../../skills/qa-test-explore/scripts/rest/session.mjs';
import { listFolder, myReportsId, originalsSnapshot, RUNS_FOLDER } from '../../../../skills/qa-test-explore/scripts/rest/objects.mjs';
import { listUserConnections } from '../../../../skills/qa-test-explore/scripts/rest/monitors.mjs';

const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const USER = { user: 'QA_EXPLORE_TEC_L_1183620_LIBRARY_USER', pass: 'QA_EXPLORE_TEC_L_1183620_LIBRARY_PASS' };
const ADMIN = { user: 'QA_LIBRARY_ADMINISTRATOR_USER', pass: 'QA_LIBRARY_ADMINISTRATOR_PASS' };
const env = readEnvFile(process.env.ENV_FILE || join(resolveMainRepoRoot({ env: process.env }), '.env'));
const lib = env.QA_ENV_TEC_L_1183620_LIBRARY_URL;

async function accountView(ids) {
  const user = credentialsFor(env, USER, { allowEmptyPassword: true });
  const s = await restLogin({ fetch, lib, ...user });
  try {
    const runs = (await listFolder({ session: s, projectId: PROJECT, folderId: await myReportsId({ session: s, projectId: PROJECT }) })).filter(i => i.name === RUNS_FOLDER);
    const contents = runs.length ? (await listFolder({ session: s, projectId: PROJECT, folderId: runs[0].id })).map(({ id, name, type }) => ({ id, name, type })) : null;
    return { userName: user.username, runsFolder: runs.map(r => r.id), runsContents: contents, originals: await originalsSnapshot({ session: s, projectId: PROJECT, ids }) };
  } finally {
    await s.logout();
  }
}

async function connectionCount(userName) {
  const admin = await restLogin({ fetch, lib, ...credentialsFor(env, ADMIN) });
  try {
    return (await listUserConnections({ session: admin, userName })).length;
  } finally {
    await admin.logout();
  }
}

const { userName, ...view } = await accountView(process.argv.slice(2));
console.log(JSON.stringify({ ...view, connections: await connectionCount(userName), at: new Date().toISOString() }, null, 2));
