// T3.5 (owner-approved 2026-11-25): create the dedicated, non-shared Bombadil lane account on tec-l-1183620.
// Idempotent: stops if the user exists. The password is generated here, appended to the gitignored .env as
// QA_FORMAL_BACKTEST_PASS (with _USER and _URL) BEFORE the REST call, and never printed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { libraryUrl, login, readEnv } from './rest.mjs';

const USERNAME = 'formal-backtest-1';
const FULL_NAME = 'Formal backtest lane 1 (qa-skills Bombadil)';
const DESC = 'Dedicated non-shared lane for the formal-integration Bombadil known-bug backtest (ADR 0059, T3.5). Created 2026-11-25.';
const GROUPS = ['Group1'];
const ENV_FILE = process.env.ENV_FILE || '.env';

function newPassword() {
  const pick = (set, n) => Array.from(crypto.randomBytes(n), (b) => set[b % set.length]).join('');
  const chars = pick('ABCDEFGHJKLMNPQRSTUVWXYZ', 4) + pick('abcdefghijkmnopqrstuvwxyz', 8) + pick('23456789', 4) + pick('#%+=_', 2);
  return chars.split('').sort(() => crypto.randomInt(3) - 1).join('');
}

function saveCredentials(env, password) {
  if (env.QA_FORMAL_BACKTEST_USER) throw new Error('.env already has QA_FORMAL_BACKTEST_USER; not overwriting');
  const lines = ['', '# Formal-integration Bombadil backtest lane (dedicated, created 2026-11-25)',
    'QA_FORMAL_BACKTEST_USER=' + USERNAME, 'QA_FORMAL_BACKTEST_PASS=' + password,
    'QA_FORMAL_BACKTEST_URL=' + env.QA_ENV_TEC_L_1183620_LIBRARY_URL];
  fs.appendFileSync(ENV_FILE, lines.join('\n') + '\n');
}

const env = readEnv(ENV_FILE);
const s = await login(libraryUrl(env), env.QA_LIBRARY_ADMINISTRATOR_USER, env.QA_LIBRARY_ADMINISTRATOR_PASS);
try {
  const found = await s.call('GET', 'api/users?abbreviationBegins=' + USERNAME + '&limit=5');
  if ((found.json || []).some((u) => (u.username || u.abbreviation) === USERNAME)) throw new Error('user exists; stop');
  const groups = await s.call('GET', 'api/usergroups?nameBegins=Group1&limit=10');
  const ids = (groups.json || []).filter((g) => GROUPS.includes(g.name)).map((g) => g.id);
  if (ids.length !== GROUPS.length) throw new Error('group lookup failed: ' + groups.status);
  const password = newPassword();
  saveCredentials(env, password);
  const body = { username: USERNAME, fullName: FULL_NAME, description: DESC, password, enabled: true,
    requireNewPassword: false, passwordModifiable: false, standardAuth: true, memberships: ids };
  const c = await s.call('POST', 'api/users', body);
  if (c.status >= 300) console.error('create failed: remove the QA_FORMAL_BACKTEST_* block appended to ' + ENV_FILE + ' before a rerun');
  const id = c.json?.id;
  const back = id ? await s.call('GET', 'api/users/' + id) : null;
  console.log(JSON.stringify({ status: c.status, error: c.status >= 300 ? (c.json?.message || c.text) : undefined, id,
    memberOf: (back?.json?.memberships || []).map((g) => g.name), enabled: back?.json?.enabled }));
} finally { await s.logout(); }
