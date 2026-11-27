// REST session for the exploration account (I/O edge; fetch is passed in). Credentials are read from the primary
// checkout .env by the caller and never printed, returned or put in an error message.
import { readFileSync } from 'node:fs';

const LINE = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;
const QUOTED = /^(["'])(.*)\1$/;

export function parseEnvText(text) {
  const pairs = text.split(/\r?\n/).map(line => LINE.exec(line.trim())).filter(Boolean);
  return Object.fromEntries(pairs.map(([, key, raw]) => [key, raw.trim().replace(QUOTED, '$2')]));
}

export function readEnvFile(path) {
  return parseEnvText(readFileSync(path, 'utf8'));
}

// An empty password is valid for the exploration account (a missing variable is not); see lib/env.mjs requireConfig,
// which rejects empty values and so is not used here.
export function credentialsFor(env, vars, { allowEmptyPassword = false } = {}) {
  if (!env[vars.user]) throw new Error(`${vars.user} missing or empty in .env`);
  if (!(vars.pass in env)) throw new Error(`${vars.pass} missing in .env`);
  if (env[vars.pass] === '' && !allowEmptyPassword) throw new Error(`${vars.pass} is empty in .env`);
  return { username: env[vars.user], password: env[vars.pass] };
}

const withSlash = lib => lib.replace(/\/?$/, '/');

const cookieHeader = headers => (headers.getSetCookie?.() ?? []).map(cookie => cookie.split(';')[0]).join('; ');

async function readBody(res) {
  const text = await res.text();
  try {
    return { json: text ? JSON.parse(text) : null, text: '' };
  } catch {
    return { json: null, text: text.slice(0, 400) };
  }
}

async function postLogin({ fetch, base, username, password }) {
  const res = await fetch(`${base}api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, loginMode: 1 }),
  });
  if (res.status !== 204) throw new Error(`login failed: HTTP ${res.status}`);
  return { 'X-MSTR-AuthToken': res.headers.get('x-mstr-authtoken'), Cookie: cookieHeader(res.headers) };
}

export async function restLogin({ fetch, lib, username, password }) {
  const base = withSlash(lib);
  const auth = await postLogin({ fetch, base, username, password });
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...auth, 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, ...(await readBody(res)) };
  };
  const logout = async () => (await call('POST', 'api/auth/logout')).status;
  return { call, logout };
}
