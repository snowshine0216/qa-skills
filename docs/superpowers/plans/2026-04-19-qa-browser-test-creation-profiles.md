# qa-browser-test Creation Profiles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Introduce named, reusable "creation profiles" (bundle of project, target path, URL/user slots, credentials, supporting objects) collected eagerly in a new Stage 3.5, persisted to a user-scoped registry, snapshotted per run, and consumed by Stage 6 instead of per-object `AskUserQuestion` prompts.

**Architecture:** Pure modules (`profileRegistry.mjs`, `profilesStageBuilder.mjs`) for merge/resolve/manifest logic. Thin I/O boundary for JSON registry load/save with `0600` permissions and atomic rename. New stage `profile_collection` in `workflowState.mjs`, new handler `runProfileCollection` in `runStage.mjs`. Stage 6 consumes per-run snapshot. Dep-classifier prompt (Stage 3) is extended to suggest profile names. CLI flags in `run.sh` allow non-interactive overrides and registry management.

**Tech Stack:** Node.js 22 ESM, Vitest, Bats, pure functional style per repo CLAUDE.md (const/spread/immutable, no classes).

**Spec:** [docs/superpowers/specs/2026-04-19-qa-browser-test-creation-profiles-design.md](../specs/2026-04-19-qa-browser-test-creation-profiles-design.md)

---

## File Structure

### New files

- `skills/qa-browser-test/scripts/lib/profileRegistry.mjs` — pure merge/resolve + thin `loadRegistry`/`saveRegistry` I/O boundary
- `skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs` — pure: `extractProfilesNeeded`, `computeMissingFields`, `buildProfilesManifest`
- `skills/qa-browser-test/scripts/lib/profileCli.mjs` — pure: parse `--profile-*` flags into an overrides object; helpers for `--profiles-list` / `--profiles-delete`
- `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
- `skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`
- `skills/qa-browser-test/scripts/test/profileCli.test.mjs`
- `skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs` — real temp dirs, `0600` verification
- `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs` — Stage 3.5 emission + resume
- `skills/qa-browser-test/scripts/test/runStageProfilesSnapshot.test.mjs` — Stage 6 consumes snapshot

### Modified files

- `skills/qa-browser-test/scripts/lib/runStage.mjs` — add `runProfileCollection`, dispatch entry, Stage 6 snapshot consumption
- `skills/qa-browser-test/scripts/lib/workflowState.mjs` — insert `profile_collection` stage id; `defaultTask` + `defaultRun` get the new stage
- `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs` — prompt extension and schema example update
- `skills/qa-browser-test/scripts/lib/envParserCli.mjs` — wire in `profileCli.mjs` parsing
- `skills/qa-browser-test/scripts/run.sh` — forward new `--profile*` flags to the Node entry
- `skills/qa-browser-test/SKILL.md` — Stage 3.5 section, flags table, registry docs, pipeline table row

---

## Conventions for every task below

- Working directory: repo root (`/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/hardcore-curran-24fd98`).
- Run one test file at a time during red/green: `npx vitest run <path>`.
- After every task's green step, run `npm run test:vitest` to confirm no regressions.
- Commit messages follow the existing `scope: imperative` style (`feat(qa-browser-test): …`).
- Never use destructive git flags. Never amend.
- Every function uses `const`, spread, and immutable patterns per `CLAUDE.md`.

---

## Task 1: Registry loader skeleton (empty-file & defaults)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
- Create: `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`

- [ ] **Step 1: Write the failing test**

Write `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { emptyRegistry, parseRegistry } from '../lib/profileRegistry.mjs'

describe('profileRegistry — parseRegistry', () => {
  it('returns an emptyRegistry shape for null/undefined input', () => {
    expect(parseRegistry(null)).toEqual(emptyRegistry())
    expect(parseRegistry(undefined)).toEqual(emptyRegistry())
  })

  it('returns an emptyRegistry shape for an empty object', () => {
    expect(parseRegistry({})).toEqual(emptyRegistry())
  })

  it('preserves a valid registry unchanged (aside from defaults)', () => {
    const input = {
      version: 1,
      default_profile: 'admin-shared',
      profiles: {
        'admin-shared': { role: 'library', project: 'Tutorial' },
      },
    }
    expect(parseRegistry(input)).toEqual({
      version: 1,
      default_profile: 'admin-shared',
      profiles: {
        'admin-shared': { role: 'library', project: 'Tutorial' },
      },
    })
  })

  it('fills in missing top-level fields with defaults', () => {
    const result = parseRegistry({ profiles: { foo: { role: 'library' } } })
    expect(result.version).toBe(1)
    expect(result.default_profile).toBeNull()
    expect(result.profiles).toEqual({ foo: { role: 'library' } })
  })
})

