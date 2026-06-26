# library-language-users Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a skill that idempotently provisions MicroStrategy Library test users, each set to a distinct custom language — custom language + duplicated user via REST, the "My Language" preference via the Library browser GUI.

**Architecture:** A deterministic Node orchestrator (`run.mjs`) loops a config list of base languages. Pure logic (env/config parsing, base-language resolution, idempotency diffs, username derivation) lives in small pure modules; I/O lives at the edges — a `fetch`-based MSTR REST client (`rest.mjs`) and an `agent-browser` CLI wrapper (`agentBrowser.mjs`). Per entry: (a) ensure the custom language exists via REST, (b) ensure the duplicated user exists via REST, (c) set "My Language" via a scripted `agent-browser` sequence. An AI failure-analyst subagent engages only on a browser-step failure (the `ocu-sanity-test` pattern). Exit codes: 0 done, 1 config/REST error, 2 browser-step failure (self-heal).

**Tech Stack:** Node 22 (ESM), native `fetch`, `agent-browser` CLI, vitest, the repo's `strategy-knowledge` facade.

---

## Verified API facts (live, `tec-l-1265449.labs.microstrategy.com`)

Spec: `GET /MicroStrategyLibrary/api/openapi.json?visibility=all`. API base = `${LIB_BASE_URL}/api`.

- **Auth:** `POST /api/auth/login` body `{username,password,loginMode:1}` → `204`, token in `X-MSTR-AuthToken` response header.
- **Languages:** `GET /api/languages` → array of `{ name, id, lcid, baseLanguageLcid, languageAbbreviation, ... }`. Base ⇔ `baseLanguageLcid === lcid`. Custom ⇔ `baseLanguageLcid !== lcid` (e.g. `{name:"Japanese 2", lcid:1049617, baseLanguageLcid:1041, languageAbbreviation:"ja_JP_1"}`).
- **Create language:** `POST /api/languages` body `{baseLanguageLcid:int, name:string}` (no required fields beyond these) → `200` with a `Language` object (includes `lcid` + `languageAbbreviation`).
- **Find user by login:** `GET /api/users?abbreviationBegins=<login>&limit=100` → array; the login name is the `abbreviation` field. Exact-match on `abbreviation`.
- **Memberships:** `GET /api/users/{id}/memberships` → array of group objects `{id,name,...}`; group ids = `.map(g=>g.id)`.
- **Create user:** `POST /api/users` body requires `username` + `fullName`; also accepts `password`, `memberships` (group-id array), `enabled`. `username` is the login (surfaces as `abbreviation`).
- **User read-back:** `GET /api/users/{id}` → includes `languageId`. **User preference:** `GET /api/preferences/user/{name}` (e.g. `locale`) → `{name,value}`; default `value:"-1"`.
- Source user `aexpm` exists; login name (abbreviation) = `aexpm`.

---

## File structure

```
skills/library-language-users/
  SKILL.md                       # frontmatter + run/heal instructions
  .env.example
  config/
    languages.json               # default base-language list
  scripts/
    run.sh                       # bash entry: load .env + nvm, exec run.mjs
    run.mjs                      # orchestrator
    lib/
      env.mjs                    # loadEnv / redact (pure)
      config.mjs                 # parseLanguageConfig / loadLanguageConfig (pure + read)
      derive.mjs                 # isBaseLanguage / buildBaseIndex / resolveBase / findExistingCustom / deriveUsername (pure)
      rest.mjs                   # MSTR REST client (fetch — I/O)
      languages.mjs              # ensureCustomLanguage (injected rest)
      users.mjs                  # ensureUser (injected rest)
      agentBrowser.mjs           # runCommand (spawnSync agent-browser — I/O)
      selectors.mjs              # Library login + My-Language selectors (constants)
      browserSetLanguage.mjs     # setMyLanguage deterministic sequence
      report.mjs                 # renderReport (pure)
    test/
      env.test.mjs
      config.test.mjs
      derive.test.mjs
      rest.test.mjs
      languages.test.mjs
      users.test.mjs
      agentBrowser.test.mjs
      browserSetLanguage.test.mjs
      report.test.mjs
      run.smoke.test.mjs
  .claude/agents/
    library-lang-failure-analyst.agent.md
```

**Conventions:** ESM, `const` by default, pure functions return new values, I/O only in `rest.mjs` / `agentBrowser.mjs` / `run.mjs`. Tests import from `../lib/<m>.mjs`. Run a single test file with:
`npx vitest run skills/library-language-users/scripts/test/<file>.test.mjs` (from repo root).

---

## Task 1: `env.mjs` — environment loader (pure)

**Files:**
- Create: `skills/library-language-users/scripts/lib/env.mjs`
- Test: `skills/library-language-users/scripts/test/env.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/env.test.mjs
import { describe, it, expect } from 'vitest'
import { loadEnv, redact } from '../lib/env.mjs'

const full = {
  LIB_BASE_URL: 'https://h/MicroStrategyLibrary/',
  LIB_ADMIN_USER: 'administrator',
  LIB_ADMIN_PASS: '1',
  NEW_USER_PASS: '1',
}

describe('loadEnv', () => {
  it('returns a normalized config with trailing slash stripped and default source user', () => {
    const cfg = loadEnv(full)
    expect(cfg).toEqual({
      baseUrl: 'https://h/MicroStrategyLibrary',
      adminUser: 'administrator',
      adminPass: '1',
      newUserPass: '1',
      sourceUser: 'aexpm',
    })
  })

  it('honors an explicit SOURCE_USER', () => {
    expect(loadEnv({ ...full, SOURCE_USER: 'tester' }).sourceUser).toBe('tester')
  })

  it('throws listing every missing required var', () => {
    expect(() => loadEnv({ LIB_BASE_URL: 'x' })).toThrow(/LIB_ADMIN_USER, LIB_ADMIN_PASS, NEW_USER_PASS/)
  })
})

describe('redact', () => {
  it('masks both passwords', () => {
    const r = redact(loadEnv(full))
    expect(r.adminPass).toBe('***')
    expect(r.newUserPass).toBe('***')
    expect(r.adminUser).toBe('administrator')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/env.test.mjs`
Expected: FAIL — `Cannot find module '../lib/env.mjs'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/library-language-users/scripts/lib/env.mjs
const REQUIRED = ['LIB_BASE_URL', 'LIB_ADMIN_USER', 'LIB_ADMIN_PASS', 'NEW_USER_PASS']

export function loadEnv(env) {
  const missing = REQUIRED.filter((k) => !env[k] || String(env[k]).trim() === '')
  if (missing.length) {
    throw new Error(
      `Missing required env vars: ${missing.join(', ')}. ` +
        `Set them in the skill-local .env (see skills/library-language-users/.env.example).`,
    )
  }
  return {
    baseUrl: env.LIB_BASE_URL.replace(/\/+$/, ''),
    adminUser: env.LIB_ADMIN_USER,
    adminPass: env.LIB_ADMIN_PASS,
    newUserPass: env.NEW_USER_PASS,
    sourceUser: env.SOURCE_USER && env.SOURCE_USER.trim() !== '' ? env.SOURCE_USER : 'aexpm',
  }
}

export function redact(config) {
  return { ...config, adminPass: '***', newUserPass: '***' }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/env.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/scripts/lib/env.mjs skills/library-language-users/scripts/test/env.test.mjs
git commit -m "feat(library-language-users): env loader with validation + redaction"
```

