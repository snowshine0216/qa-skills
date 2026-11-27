import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnvText, readEnvFile, credentialsFor, restLogin } from '../rest/session.mjs';

const VARS = { user: 'QA_EXPLORE_X_LIBRARY_USER', pass: 'QA_EXPLORE_X_LIBRARY_PASS' };
const LIB = 'https://host/MicroStrategyLibrary/';

function fakeResponse({ status = 200, json, headers = {}, cookies = [] } = {}) {
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status,
    headers: { get: name => lower[name.toLowerCase()] ?? null, getSetCookie: () => cookies },
    text: async () => (json === undefined ? '' : JSON.stringify(json)),
  };
}

function fakeFetch(answer) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method, headers: init.headers ?? {}, body: init.body === undefined ? undefined : JSON.parse(init.body) });
    return answer(url, init);
  };
  return { fetch, calls };
}

const LOGIN_OK = fakeResponse({ status: 204, headers: { 'x-mstr-authtoken': 'TOKEN' }, cookies: ['JSESSIONID=abc; Path=/; HttpOnly', 'lb=1; Path=/'] });

describe('parseEnvText', () => {
  it('reads KEY=value lines, strips quotes, keeps empty values, skips comments', () => {
    const text = '# note\nA=1\nB="two words"\nC=\'q\'\nD=\nexport E=5\nnot a line\nF=x=y\n';
    expect(parseEnvText(text)).toEqual({ A: '1', B: 'two words', C: 'q', D: '', E: '5', F: 'x=y' });
  });
  it('handles CRLF line ends', () => {
    expect(parseEnvText('A=1\r\nB=\r\n')).toEqual({ A: '1', B: '' });
  });
});

describe('readEnvFile', () => {
  it('reads a file from disk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xpl-env-'));
    writeFileSync(join(dir, '.env'), 'A=1\nB=\n');
    expect(readEnvFile(join(dir, '.env'))).toEqual({ A: '1', B: '' });
  });
});

describe('credentialsFor', () => {
  it('returns the user and password', () => {
    const env = { [VARS.user]: 'xpl', [VARS.pass]: 'pw' };
    expect(credentialsFor(env, VARS)).toEqual({ username: 'xpl', password: 'pw' });
  });
  it('accepts an empty password only when allowed', () => {
    const env = { [VARS.user]: 'xpl', [VARS.pass]: '' };
    expect(credentialsFor(env, VARS, { allowEmptyPassword: true })).toEqual({ username: 'xpl', password: '' });
    expect(() => credentialsFor(env, VARS)).toThrow(VARS.pass);
  });
  it('rejects a missing password variable even when empty is allowed', () => {
    expect(() => credentialsFor({ [VARS.user]: 'xpl' }, VARS, { allowEmptyPassword: true })).toThrow(`${VARS.pass} missing`);
  });
  it('rejects a missing or empty user', () => {
    expect(() => credentialsFor({ [VARS.pass]: '' }, VARS, { allowEmptyPassword: true })).toThrow(VARS.user);
    expect(() => credentialsFor({ [VARS.user]: '', [VARS.pass]: 'pw' }, VARS)).toThrow(VARS.user);
  });
  it('never puts a value in the error', () => {
    const env = { [VARS.user]: 'secret-user', [VARS.pass]: '' };
    expect(() => credentialsFor(env, VARS)).toThrow(expect.objectContaining({ message: expect.not.stringContaining('secret-user') }));
  });
});

describe('restLogin', () => {
  it('posts the login body with loginMode 1', async () => {
    const { fetch, calls } = fakeFetch(() => LOGIN_OK);
    await restLogin({ fetch, lib: 'https://host/MicroStrategyLibrary', username: 'xpl', password: '' });
    expect(calls[0]).toMatchObject({ url: `${LIB}api/auth/login`, method: 'POST', body: { username: 'xpl', password: '', loginMode: 1 } });
  });
  it('throws on a login status other than 204, without the credentials', async () => {
    const { fetch } = fakeFetch(() => fakeResponse({ status: 401 }));
    await expect(restLogin({ fetch, lib: LIB, username: 'xpl', password: 'pw' })).rejects.toThrow('login failed: HTTP 401');
  });
  it('sends token, cookies and extra headers on later calls and parses JSON', async () => {
    const { fetch, calls } = fakeFetch(url => (url.endsWith('login') ? LOGIN_OK : fakeResponse({ json: { id: 'F' } })));
    const session = await restLogin({ fetch, lib: LIB, username: 'xpl', password: '' });
    const res = await session.call('POST', 'api/folders', { name: 'n' }, { 'X-MSTR-ProjectID': 'P' });
    expect(res).toEqual({ status: 200, json: { id: 'F' }, text: '' });
    expect(calls[1].url).toBe(`${LIB}api/folders`);
    expect(calls[1].headers).toMatchObject({ 'X-MSTR-AuthToken': 'TOKEN', Cookie: 'JSESSIONID=abc; lb=1', 'X-MSTR-ProjectID': 'P', 'Content-Type': 'application/json' });
    expect(calls[1].body).toEqual({ name: 'n' });
  });
  it('returns non-JSON text cut short', async () => {
    const { fetch } = fakeFetch(url => (url.endsWith('login') ? LOGIN_OK : { status: 500, headers: { get: () => null }, text: async () => 'x'.repeat(900) }));
    const session = await restLogin({ fetch, lib: LIB, username: 'xpl', password: '' });
    const res = await session.call('GET', 'api/x');
    expect(res.json).toBeNull();
    expect(res.text).toHaveLength(400);
  });
  it('logs out with the token and returns the status', async () => {
    const { fetch, calls } = fakeFetch(url => (url.endsWith('login') ? LOGIN_OK : fakeResponse({ status: 204 })));
    const session = await restLogin({ fetch, lib: LIB, username: 'xpl', password: '' });
    expect(await session.logout()).toBe(204);
    expect(calls[1]).toMatchObject({ url: `${LIB}api/auth/logout`, method: 'POST', headers: { 'X-MSTR-AuthToken': 'TOKEN' } });
  });
  it('does not expose the token or password on the session', async () => {
    const { fetch } = fakeFetch(() => LOGIN_OK);
    const session = await restLogin({ fetch, lib: LIB, username: 'xpl', password: 'pw' });
    expect(Object.keys(session).sort()).toEqual(['call', 'logout']);
  });
});