describe('profileRegistry — emptyRegistry', () => {
  it('returns { version: 1, default_profile: null, profiles: {} }', () => {
    expect(emptyRegistry()).toEqual({ version: 1, default_profile: null, profiles: {} })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: FAIL — `Cannot find module` for `profileRegistry.mjs`.

- [ ] **Step 3: Write minimal implementation**

Write `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`:

```javascript
// Pure + thin-I/O: creation-profile registry for qa-browser-test.
//
// Pure helpers are exported for unit testing. loadRegistry/saveRegistry are the
// only I/O boundaries and are kept deliberately thin.

export const REGISTRY_VERSION = 1

// Pure: empty-registry default.
export function emptyRegistry() {
  return { version: REGISTRY_VERSION, default_profile: null, profiles: {} }
}

// Pure: normalise a loaded/partial registry object into the canonical shape.
export function parseRegistry(raw) {
  if (!raw || typeof raw !== 'object') return emptyRegistry()
  const base = emptyRegistry()
  return {
    version: typeof raw.version === 'number' ? raw.version : base.version,
    default_profile:
      typeof raw.default_profile === 'string' ? raw.default_profile : base.default_profile,
    profiles: raw.profiles && typeof raw.profiles === 'object' ? { ...raw.profiles } : {},
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: PASS — 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profileRegistry.mjs \
        skills/qa-browser-test/scripts/test/profileRegistry.test.mjs
git commit -m "feat(qa-browser-test): add profileRegistry parse + empty shape"
```

---

## Task 2: Registry merge helper (updating a single profile)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
- Modify: `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`

- [ ] **Step 1: Write the failing test — append these cases to the existing file**

Append to `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`:

```javascript
import { upsertProfile } from '../lib/profileRegistry.mjs'

describe('profileRegistry — upsertProfile', () => {
  it('adds a new profile to an empty registry', () => {
    const before = emptyRegistry()
    const after = upsertProfile(before, 'admin-shared', { role: 'library', project: 'Tut' }, '2026-04-19T00:00:00Z')
    expect(after.profiles['admin-shared']).toEqual({
      role: 'library',
      project: 'Tut',
      updated_at: '2026-04-19T00:00:00Z',
    })
  })

  it('shallow-merges over an existing profile', () => {
    const before = {
      version: 1,
      default_profile: null,
      profiles: { foo: { role: 'library', project: 'Old', updated_at: 'prev' } },
    }
    const after = upsertProfile(before, 'foo', { project: 'New' }, '2026-04-19T00:00:00Z')
    expect(after.profiles.foo).toEqual({
      role: 'library',
      project: 'New',
      updated_at: '2026-04-19T00:00:00Z',
    })
  })

  it('does not mutate the input registry', () => {
    const before = emptyRegistry()
    const snapshot = JSON.parse(JSON.stringify(before))
    upsertProfile(before, 'foo', { role: 'library' }, '2026-04-19T00:00:00Z')
    expect(before).toEqual(snapshot)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: FAIL — `upsertProfile is not exported`.

- [ ] **Step 3: Write minimal implementation — append to `profileRegistry.mjs`**

Append to `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`:

```javascript
// Pure: return a new registry with `name` upserted. Shallow merge over existing
// profile. Never mutates inputs.
export function upsertProfile(registry, name, fields, updatedAt) {
  const existing = registry.profiles[name] || {}
  const nextProfile = { ...existing, ...fields, updated_at: updatedAt }
  return {
    ...registry,
    profiles: { ...registry.profiles, [name]: nextProfile },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: PASS — 7 tests pass total.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profileRegistry.mjs \
        skills/qa-browser-test/scripts/test/profileRegistry.test.mjs
git commit -m "feat(qa-browser-test): add upsertProfile pure merge helper"
```

---

## Task 3: Registry delete + default selection helpers

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
- Modify: `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`:

```javascript
import { deleteProfile, resolveDefaultProfile } from '../lib/profileRegistry.mjs'

describe('profileRegistry — deleteProfile', () => {
  it('removes the named profile', () => {
    const before = {
      version: 1,
      default_profile: 'other',
      profiles: { foo: { role: 'library' }, other: { role: 'library' } },
    }
    const after = deleteProfile(before, 'foo')
    expect(after.profiles).toEqual({ other: { role: 'library' } })
  })

  it('clears default_profile when deleting the default', () => {
    const before = {
      version: 1,
      default_profile: 'foo',
      profiles: { foo: { role: 'library' } },
    }
    const after = deleteProfile(before, 'foo')
    expect(after.default_profile).toBeNull()
    expect(after.profiles).toEqual({})
  })

  it('is a no-op when the name is absent', () => {
    const before = emptyRegistry()
    const after = deleteProfile(before, 'missing')
    expect(after).toEqual(before)
  })
})

describe('profileRegistry — resolveDefaultProfile', () => {
  it('prefers the CLI-provided default', () => {
    const registry = { version: 1, default_profile: 'registry-default', profiles: { a: {}, b: {} } }
    expect(resolveDefaultProfile(registry, 'cli-default')).toBe('cli-default')
  })

  it('falls back to registry default_profile', () => {
    const registry = { version: 1, default_profile: 'registry-default', profiles: { a: {} } }
    expect(resolveDefaultProfile(registry, null)).toBe('registry-default')
  })

  it('returns null when nothing is set', () => {
    const registry = emptyRegistry()
    expect(resolveDefaultProfile(registry, null)).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: FAIL — `deleteProfile / resolveDefaultProfile not exported`.

- [ ] **Step 3: Write minimal implementation — append to `profileRegistry.mjs`**

```javascript
// Pure: return a new registry with `name` removed. Clears default_profile if
// it pointed at the deleted entry. Never mutates inputs.
export function deleteProfile(registry, name) {
  if (!Object.prototype.hasOwnProperty.call(registry.profiles, name)) return registry
  const { [name]: _omit, ...rest } = registry.profiles
  return {
    ...registry,
    default_profile: registry.default_profile === name ? null : registry.default_profile,
    profiles: rest,
  }
}

// Pure: pick the effective default profile. CLI-provided value wins; else the
// registry's default_profile; else null.
export function resolveDefaultProfile(registry, cliDefault) {
  if (cliDefault) return cliDefault
  return registry.default_profile || null
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: PASS — all 13 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profileRegistry.mjs \
        skills/qa-browser-test/scripts/test/profileRegistry.test.mjs
git commit -m "feat(qa-browser-test): add deleteProfile + resolveDefaultProfile"
```

---

## Task 4: Merge profile with overrides (Stage 6 helper)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
- Modify: `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`:

```javascript
import { mergeProfileWithOverrides } from '../lib/profileRegistry.mjs'

describe('profileRegistry — mergeProfileWithOverrides', () => {
  const baseProfile = {
    role: 'library',
    project: 'Tutorial',
    target_path: '/Shared/',
    supporting_objects: [{ name: 'DS', type: 'dataset', location: '/Public/' }],
  }

  it('returns the profile unchanged when overrides are undefined', () => {
    expect(mergeProfileWithOverrides(baseProfile, undefined)).toEqual(baseProfile)
    expect(mergeProfileWithOverrides(baseProfile, null)).toEqual(baseProfile)
    expect(mergeProfileWithOverrides(baseProfile, {})).toEqual(baseProfile)
  })

  it('shallow-merges top-level fields', () => {
    const merged = mergeProfileWithOverrides(baseProfile, { target_path: '/Custom/' })
    expect(merged.target_path).toBe('/Custom/')
    expect(merged.project).toBe('Tutorial')
  })

  it('replaces supporting_objects array (does not append)', () => {
    const merged = mergeProfileWithOverrides(baseProfile, {
      supporting_objects: [{ name: 'X', type: 'attr', location: '/Other/' }],
    })
    expect(merged.supporting_objects).toEqual([
      { name: 'X', type: 'attr', location: '/Other/' },
    ])
  })

  it('does not mutate inputs', () => {
    const snap = JSON.parse(JSON.stringify(baseProfile))
    mergeProfileWithOverrides(baseProfile, { target_path: '/X/' })
    expect(baseProfile).toEqual(snap)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: FAIL — `mergeProfileWithOverrides not exported`.

- [ ] **Step 3: Write minimal implementation — append to `profileRegistry.mjs`**

```javascript
// Pure: shallow-merge profile fields with a sparse overrides object. Arrays
// (e.g., supporting_objects) are replaced, not appended. Returns a new object.
export function mergeProfileWithOverrides(profile, overrides) {
  if (!overrides || typeof overrides !== 'object') return { ...profile }
  const keys = Object.keys(overrides)
  if (keys.length === 0) return { ...profile }
  return { ...profile, ...overrides }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: PASS — all 17 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profileRegistry.mjs \
        skills/qa-browser-test/scripts/test/profileRegistry.test.mjs
git commit -m "feat(qa-browser-test): add mergeProfileWithOverrides for Stage 6"
```

---

## Task 5: Registry required-fields validation

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
- Modify: `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`:

```javascript
import { missingRequiredFields, REQUIRED_PROFILE_FIELDS } from '../lib/profileRegistry.mjs'

describe('profileRegistry — missingRequiredFields', () => {
  it('exports the canonical required field list', () => {
    expect(REQUIRED_PROFILE_FIELDS).toEqual([
      'role',
      'url',
      'username',
      'password',
      'project',
      'target_path',
    ])
  })

  it('returns all fields for an empty profile', () => {
    expect(missingRequiredFields({})).toEqual([
      'role',
      'url',
      'username',
      'password',
      'project',
      'target_path',
    ])
  })

  it('omits fields that are non-empty strings', () => {
    const profile = {
      role: 'library',
      url: 'https://x',
      username: 'u',
      password: 'p',
      project: 'P',
      target_path: '/x/',
    }
    expect(missingRequiredFields(profile)).toEqual([])
  })

  it('treats empty string as missing', () => {
    const profile = {
      role: 'library',
      url: '',
      username: 'u',
      password: 'p',
      project: 'P',
      target_path: '/x/',
    }
    expect(missingRequiredFields(profile)).toEqual(['url'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: FAIL — `missingRequiredFields not exported`.

- [ ] **Step 3: Write minimal implementation — append to `profileRegistry.mjs`**

```javascript
// Fields that must be non-empty strings for a profile to be usable in Stage 6.
export const REQUIRED_PROFILE_FIELDS = Object.freeze([
  'role',
  'url',
  'username',
  'password',
  'project',
  'target_path',
])

// Pure: return the list of required fields that are missing (null/undefined/'')
// from the given profile.
export function missingRequiredFields(profile) {
  const p = profile || {}
  return REQUIRED_PROFILE_FIELDS.filter((f) => {
    const v = p[f]
    return typeof v !== 'string' || v.length === 0
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: PASS — all 21 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profileRegistry.mjs \
        skills/qa-browser-test/scripts/test/profileRegistry.test.mjs
git commit -m "feat(qa-browser-test): add missingRequiredFields validator"
```

---

## Task 6: Conflict detection helper

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
- Modify: `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`:

```javascript
import { detectConflicts } from '../lib/profileRegistry.mjs'

describe('profileRegistry — detectConflicts', () => {
  it('returns empty array when runtime values are absent', () => {
    const registry = { url: 'https://a' }
    const runtime = {}
    expect(detectConflicts(registry, runtime)).toEqual([])
  })

  it('returns empty array when values match', () => {
    const registry = { url: 'https://a', username: 'u' }
    const runtime = { url: 'https://a', username: 'u' }
    expect(detectConflicts(registry, runtime)).toEqual([])
  })

  it('returns a conflict entry when url differs', () => {
    const registry = { url: 'https://a', username: 'u' }
    const runtime = { url: 'https://b' }
    expect(detectConflicts(registry, runtime)).toEqual([
      { field: 'url', registry_value: 'https://a', runtime_value: 'https://b' },
    ])
  })

  it('reports multiple conflicts', () => {
    const registry = { url: 'https://a', username: 'u' }
    const runtime = { url: 'https://b', username: 'v' }
    expect(detectConflicts(registry, runtime)).toEqual([
      { field: 'url', registry_value: 'https://a', runtime_value: 'https://b' },
      { field: 'username', registry_value: 'u', runtime_value: 'v' },
    ])
  })

  it('ignores fields missing from registry', () => {
    const registry = {}
    const runtime = { url: 'https://b' }
    expect(detectConflicts(registry, runtime)).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: FAIL — `detectConflicts not exported`.

- [ ] **Step 3: Write minimal implementation — append to `profileRegistry.mjs`**

```javascript
// Fields for which a runtime/flag-supplied value may conflict with a stored
// registry value and therefore warrants a user prompt.
const CONFLICTABLE_FIELDS = ['url', 'username', 'password', 'project', 'target_path']

// Pure: return conflict entries where registry and runtime values both exist
// and differ. Registry-only or runtime-only fields are not conflicts.
export function detectConflicts(registryProfile, runtimeProfile) {
  const reg = registryProfile || {}
  const run = runtimeProfile || {}
  return CONFLICTABLE_FIELDS.flatMap((field) => {
    const regVal = reg[field]
    const runVal = run[field]
    if (typeof regVal !== 'string' || regVal.length === 0) return []
    if (typeof runVal !== 'string' || runVal.length === 0) return []
    if (regVal === runVal) return []
    return [{ field, registry_value: regVal, runtime_value: runVal }]
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
Expected: PASS — all 26 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profileRegistry.mjs \
        skills/qa-browser-test/scripts/test/profileRegistry.test.mjs
git commit -m "feat(qa-browser-test): add detectConflicts pure helper"
```

---

## Task 7: Registry I/O — loadRegistry (real file system)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
- Create: `skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs`

- [ ] **Step 1: Write the failing tests**

Write `skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadRegistry } from '../lib/profileRegistry.mjs'

let tmpDir
beforeEach(() => { tmpDir = mkdtempSync(join(tmpdir(), 'profileReg-')) })
afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

describe('profileRegistry — loadRegistry', () => {
  it('returns an empty registry when the file does not exist', async () => {
    const path = join(tmpDir, 'missing.json')
    const result = await loadRegistry(path)
    expect(result).toEqual({ version: 1, default_profile: null, profiles: {} })
  })

  it('parses a valid JSON registry', async () => {
    const path = join(tmpDir, 'registry.json')
    writeFileSync(path, JSON.stringify({
      version: 1,
      default_profile: 'admin-shared',
      profiles: { 'admin-shared': { role: 'library', project: 'Tut' } },
    }))
    const result = await loadRegistry(path)
    expect(result.default_profile).toBe('admin-shared')
    expect(result.profiles['admin-shared'].project).toBe('Tut')
  })

  it('treats a malformed file as empty and does not throw', async () => {
    const path = join(tmpDir, 'bad.json')
    writeFileSync(path, '{ not valid json')
    const result = await loadRegistry(path)
    expect(result).toEqual({ version: 1, default_profile: null, profiles: {} })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs`
Expected: FAIL — `loadRegistry not exported`.

- [ ] **Step 3: Write minimal implementation — append to `profileRegistry.mjs`**

```javascript
import { readFile, stat } from 'node:fs/promises'

// Thin I/O: load the registry from disk. Missing file and malformed JSON both
// produce an empty registry (non-fatal) — the pipeline should never crash on
// startup because of a corrupt profiles file. Caller decides whether to log.
export async function loadRegistry(path) {
  try {
    await stat(path)
  } catch {
    return emptyRegistry()
  }
  let text
  try {
    text = await readFile(path, 'utf8')
  } catch {
    return emptyRegistry()
  }
  try {
    return parseRegistry(JSON.parse(text))
  } catch {
    return emptyRegistry()
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs`
Expected: PASS — 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profileRegistry.mjs \
        skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs
git commit -m "feat(qa-browser-test): add loadRegistry with safe fallback"
```

---

## Task 8: Registry I/O — saveRegistry with 0600 + atomic write

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
- Modify: `skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs`:

```javascript
import { statSync, readFileSync, readdirSync } from 'node:fs'
import { saveRegistry } from '../lib/profileRegistry.mjs'

describe('profileRegistry — saveRegistry', () => {
  it('writes the registry file with mode 0600', async () => {
    const dir = join(tmpDir, 'nested', 'qa-browser-test')
    const path = join(dir, 'profiles.json')
    await saveRegistry(path, {
      version: 1,
      default_profile: 'p',
      profiles: { p: { role: 'library' } },
    })
    const stats = statSync(path)
    expect(stats.mode & 0o777).toBe(0o600)
  })

  it('creates parent directories with mode 0700', async () => {
    const dir = join(tmpDir, 'deep', 'qa-browser-test')
    const path = join(dir, 'profiles.json')
    await saveRegistry(path, { version: 1, default_profile: null, profiles: {} })
    const stats = statSync(dir)
    expect(stats.mode & 0o777).toBe(0o700)
  })

  it('round-trips values through loadRegistry', async () => {
    const path = join(tmpDir, 'profiles.json')
    const input = { version: 1, default_profile: 'a', profiles: { a: { role: 'library', project: 'T' } } }
    await saveRegistry(path, input)
    const reloaded = await loadRegistry(path)
    expect(reloaded).toEqual(input)
  })

  it('leaves no temp file behind on success', async () => {
    const path = join(tmpDir, 'profiles.json')
    await saveRegistry(path, { version: 1, default_profile: null, profiles: {} })
    const entries = readdirSync(tmpDir)
    expect(entries.filter((e) => e.endsWith('.tmp'))).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs`
Expected: FAIL — `saveRegistry not exported`.

- [ ] **Step 3: Write minimal implementation — append to `profileRegistry.mjs`**

```javascript
import { chmod, mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

// Thin I/O: write the registry atomically with mode 0600. Parent dir is
// created with mode 0700 if missing. Non-atomic update would risk a torn file
// under concurrent runs on the same machine.
export async function saveRegistry(path, registry) {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await chmod(dir, 0o700)
  const tmp = `${path}.tmp`
  await writeFile(tmp, JSON.stringify(registry, null, 2), { mode: 0o600 })
  await chmod(tmp, 0o600)
  await rename(tmp, path)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs`
Expected: PASS — 7 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profileRegistry.mjs \
        skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs
git commit -m "feat(qa-browser-test): add saveRegistry atomic 0600 write"
```

---

## Task 9: extractProfilesNeeded (Stage 3.5 builder #1)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs`
- Create: `skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`

- [ ] **Step 1: Write the failing test**

Write `skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { extractProfilesNeeded } from '../lib/profilesStageBuilder.mjs'

describe('profilesStageBuilder — extractProfilesNeeded', () => {
  it('returns unique profile names from strategy_objects', () => {
    const objects = {
      strategy_objects: [
        { name: 'A', creation_profile: 'admin-shared', scenarios: ['s1'] },
        { name: 'B', creation_profile: 'admin-shared', scenarios: ['s2'] },
        { name: 'C', creation_profile: 'user-folder', scenarios: ['s3'] },
      ],
    }
    const result = extractProfilesNeeded(objects, null)
    expect(result.names).toEqual(['admin-shared', 'user-folder'])
  })

  it('falls back to the provided runDefault when object lacks creation_profile', () => {
    const objects = { strategy_objects: [{ name: 'A', scenarios: ['s1'] }] }
    const result = extractProfilesNeeded(objects, 'admin-shared')
    expect(result.names).toEqual(['admin-shared'])
  })

  it('synthesizes "default" when no runDefault and object lacks creation_profile', () => {
    const objects = { strategy_objects: [{ name: 'A', scenarios: ['s1'] }] }
    const result = extractProfilesNeeded(objects, null)
    expect(result.names).toEqual(['default'])
    expect(result.synthetic).toBe(true)
  })

  it('returns empty when there are no strategy_objects', () => {
    const objects = { strategy_objects: [] }
    const result = extractProfilesNeeded(objects, null)
    expect(result.names).toEqual([])
  })

  it('builds used_by map linking profiles to (object, scenarios) tuples', () => {
    const objects = {
      strategy_objects: [
        { name: 'A', creation_profile: 'p1', scenarios: ['s1', 's2'] },
        { name: 'B', creation_profile: 'p1', scenarios: ['s3'] },
      ],
    }
    const result = extractProfilesNeeded(objects, null)
    expect(result.used_by.p1).toEqual([
      { object: 'A', scenarios: ['s1', 's2'] },
      { object: 'B', scenarios: ['s3'] },
    ])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Write `skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs`:

```javascript
// Pure: Stage 3.5 manifest builder. Reads objects_to_create.json contents +
// registry state and computes which profiles need prompting.

const SYNTHETIC_DEFAULT_NAME = 'default'

// Pure: given objects_to_create.json and the run's default profile name,
// return { names, synthetic, used_by } describing every profile the run needs.
export function extractProfilesNeeded(objectsToCreate, runDefault) {
  const objs = Array.isArray(objectsToCreate?.strategy_objects)
    ? objectsToCreate.strategy_objects
    : []
  if (objs.length === 0) return { names: [], synthetic: false, used_by: {} }

  const usedBy = {}
  let synthetic = false
  for (const obj of objs) {
    let name = obj.creation_profile
    if (!name) {
      name = runDefault || SYNTHETIC_DEFAULT_NAME
      if (!runDefault) synthetic = true
    }
    if (!usedBy[name]) usedBy[name] = []
    usedBy[name].push({ object: obj.name, scenarios: obj.scenarios || [] })
  }
  const names = Object.keys(usedBy)
  return { names, synthetic, used_by: usedBy }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`
Expected: PASS — 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs \
        skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs
git commit -m "feat(qa-browser-test): add extractProfilesNeeded pure helper"
```

---

## Task 10: computeMissingFields (Stage 3.5 builder #2)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`:

```javascript
import { computeMissingFields } from '../lib/profilesStageBuilder.mjs'

const FULL_PROFILE = {
  role: 'library',
  url: 'https://x',
  username: 'u',
  password: 'p',
  project: 'P',
  target_path: '/x/',
}

describe('profilesStageBuilder — computeMissingFields', () => {
  it('returns empty missing + no conflicts when registry has all fields', () => {
    const result = computeMissingFields('p1', { ...FULL_PROFILE }, {}, {})
    expect(result.known).toMatchObject(FULL_PROFILE)
    expect(result.missing).toEqual([])
    expect(result.conflicts).toEqual([])
  })

  it('lists REQUIRED fields absent from registry + runtime + flag overrides', () => {
    const result = computeMissingFields('p1', {}, {}, {})
    expect(result.missing).toEqual([
      'role', 'url', 'username', 'password', 'project', 'target_path',
    ])
  })

  it('lets runtime values fill missing fields', () => {
    const result = computeMissingFields('p1', {}, { role: 'library', url: 'https://x' }, {})
    expect(result.known.role).toBe('library')
    expect(result.known.url).toBe('https://x')
    expect(result.missing).not.toContain('role')
    expect(result.missing).not.toContain('url')
  })

  it('lets flag overrides fill missing fields with highest precedence', () => {
    const result = computeMissingFields(
      'p1',
      { ...FULL_PROFILE },
      { url: 'https://runtime' },
      { url: 'https://flag' },
    )
    expect(result.known.url).toBe('https://flag')
  })

  it('reports conflicts when registry and runtime values differ', () => {
    const result = computeMissingFields(
      'p1',
      { ...FULL_PROFILE, url: 'https://old' },
      { url: 'https://new' },
      {},
    )
    expect(result.conflicts).toEqual([
      { field: 'url', registry_value: 'https://old', runtime_value: 'https://new' },
    ])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`
Expected: FAIL — `computeMissingFields not exported`.

- [ ] **Step 3: Write minimal implementation — append to `profilesStageBuilder.mjs`**

```javascript
import {
  REQUIRED_PROFILE_FIELDS,
  missingRequiredFields,
  detectConflicts,
} from './profileRegistry.mjs'

// Pure: merge precedence (lowest → highest): registry < runtime < flagOverrides.
function mergeLayered(registry, runtime, flagOverrides) {
  const out = { ...(registry || {}) }
  for (const [k, v] of Object.entries(runtime || {})) {
    if (typeof v === 'string' && v.length > 0) out[k] = v
  }
  for (const [k, v] of Object.entries(flagOverrides || {})) {
    if (typeof v === 'string' && v.length > 0) out[k] = v
  }
  return out
}

// Pure: per-profile { known, missing, conflicts }. "known" is the hypothetical
// final profile if no prompt were to fire. "missing" lists required fields
// still absent. "conflicts" is registry vs runtime disagreements that warrant
// user confirmation.
export function computeMissingFields(name, registryProfile, runtimeProfile, flagOverrides) {
  const known = mergeLayered(registryProfile, runtimeProfile, flagOverrides)
  const missing = missingRequiredFields(known)
  const conflicts = detectConflicts(registryProfile, runtimeProfile)
  return { name, known, missing, conflicts }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`
Expected: PASS — 10 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs \
        skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs
git commit -m "feat(qa-browser-test): add computeMissingFields builder"
```

---

## Task 11: buildProfilesManifest (Stage 3.5 builder #3)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`:

```javascript
import { buildProfilesManifest } from '../lib/profilesStageBuilder.mjs'

describe('profilesStageBuilder — buildProfilesManifest', () => {
  const OBJECTS = {
    strategy_objects: [
      { name: 'A', creation_profile: 'p1', scenarios: ['s1'] },
      { name: 'B', creation_profile: 'p2', scenarios: ['s2'] },
    ],
  }
  const REG = {
    version: 1,
    default_profile: 'p1',
    profiles: {
      p1: { role: 'library', url: 'https://x', username: 'u', password: 'p', project: 'P', target_path: '/x/' },
    },
  }

  it('emits the documented top-level shape', () => {
    const m = buildProfilesManifest({
      runId: 'BCED-4945',
      runDir: '/run/dir',
      registryPath: '/reg.json',
      objectsToCreate: OBJECTS,
      registry: REG,
      runtimeProfiles: {},
      flagOverrides: {},
      cliDefault: null,
    })
    expect(m.type).toBe('profile_collection')
    expect(m.run_id).toBe('BCED-4945')
    expect(m.snapshot_path).toBe('/run/dir/profiles_snapshot.json')
    expect(m.registry_path).toBe('/reg.json')
    expect(m.supporting_objects_prompt).toBe(true)
  })

  it('emits one profile entry per needed profile, each with used_by', () => {
    const m = buildProfilesManifest({
      runId: 'X',
      runDir: '/r',
      registryPath: '/reg.json',
      objectsToCreate: OBJECTS,
      registry: REG,
      runtimeProfiles: {},
      flagOverrides: {},
      cliDefault: null,
    })
    expect(m.profiles.length).toBe(2)
    const byName = Object.fromEntries(m.profiles.map((p) => [p.name, p]))
    expect(byName.p1.used_by).toEqual([{ object: 'A', scenarios: ['s1'] }])
    expect(byName.p2.used_by).toEqual([{ object: 'B', scenarios: ['s2'] }])
  })

  it('fills missing + known per profile', () => {
    const m = buildProfilesManifest({
      runId: 'X',
      runDir: '/r',
      registryPath: '/reg.json',
      objectsToCreate: OBJECTS,
      registry: REG,
      runtimeProfiles: {},
      flagOverrides: {},
      cliDefault: null,
    })
    const p1 = m.profiles.find((p) => p.name === 'p1')
    expect(p1.missing).toEqual([])
    const p2 = m.profiles.find((p) => p.name === 'p2')
    expect(p2.missing.length).toBeGreaterThan(0)
  })

  it('flags synthetic default when no default and objects lack profiles', () => {
    const objs = { strategy_objects: [{ name: 'A', scenarios: ['s1'] }] }
    const m = buildProfilesManifest({
      runId: 'X',
      runDir: '/r',
      registryPath: '/reg.json',
      objectsToCreate: objs,
      registry: { version: 1, default_profile: null, profiles: {} },
      runtimeProfiles: {},
      flagOverrides: {},
      cliDefault: null,
    })
    expect(m.synthetic_default).toBe(true)
    expect(m.profiles[0].name).toBe('default')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`
Expected: FAIL — `buildProfilesManifest not exported`.

- [ ] **Step 3: Write minimal implementation — append to `profilesStageBuilder.mjs`**

```javascript
import { join } from 'node:path'
import { resolveDefaultProfile } from './profileRegistry.mjs'

// Pure: compose the full manifest object written at Stage 3.5.
//
// Inputs:
//   runId               — e.g. "BCED-4945"
//   runDir              — absolute path; snapshot_path is derived from it
//   registryPath        — absolute path; recorded for the orchestrator
//   objectsToCreate     — parsed objects_to_create.json
//   registry            — parsed registry
//   runtimeProfiles     — { [name]: { role?, url?, ... } } derived from env flags
//   flagOverrides       — { [name]: { role?, url?, ... } } derived from --profile-* flags
//   cliDefault          — --profile <name> value; may be null
//
// Output shape is documented in SKILL.md Stage 3.5 contract.
export function buildProfilesManifest({
  runId,
  runDir,
  registryPath,
  objectsToCreate,
  registry,
  runtimeProfiles,
  flagOverrides,
  cliDefault,
}) {
  const runDefault = resolveDefaultProfile(registry, cliDefault)
  const needed = extractProfilesNeeded(objectsToCreate, runDefault)

  const profiles = needed.names.map((name) => {
    const regProfile = registry.profiles[name] || {}
    const runProfile = runtimeProfiles[name] || {}
    const flagProfile = flagOverrides[name] || {}
    const base = computeMissingFields(name, regProfile, runProfile, flagProfile)
    return { ...base, used_by: needed.used_by[name] || [] }
  })

  return {
    type: 'profile_collection',
    run_id: runId,
    snapshot_path: join(runDir, 'profiles_snapshot.json'),
    registry_path: registryPath,
    synthetic_default: needed.synthetic,
    supporting_objects_prompt: true,
    profiles,
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`
Expected: PASS — 14 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs \
        skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs
git commit -m "feat(qa-browser-test): add buildProfilesManifest composer"
```

---

## Task 12: CLI flag parser for `--profile-*`

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/profileCli.mjs`
- Create: `skills/qa-browser-test/scripts/test/profileCli.test.mjs`

- [ ] **Step 1: Write the failing test**

Write `skills/qa-browser-test/scripts/test/profileCli.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { parseProfileFlags } from '../lib/profileCli.mjs'

describe('profileCli — parseProfileFlags', () => {
  it('returns empty structure when no profile flags are present', () => {
    const result = parseProfileFlags([])
    expect(result).toEqual({ cliDefault: null, overrides: {}, supporting: {} })
  })

  it('parses --profile <name> into cliDefault', () => {
    const result = parseProfileFlags(['--profile', 'admin-shared'])
    expect(result.cliDefault).toBe('admin-shared')
  })

  it('parses --profile-project <name>=<value>', () => {
    const result = parseProfileFlags(['--profile-project', 'admin-shared=My Project'])
    expect(result.overrides['admin-shared']).toEqual({ project: 'My Project' })
  })

  it('parses --profile-path <name>=<value>', () => {
    const result = parseProfileFlags(['--profile-path', 'p=/Shared/X/'])
    expect(result.overrides.p).toEqual({ target_path: '/Shared/X/' })
  })

  it('parses --profile-role <name>=<role>', () => {
    const result = parseProfileFlags(['--profile-role', 'p=library'])
    expect(result.overrides.p).toEqual({ role: 'library' })
  })

  it('parses --profile-url-slot / --profile-user-slot', () => {
    const result = parseProfileFlags([
      '--profile-url-slot', 'p=default',
      '--profile-user-slot', 'p=admin',
    ])
    expect(result.overrides.p).toEqual({ url_slot: 'default', user_slot: 'admin' })
  })

  it('accumulates supporting objects with --profile-supporting name=n:t:loc', () => {
    const result = parseProfileFlags([
      '--profile-supporting', 'p=Customer Dataset:dataset:/Public/',
      '--profile-supporting', 'p=Region Attr:attribute:/Schema/',
    ])
    expect(result.supporting.p).toEqual([
      { name: 'Customer Dataset', type: 'dataset', location: '/Public/' },
      { name: 'Region Attr', type: 'attribute', location: '/Schema/' },
    ])
  })

  it('throws a clear error on malformed --profile-project (no =)', () => {
    expect(() => parseProfileFlags(['--profile-project', 'noeq']))
      .toThrow(/--profile-project: expected `name=value`/)
  })

  it('throws a clear error on malformed --profile-supporting (wrong parts)', () => {
    expect(() => parseProfileFlags(['--profile-supporting', 'p=onlytwo:parts']))
      .toThrow(/--profile-supporting: expected `name=obj_name:type:location`/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileCli.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Write `skills/qa-browser-test/scripts/lib/profileCli.mjs`:

```javascript
// Pure: parse --profile-* CLI flags into overrides + supporting-object maps.

const SINGLE_VALUE_FLAGS = {
  '--profile-project': 'project',
  '--profile-path': 'target_path',
  '--profile-role': 'role',
  '--profile-url-slot': 'url_slot',
  '--profile-user-slot': 'user_slot',
}

function splitNameValue(flag, raw) {
  const eq = raw.indexOf('=')
  if (eq === -1) throw new Error(`${flag}: expected \`name=value\`, got \`${raw}\``)
  return { name: raw.slice(0, eq), value: raw.slice(eq + 1) }
}

function splitSupporting(flag, raw) {
  const { name, value } = splitNameValue(flag, raw)
  const parts = value.split(':')
  if (parts.length !== 3) {
    throw new Error(`${flag}: expected \`name=obj_name:type:location\`, got \`${raw}\``)
  }
  const [objName, type, location] = parts
  return { name, supporting: { name: objName, type, location } }
}

// Pure: parse a flat arg list. Returns { cliDefault, overrides, supporting }.
// overrides is { [profileName]: { field: value } }; supporting is
// { [profileName]: [{ name, type, location }] }. Throws on malformed tokens.
export function parseProfileFlags(argv) {
  const result = { cliDefault: null, overrides: {}, supporting: {} }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (flag === '--profile') {
      result.cliDefault = argv[++i]
      continue
    }
    if (flag === '--profile-supporting') {
      const { name, supporting } = splitSupporting(flag, argv[++i])
      if (!result.supporting[name]) result.supporting[name] = []
      result.supporting[name].push(supporting)
      continue
    }
    const field = SINGLE_VALUE_FLAGS[flag]
    if (field) {
      const { name, value } = splitNameValue(flag, argv[++i])
      if (!result.overrides[name]) result.overrides[name] = {}
      result.overrides[name][field] = value
    }
  }
  return result
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/profileCli.test.mjs`
Expected: PASS — 9 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/profileCli.mjs \
        skills/qa-browser-test/scripts/test/profileCli.test.mjs
git commit -m "feat(qa-browser-test): add --profile-* CLI flag parser"
```

---

## Task 13: Depclassifier prompt gains creation_profile instruction

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`:

```javascript
describe('depClassifierBuilder — creation_profile instruction', () => {
  it('instructs the classifier to set a creation_profile on every strategy object', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', '')
    expect(prompt).toMatch(/creation_profile/i)
    expect(prompt).toMatch(/kebab-case/i)
  })

  it('includes creation_profile in the schema example', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', '')
    expect(prompt).toMatch(/"creation_profile":\s*"[a-z0-9-]+"/)
  })

  it('tells the classifier to reuse the same profile for objects that share context', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', '')
    expect(prompt).toMatch(/reuse the same/i)
  })

  it('uses the string "default" as the fallback name', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', '')
    expect(prompt).toMatch(/"default"/)
  })
})
```

(Assumes `buildDepClassifierPrompt` is already imported near the top of the existing test file; confirm during the red step.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`
Expected: FAIL — new assertions don't find the expected strings.

- [ ] **Step 3: Write minimal implementation**

Edit `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs`:

1. Replace the existing `env_info: {}` line in the schema example with a block that includes both `env_info` and `creation_profile`:

```javascript
// In the JSON schema example inside the prompt, change:
//   "env_info": {},
//   "created": false
// to:
//   "creation_profile": "admin-shared",
//   "env_info": {},
//   "created": false
```

2. Replace the existing naming-rules bullet for strategy objects ("Leave `env_info: {}` — environment details will be collected later.") with:

```javascript
// Replace that bullet with these two bullets:
//   - Leave \`env_info: {}\` — environment details will be collected later.
//   - Fill in \`creation_profile\` with a short descriptive kebab-case name
//     (e.g., \`admin-shared\`, \`bced-4945-folder\`). Reuse the same profile
//     for objects that share creation context (same user, same folder, same
//     project). Use \`"default"\` if unsure.
```

Apply these edits in-place in the `buildDepClassifierPrompt` template string. Do not restructure the function.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`
Expected: PASS — all existing + 4 new tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs \
        skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs
git commit -m "feat(qa-browser-test): extend dep-classifier prompt with creation_profile"
```

---

## Task 14: workflowState adds `profile_collection` stage

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs`
- Modify: `skills/qa-browser-test/scripts/test/workflowState.test.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-browser-test/scripts/test/workflowState.test.mjs`:

```javascript
describe('workflowState — profile_collection stage', () => {
  it('STAGE_ORDER places profile_collection between dependency_classification and test_plan', () => {
    const depIdx = STAGE_ORDER.indexOf('dependency_classification')
    const profIdx = STAGE_ORDER.indexOf('profile_collection')
    const planIdx = STAGE_ORDER.indexOf('test_plan')
    expect(depIdx).toBeGreaterThanOrEqual(0)
    expect(profIdx).toBe(depIdx + 1)
    expect(planIdx).toBe(profIdx + 1)
  })

  it('defaultTask initializes profile_collection as pending', () => {
    const task = defaultTask('R', '/plan.md', null, {})
    expect(task.stages.profile_collection).toEqual({
      status: 'pending',
      started_at: null,
      completed_at: null,
    })
  })

  it('defaultRun exposes profile_collection_completed_at null by default', () => {
    const run = defaultRun('R')
    expect(run.profile_collection_completed_at).toBeNull()
  })
})
```

(Confirm `STAGE_ORDER`, `defaultTask`, `defaultRun` are imported at the top of the existing test file.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: FAIL — `profile_collection` not in `STAGE_ORDER`.

- [ ] **Step 3: Write minimal implementation**

Edit `skills/qa-browser-test/scripts/lib/workflowState.mjs`:

1. Update `STAGE_ORDER` (around line 19):

```javascript
export const STAGE_ORDER = [
  'init',
  'knowledge_retrieval',
  'dependency_classification',
  'profile_collection',
  'test_plan',
  'review',
  'user_plan_approval',
  'object_creation',
  'execution',
  'learning',
  'knowledge_injection',
  'final_report',
]
```

2. Inside `defaultTask`, add `profile_collection: defaultStage(),` to the `stages` object between `dependency_classification` and `test_plan`.

3. Inside `defaultRun`, add `profile_collection_completed_at: null,` between `dependency_classification_completed_at` and `test_plan_completed_at`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: PASS — existing + 3 new tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/workflowState.mjs \
        skills/qa-browser-test/scripts/test/workflowState.test.mjs
git commit -m "feat(qa-browser-test): add profile_collection stage to STAGE_ORDER"
```

---

## Task 15: runStage Stage 3.5 handler — empty registry emits manifest

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`
- Create: `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`

- [ ] **Step 1: Write the failing test**

Write `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runProfileCollection } from '../lib/runStage.mjs'
import { defaultTask, defaultRun, saveState } from '../lib/workflowState.mjs'

let tmpDir
beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'runStageProf-'))
  mkdirSync(join(tmpDir, 'context'))
})
afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

function setupRun({ objects, registryPath }) {
  const task = defaultTask('R', '/plan.md', null, {})
  task.stages.dependency_classification.status = 'completed'
  const run = defaultRun('R')
  writeFileSync(join(tmpDir, 'objects_to_create.json'), JSON.stringify(objects))
  writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))
  return { task, run, opts: { runDir: tmpDir, registryPath, cliDefault: null, flagOverrides: {}, supportingOverrides: {}, runtimeProfiles: {} } }
}

describe('runProfileCollection — manifest emission', () => {
  it('emits spawn_manifest_profiles.json when registry is empty and prompts are needed', async () => {
    const { task, run, opts } = setupRun({
      objects: { strategy_objects: [{ name: 'A', creation_profile: 'p1', scenarios: ['s1'] }], standalone_files: [] },
      registryPath: join(tmpDir, 'registry.json'),
    })
    await saveState({ task, run, runDir: tmpDir })
    await expect(runProfileCollection({ task, run, runDir: tmpDir }, opts)).rejects.toThrow(/SPAWN_MANIFEST/)
    const path = join(tmpDir, 'spawn_manifest_profiles.json')
    expect(existsSync(path)).toBe(true)
    const manifest = JSON.parse(readFileSync(path, 'utf8'))
    expect(manifest.type).toBe('profile_collection')
    expect(manifest.profiles.length).toBe(1)
    expect(manifest.profiles[0].name).toBe('p1')
    expect(manifest.profiles[0].missing.length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`
Expected: FAIL — `runProfileCollection not exported`.

- [ ] **Step 3: Write minimal implementation**

Edit `skills/qa-browser-test/scripts/lib/runStage.mjs`:

1. Add imports near the existing lib imports:

```javascript
import { loadRegistry } from './profileRegistry.mjs'
import { buildProfilesManifest } from './profilesStageBuilder.mjs'
```

2. Add a new exported handler after `runDependencyClassification` and before `runTestPlan`:

```javascript
export async function runProfileCollection(state, opts) {
  const { task, run } = state
  if (task.stages.profile_collection?.status === 'completed') return state

  // Resume check: if in_progress and profiles_snapshot.json exists → complete
  if (task.stages.profile_collection?.status === 'in_progress') {
    const snapshotExists = await fileExists(join(opts.runDir, 'profiles_snapshot.json'))
    if (snapshotExists) {
      const { task: completedTask, run: completedRun } = finishStage(task, run, 'profile_collection')
      return { ...state, task: completedTask, run: completedRun }
    }
  }

  const objectsToCreate = await readJson(join(opts.runDir, 'objects_to_create.json'), { strategy_objects: [], standalone_files: [] })
  const registry = await loadRegistry(opts.registryPath)

  const manifest = buildProfilesManifest({
    runId: task.run_id,
    runDir: opts.runDir,
    registryPath: opts.registryPath,
    objectsToCreate,
    registry,
    runtimeProfiles: opts.runtimeProfiles || {},
    flagOverrides: opts.flagOverrides || {},
    cliDefault: opts.cliDefault || null,
  })

  const needsPrompt = manifest.profiles.some((p) => p.missing.length > 0 || p.conflicts.length > 0)
  if (!needsPrompt && manifest.profiles.length > 0) {
    // Auto-complete: write snapshot directly and advance
    const runDefault = opts.cliDefault
      || registry.default_profile
      || (manifest.profiles[0]?.name ?? null)
    const snapshot = {
      version: 1,
      default_profile: runDefault,
      profiles: Object.fromEntries(manifest.profiles.map((p) => [p.name, p.known])),
    }
    await writeJson(join(opts.runDir, 'profiles_snapshot.json'), snapshot)
    const { task: completedTask, run: completedRun } = finishStage(task, run, 'profile_collection')
    await saveState({ ...state, task: completedTask, run: completedRun })
    return { ...state, task: completedTask, run: completedRun }
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_profiles.json')
  await writeJson(manifestPath, manifest)
  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'profile_collection')
  const runWithHistory = appendSpawnHistory(updatedRun, {
    stage: 'profile_collection',
    subagent: 'orchestrator',
    manifest: manifestPath,
    status: 'pending',
  })
  await saveState({ ...state, task: updatedTask, run: runWithHistory })
  throw spawnSignal(manifestPath)
}
```

3. In the dispatch table near the bottom of the file (where each stage is switched on), add a case for `profile_collection` that calls `runProfileCollection`. Locate the existing pattern (e.g., `case 'dependency_classification': return runDependencyClassification(state, opts)`) and insert the new case immediately after it.

4. Do **not** yet wire `opts.registryPath` / `opts.runtimeProfiles` / etc. from the main entry; tests pass them directly. That wiring comes in Task 19.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`
Expected: PASS — 1 test passes.

Also run the full skill test suite to catch regressions:
Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs
git commit -m "feat(qa-browser-test): add runProfileCollection stage handler"
```

---

## Task 16: Stage 3.5 auto-completes when registry has everything

**Files:**
- Modify: `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`:

```javascript
describe('runProfileCollection — auto-complete path', () => {
  it('writes profiles_snapshot.json and marks completed when registry has everything', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    writeFileSync(registryPath, JSON.stringify({
      version: 1,
      default_profile: 'p1',
      profiles: {
        p1: {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/x/',
        },
      },
    }))

    const { task, run, opts } = setupRun({
      objects: { strategy_objects: [{ name: 'A', creation_profile: 'p1', scenarios: ['s1'] }], standalone_files: [] },
      registryPath,
    })
    await saveState({ task, run, runDir: tmpDir })
    const result = await runProfileCollection({ task, run, runDir: tmpDir }, opts)

    expect(existsSync(join(tmpDir, 'profiles_snapshot.json'))).toBe(true)
    expect(result.task.stages.profile_collection.status).toBe('completed')
    const snapshot = JSON.parse(readFileSync(join(tmpDir, 'profiles_snapshot.json'), 'utf8'))
    expect(snapshot.profiles.p1.role).toBe('library')
  })
})
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`
Expected: PASS — Task 15's implementation already covers this path.

- [ ] **Step 3: Commit (tests-only)**

```bash
git add skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs
git commit -m "test(qa-browser-test): cover Stage 3.5 auto-complete path"
```

---

## Task 17: Stage 3.5 under `--skip-confirm` with missing fields

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`:

```javascript
describe('runProfileCollection — skip-confirm', () => {
  it('errors with a clear list of missing fields under skip-confirm', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    const { task, run, opts } = setupRun({
      objects: { strategy_objects: [{ name: 'A', creation_profile: 'p1', scenarios: ['s1'] }], standalone_files: [] },
      registryPath,
    })
    task.flags.skip_confirm = true
    await saveState({ task, run, runDir: tmpDir })
    await expect(runProfileCollection({ task, run, runDir: tmpDir }, opts))
      .rejects.toThrow(/profile_collection.*missing.*p1/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`
Expected: FAIL — handler currently emits a manifest even under skip-confirm.

- [ ] **Step 3: Write minimal implementation**

In `runProfileCollection` (added in Task 15), after `const needsPrompt = ...` but before the auto-complete branch, add:

```javascript
if (needsPrompt && task.flags?.skip_confirm) {
  const missingByProfile = manifest.profiles
    .filter((p) => p.missing.length > 0 || p.conflicts.length > 0)
    .map((p) => `  - ${p.name}: missing [${p.missing.join(', ')}]${p.conflicts.length ? `, conflicts on [${p.conflicts.map((c) => c.field).join(', ')}]` : ''}`)
    .join('\n')
  throw new Error(
    `profile_collection: cannot prompt under --skip-confirm.\nMissing values:\n${missingByProfile}\n\nPopulate the registry or pass --profile-* flags.`,
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`
Expected: PASS — 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs
git commit -m "feat(qa-browser-test): error under --skip-confirm when profiles incomplete"
```

---

## Task 18: Stage 6 consumes snapshot → pre-fills env_info

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`
- Create: `skills/qa-browser-test/scripts/test/runStageProfilesSnapshot.test.mjs`

- [ ] **Step 1: Write the failing test**

Write `skills/qa-browser-test/scripts/test/runStageProfilesSnapshot.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runObjectCreation } from '../lib/runStage.mjs'
import { defaultTask, defaultRun, saveState } from '../lib/workflowState.mjs'

let tmpDir
beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'runStageSnap-'))
  mkdirSync(join(tmpDir, 'context'))
})
afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

describe('runObjectCreation — snapshot merge', () => {
  it('fills env_info on strategy objects from profiles_snapshot.json', async () => {
    const snapshot = {
      version: 1,
      default_profile: 'p1',
      profiles: {
        p1: {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/x/', supporting_objects: [],
        },
      },
    }
    writeFileSync(join(tmpDir, 'profiles_snapshot.json'), JSON.stringify(snapshot))

    const objects = {
      standalone_files: [],
      strategy_objects: [
        { name: 'A', object_type: 'dashboard', creation_profile: 'p1', scenarios: ['s1'], env_info: {}, created: false },
      ],
    }
    writeFileSync(join(tmpDir, 'objects_to_create.json'), JSON.stringify(objects))
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    const task = defaultTask('R', '/plan.md', null, {})
    task.stages.profile_collection.status = 'completed'
    task.stages.object_creation.status = 'pending'
    const run = defaultRun('R')
    await saveState({ task, run, runDir: tmpDir })

    await expect(runObjectCreation({ task, run, runDir: tmpDir }, { runDir: tmpDir }))
      .rejects.toThrow(/SPAWN_MANIFEST/)

    const manifestPath = join(tmpDir, 'spawn_manifest_objects.json')
    expect(existsSync(manifestPath)).toBe(true)
    const updatedObjects = JSON.parse(readFileSync(join(tmpDir, 'objects_to_create.json'), 'utf8'))
    expect(updatedObjects.strategy_objects[0].env_info).toMatchObject({
      role: 'library', project: 'P', target_path: '/x/', url: 'https://x',
    })
  })

  it('applies creation_profile_overrides on top of snapshot values', async () => {
    const snapshot = {
      version: 1,
      default_profile: 'p1',
      profiles: {
        p1: {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/base/', supporting_objects: [],
        },
      },
    }
    writeFileSync(join(tmpDir, 'profiles_snapshot.json'), JSON.stringify(snapshot))

    const objects = {
      standalone_files: [],
      strategy_objects: [
        {
          name: 'A', object_type: 'dashboard', creation_profile: 'p1',
          creation_profile_overrides: { target_path: '/override/' },
          scenarios: ['s1'], env_info: {}, created: false,
        },
      ],
    }
    writeFileSync(join(tmpDir, 'objects_to_create.json'), JSON.stringify(objects))
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    const task = defaultTask('R', '/plan.md', null, {})
    task.stages.profile_collection.status = 'completed'
    task.stages.object_creation.status = 'pending'
    const run = defaultRun('R')
    await saveState({ task, run, runDir: tmpDir })

    await expect(runObjectCreation({ task, run, runDir: tmpDir }, { runDir: tmpDir }))
      .rejects.toThrow(/SPAWN_MANIFEST/)

    const updated = JSON.parse(readFileSync(join(tmpDir, 'objects_to_create.json'), 'utf8'))
    expect(updated.strategy_objects[0].env_info.target_path).toBe('/override/')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfilesSnapshot.test.mjs`
Expected: FAIL — current `runObjectCreation` does not merge snapshot data.

- [ ] **Step 3: Write minimal implementation**

Edit `skills/qa-browser-test/scripts/lib/runStage.mjs` — inside `runObjectCreation`, between "load objects_to_create.json" and "build manifest":

1. Import if not already present:

```javascript
import { mergeProfileWithOverrides } from './profileRegistry.mjs'
```

2. Add the merge block:

```javascript
// Stage 3.5 snapshot merge — pre-fill env_info from profile+overrides before
// the orchestrator dispatch. Safe no-op if the snapshot is absent (legacy run).
const snapshotPath = join(opts.runDir, 'profiles_snapshot.json')
if (await fileExists(snapshotPath)) {
  const snapshot = await readJson(snapshotPath, { profiles: {}, default_profile: null })
  const runDefault = snapshot.default_profile
  const strategyObjects = objectsToCreate.strategy_objects || []
  const mergedObjects = strategyObjects.map((obj) => {
    const profileName = obj.creation_profile || runDefault || 'default'
    const profile = snapshot.profiles[profileName]
    if (!profile) return obj
    const envInfo = mergeProfileWithOverrides(profile, obj.creation_profile_overrides)
    return { ...obj, env_info: envInfo }
  })
  if (mergedObjects.length > 0) {
    objectsToCreate = { ...objectsToCreate, strategy_objects: mergedObjects }
    await writeJson(join(opts.runDir, 'objects_to_create.json'), objectsToCreate)
  }
}
```

Place this immediately after the line that loads `objectsToCreate` (find `readJson(join(opts.runDir, 'objects_to_create.json')` in the existing handler).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfilesSnapshot.test.mjs`
Expected: PASS — 2 tests pass.

Full suite: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageProfilesSnapshot.test.mjs
git commit -m "feat(qa-browser-test): Stage 6 consumes profiles_snapshot.json"
```

---

## Task 19: Wire new flags into run.sh entrypoint

**Files:**
- Modify: `skills/qa-browser-test/scripts/run.sh`
- Modify: `skills/qa-browser-test/scripts/lib/envParserCli.mjs`
- Modify: `skills/qa-browser-test/scripts/test/envParserCli.test.mjs`

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/envParserCli.test.mjs`:

```javascript
import { parseCliArgs } from '../lib/envParserCli.mjs'

describe('envParserCli — profile flags', () => {
  it('extracts profile-related flags into opts.profiles', () => {
    const opts = parseCliArgs([
      '--library-url', 'https://x/MicroStrategyLibrary',
      '--library-user', 'u:p',
      '--profile', 'admin-shared',
      '--profile-registry', '/tmp/reg.json',
      '--profile-project', 'admin-shared=My Project',
      '--profile-supporting', 'admin-shared=DS:dataset:/Public/',
    ])
    expect(opts.profiles).toBeDefined()
    expect(opts.profiles.cliDefault).toBe('admin-shared')
    expect(opts.profiles.registryPath).toBe('/tmp/reg.json')
    expect(opts.profiles.overrides['admin-shared']).toEqual({ project: 'My Project' })
    expect(opts.profiles.supporting['admin-shared']).toEqual([
      { name: 'DS', type: 'dataset', location: '/Public/' },
    ])
  })

  it('defaults registryPath to ~/.qa-skills/qa-browser-test/profiles.json when unset', () => {
    const opts = parseCliArgs([
      '--library-url', 'https://x/MicroStrategyLibrary',
      '--library-user', 'u:p',
    ])
    expect(opts.profiles.registryPath).toMatch(/\.qa-skills\/qa-browser-test\/profiles\.json$/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/envParserCli.test.mjs`
Expected: FAIL — `opts.profiles` is undefined.

- [ ] **Step 3: Write minimal implementation**

Edit `skills/qa-browser-test/scripts/lib/envParserCli.mjs`:

1. Near the top, import:

```javascript
import { parseProfileFlags } from './profileCli.mjs'
import { homedir } from 'node:os'
import { join as pathJoin } from 'node:path'
```

2. Locate where `parseCliArgs` returns `opts`. Before the return, add:

```javascript
const profileFlags = parseProfileFlags(argv)
// --profile-registry <path> is handled here (outside parseProfileFlags since
// it is a plain path, not a name=value).
let registryPath = null
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--profile-registry') { registryPath = argv[++i] }
}
if (!registryPath) {
  registryPath = pathJoin(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json')
}
opts.profiles = {
  cliDefault: profileFlags.cliDefault,
  registryPath,
  overrides: profileFlags.overrides,
  supporting: profileFlags.supporting,
}
```

3. In `run.sh`, locate the section that forwards CLI args to the Node entry (usually `exec node ... "$@"` or similar). **No change needed** — the flags propagate via `argv`. Verify by reading the script; if flags are filtered (some scripts drop unrecognized flags), add the new flags to the allow-list.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/envParserCli.test.mjs`
Expected: PASS — 2 new tests pass.

Full suite: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/envParserCli.mjs \
        skills/qa-browser-test/scripts/test/envParserCli.test.mjs \
        skills/qa-browser-test/scripts/run.sh
git commit -m "feat(qa-browser-test): wire --profile-* flags through envParserCli"
```

---

## Task 20: Main entry passes profiles opts into Stage 3.5

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`

- [ ] **Step 1: Add the assertion to an existing test**

Append to `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`:

```javascript
describe('runProfileCollection — end-to-end wiring', () => {
  it('honors cliDefault from opts when registry has no default_profile', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    writeFileSync(registryPath, JSON.stringify({
      version: 1,
      default_profile: null,
      profiles: {
        'chosen-one': {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/x/',
        },
      },
    }))

    const objects = { strategy_objects: [{ name: 'A', scenarios: ['s1'] }], standalone_files: [] }
    const { task, run, opts } = setupRun({ objects, registryPath })
    opts.cliDefault = 'chosen-one'
    await saveState({ task, run, runDir: tmpDir })

    const result = await runProfileCollection({ task, run, runDir: tmpDir }, opts)
    expect(result.task.stages.profile_collection.status).toBe('completed')
    const snapshot = JSON.parse(readFileSync(join(tmpDir, 'profiles_snapshot.json'), 'utf8'))
    expect(snapshot.profiles['chosen-one']).toBeDefined()
  })
})
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`
Expected: PASS — Task 15 implementation already honors `opts.cliDefault`.

- [ ] **Step 3: Wire the main entry**

Edit `skills/qa-browser-test/scripts/lib/runStage.mjs`. Locate the top-level `main(opts)` / `runPipeline(opts)` function (search for `loadState` near line 1184). Before the dispatch loop, pass the profile opts through:

```javascript
// Inside the pipeline entry, after loadState, before the dispatch loop:
const profileOpts = opts.profiles || {}
const stageOpts = {
  ...opts,
  registryPath: profileOpts.registryPath,
  cliDefault: profileOpts.cliDefault || null,
  flagOverrides: profileOpts.overrides || {},
  supportingOverrides: profileOpts.supporting || {},
  runtimeProfiles: {},
}
// Pass stageOpts (instead of opts) to each stage handler's second argument.
```

Confirm every existing `await runXxx(state, opts)` call in the dispatch loop uses `stageOpts` going forward.

- [ ] **Step 4: Run the full suite**

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs
git commit -m "feat(qa-browser-test): thread profile opts through pipeline entry"
```

---

## Task 21: `--profiles-list` and `--profiles-delete` short-circuits

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/envParserCli.mjs`
- Modify: `skills/qa-browser-test/scripts/run.sh`
- Modify: `skills/qa-browser-test/scripts/test/envParserCli.test.mjs`

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/envParserCli.test.mjs`:

```javascript
describe('envParserCli — profile subcommands', () => {
  it('sets profilesListMode when --profiles-list is passed', () => {
    const opts = parseCliArgs(['--profiles-list'])
    expect(opts.profilesListMode).toBe(true)
  })

  it('sets profilesDeleteMode to the given name when --profiles-delete is passed', () => {
    const opts = parseCliArgs(['--profiles-delete', 'foo'])
    expect(opts.profilesDeleteMode).toBe('foo')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/envParserCli.test.mjs`
Expected: FAIL — fields are undefined.

- [ ] **Step 3: Write minimal implementation**

In `envParserCli.mjs` `parseCliArgs`, before the return:

```javascript
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--profiles-list') opts.profilesListMode = true
  if (argv[i] === '--profiles-delete') opts.profilesDeleteMode = argv[++i]
}
```

In `run.sh`, ensure the Node entry point is invoked for these flags (they don't need `--library-url`). Early in the Node entry (before URL/user validation runs), add:

```javascript
// In runStage.mjs main(opts), early:
if (opts.profilesListMode) {
  const reg = await loadRegistry(opts.profiles.registryPath)
  process.stdout.write(JSON.stringify(reg, null, 2) + '\n')
  return
}
if (opts.profilesDeleteMode) {
  const { deleteProfile } = await import('./profileRegistry.mjs')
  const { saveRegistry } = await import('./profileRegistry.mjs')
  const reg = await loadRegistry(opts.profiles.registryPath)
  const next = deleteProfile(reg, opts.profilesDeleteMode)
  await saveRegistry(opts.profiles.registryPath, next)
  process.stdout.write(`Deleted profile: ${opts.profilesDeleteMode}\n`)
  return
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/envParserCli.test.mjs`
Expected: PASS — 2 new tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/envParserCli.mjs \
        skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/run.sh \
        skills/qa-browser-test/scripts/test/envParserCli.test.mjs
git commit -m "feat(qa-browser-test): add --profiles-list and --profiles-delete"
```

---

## Task 22: Subprocess smoke test — CLI emits manifest

**Files:**
- Modify: `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`:

```javascript
import { spawnSync } from 'node:child_process'

describe('runStage subprocess — profile_collection', () => {
  it('emits SPAWN_MANIFEST on stdout and exits 0 when prompting is needed', () => {
    const registryPath = join(tmpDir, 'registry.json')
    writeFileSync(join(tmpDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'A', creation_profile: 'p1', scenarios: ['s1'] }],
      standalone_files: [],
    }))
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    const result = spawnSync(
      process.execPath,
      [
        'skills/qa-browser-test/scripts/lib/runStage.mjs',
        'run-stage', 'profile_collection',
        '--run-dir', tmpDir,
        '--registry', registryPath,
      ],
      { cwd: process.cwd(), encoding: 'utf8' },
    )
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
    expect(existsSync(join(tmpDir, 'spawn_manifest_profiles.json'))).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`
Expected: FAIL — the CLI does not yet accept `run-stage profile_collection` as a sub-command.

- [ ] **Step 3: Write minimal implementation**

In `runStage.mjs`, locate the main guard (`if (import.meta.url === ...)`). Add a branch: if `argv[2] === 'run-stage'` and `argv[3] === 'profile_collection'`, parse `--run-dir` and `--registry`, construct minimal `opts`, load state, call `runProfileCollection` directly, and allow the `spawnSignal` throw to print `SPAWN_MANIFEST:` before exiting 0.

```javascript
if (process.argv[2] === 'run-stage' && process.argv[3] === 'profile_collection') {
  const runDir = process.argv[process.argv.indexOf('--run-dir') + 1]
  const registryPath = process.argv[process.argv.indexOf('--registry') + 1]
  try {
    const state = await loadState(runDir, { expectEnvs: null })
    await runProfileCollection(state, {
      runDir,
      registryPath,
      cliDefault: null,
      flagOverrides: {},
      runtimeProfiles: {},
    })
  } catch (err) {
    if (err?.spawnManifest) {
      process.stdout.write(`SPAWN_MANIFEST: ${err.spawnManifest}\n`)
      process.exit(0)
    }
    throw err
  }
}
```

(Exact symbol name of `spawnSignal` / `err.spawnManifest` should match the existing conventions — read the existing `throw spawnSignal(...)` call-sites to match.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs
git commit -m "feat(qa-browser-test): add run-stage profile_collection CLI entry"
```

---

## Task 23: Update SKILL.md — Stage 3.5 section, pipeline row, flags table

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

- [ ] **Step 1: Add the pipeline row**

Edit the pipeline table (around line 36). Insert between rows 3 and 4:

```markdown
| 3.5 | Profile Collection | Loads registry + `objects_to_create.json`, builds `spawn_manifest_profiles.json`. Orchestrator prompts for missing/conflicting fields, writes `profiles_snapshot.json`. Auto-completes when registry has everything; errors under `--skip-confirm` if incomplete. | `spawn_manifest_profiles.json`, `profiles_snapshot.json` |
```

- [ ] **Step 2: Add a new "Stage 3.5 — Profile Collection (Orchestrator-Driven)" section**

Insert before the "Stage 5.5 — User Plan Approval (Orchestrator-Driven)" section:

```markdown
## Stage 3.5 — Profile Collection (Orchestrator-Driven)

Stage 3.5 emits `spawn_manifest_profiles.json` when any creation profile is
missing fields or conflicts with runtime values. Read `type` from the manifest:

**`type: "profile_collection"`** — for each entry in `manifest.profiles[]`:

1. Show `used_by[]` so the user sees which objects/scenarios depend on this
   profile.
2. For each `conflicts[]` entry, `AskUserQuestion` with three choices:
   - Use runtime value `<X>` and update registry
   - Use runtime value `<X>` for this run only
   - Keep registry value `<Y>` (ignore runtime)
3. For each field in `missing[]`, prompt once. Password fields are prompted
   through the same path (plaintext storage is explicit — see Registry Secrecy
   Contract below).
4. If `supporting_objects_prompt: true`, ask once per profile whether any
   existing datasets / attributes / filters should be recorded; repeat until
   the user enters blank.
5. Merge answers into `known`; write `profiles_snapshot.json` with just the
   profiles this run touched. Update the global registry at
   `manifest.registry_path` for every field the user did not mark "this run
   only".
6. Call `--resume <RUN_ID>`.

If there is nothing to prompt (no `missing`, no `conflicts`), Stage 3.5 writes
the snapshot itself and marks `completed` without emitting a manifest.

## Registry Secrecy Contract

`~/.qa-skills/qa-browser-test/profiles.json` stores test-environment
credentials (including passwords) in plaintext JSON. The file is written with
mode `0600`; its parent directory with mode `0700`. Passwords travel
user-scoped only — never commit the registry, never copy it to shared
locations, and never reuse production credentials in it. The per-run
`environment.json` continues to carry only a `pass_env` reference and is safe
to preserve alongside runs.
```

- [ ] **Step 3: Update the Arguments table**

Insert before the existing "Other flags" table, a new "Profile flags" table:

```markdown
**Profile flags (all optional; see Stage 3.5):**

| Flag | Description | Repeatable |
|------|-------------|-----|
| `--profile <name>` | Override the run's default profile (else registry default). | No |
| `--profile-registry <path>` | Override registry location. Default `~/.qa-skills/qa-browser-test/profiles.json`. | No |
| `--profile-project <name>=<value>` | Non-interactive profile project. | Yes |
| `--profile-path <name>=<value>` | Non-interactive profile target path. | Yes |
| `--profile-role <name>=<role>` | `library` / `webstation` / `bi_web`. | Yes |
| `--profile-url-slot <name>=<slot>` | Link profile URL to an existing URL slot. | Yes |
| `--profile-user-slot <name>=<slot>` | Link profile user to an existing user slot. | Yes |
| `--profile-supporting <name>=<obj_name>:<type>:<location>` | Append a supporting platform object. | Yes |
| `--profiles-list` | Print the registry JSON and exit. | No |
| `--profiles-delete <name>` | Delete a named profile and exit. | No |
```

- [ ] **Step 4: Update Stage 6 section**

In the "Stage 6 — Orchestrator-Driven" section, replace bullet 2:

> *"Env info via `AskUserQuestion` for each strategy object whose `env_info` is empty."*

with:

> *"`env_info` is pre-filled from `profiles_snapshot.json` (Stage 3.5). The orchestrator no longer prompts per-object for env info."*

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): document Stage 3.5 profile collection"
```

---

## Task 24: Cross-test regression pass

**Files:** (none edited — this task is verification only)

- [ ] **Step 1: Run the full qa-browser-test vitest suite**

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: all green.

- [ ] **Step 2: Run the full repo vitest suite (catches collateral damage)**

Run: `npm run test:vitest`
Expected: all green.

- [ ] **Step 3: Run the full repo bats suite**

Run: `npm run test:bash`
Expected: all green.

- [ ] **Step 4: If anything fails**

Fix in-place (small follow-up commits named `fix(qa-browser-test): …`). Do
not merge a red tree. If the failure is in an unrelated test, investigate
whether this plan's changes caused it before patching elsewhere.

- [ ] **Step 5: Final commit (if any fixes were needed)**

```bash
# Only if Steps 1–3 required changes; otherwise skip.
git add -A
git commit -m "fix(qa-browser-test): address regressions from profile-collection feature"
```

---

## Self-Review Summary

- **Spec coverage:** Data model (Tasks 1–6, 8), registry I/O (Tasks 7–8),
  Stage 3.5 builder (Tasks 9–11), CLI parsing (Task 12, 19, 21), dep-classifier
  prompt (Task 13), stage insertion (Task 14), Stage 3.5 runtime (Tasks 15–17,
  22), Stage 6 consumption (Task 18), main entry wiring (Task 20), docs (Task
  23), regression (Task 24). Every spec section maps to a task.
- **Placeholders:** None. Every code block is complete; every command is
  concrete.
- **Type consistency:** `REQUIRED_PROFILE_FIELDS` list is defined in Task 5
  and reused via import in Task 10. `mergeProfileWithOverrides` (Task 4) is
  consumed in Task 18. `buildProfilesManifest` (Task 11) is consumed in Task
  15. `parseProfileFlags` (Task 12) feeds Task 19.
- **Open risks for implementer:** the main-entry wiring in Task 20 depends on
  the current shape of `runStage.mjs main()`. If the entry has been renamed,
  match the existing symbol. Task 21 adds early-return logic; make sure it
  sits before URL/user validation so `--profiles-list` works without
  `--library-url`.