---

## Task 2: `config.mjs` — language-list parser (pure + file read)

**Files:**
- Create: `skills/library-language-users/scripts/lib/config.mjs`
- Test: `skills/library-language-users/scripts/test/config.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/config.test.mjs
import { describe, it, expect, afterAll } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseLanguageConfig, loadLanguageConfig } from '../lib/config.mjs'

describe('parseLanguageConfig', () => {
  it('accepts a JSON string with a non-empty languages array of names and lcids', () => {
    expect(parseLanguageConfig('{"languages":["Japanese",2052]}')).toEqual(['Japanese', 2052])
  })

  it('accepts an already-parsed object', () => {
    expect(parseLanguageConfig({ languages: ['Japanese'] })).toEqual(['Japanese'])
  })

  it('throws on invalid JSON', () => {
    expect(() => parseLanguageConfig('{nope')).toThrow(/Invalid language config JSON/)
  })

  it('throws when languages is missing or empty', () => {
    expect(() => parseLanguageConfig('{"languages":[]}')).toThrow(/non-empty "languages" array/)
    expect(() => parseLanguageConfig('{}')).toThrow(/non-empty "languages" array/)
  })

  it('throws when an entry is neither string nor number', () => {
    expect(() => parseLanguageConfig({ languages: [{ x: 1 }] })).toThrow(/name \(string\) or LCID \(number\)/)
  })
})

describe('loadLanguageConfig', () => {
  const dir = mkdtempSync(join(tmpdir(), 'llu-config-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('reads and parses a config file', () => {
    const p = join(dir, 'languages.json')
    writeFileSync(p, '{"languages":["Chinese (Simplified)"]}')
    expect(loadLanguageConfig(p)).toEqual(['Chinese (Simplified)'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/config.test.mjs`
Expected: FAIL — `Cannot find module '../lib/config.mjs'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/library-language-users/scripts/lib/config.mjs
import { readFileSync } from 'node:fs'

export function parseLanguageConfig(raw) {
  let data
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch (e) {
      throw new Error(`Invalid language config JSON: ${e.message}`)
    }
  } else {
    data = raw
  }
  const list = data?.languages
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('Language config must have a non-empty "languages" array')
  }
  for (const entry of list) {
    if (typeof entry !== 'string' && typeof entry !== 'number') {
      throw new Error(
        `Each language entry must be a base-language name (string) or LCID (number); got ${JSON.stringify(entry)}`,
      )
    }
  }
  return list
}

export function loadLanguageConfig(path) {
  return parseLanguageConfig(readFileSync(path, 'utf8'))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/config.test.mjs`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/scripts/lib/config.mjs skills/library-language-users/scripts/test/config.test.mjs
git commit -m "feat(library-language-users): language-list config parser"
```

---

## Task 3: `derive.mjs` — pure resolution + idempotency helpers

**Files:**
- Create: `skills/library-language-users/scripts/lib/derive.mjs`
- Test: `skills/library-language-users/scripts/test/derive.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/derive.test.mjs
import { describe, it, expect } from 'vitest'
import {
  isBaseLanguage,
  buildBaseIndex,
  resolveBase,
  findExistingCustom,
  deriveUsername,
} from '../lib/derive.mjs'

const LANGS = [
  { name: 'Chinese (Simplified)', id: 'C1', lcid: 2052, baseLanguageLcid: 2052, languageAbbreviation: 'zh_CN' },
  { name: 'Japanese', id: 'J1', lcid: 1041, baseLanguageLcid: 1041, languageAbbreviation: 'ja_JP' },
  { name: 'Japanese 2', id: 'J2', lcid: 1049617, baseLanguageLcid: 1041, languageAbbreviation: 'ja_JP_1' },
]

describe('isBaseLanguage', () => {
  it('is true when baseLanguageLcid equals lcid', () => {
    expect(isBaseLanguage(LANGS[0])).toBe(true)
    expect(isBaseLanguage(LANGS[2])).toBe(false)
  })
})

describe('buildBaseIndex + resolveBase', () => {
  const idx = buildBaseIndex(LANGS)

  it('resolves by exact name (case-insensitive)', () => {
    expect(resolveBase('japanese', idx)).toMatchObject({ lcid: 1041, name: 'Japanese' })
  })

  it('resolves by numeric lcid', () => {
    expect(resolveBase(2052, idx)).toMatchObject({ name: 'Chinese (Simplified)' })
  })

  it('resolves by numeric-string lcid', () => {
    expect(resolveBase('2052', idx)).toMatchObject({ name: 'Chinese (Simplified)' })
  })

  it('returns null for an unknown base and never resolves a custom language', () => {
    expect(resolveBase('Klingon', idx)).toBeNull()
    expect(resolveBase(1049617, idx)).toBeNull() // custom lcid, not a base
  })
})

describe('findExistingCustom', () => {
  it('finds a derived custom off the base and ignores the base itself', () => {
    expect(findExistingCustom(1041, LANGS)).toMatchObject({ id: 'J2' })
  })

  it('returns null when no custom is derived off the base', () => {
    expect(findExistingCustom(2052, LANGS)).toBeNull()
  })
})

