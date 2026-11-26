// Admin REST session for the formal-integration backtest infrastructure (T3.5) on tec-l-1183620.
// Credentials come only from the main checkout .env (ENV_FILE; default ./.env, or the primary checkout's .env when run
// from a linked worktree); nothing is printed or written.
import fs from 'node:fs';
import path from 'node:path';

// ./.env, else the primary checkout's: a linked worktree's .git file names <main>/.git/worktrees/<name>.
function defaultEnvPath(cwd = process.cwd()) {
  if (fs.existsSync(path.join(cwd, '.env'))) return path.join(cwd, '.env');
  const gitFile = path.join(cwd, '.git');
  if (!fs.existsSync(gitFile) || fs.statSync(gitFile).isDirectory()) return '.env';
  const gitdir = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(gitFile, 'utf8'))?.[1]?.trim() || '';
  const main = gitdir.split(path.sep + '.git' + path.sep + 'worktrees' + path.sep)[0];
  return main ? path.join(main, '.env') : '.env';
}

export function readEnv(file = process.env.ENV_FILE || defaultEnvPath()) {
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l));
  return Object.fromEntries(lines.map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')];
  }));
}

export async function login(lib, username, password) {
  const r = await fetch(lib + 'api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, loginMode: 1 }),
  });
  if (r.status !== 204) throw new Error('login failed: HTTP ' + r.status);
  const cookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  const headers = { 'X-MSTR-AuthToken': r.headers.get('x-mstr-authtoken'), Cookie: cookie, 'Content-Type': 'application/json' };
  const call = async (method, path, body, extra = {}) => {
    const res = await fetch(lib + path, { method, headers: { ...headers, ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: res.status, json, text: json ? '' : text.slice(0, 400), location: res.headers.get('location') };
  };
  return { call, logout: () => call('POST', 'api/auth/logout') };
}

export function libraryUrl(env) {
  return env.QA_ENV_TEC_L_1183620_LIBRARY_URL.replace(/\/?$/, '/');
}