describe('deriveUsername', () => {
  it('joins source user and abbreviation with an underscore', () => {
    expect(deriveUsername('aexpm', 'ja_JP_1')).toBe('aexpm_ja_JP_1')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/derive.test.mjs`
Expected: FAIL — `Cannot find module '../lib/derive.mjs'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/library-language-users/scripts/lib/derive.mjs
export function isBaseLanguage(lang) {
  return lang.baseLanguageLcid === lang.lcid
}

export function buildBaseIndex(languages) {
  const byLcid = new Map()
  const byName = new Map()
  for (const l of languages) {
    if (isBaseLanguage(l)) {
      byLcid.set(l.lcid, l)
      byName.set(l.name.toLowerCase(), l)
    }
  }
  return { byLcid, byName }
}

export function resolveBase(entry, baseIndex) {
  if (typeof entry === 'number') return baseIndex.byLcid.get(entry) ?? null
  const byName = baseIndex.byName.get(String(entry).toLowerCase())
  if (byName) return byName
  const asNum = Number(entry)
  if (!Number.isNaN(asNum) && String(entry).trim() !== '') {
    return baseIndex.byLcid.get(asNum) ?? null
  }
  return null
}

export function findExistingCustom(baseLcid, languages) {
  return languages.find((l) => l.baseLanguageLcid === baseLcid && l.lcid !== baseLcid) ?? null
}

export function deriveUsername(sourceUser, abbreviation) {
  return `${sourceUser}_${abbreviation}`
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/derive.test.mjs`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/scripts/lib/derive.mjs skills/library-language-users/scripts/test/derive.test.mjs
git commit -m "feat(library-language-users): base-language resolution + idempotency helpers"
```

---

## Task 4: `rest.mjs` — MSTR REST client (fetch I/O)

**Files:**
- Create: `skills/library-language-users/scripts/lib/rest.mjs`
- Test: `skills/library-language-users/scripts/test/rest.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/rest.test.mjs
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  login,
  listLanguages,
  createLanguage,
  findUserByLogin,
  getUser,
  getUserMemberships,
  createUser,
  getUserPreference,
} from '../lib/rest.mjs'

const BASE = 'https://h/MicroStrategyLibrary'
afterEach(() => vi.unstubAllGlobals())

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('login', () => {
  it('posts credentials and returns the auth token header', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204, headers: { 'X-MSTR-AuthToken': 'TOK' } }))
    vi.stubGlobal('fetch', fetchMock)
    const token = await login(BASE, 'administrator', '1')
    expect(token).toBe('TOK')
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('https://h/MicroStrategyLibrary/api/auth/login')
    expect(opts.method).toBe('POST')
    expect(JSON.parse(opts.body)).toEqual({ username: 'administrator', password: '1', loginMode: 1 })
  })

  it('throws when no token header is present', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    await expect(login(BASE, 'a', 'b')).rejects.toThrow(/no X-MSTR-AuthToken/)
  })
})

describe('listLanguages', () => {
  it('GETs /api/languages with the token header and returns the array', async () => {
    const fetchMock = vi.fn(async () => jsonResponse([{ name: 'Japanese' }]))
    vi.stubGlobal('fetch', fetchMock)
    const langs = await listLanguages(BASE, 'TOK')
    expect(langs).toEqual([{ name: 'Japanese' }])
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('https://h/MicroStrategyLibrary/api/languages')
    expect(opts.headers['X-MSTR-AuthToken']).toBe('TOK')
  })
})

describe('createLanguage', () => {
  it('POSTs baseLanguageLcid + name and returns the created Language', async () => {
    const created = { id: 'L9', name: 'Japanese', lcid: 1049618, baseLanguageLcid: 1041, languageAbbreviation: 'ja_JP_2' }
    const fetchMock = vi.fn(async () => jsonResponse(created))
    vi.stubGlobal('fetch', fetchMock)
    const res = await createLanguage(BASE, 'TOK', { baseLanguageLcid: 1041, name: 'Japanese' })
    expect(res).toEqual(created)
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('https://h/MicroStrategyLibrary/api/languages')
    expect(opts.method).toBe('POST')
    expect(JSON.parse(opts.body)).toEqual({ baseLanguageLcid: 1041, name: 'Japanese' })
  })

  it('throws on a non-ok status with the body text', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bad', { status: 400 })))
    await expect(createLanguage(BASE, 'TOK', { baseLanguageLcid: 1, name: 'x' })).rejects.toThrow(/createLanguage failed: 400 bad/)
  })
})

describe('findUserByLogin', () => {
  it('queries abbreviationBegins and exact-matches the abbreviation', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse([
        { id: 'U1', abbreviation: 'aexpm_extra' },
        { id: 'U2', abbreviation: 'aexpm' },
      ]),
    )
    vi.stubGlobal('fetch', fetchMock)
    const user = await findUserByLogin(BASE, 'TOK', 'aexpm')
    expect(user).toEqual({ id: 'U2', abbreviation: 'aexpm' })
    expect(fetchMock.mock.calls[0][0]).toBe('https://h/MicroStrategyLibrary/api/users?abbreviationBegins=aexpm&limit=100')
  })

  it('returns null when no exact match exists', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([{ id: 'U1', abbreviation: 'aexpm_x' }])))
    expect(await findUserByLogin(BASE, 'TOK', 'aexpm')).toBeNull()
  })
})

describe('getUserMemberships', () => {
  it('returns the array of group ids', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([{ id: 'G1', name: 'Everyone' }, { id: 'G2', name: 'AI' }])))
    expect(await getUserMemberships(BASE, 'TOK', 'U2')).toEqual(['G1', 'G2'])
  })
})

describe('getUser', () => {
  it('GETs the user by id', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'U2', languageId: 'L9' }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await getUser(BASE, 'TOK', 'U2')).toEqual({ id: 'U2', languageId: 'L9' })
    expect(fetchMock.mock.calls[0][0]).toBe('https://h/MicroStrategyLibrary/api/users/U2')
  })
})

describe('createUser', () => {
  it('POSTs username, fullName, password, memberships, enabled:true', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'NEW', abbreviation: 'aexpm_ja_JP_2' }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const res = await createUser(BASE, 'TOK', {
      username: 'aexpm_ja_JP_2',
      fullName: 'aexpm_ja_JP_2',
      password: '1',
      memberships: ['G1', 'G2'],
    })
    expect(res).toEqual({ id: 'NEW', abbreviation: 'aexpm_ja_JP_2' })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body).toEqual({
      username: 'aexpm_ja_JP_2',
      fullName: 'aexpm_ja_JP_2',
      password: '1',
      memberships: ['G1', 'G2'],
      enabled: true,
    })
  })
})

describe('getUserPreference', () => {
  it('GETs /api/preferences/user/<name> and returns {name,value}', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ name: 'locale', value: '-1' }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await getUserPreference(BASE, 'TOK', 'locale')).toEqual({ name: 'locale', value: '-1' })
    expect(fetchMock.mock.calls[0][0]).toBe('https://h/MicroStrategyLibrary/api/preferences/user/locale')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/rest.test.mjs`
Expected: FAIL — `Cannot find module '../lib/rest.mjs'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/library-language-users/scripts/lib/rest.mjs
function apiBase(baseUrl) {
  return `${baseUrl}/api`
}

function authHeaders(token, extra = {}) {
  return { 'X-MSTR-AuthToken': token, Accept: 'application/json', ...extra }
}

async function fail(prefix, res) {
  return new Error(`${prefix} failed: ${res.status} ${await res.text()}`)
}

export async function login(baseUrl, username, password) {
  const res = await fetch(`${apiBase(baseUrl)}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, loginMode: 1 }),
  })
  if (res.status !== 204 && !res.ok) throw await fail('login', res)
  const token = res.headers.get('X-MSTR-AuthToken')
  if (!token) throw new Error('Login succeeded but no X-MSTR-AuthToken header was returned')
  return token
}

export async function listLanguages(baseUrl, token) {
  const res = await fetch(`${apiBase(baseUrl)}/languages`, { headers: authHeaders(token) })
  if (!res.ok) throw await fail('listLanguages', res)
  const data = await res.json()
  return Array.isArray(data) ? data : data.languages ?? []
}

export async function createLanguage(baseUrl, token, { baseLanguageLcid, name }) {
  const res = await fetch(`${apiBase(baseUrl)}/languages`, {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ baseLanguageLcid, name }),
  })
  if (!res.ok) throw await fail('createLanguage', res)
  return res.json()
}

export async function findUserByLogin(baseUrl, token, login) {
  const url = `${apiBase(baseUrl)}/users?abbreviationBegins=${encodeURIComponent(login)}&limit=100`
  const res = await fetch(url, { headers: authHeaders(token) })
  if (!res.ok) throw await fail('findUserByLogin', res)
  const data = await res.json()
  const arr = Array.isArray(data) ? data : data.users ?? []
  return arr.find((u) => u.abbreviation === login) ?? null
}

export async function getUser(baseUrl, token, userId) {
  const res = await fetch(`${apiBase(baseUrl)}/users/${userId}`, { headers: authHeaders(token) })
  if (!res.ok) throw await fail('getUser', res)
  return res.json()
}

export async function getUserMemberships(baseUrl, token, userId) {
  const res = await fetch(`${apiBase(baseUrl)}/users/${userId}/memberships`, { headers: authHeaders(token) })
  if (!res.ok) throw await fail('getUserMemberships', res)
  const data = await res.json()
  const arr = Array.isArray(data) ? data : data.memberships ?? []
  return arr.map((g) => g.id)
}

export async function createUser(baseUrl, token, { username, fullName, password, memberships }) {
  const res = await fetch(`${apiBase(baseUrl)}/users`, {
    method: 'POST',
    headers: authHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ username, fullName, password, memberships, enabled: true }),
  })
  if (!res.ok) throw await fail('createUser', res)
  return res.json()
}

export async function getUserPreference(baseUrl, token, name) {
  const res = await fetch(`${apiBase(baseUrl)}/preferences/user/${encodeURIComponent(name)}`, {
    headers: authHeaders(token),
  })
  if (!res.ok) throw await fail('getUserPreference', res)
  return res.json()
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/rest.test.mjs`
Expected: PASS (11 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/scripts/lib/rest.mjs skills/library-language-users/scripts/test/rest.test.mjs
git commit -m "feat(library-language-users): MSTR REST client (auth, languages, users, preferences)"
```

---

## Task 5: `languages.mjs` — ensure custom language (step a)

**Files:**
- Create: `skills/library-language-users/scripts/lib/languages.mjs`
- Test: `skills/library-language-users/scripts/test/languages.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/languages.test.mjs
import { describe, it, expect, vi } from 'vitest'
import { ensureCustomLanguage } from '../lib/languages.mjs'

const BASE_LANG = { name: 'Japanese', lcid: 1041, baseLanguageLcid: 1041 }
const CUSTOM = { id: 'J2', name: 'Japanese', lcid: 1049617, baseLanguageLcid: 1041, languageAbbreviation: 'ja_JP_1' }

describe('ensureCustomLanguage', () => {
  it('reuses an existing custom derived off the base (skipped, no create call)', async () => {
    const rest = { createLanguage: vi.fn() }
    const res = await ensureCustomLanguage(rest, {
      baseUrl: 'B',
      token: 'T',
      base: BASE_LANG,
      languages: [{ ...BASE_LANG, id: 'JB' }, CUSTOM],
    })
    expect(res).toEqual({ status: 'skipped', language: CUSTOM })
    expect(rest.createLanguage).not.toHaveBeenCalled()
  })

  it('creates a custom named after the base when none exists', async () => {
    const created = { id: 'NEW', name: 'Japanese', lcid: 1049618, baseLanguageLcid: 1041, languageAbbreviation: 'ja_JP_2' }
    const rest = { createLanguage: vi.fn(async () => created) }
    const res = await ensureCustomLanguage(rest, {
      baseUrl: 'B',
      token: 'T',
      base: BASE_LANG,
      languages: [{ ...BASE_LANG, id: 'JB' }],
    })
    expect(res).toEqual({ status: 'created', language: created })
    expect(rest.createLanguage).toHaveBeenCalledWith('B', 'T', { baseLanguageLcid: 1041, name: 'Japanese' })
  })

  it('throws if the created language has no abbreviation to derive a username from', async () => {
    const rest = { createLanguage: vi.fn(async () => ({ id: 'NEW', name: 'Japanese', lcid: 5, baseLanguageLcid: 1041 })) }
    await expect(
      ensureCustomLanguage(rest, { baseUrl: 'B', token: 'T', base: BASE_LANG, languages: [] }),
    ).rejects.toThrow(/no languageAbbreviation/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/languages.test.mjs`
Expected: FAIL — `Cannot find module '../lib/languages.mjs'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/library-language-users/scripts/lib/languages.mjs
import { findExistingCustom } from './derive.mjs'

export async function ensureCustomLanguage(rest, { baseUrl, token, base, languages }) {
  const existing = findExistingCustom(base.lcid, languages)
  if (existing) return { status: 'skipped', language: existing }
  const created = await rest.createLanguage(baseUrl, token, { baseLanguageLcid: base.lcid, name: base.name })
  if (!created.languageAbbreviation) {
    throw new Error(
      `Created language "${base.name}" has no languageAbbreviation in the response; cannot derive a username. Response: ${JSON.stringify(created)}`,
    )
  }
  return { status: 'created', language: created }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/languages.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/scripts/lib/languages.mjs skills/library-language-users/scripts/test/languages.test.mjs
git commit -m "feat(library-language-users): ensureCustomLanguage (idempotent step a)"
```

---

## Task 6: `users.mjs` — ensure duplicated user (step b)

**Files:**
- Create: `skills/library-language-users/scripts/lib/users.mjs`
- Test: `skills/library-language-users/scripts/test/users.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/users.test.mjs
import { describe, it, expect, vi } from 'vitest'
import { ensureUser } from '../lib/users.mjs'

const ARGS = { baseUrl: 'B', token: 'T', sourceUser: 'aexpm', password: '1', abbreviation: 'ja_JP_1' }

describe('ensureUser', () => {
  it('skips when the target user already exists (no create call)', async () => {
    const existing = { id: 'EX', abbreviation: 'aexpm_ja_JP_1' }
    const rest = {
      findUserByLogin: vi.fn(async (b, t, login) => (login === 'aexpm_ja_JP_1' ? existing : null)),
      getUserMemberships: vi.fn(),
      createUser: vi.fn(),
    }
    const res = await ensureUser(rest, ARGS)
    expect(res).toEqual({ status: 'skipped', username: 'aexpm_ja_JP_1', user: existing })
    expect(rest.createUser).not.toHaveBeenCalled()
  })

  it('duplicates aexpm: copies memberships, sets password, creates the user', async () => {
    const source = { id: 'SRC', abbreviation: 'aexpm' }
    const created = { id: 'NEW', abbreviation: 'aexpm_ja_JP_1' }
    const rest = {
      findUserByLogin: vi.fn(async (b, t, login) => (login === 'aexpm' ? source : null)),
      getUserMemberships: vi.fn(async () => ['G1', 'G2']),
      createUser: vi.fn(async () => created),
    }
    const res = await ensureUser(rest, ARGS)
    expect(res).toEqual({ status: 'created', username: 'aexpm_ja_JP_1', user: created })
    expect(rest.getUserMemberships).toHaveBeenCalledWith('B', 'T', 'SRC')
    expect(rest.createUser).toHaveBeenCalledWith('B', 'T', {
      username: 'aexpm_ja_JP_1',
      fullName: 'aexpm_ja_JP_1',
      password: '1',
      memberships: ['G1', 'G2'],
    })
  })

  it('throws when the source user is not found', async () => {
    const rest = { findUserByLogin: vi.fn(async () => null), getUserMemberships: vi.fn(), createUser: vi.fn() }
    await expect(ensureUser(rest, ARGS)).rejects.toThrow(/Source user "aexpm" not found/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/users.test.mjs`
Expected: FAIL — `Cannot find module '../lib/users.mjs'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/library-language-users/scripts/lib/users.mjs
import { deriveUsername } from './derive.mjs'

export async function ensureUser(rest, { baseUrl, token, sourceUser, password, abbreviation }) {
  const username = deriveUsername(sourceUser, abbreviation)
  const existing = await rest.findUserByLogin(baseUrl, token, username)
  if (existing) return { status: 'skipped', username, user: existing }

  const source = await rest.findUserByLogin(baseUrl, token, sourceUser)
  if (!source) throw new Error(`Source user "${sourceUser}" not found`)
  const memberships = await rest.getUserMemberships(baseUrl, token, source.id)
  const user = await rest.createUser(baseUrl, token, { username, fullName: username, password, memberships })
  return { status: 'created', username, user }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/users.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/scripts/lib/users.mjs skills/library-language-users/scripts/test/users.test.mjs
git commit -m "feat(library-language-users): ensureUser duplicate-of-aexpm (idempotent step b)"
```

---

## Task 7: `agentBrowser.mjs` — agent-browser CLI wrapper (I/O)

**Files:**
- Create: `skills/library-language-users/scripts/lib/agentBrowser.mjs`
- Test: `skills/library-language-users/scripts/test/agentBrowser.test.mjs`

This mirrors `skills/ocu-sanity-test/scripts/lib/agentBrowser.mjs` — keep it minimal.

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/agentBrowser.test.mjs
import { describe, it, expect } from 'vitest'
import { runCommand } from '../lib/agentBrowser.mjs'

describe('runCommand', () => {
  it('shells out to a command and returns {status,stdout,stderr}', () => {
    // Use a guaranteed-present binary by overriding via env is overkill; assert the shape
    // against a non-existent binary path through spawnSync semantics: status is non-null number
    // OR null with an error. We assert the returned object shape only.
    const r = runCommand(['--version'])
    expect(r).toHaveProperty('status')
    expect(r).toHaveProperty('stdout')
    expect(r).toHaveProperty('stderr')
  })
})
```

> Note: this test only asserts the return shape (it does not require `agent-browser` to be installed; if absent, `spawnSync` returns `status:null` and an error, and the object still has the three keys defaulted). The real browser behavior is exercised in Task 12 (live validation).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/agentBrowser.test.mjs`
Expected: FAIL — `Cannot find module '../lib/agentBrowser.mjs'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/library-language-users/scripts/lib/agentBrowser.mjs
import { spawnSync } from 'node:child_process'

export function runCommand(args, { cwd } = {}) {
  const res = spawnSync('agent-browser', args, { encoding: 'utf8', cwd })
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/agentBrowser.test.mjs`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/scripts/lib/agentBrowser.mjs skills/library-language-users/scripts/test/agentBrowser.test.mjs
git commit -m "feat(library-language-users): agent-browser CLI wrapper"
```

---

## Task 8: `selectors.mjs` — Library login + My-Language selector constants

The Library **login** selectors are known (reused from `ocu-sanity-test/ensureLoggedIn.mjs`): `#username`, `#password`, `#loginButton`. The **preferences / My-Language** selectors are NOT yet known — they are discovered live in Task 12. This file holds both as named constants so `browserSetLanguage.mjs` stays selector-agnostic and unit-testable.

**Files:**
- Create: `skills/library-language-users/scripts/lib/selectors.mjs`

- [ ] **Step 1: Create the constants file (no test — pure data; consumed by Task 9's tests via injection)**

```javascript
// skills/library-language-users/scripts/lib/selectors.mjs
//
// Library login selectors are reused from ocu-sanity-test/ensureLoggedIn.mjs and are stable.
// The preferences/My-Language selectors below are PLACEHOLDERS confirmed/corrected in Task 12
// (live discovery). Knowledge-first: consult `strategy-knowledge` (retrieve --query "My Language
// user preference Library") before editing these; record findings back to strategy-knowledge.
export const LIBRARY_PREFS = {
  // --- known login selectors ---
  loginPath: '', // opens `${baseUrl}/` → Library login form
  username: '#username',
  password: '#password',
  loginButton: '#loginButton',

  // --- preferences / My Language (confirm in Task 12) ---
  preferencesPath: 'app/preferences', // opens `${baseUrl}/app/preferences`
  myLanguageLabel: 'My Language', // visible label of the language control
  saveButton: 'Save', // visible text/role of the Save control
  savedToast: 'saved', // text shown after a successful save
}
```

- [ ] **Step 2: Commit**

```bash
git add skills/library-language-users/scripts/lib/selectors.mjs
git commit -m "feat(library-language-users): selector constants (login known, prefs placeholders for live discovery)"
```

---

## Task 9: `browserSetLanguage.mjs` — set My Language via GUI (step c)

The function emits a deterministic `agent-browser` command sequence and throws on any failed command. Selectors are injected (default `LIBRARY_PREFS`) so the test asserts the sequence independent of the placeholder values.

**Files:**
- Create: `skills/library-language-users/scripts/lib/browserSetLanguage.mjs`
- Test: `skills/library-language-users/scripts/test/browserSetLanguage.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/browserSetLanguage.test.mjs
import { describe, it, expect } from 'vitest'
import { setMyLanguage } from '../lib/browserSetLanguage.mjs'

const SEL = {
  loginPath: '',
  username: '#username',
  password: '#password',
  loginButton: '#loginButton',
  preferencesPath: 'app/preferences',
  myLanguageLabel: 'My Language',
  saveButton: 'Save',
  savedToast: 'saved',
}

function mockRun() {
  const calls = []
  const runCommand = (argv) => {
    calls.push(argv)
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runCommand, calls }
}

describe('setMyLanguage', () => {
  it('logs in as the user, opens prefs, selects the language, saves, screenshots', async () => {
    const { runCommand, calls } = mockRun()
    const res = await setMyLanguage({
      baseUrl: 'https://h/MicroStrategyLibrary',
      username: 'aexpm_ja_JP_1',
      password: '1',
      languageName: 'Japanese',
      screenshotPath: '/tmp/shot.png',
      runCommand,
      selectors: SEL,
    })
    expect(res.status).toBe('ok')
    expect(res.screenshot).toBe('/tmp/shot.png')
    expect(calls).toEqual([
      ['open', 'https://h/MicroStrategyLibrary/'],
      ['wait', '--load', 'networkidle'],
      ['fill', '#username', 'aexpm_ja_JP_1'],
      ['fill', '#password', '1'],
      ['click', '#loginButton'],
      ['wait', '--load', 'networkidle'],
      ['open', 'https://h/MicroStrategyLibrary/app/preferences'],
      ['wait', '--text', 'My Language'],
      ['find', 'label', 'My Language', 'select', 'Japanese'],
      ['find', 'text', 'Save', 'click'],
      ['wait', '--text', 'saved'],
      ['screenshot', '/tmp/shot.png'],
    ])
  })

  it('passes --headed to open when headed is true', async () => {
    const { runCommand, calls } = mockRun()
    await setMyLanguage({
      baseUrl: 'https://h/MicroStrategyLibrary',
      username: 'u',
      password: 'p',
      languageName: 'Japanese',
      screenshotPath: '/tmp/s.png',
      headed: true,
      runCommand,
      selectors: SEL,
    })
    expect(calls[0]).toEqual(['open', 'https://h/MicroStrategyLibrary/', '--headed'])
  })

  it('throws when a command fails, naming the command', async () => {
    const runCommand = (argv) =>
      argv[0] === 'click' ? { status: 1, stdout: '', stderr: 'no button' } : { status: 0, stdout: '', stderr: '' }
    await expect(
      setMyLanguage({
        baseUrl: 'https://h/MicroStrategyLibrary',
        username: 'u',
        password: 'p',
        languageName: 'Japanese',
        screenshotPath: '/tmp/s.png',
        runCommand,
        selectors: SEL,
      }),
    ).rejects.toThrow(/click #loginButton failed: no button/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/browserSetLanguage.test.mjs`
Expected: FAIL — `Cannot find module '../lib/browserSetLanguage.mjs'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/library-language-users/scripts/lib/browserSetLanguage.mjs
import { runCommand as defaultRun } from './agentBrowser.mjs'
import { LIBRARY_PREFS } from './selectors.mjs'

export async function setMyLanguage({
  baseUrl,
  username,
  password,
  languageName,
  screenshotPath,
  headed = false,
  runCommand = defaultRun,
  selectors = LIBRARY_PREFS,
}) {
  const run = (argv) => {
    const r = runCommand(argv)
    if (r.status !== 0) {
      throw new Error(`${argv.join(' ')} failed: ${r.stderr || r.stdout || `exit ${r.status}`}`)
    }
    return r
  }

  // 1. login as the target user (fresh session — orchestrator closes the daemon first)
  run(['open', `${baseUrl}/${selectors.loginPath}`, ...(headed ? ['--headed'] : [])])
  run(['wait', '--load', 'networkidle'])
  run(['fill', selectors.username, username])
  run(['fill', selectors.password, password])
  run(['click', selectors.loginButton])
  run(['wait', '--load', 'networkidle'])

  // 2. open preferences and locate the My Language control
  run(['open', `${baseUrl}/${selectors.preferencesPath}`])
  run(['wait', '--text', selectors.myLanguageLabel])

  // 3. select the custom language by name, then save
  run(['find', 'label', selectors.myLanguageLabel, 'select', languageName])
  run(['find', 'text', selectors.saveButton, 'click'])
  run(['wait', '--text', selectors.savedToast])

  // 4. capture evidence
  run(['screenshot', screenshotPath])
  return { status: 'ok', screenshot: screenshotPath }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/browserSetLanguage.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/scripts/lib/browserSetLanguage.mjs skills/library-language-users/scripts/test/browserSetLanguage.test.mjs
git commit -m "feat(library-language-users): setMyLanguage agent-browser sequence (step c)"
```

---

## Task 10: `report.mjs` — render result matrix (pure)

**Files:**
- Create: `skills/library-language-users/scripts/lib/report.mjs`
- Test: `skills/library-language-users/scripts/test/report.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/report.test.mjs
import { describe, it, expect } from 'vitest'
import { renderReport } from '../lib/report.mjs'

describe('renderReport', () => {
  it('renders a header and one row per result', () => {
    const md = renderReport('run-123', [
      {
        base: 'Japanese',
        language: { name: 'Japanese', languageAbbreviation: 'ja_JP_1' },
        languageStatus: 'created',
        username: 'aexpm_ja_JP_1',
        userStatus: 'created',
        langSet: 'ok',
        note: '',
      },
      {
        base: 'Klingon',
        languageStatus: 'error',
        userStatus: '-',
        langSet: '-',
        note: 'unknown base language',
      },
    ])
    expect(md).toContain('# library-language-users — run-123')
    expect(md).toContain('| Base | Custom language | Language | User | User status | My Language | Note |')
    expect(md).toContain('| Japanese | Japanese (ja_JP_1) | created | aexpm_ja_JP_1 | created | ok |  |')
    expect(md).toContain('| Klingon | - | error | - | - | - | unknown base language |')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/report.test.mjs`
Expected: FAIL — `Cannot find module '../lib/report.mjs'`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/library-language-users/scripts/lib/report.mjs
export function renderReport(runId, results) {
  const header =
    `# library-language-users — ${runId}\n\n` +
    `| Base | Custom language | Language | User | User status | My Language | Note |\n` +
    `|---|---|---|---|---|---|---|\n`
  const rows = results
    .map((r) => {
      const lang = r.language ? `${r.language.name} (${r.language.languageAbbreviation})` : '-'
      return `| ${r.base} | ${lang} | ${r.languageStatus} | ${r.username ?? '-'} | ${r.userStatus} | ${r.langSet} | ${r.note ?? ''} |`
    })
    .join('\n')
  return header + rows + '\n'
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/report.test.mjs`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/scripts/lib/report.mjs skills/library-language-users/scripts/test/report.test.mjs
git commit -m "feat(library-language-users): result matrix renderer"
```

---

## Task 11: `run.mjs` + `run.sh` — orchestrator with exit codes

**Files:**
- Create: `skills/library-language-users/scripts/run.mjs`
- Create: `skills/library-language-users/scripts/run.sh`
- Test: `skills/library-language-users/scripts/test/run.smoke.test.mjs`

The unit-level guarantee here is the **config-error guard** (exit 1 with the reminder) via a subprocess smoke test; the full happy/fail paths are exercised live in Task 12.

- [ ] **Step 1: Write the failing test**

```javascript
// skills/library-language-users/scripts/test/run.smoke.test.mjs
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const RUN = join(SCRIPTS_DIR, 'run.mjs')

describe('run.mjs main guard', () => {
  it('exits 1 with a reminder when required env vars are missing', () => {
    const res = spawnSync(process.execPath, [RUN], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH }, // no LIB_* vars
    })
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/Missing required env vars/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/library-language-users/scripts/test/run.smoke.test.mjs`
Expected: FAIL — process exits non-1 / file missing (`run.mjs` not yet created).

- [ ] **Step 3: Write the orchestrator**

```javascript
// skills/library-language-users/scripts/run.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv, redact } from './lib/env.mjs'
import { loadLanguageConfig } from './lib/config.mjs'
import { buildBaseIndex, resolveBase } from './lib/derive.mjs'
import * as rest from './lib/rest.mjs'
import { ensureCustomLanguage } from './lib/languages.mjs'
import { ensureUser } from './lib/users.mjs'
import { setMyLanguage } from './lib/browserSetLanguage.mjs'
import { runCommand } from './lib/agentBrowser.mjs'
import { renderReport } from './lib/report.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT_ROOT = join(SKILL_DIR, '..', '..', 'output', 'library-language-users')

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config') out.config = argv[++i]
    else if (argv[i] === '--languages') out.languages = argv[++i]
    else if (argv[i] === '--run-id') out.runId = argv[++i]
  }
  return out
}

function newRunId(date) {
  return date.toISOString().replace(/[:.]/g, '-')
}

async function verifyLanguageSet(config, username, customLanguage) {
  // Read back as the new user: did user.languageId become the custom language,
  // or did the locale preference move off the default "-1"?
  const userToken = await rest.login(config.baseUrl, username, config.newUserPass)
  const me = await rest.findUserByLogin(config.baseUrl, userToken, username)
  const user = me ? await rest.getUser(config.baseUrl, userToken, me.id) : null
  const locale = await rest.getUserPreference(config.baseUrl, userToken, 'locale').catch(() => null)
  const byLanguageId = user?.languageId && user.languageId === customLanguage.id
  const byLocale = locale && locale.value && locale.value !== '-1'
  return {
    ok: Boolean(byLanguageId || byLocale),
    languageId: user?.languageId ?? null,
    locale: locale?.value ?? null,
  }
}

async function main() {
  const config = loadEnv(process.env) // throws the reminder (-> exit 1) if anything is missing
  const opts = parseArgs(process.argv.slice(2))
  const headed = process.env.LIB_HEADED === '1'

  const configPath = opts.config
    ? isAbsolute(opts.config)
      ? opts.config
      : join(process.cwd(), opts.config)
    : join(SKILL_DIR, 'config', 'languages.json')
  const entries = opts.languages ? opts.languages.split(',').map((s) => s.trim()) : loadLanguageConfig(configPath)

  const id = opts.runId ?? newRunId(new Date())
  const runDir = join(OUTPUT_ROOT, id)
  const shotsDir = join(runDir, 'screenshots')
  mkdirSync(shotsDir, { recursive: true })
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ runId: id, config: redact(config), entries }, null, 2))

  const token = await rest.login(config.baseUrl, config.adminUser, config.adminPass)
  const languages = await rest.listLanguages(config.baseUrl, token)
  const baseIndex = buildBaseIndex(languages)

  const results = []
  let browserFailed = false

  for (const entry of entries) {
    const base = resolveBase(entry, baseIndex)
    if (!base) {
      results.push({ base: String(entry), languageStatus: 'error', userStatus: '-', langSet: '-', note: 'unknown base language' })
      continue
    }

    const langRes = await ensureCustomLanguage(rest, { baseUrl: config.baseUrl, token, base, languages })
    const lang = langRes.language
    if (langRes.status === 'created') languages.push(lang) // keep index data fresh within the run

    const userRes = await ensureUser(rest, {
      baseUrl: config.baseUrl,
      token,
      sourceUser: config.sourceUser,
      password: config.newUserPass,
      abbreviation: lang.languageAbbreviation,
    })

    const shot = join(shotsDir, `${userRes.username}.png`)
    let langSet = 'fail'
    let note = ''
    try {
      runCommand(['close', '--all']) // fresh session per user
      await setMyLanguage({
        baseUrl: config.baseUrl,
        username: userRes.username,
        password: config.newUserPass,
        languageName: lang.name,
        screenshotPath: shot,
        headed,
      })
      const v = await verifyLanguageSet(config, userRes.username, lang)
      langSet = v.ok ? 'ok' : 'check'
      note = v.ok ? '' : `verify read-back: languageId=${v.languageId} locale=${v.locale}`
    } catch (err) {
      langSet = 'fail'
      browserFailed = true
      note = err.message
      writeFileSync(
        join(runDir, `failure-${userRes.username}.json`),
        JSON.stringify(
          { entry, base, language: lang, username: userRes.username, error: err.message, ts: new Date().toISOString() },
          null,
          2,
        ),
      )
    }

    results.push({
      base: base.name,
      language: lang,
      languageStatus: langRes.status,
      username: userRes.username,
      userStatus: userRes.status,
      langSet,
      note,
    })
    if (browserFailed) break // stop on first browser failure; leave the daemon alive for the analyst
  }

  writeFileSync(join(runDir, 'result.json'), JSON.stringify(results, null, 2))
  writeFileSync(join(runDir, 'report.md'), renderReport(id, results))

  if (browserFailed) {
    console.error(`BROWSER STEP FAILED. See ${join(runDir, 'report.md')} and failure-*.json`)
    process.exit(2)
  }
  runCommand(['close', '--all'])
  console.log(`library-language-users DONE: ${results.length} entries. Report: ${join(runDir, 'report.md')}`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
```

- [ ] **Step 4: Write the bash entry**

```bash
# skills/library-language-users/scripts/run.sh
#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Load skill-local .env (host + credentials) if present
if [ -f "$SCRIPT_DIR/../.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$SCRIPT_DIR/../.env"
  set +a
fi

# Source nvm so the project Node version is used
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

node "$SCRIPT_DIR/run.mjs" "$@"
```

Then make it executable:

```bash
chmod +x skills/library-language-users/scripts/run.sh
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run skills/library-language-users/scripts/test/run.smoke.test.mjs`
Expected: PASS (1 test) — exit 1 + "Missing required env vars".

- [ ] **Step 6: Commit**

```bash
git add skills/library-language-users/scripts/run.mjs skills/library-language-users/scripts/run.sh skills/library-language-users/scripts/test/run.smoke.test.mjs
git commit -m "feat(library-language-users): orchestrator (run.mjs/run.sh) with exit-code contract"
```

---

## Task 12: Scaffold — SKILL.md, config, .env.example, failure-analyst agent

**Files:**
- Create: `skills/library-language-users/SKILL.md`
- Create: `skills/library-language-users/config/languages.json`
- Create: `skills/library-language-users/.env.example`
- Create: `skills/library-language-users/.claude/agents/library-lang-failure-analyst.agent.md`

- [ ] **Step 1: SKILL.md**

```markdown
---
name: library-language-users
description: Idempotently provision MicroStrategy Library test users, each set to a distinct custom language. Custom language + duplicated user are created via REST; the "My Language" preference is set via agent-browser. Runs AI-free; AI engages only on a browser-step failure.
command: bash skills/library-language-users/scripts/run.sh
allowed-tools: Bash, Read, Edit, Agent, Write
---

# library-language-users

For each base language in the config, ensures (idempotently): (a) a custom language derived from
and named after the base, (b) a Library login user `aexpm_<abbr>` duplicated from `aexpm`, and
(c) that user's "My Language" set via the Library GUI.

## Required run inputs (remind the user every run)

Set in the skill-local `.env` (see `.env.example`):
- `LIB_BASE_URL` (e.g. `https://<host>/MicroStrategyLibrary`)
- `LIB_ADMIN_USER`, `LIB_ADMIN_PASS` (admin REST credentials)
- `NEW_USER_PASS` (password for created users — same as `aexpm`, i.e. `1`)
- optional `SOURCE_USER` (default `aexpm`), `LIB_HEADED=1` (watch the browser)

## Knowledge first

For any Library/GUI question (the "My Language" flow, selectors), consult `strategy-knowledge`
BEFORE acting: `bash skills/strategy-knowledge/scripts/run.sh retrieve --query "My Language user preference Library"`.

## Run

1. `bash skills/library-language-users/scripts/run.sh` (optionally `--config <path>` or `--languages "Japanese,Chinese (Simplified)"`).
2. **Exit 0** → done. Read `output/library-language-users/<run-id>/report.md`; surface the matrix.
   Rows with `My Language = check` need a human eyeball of the screenshot.
3. **Exit 2** → a browser step failed. Enter the self-heal loop.
4. **Exit 1** → config/REST error. Relay the message; do not proceed.

## Self-heal loop (AI engages ONLY here)

On exit 2:
1. Read the newest `output/library-language-users/<run-id>/failure-*.json`.
2. Invoke the `library-lang-failure-analyst` subagent with that file + the `selectors.mjs` constants.
   It returns `{ verdict, reasoning, patch? }`.
3. Act on the verdict:
   - **SCRIPT_BUG**: apply the returned selector `patch` to `scripts/lib/selectors.mjs`, then re-run
     just that entry: `... run.sh --languages "<that base>" --run-id <same-id>`. Max 3 attempts.
   - **PRODUCT_ISSUE** / **ENVIRONMENT**: stop and report the evidence.
4. Never relax the verification to force a pass.

## Telemetry

After the run, fire the repo telemetry epilogue with skill name `library-language-users`.
```

- [ ] **Step 2: Default config**

```json
{
  "languages": ["Japanese", "Chinese (Simplified)"]
}
```

> The names must match base-language names in the target env exactly (resolved against `GET /api/languages`; the skill errors clearly on an unknown base). Edit per environment.

- [ ] **Step 3: .env.example**

```bash
# skills/library-language-users/.env.example
LIB_BASE_URL=https://tec-l-1265449.labs.microstrategy.com/MicroStrategyLibrary
LIB_ADMIN_USER=administrator
LIB_ADMIN_PASS=1
NEW_USER_PASS=1
# SOURCE_USER=aexpm
# LIB_HEADED=1
```

- [ ] **Step 4: Failure-analyst agent** (mirror `ocu-failure-analyst.agent.md`)

```markdown
---
name: library-lang-failure-analyst
description: Classifies a library-language-users browser-step failure (setting "My Language") as SCRIPT_BUG / PRODUCT_ISSUE / ENVIRONMENT and, for selector drift, returns a selectors.mjs patch.
model: claude-sonnet-4-5
allowed-tools: Read, Bash(agent-browser:*)
---

You analyze ONE failed browser step from the library-language-users skill (logging in as a created
user and setting "My Language" in Library preferences). The browser daemon is still alive at the
failed screen — you may run `agent-browser snapshot -i` and `agent-browser get ...` to inspect the
live page (read-only; do not click or mutate state).

Input: the `failure-*.json` context + the current `scripts/lib/selectors.mjs` constants.

Consult `strategy-knowledge` (retrieve --query "My Language user preference Library") and the
`strategy-test` topic files for the correct MicroStrategy selectors before proposing a patch.

Decide a verdict:
- **SCRIPT_BUG** — the control/flow exists but a selector or wait is wrong (renamed label, changed
  path, too-short wait). Return a `patch`: the corrected key(s) of `LIBRARY_PREFS`
  (e.g. `preferencesPath`, `myLanguageLabel`, `saveButton`, `savedToast`), justified by the snapshot.
- **PRODUCT_ISSUE** — the My-Language control is structurally absent, the custom language is missing
  from the picker, or the save errors. Provide evidence (snapshot excerpt, console).
- **ENVIRONMENT** — login failed (bad user/pass), or a network/timeout unrelated to selectors.

Output JSON only:
{ "verdict": "SCRIPT_BUG|PRODUCT_ISSUE|ENVIRONMENT", "reasoning": "...",
  "patch": { "preferencesPath": "...", "myLanguageLabel": "...", "saveButton": "...", "savedToast": "..." } | null }
```

- [ ] **Step 5: Commit**

```bash
git add skills/library-language-users/SKILL.md skills/library-language-users/config/languages.json skills/library-language-users/.env.example skills/library-language-users/.claude/agents/library-lang-failure-analyst.agent.md
git commit -m "feat(library-language-users): SKILL.md, default config, .env.example, failure-analyst agent"
```

---

## Task 13: Full-suite green + live validation (selector discovery)

**Files:**
- Modify (likely): `skills/library-language-users/scripts/lib/selectors.mjs` (correct the placeholders)

- [ ] **Step 1: Run the skill's whole test folder**

Run: `npx vitest run skills/library-language-users/`
Expected: PASS (all tests across the 10 files).

- [ ] **Step 2: Confirm no regressions in the wider suite**

Run: `npm run test:vitest`
Expected: same 2 pre-existing `qa-plan-orchestrator` xmindmark failures as the baseline, everything else green. (Recorded in the worktree baseline; this skill must add zero new failures.)

- [ ] **Step 3: Create the live `.env`**

```bash
cp skills/library-language-users/.env.example skills/library-language-users/.env
# .env is gitignored at repo root; confirm it is NOT tracked:
git check-ignore skills/library-language-users/.env || echo "WARNING: add skills/library-language-users/.env to .gitignore"
```

- [ ] **Step 4: Discover/confirm the My-Language selectors (knowledge-first)**

1. `bash skills/strategy-knowledge/scripts/run.sh retrieve --query "My Language user preference Library"` — apply anything found to `selectors.mjs`.
2. If knowledge is silent: with the connected browser, log in to Library as `administrator`/`1`, open user preferences, and capture the real values for `preferencesPath`, `myLanguageLabel`, the language control, `saveButton`, and `savedToast`. Update `selectors.mjs`. Record the findings back to `strategy-knowledge` (drafts/inbox).

- [ ] **Step 5: Live run against the lab env (one language first)**

Run: `LIB_HEADED=1 bash skills/library-language-users/scripts/run.sh --languages "Japanese"`
Expected: exit 0; `output/library-language-users/<run-id>/report.md` shows `language: created|skipped`, `user: created|skipped`, `My Language: ok`. If `ok`, the read-back confirmed the change; tighten `verifyLanguageSet` if you observe exactly which field (`languageId` vs `locale`) the GUI updates and remove the unused branch. If `check`/`fail`, use the failure-analyst loop.

- [ ] **Step 6: Re-run to prove idempotency**

Run: `bash skills/library-language-users/scripts/run.sh --languages "Japanese"`
Expected: exit 0; report shows `language: skipped` and `user: skipped` (no duplicates created).

- [ ] **Step 7: Commit any selector corrections**

```bash
git add skills/library-language-users/scripts/lib/selectors.mjs
git commit -m "fix(library-language-users): confirm My-Language selectors from live Library"
```

---

## Self-Review (completed)

- **Spec coverage:** (a) language create → Tasks 4/5; (b) user duplicate → Tasks 4/6; (c) My Language via GUI → Tasks 8/9 + verify in 11; idempotency → Tasks 3/5/6 + live proof in 13; config (base list, overridable) → Task 2 + 12; env/.env → Tasks 1/12; knowledge-first → SKILL.md + agent (12) + Task 13; deterministic + AI-only-on-failure → Tasks 9/11/12; output dir + report → Tasks 10/11; duplication via memberships → Task 6. All spec sections map to a task.
- **Placeholder scan:** the only deliberate "to confirm live" values are the prefs selectors in `selectors.mjs` — this is correct for browser automation (selectors must be captured from the real UI, as `ocu-sanity-test` does); they are isolated, injected, and finalized in Task 13. No `TODO`/`TBD` in code.
- **Type consistency:** module signatures are consistent across tasks — `rest` client methods (`createLanguage`, `findUserByLogin`, `getUserMemberships`, `createUser`, `getUser`, `getUserPreference`, `login`, `listLanguages`), `ensureCustomLanguage(rest,{baseUrl,token,base,languages})`, `ensureUser(rest,{...,abbreviation})`, `setMyLanguage({...,runCommand,selectors})`, `renderReport(runId,results)`, and the `result` row shape used by `report.mjs` matches what `run.mjs` pushes.
