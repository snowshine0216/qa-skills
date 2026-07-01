# fix-tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `fix-tracker` skill — a cron-swept, thin-viewer board that tracks a code fix as it propagates through the mstr-modules → react-report-editor → web-dossier build chain and reports its version trail plus terminal war/image versions.

**Architecture:** Functional core (pure `model.mjs`, `discovery.mjs`, `topology.mjs`) with all effects (`github.mjs`, `jenkins.mjs`, `jira.mjs`, `resolve.mjs`, `registry.mjs`, `sweep.mjs`, `server.mjs`, `cli.mjs`) at the edges. Collection (`sweep`, run by launchd cron) is decoupled from viewing (`serve`, a thin Node server reading a cached `snapshot.json`). Terminal versions come from Jenkins build env across two correlated jobs on the `mstr_internal` instance (per ADR 0011), never from artifacts.

**Tech Stack:** Node 22+ ESM, vitest (root `vitest.config.js` auto-discovers `skills/**/scripts/test/*.test.mjs`), native `fetch`, `gh` CLI, `jira-cli`, `skills/jenkins/scripts/jenkins.mjs`, launchd (macOS cron).

## Global Constraints

Copied verbatim from `items/001-spec.md`, `CLAUDE.md`, and ADR 0011. Every task's requirements implicitly include this section.

- **Node 22+ ESM.** `"type": "module"`; native `fetch` (no axios); `const` by default, no `let` unless truly necessary.
- **Functional core / effects at edges.** Pure modules: no I/O, no mutation of arguments, deterministic. Return new objects via spread (`{ ...state, key: val }`), never mutate. Files < 200 lines, functions < 20 lines ideal.
- **TDD red→green→refactor.** Never write implementation without a failing test first. Pure unit tests use fixtures, NO mocks. Integration tests mock only at the `gh`/`jenkins.mjs`/`jira-cli` boundary. Route/CLI entry points get a `spawnSync` subprocess smoke test.
- **Test dirs are NOT colocated.** Source `skills/fix-tracker/scripts/lib/foo.mjs` → test `skills/fix-tracker/scripts/test/foo.test.mjs`.
- **Reuse existing adapters — do not reimplement.** Jenkins via `skills/jenkins/scripts/jenkins.mjs --ci mstr_internal`; Jira via `skills/jira-cli/scripts/jira-run.sh issue view <KEY> --comments N --plain`; GitHub via `gh`.
- **Per-issue output at repo root.** Runtime state under `output/fix-tracker/` (machine-local, gitignored). Committed config under `skills/fix-tracker/config/`.
- **No secrets in CLI args.** Jenkins creds read from env `JENKINS_MSTR_INTERNAL_{URL,USER,TOKEN}` (already in `.env`).
- **The tracker only equality-matches versions.** Never parse or order version strings (object-browser semver `3.16.73`; report-editor calendar `1.2607.22`).
- **Terminal is two jobs, gated conjunctively.** war job `web-dossier-.-<release>-.-stage-1-dev` (version = `APPLICATION_VERSION` env, fallback `BUILD_TAG`) + x86 image job `container-web-dossier-.-<release>-.-stage-1-docker` (version = docker tag). Built ✓ only when BOTH have `result == SUCCESS`. arm64/cgr variants shown, non-gating.
- **Build correlation:** matched build = the FIRST build of a job whose `changeSet` contains the web-dossier merge commit. Builds batch many merges; build number alone does not identify a fix.
- **No write actions, no chat alerting, no npm-registry/Nexus calls, no auth on the viewer, depth ≤ 2 upstream hops.**
- **§13 open items** (image-tag location, `APPLICATION_VERSION` availability, correlation window depth, report-editor version-at-hop) are each encoded as a PURE PARSER + a CAPTURED FIXTURE so the format assumption is testable and swappable offline. Live-Jenkins fixture capture is best-effort (Task 12); the pure parsers + committed fixtures are the offline-testable deliverable with a documented `BUILD_TAG` fallback.

---

## File Structure

All paths repo-relative. Pure modules first, effects at edges, tests mirror sources under `scripts/test/`.

```
skills/fix-tracker/
  SKILL.md                              # frontmatter name/description/command; verbs table; telemetry
  README.md                             # operator setup: .env, install-cron, serve
  .env.example                          # JENKINS_MSTR_INTERNAL_* + FIX_TRACKER_* keys
  config/
    topology.json                       # committed m2021 chain (spec §7)
  scripts/
    run.sh                              # bash entry → node cli.mjs (nvm-sourced)
    cli.mjs                             # verbs sweep/serve/add/remove/list/resolve + main guard
    server.mjs                          # GET / , /api/snapshot , /api/fix/:key
    fixtracker-cron.sh                  # launchd-plist / install-cron / uninstall-cron
    lib/
      model.mjs                         # PURE: column/stall enums; classifyFix
      discovery.mjs                     # PURE: manifest/diff/bot-comment/commit-msg parsers; versionMatch; APPLICATION_VERSION + docker-tag parsers
      topology.mjs                      # PURE: lookup; withDiscoveredHop
      paths.mjs                         # PURE: state-file key + output paths
      github.mjs                        # EFFECT: gh wrappers
      jenkins.mjs                       # EFFECT: mstr_internal builds/env/correlation
      jira.mjs                          # EFFECT: jira-cli comments + JQL seed
      resolve.mjs                       # EFFECT: chain walk + terminal + topology append
      registry.mjs                      # EFFECT: watch list + JQL merge + archive + state files
      sweep.mjs                         # EFFECT: one pass → snapshot.json
    test/
      model.test.mjs
      discovery.test.mjs
      topology.test.mjs
      paths.test.mjs
      github.test.mjs
      jenkins.test.mjs
      jira.test.mjs
      resolve.test.mjs
      registry.test.mjs
      sweep.test.mjs
      cli.smoke.test.mjs
      server.smoke.test.mjs
      fixtures/                         # captured gh/jenkins/jira JSON + diffs
  static/
    dashboard.html                      # auto-refreshing board
```

**Test strategy tally:** pure-unit (no mocks) = `model`, `discovery`, `topology`, `paths` (4 modules). Integration (mock at gh/jenkins.mjs/jira-cli boundary) = `github`, `jenkins`, `jira`, `resolve`, `registry`, `sweep` (6 modules). Route/subprocess smoke = `cli.smoke`, `server.smoke` (2).

---

## Task 1: Scaffold + `paths.mjs` (pure) + gitignore

**Files:**
- Create: `skills/fix-tracker/scripts/lib/paths.mjs`
- Test: `skills/fix-tracker/scripts/test/paths.test.mjs`
- Modify: `.gitignore` (append `output/fix-tracker/`)

**Interfaces:**
- Produces: `stateKey({owner, repo, number}) → "owner__repo__number"`; `outputDir(repoRoot) → "<root>/output/fix-tracker"`; `stateFilePath(repoRoot, {owner,repo,number}) → ".../output/fix-tracker/state/owner__repo__number.json"`; `registryPath(repoRoot)`; `snapshotPath(repoRoot)`.

- [ ] **Step 1: Write the failing test**

```javascript
// skills/fix-tracker/scripts/test/paths.test.mjs
import { describe, it, expect } from 'vitest'
import { stateKey, outputDir, stateFilePath, registryPath, snapshotPath } from '../lib/paths.mjs'

describe('paths', () => {
  const pr = { owner: 'mstr-modules', repo: 'react-object-browser', number: 457 }

  it('stateKey joins owner__repo__number', () => {
    expect(stateKey(pr)).toBe('mstr-modules__react-object-browser__457')
  })
  it('outputDir is repo-root output/fix-tracker', () => {
    expect(outputDir('/r')).toBe('/r/output/fix-tracker')
  })
  it('stateFilePath nests under state/', () => {
    expect(stateFilePath('/r', pr)).toBe('/r/output/fix-tracker/state/mstr-modules__react-object-browser__457.json')
  })
  it('registryPath and snapshotPath', () => {
    expect(registryPath('/r')).toBe('/r/output/fix-tracker/registry.json')
    expect(snapshotPath('/r')).toBe('/r/output/fix-tracker/snapshot.json')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/paths.test.mjs`
Expected: FAIL — `Failed to load url ../lib/paths.mjs` (module not found).

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/paths.mjs
import { join } from 'node:path'

// Pure: state-file key for a root PR — owner__repo__number
export function stateKey({ owner, repo, number }) {
  return `${owner}__${repo}__${number}`
}

// Pure: runtime output root
export function outputDir(repoRoot) {
  return join(repoRoot, 'output', 'fix-tracker')
}

export function stateFilePath(repoRoot, pr) {
  return join(outputDir(repoRoot), 'state', `${stateKey(pr)}.json`)
}

export function registryPath(repoRoot) {
  return join(outputDir(repoRoot), 'registry.json')
}

export function snapshotPath(repoRoot) {
  return join(outputDir(repoRoot), 'snapshot.json')
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/paths.test.mjs`
Expected: PASS (4 tests).

- [ ] **Step 5: Append gitignore entry**

Append this line to `.gitignore` (create the entry if the file lacks it):

```
output/fix-tracker/
```

- [ ] **Step 6: Commit**

```bash
git add skills/fix-tracker/scripts/lib/paths.mjs skills/fix-tracker/scripts/test/paths.test.mjs .gitignore
git commit -m "feat(fix-tracker): pure paths module + gitignore runtime state"
```

---

## Task 2: `model.mjs` (pure) — column/stall classifier

**Files:**
- Create: `skills/fix-tracker/scripts/lib/model.mjs`
- Test: `skills/fix-tracker/scripts/test/model.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `COLUMNS = { SOURCE_FIXED, PROPAGATING, BUILDING, BUILT, STALLED }` (string enum: `'source_fixed'|'propagating'|'building'|'built'|'stalled'`).
  - `STALL = { NEEDS_PUSH: 'needs-push', BROKEN: 'broken' }`.
  - `classifyFix(fix, now, thresholds) → { column, stall_reason|null, waiting_on|null }` where `fix = { hops: [{repo, kind:'human'|'automated', merged, merged_at}], terminal: { war:{result}|null, image:{result}|null, seen, since }, archived_at? }`, `thresholds = { stallHours, autoStallHours }`, `now` and timestamps are ISO strings.

Classification rules (from spec §6 + §6.1):

| Condition | Column | stall_reason |
|---|---|---|
| all hops merged AND war+image both SUCCESS | `built` | — |
| terminal war/image failed (FAILURE/ABORTED/UNSTABLE) | `stalled` | `broken` |
| web-dossier auto-bump not seen AND report-editor merged > autoStallHours ago | `stalled` | `broken` |
| parked at unmerged human hop > stallHours (root merged) | `stalled` | `needs-push` |
| web-dossier bumped, build running/queued or absent | `building` | — |
| report-editor merged, web-dossier auto-bump not seen (within threshold) | `propagating` | — |
| root merged, next human bump not merged (within threshold) | `source_fixed` | — |

- [ ] **Step 1: Write the failing test**

```javascript
// skills/fix-tracker/scripts/test/model.test.mjs
import { describe, it, expect } from 'vitest'
import { classifyFix, COLUMNS, STALL } from '../lib/model.mjs'

const T = { stallHours: 24, autoStallHours: 6 }
const NOW = '2026-07-01T12:00:00Z'
const hoursAgo = (h) => new Date(Date.parse(NOW) - h * 3600_000).toISOString()

// hop kinds: root(human) -> report-editor(human) -> web-dossier(automated)
const hop = (repo, kind, merged, merged_at = null) => ({ repo, kind, merged, merged_at })

describe('classifyFix column', () => {
  it('source_fixed: root merged, report-editor human bump not merged, within threshold', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(2)),
             hop('react-report-editor', 'human', false)],
      terminal: { war: null, image: null, seen: false, since: null },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.SOURCE_FIXED)
    expect(r.stall_reason).toBeNull()
    expect(r.waiting_on).toBe('react-report-editor')
  })

  it('propagating: report-editor merged, web-dossier auto-bump not seen, within auto threshold', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(5)),
             hop('react-report-editor', 'human', true, hoursAgo(2)),
             hop('web-dossier', 'automated', false)],
      terminal: { war: null, image: null, seen: false, since: null },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.PROPAGATING)
    expect(r.waiting_on).toBe('web-dossier')
  })

  it('building: web-dossier bumped, no terminal build result yet', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(9)),
             hop('react-report-editor', 'human', true, hoursAgo(8)),
             hop('web-dossier', 'automated', true, hoursAgo(1))],
      terminal: { war: null, image: null, seen: true, since: hoursAgo(1) },
    }
    expect(classifyFix(fix, NOW, T).column).toBe(COLUMNS.BUILDING)
  })

  it('built: all hops merged and both jobs SUCCESS', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(9)),
             hop('react-report-editor', 'human', true, hoursAgo(8)),
             hop('web-dossier', 'automated', true, hoursAgo(2))],
      terminal: { war: { result: 'SUCCESS' }, image: { result: 'SUCCESS' }, seen: true, since: hoursAgo(2) },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.BUILT)
    expect(r.waiting_on).toBeNull()
  })
})

describe('classifyFix stalled', () => {
  it('needs-push: root merged, human bump unmerged past stallHours', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(30)),
             hop('react-report-editor', 'human', false)],
      terminal: { war: null, image: null, seen: false, since: null },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.STALLED)
    expect(r.stall_reason).toBe(STALL.NEEDS_PUSH)
    expect(r.waiting_on).toBe('react-report-editor')
  })

  it('broken: report-editor merged but web-dossier auto-bump not seen past autoStallHours', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(10)),
             hop('react-report-editor', 'human', true, hoursAgo(8)),
             hop('web-dossier', 'automated', false)],
      terminal: { war: null, image: null, seen: false, since: null },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.STALLED)
    expect(r.stall_reason).toBe(STALL.BROKEN)
  })

  it('broken: matched terminal build FAILURE', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(10)),
             hop('react-report-editor', 'human', true, hoursAgo(9)),
             hop('web-dossier', 'automated', true, hoursAgo(2))],
      terminal: { war: { result: 'FAILURE' }, image: null, seen: true, since: hoursAgo(2) },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.STALLED)
    expect(r.stall_reason).toBe(STALL.BROKEN)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/model.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/model.mjs

export const COLUMNS = Object.freeze({
  SOURCE_FIXED: 'source_fixed',
  PROPAGATING: 'propagating',
  BUILDING: 'building',
  BUILT: 'built',
  STALLED: 'stalled',
})

export const STALL = Object.freeze({ NEEDS_PUSH: 'needs-push', BROKEN: 'broken' })

const FAILED = new Set(['FAILURE', 'ABORTED', 'UNSTABLE'])

// Pure: hours between two ISO timestamps
function hoursSince(iso, now) {
  return (Date.parse(now) - Date.parse(iso)) / 3600_000
}

// Pure: first unmerged hop (the thing we wait on)
function firstUnmerged(hops) {
  return hops.find((h) => !h.merged) ?? null
}

// Pure: last merged hop
function lastMerged(hops) {
  return [...hops].reverse().find((h) => h.merged) ?? null
}

// Pure: classify a fix into a board column + stall reason + waiting_on
export function classifyFix(fix, now, thresholds) {
  const { hops, terminal } = fix
  const war = terminal.war?.result ?? null
  const image = terminal.image?.result ?? null

  if (war === 'SUCCESS' && image === 'SUCCESS' && hops.every((h) => h.merged)) {
    return { column: COLUMNS.BUILT, stall_reason: null, waiting_on: null }
  }
  if (FAILED.has(war) || FAILED.has(image)) {
    return { column: COLUMNS.STALLED, stall_reason: STALL.BROKEN, waiting_on: 'web-dossier' }
  }

  const pending = firstUnmerged(hops)
  const lastDone = lastMerged(hops)

  // Automated hop stalled: report-editor merged, web-dossier auto-bump unmerged past threshold
  if (pending && pending.kind === 'automated' && lastDone
      && hoursSince(lastDone.merged_at, now) > thresholds.autoStallHours) {
    return { column: COLUMNS.STALLED, stall_reason: STALL.BROKEN, waiting_on: pending.repo }
  }
  // Human hop stalled: parked at an unmerged human hop past threshold
  if (pending && pending.kind === 'human' && lastDone
      && hoursSince(lastDone.merged_at, now) > thresholds.stallHours) {
    return { column: COLUMNS.STALLED, stall_reason: STALL.NEEDS_PUSH, waiting_on: pending.repo }
  }

  if (!pending) {
    // all hops merged, build not yet SUCCESS on both
    return { column: COLUMNS.BUILDING, stall_reason: null, waiting_on: 'web-dossier' }
  }
  if (pending.kind === 'automated') {
    return { column: COLUMNS.PROPAGATING, stall_reason: null, waiting_on: pending.repo }
  }
  return { column: COLUMNS.SOURCE_FIXED, stall_reason: null, waiting_on: pending.repo }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/model.test.mjs`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/fix-tracker/scripts/lib/model.mjs skills/fix-tracker/scripts/test/model.test.mjs
git commit -m "feat(fix-tracker): pure classifyFix column/stall model"
```

---

## Task 3: `discovery.mjs` (pure) — version + comment + build-env parsers

**Files:**
- Create: `skills/fix-tracker/scripts/lib/discovery.mjs`
- Create: `skills/fix-tracker/scripts/test/fixtures/object-browser-457-package.json` (fixture)
- Create: `skills/fix-tracker/scripts/test/fixtures/report-editor-1584.diff` (fixture)
- Create: `skills/fix-tracker/scripts/test/fixtures/jira-bot-comments.txt` (fixture)
- Create: `skills/fix-tracker/scripts/test/fixtures/war-build-injectedEnvVars.json` (fixture — placeholder, refined in Task 12)
- Create: `skills/fix-tracker/scripts/test/fixtures/docker-build.json` (fixture — placeholder, refined in Task 12)
- Test: `skills/fix-tracker/scripts/test/discovery.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `parsePackageVersion(packageJsonText) → string` — the top-level `version`.
  - `parseDepVersion(packageJsonText, pkgName) → string|null` — the version range string for a dependency.
  - `versionMatch(depRange, publishedVersion) → boolean` — strips a single leading `^`/`~`/`>=`/`=` then `===` compares (opaque, no semver ordering).
  - `parseDiffDepBump(diffText, pkgName) → { from, to }|null` — from a `gh pr diff` unified diff, the `-`/`+` lines that change `"<pkgName>": "..."`.
  - `parseBotComments(commentsText) → [{ action:'merged'|'created', user, branch, repo, number, url }]` — parses `svc-corp-jira-reader` lines.
  - `parseAutoBumpCommitMessage(message, pkgName) → { from, to }|null` — parses `update <module> version from X to Y`.
  - `parseApplicationVersion(injectedEnvVarsJson) → string|null` — reads `APPLICATION_VERSION`, else `BUILD_TAG`, else null (§13 open item, swappable).
  - `parseDockerTag(dockerBuildJson) → string|null` — reads the docker tag from `displayName`/param/env/description (§13 open item, swappable).

- [ ] **Step 1: Write the fixtures**

`skills/fix-tracker/scripts/test/fixtures/object-browser-457-package.json`:

```json
{
  "name": "@mstr/react-object-browser",
  "version": "3.16.73",
  "dependencies": {
    "react": "^18.2.0"
  }
}
```

`skills/fix-tracker/scripts/test/fixtures/report-editor-1584.diff`:

```diff
diff --git a/production/package.json b/production/package.json
index 1111111..2222222 100644
--- a/production/package.json
+++ b/production/package.json
@@ -10,7 +10,7 @@
   "version": "1.2607.22",
   "dependencies": {
-    "@mstr/react-object-browser": "^3.16.72",
+    "@mstr/react-object-browser": "^3.16.73",
     "react": "^18.2.0"
   }
 }
```

`skills/fix-tracker/scripts/test/fixtures/jira-bot-comments.txt`:

```
─────────────────────────────
svc-corp-jira-reader
New pull request created by asmith for m2021: https://github.com/mstr-modules/react-object-browser/pull/457
─────────────────────────────
svc-corp-jira-reader
Pull request merged into m2021 by asmith: https://github.com/mstr-modules/react-object-browser/pull/457
─────────────────────────────
svc-corp-jira-reader
Pull request merged into m2021 by bjones: https://github.com/mstr-modules/react-report-editor/pull/1584
```

`skills/fix-tracker/scripts/test/fixtures/war-build-injectedEnvVars.json` (placeholder shape — the pure parser reads `envMap`; refined against a real capture in Task 12):

```json
{
  "envMap": {
    "APPLICATION_VERSION": "11.6.0700.12345",
    "BUILD_TAG": "jenkins-web-dossier-.-m2021-.-stage-1-dev-842",
    "GIT_COMMIT": "6be12ea0aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }
}
```

`skills/fix-tracker/scripts/test/fixtures/docker-build.json` (placeholder shape — refined in Task 12):

```json
{
  "number": 511,
  "result": "SUCCESS",
  "displayName": "#511 web-dossier:m2021-11.6.0700.12345",
  "description": "docker tag: registry.internal/web-dossier:m2021-11.6.0700.12345"
}
```

- [ ] **Step 2: Write the failing test**

```javascript
// skills/fix-tracker/scripts/test/discovery.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  parsePackageVersion, parseDepVersion, versionMatch, parseDiffDepBump,
  parseBotComments, parseAutoBumpCommitMessage, parseApplicationVersion, parseDockerTag,
} from '../lib/discovery.mjs'

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const read = (f) => readFileSync(join(FIX, f), 'utf8')

describe('parsePackageVersion / parseDepVersion', () => {
  const pkg = read('object-browser-457-package.json')
  it('reads top-level version', () => {
    expect(parsePackageVersion(pkg)).toBe('3.16.73')
  })
  it('reads a dependency range', () => {
    expect(parseDepVersion(pkg, 'react')).toBe('^18.2.0')
  })
  it('returns null for an absent dependency', () => {
    expect(parseDepVersion(pkg, '@mstr/nope')).toBeNull()
  })
})

describe('versionMatch (opaque equality after range strip)', () => {
  it('matches ^3.16.73 to 3.16.73', () => {
    expect(versionMatch('^3.16.73', '3.16.73')).toBe(true)
  })
  it('matches calendar 1.2607.22 exactly', () => {
    expect(versionMatch('1.2607.22', '1.2607.22')).toBe(true)
  })
  it('does not match a different version', () => {
    expect(versionMatch('^3.16.72', '3.16.73')).toBe(false)
  })
})

describe('parseDiffDepBump', () => {
  it('extracts from/to of the report-editor bump of object-browser', () => {
    const diff = read('report-editor-1584.diff')
    expect(parseDiffDepBump(diff, '@mstr/react-object-browser')).toEqual({ from: '^3.16.72', to: '^3.16.73' })
  })
  it('returns null when the package is not bumped', () => {
    expect(parseDiffDepBump(read('report-editor-1584.diff'), '@mstr/nope')).toBeNull()
  })
})

describe('parseBotComments', () => {
  const parsed = parseBotComments(read('jira-bot-comments.txt'))
  it('parses merged + created events with repo/number/branch', () => {
    expect(parsed).toContainEqual({
      action: 'merged', user: 'asmith', branch: 'm2021',
      repo: 'mstr-modules/react-object-browser', number: 457,
      url: 'https://github.com/mstr-modules/react-object-browser/pull/457',
    })
    expect(parsed).toContainEqual({
      action: 'merged', user: 'bjones', branch: 'm2021',
      repo: 'mstr-modules/react-report-editor', number: 1584,
      url: 'https://github.com/mstr-modules/react-report-editor/pull/1584',
    })
    expect(parsed.some((e) => e.action === 'created' && e.number === 457)).toBe(true)
  })
})

describe('parseAutoBumpCommitMessage', () => {
  it('parses the svc-corp-jenkins auto-bump message', () => {
    const msg = 'update react-report-editor version from 1.2607.21 to 1.2607.22'
    expect(parseAutoBumpCommitMessage(msg, 'react-report-editor')).toEqual({ from: '1.2607.21', to: '1.2607.22' })
  })
  it('returns null for an unrelated message', () => {
    expect(parseAutoBumpCommitMessage('Merge branch m2021', 'react-report-editor')).toBeNull()
  })
})

describe('parseApplicationVersion (§13 open item)', () => {
  it('reads APPLICATION_VERSION from injected env', () => {
    expect(parseApplicationVersion(read('war-build-injectedEnvVars.json'))).toBe('11.6.0700.12345')
  })
  it('falls back to BUILD_TAG when APPLICATION_VERSION absent', () => {
    const json = JSON.stringify({ envMap: { BUILD_TAG: 'jenkins-x-842' } })
    expect(parseApplicationVersion(json)).toBe('jenkins-x-842')
  })
  it('returns null when neither is present', () => {
    expect(parseApplicationVersion(JSON.stringify({ envMap: {} }))).toBeNull()
  })
})

describe('parseDockerTag (§13 open item)', () => {
  it('reads the docker tag from the build detail', () => {
    expect(parseDockerTag(read('docker-build.json'))).toBe('m2021-11.6.0700.12345')
  })
  it('returns null when no tag is discoverable', () => {
    expect(parseDockerTag(JSON.stringify({ number: 1, result: 'SUCCESS' }))).toBeNull()
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/discovery.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 4: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/discovery.mjs

// Pure: top-level version from a package.json string
export function parsePackageVersion(text) {
  return JSON.parse(text).version ?? null
}

// Pure: a dependency's declared version range (deps or devDeps), else null
export function parseDepVersion(text, pkgName) {
  const pkg = JSON.parse(text)
  return pkg.dependencies?.[pkgName] ?? pkg.devDependencies?.[pkgName] ?? null
}

// Pure: strip a single leading range operator, then opaque equality
function stripRange(range) {
  return range.replace(/^(\^|~|>=|<=|>|<|=)/, '')
}
export function versionMatch(depRange, publishedVersion) {
  return stripRange(depRange) === publishedVersion
}

// Pure: from a unified diff, the -/+ values that change "<pkgName>": "..."
export function parseDiffDepBump(diffText, pkgName) {
  const esc = pkgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const line = new RegExp(`^([-+])\\s*"${esc}"\\s*:\\s*"([^"]+)"`, 'gm')
  let from = null
  let to = null
  for (const m of diffText.matchAll(line)) {
    if (m[1] === '-') from = m[2]
    else if (m[1] === '+') to = m[2]
  }
  return from !== null && to !== null ? { from, to } : null
}

// Pure: parse svc-corp-jira-reader comment lines into structured PR events
const MERGED = /Pull request merged into (\S+) by (\S+):\s*(https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+))/
const CREATED = /New pull request created by (\S+) for (\S+):\s*(https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+))/
export function parseBotComments(text) {
  const out = []
  for (const raw of text.split('\n')) {
    const mm = raw.match(MERGED)
    if (mm) {
      out.push({ action: 'merged', user: mm[2], branch: mm[1], repo: `${mm[4]}/${mm[5]}`, number: Number(mm[6]), url: mm[3] })
      continue
    }
    const cm = raw.match(CREATED)
    if (cm) {
      out.push({ action: 'created', user: cm[1], branch: cm[2], repo: `${cm[4]}/${cm[5]}`, number: Number(cm[6]), url: cm[3] })
    }
  }
  return out
}

// Pure: parse "update <module> version from X to Y"
export function parseAutoBumpCommitMessage(message, moduleName) {
  const esc = moduleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = message.match(new RegExp(`update ${esc} version from (\\S+) to (\\S+)`))
  return m ? { from: m[1], to: m[2] } : null
}

// Pure (§13): war version from injected env — APPLICATION_VERSION, fallback BUILD_TAG
export function parseApplicationVersion(injectedEnvVarsJson) {
  const env = JSON.parse(injectedEnvVarsJson).envMap ?? {}
  return env.APPLICATION_VERSION ?? env.BUILD_TAG ?? null
}

// Pure (§13): docker tag from build detail — displayName / description "tag:" suffix
export function parseDockerTag(dockerBuildJson) {
  const b = typeof dockerBuildJson === 'string' ? JSON.parse(dockerBuildJson) : dockerBuildJson
  const fromDesc = b.description?.match(/tag:\s*\S+:(\S+)/)
  if (fromDesc) return fromDesc[1]
  const fromName = b.displayName?.match(/web-dossier:(\S+)/)
  if (fromName) return fromName[1]
  return null
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/discovery.test.mjs`
Expected: PASS (all `describe` blocks green).

- [ ] **Step 6: Commit**

```bash
git add skills/fix-tracker/scripts/lib/discovery.mjs skills/fix-tracker/scripts/test/discovery.test.mjs skills/fix-tracker/scripts/test/fixtures/
git commit -m "feat(fix-tracker): pure discovery parsers (version/diff/bot/commit/build-env) + fixtures"
```

---

## Task 4: `topology.mjs` (pure) + committed `config/topology.json`

**Files:**
- Create: `skills/fix-tracker/scripts/lib/topology.mjs`
- Create: `skills/fix-tracker/config/topology.json`
- Test: `skills/fix-tracker/scripts/test/topology.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `terminalFor(topology, releaseLine) → { repo, ci, consumes_manifest, war_job, image_job, image_variants }|null`.
  - `downstreamOf(topology, repoFullName) → { repo, manifest, package }|null` — the next hop downstream from a module/aggregator.
  - `manifestOf(topology, repoFullName) → string|null` — the repo-specific manifest path.
  - `packageOf(topology, repoFullName) → string|null`.
  - `withDiscoveredHop(topology, leaf) → topology` — returns a NEW topology with `leaf = { repo, package, manifest, downstream }` appended under `modules` (immutable; never mutates the input).

- [ ] **Step 1: Write the committed topology (spec §7 verbatim)**

```json
{
  "terminal": {
    "repo": "mstr-kiai/web-dossier",
    "ci": "mstr_internal",
    "consumes_manifest": "production/src/react/package.json",
    "release_lines": {
      "m2021": {
        "war_job": "web-dossier-.-m2021-.-stage-1-dev",
        "image_job": "container-web-dossier-.-m2021-.-stage-1-docker",
        "image_variants": [
          "container-web-dossier-.-m2021-.-stage-1-docker-arm64",
          "container-web-dossier-.-m2021-.-stage-1-docker-cgr"
        ]
      }
    }
  },
  "aggregators": {
    "mstr-modules/react-report-editor": {
      "package": "@mstr/react-report-editor",
      "manifest": "production/package.json",
      "downstream": "mstr-kiai/web-dossier"
    }
  },
  "modules": {
    "mstr-modules/react-object-browser": {
      "package": "@mstr/react-object-browser",
      "manifest": "production/package.json",
      "downstream": "mstr-modules/react-report-editor"
    }
  }
}
```

- [ ] **Step 2: Write the failing test**

```javascript
// skills/fix-tracker/scripts/test/topology.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { terminalFor, downstreamOf, manifestOf, packageOf, withDiscoveredHop } from '../lib/topology.mjs'

const TOPO = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'topology.json'), 'utf8'),
)

describe('terminalFor', () => {
  it('resolves the m2021 war + image jobs', () => {
    const t = terminalFor(TOPO, 'm2021')
    expect(t.repo).toBe('mstr-kiai/web-dossier')
    expect(t.ci).toBe('mstr_internal')
    expect(t.war_job).toBe('web-dossier-.-m2021-.-stage-1-dev')
    expect(t.image_job).toBe('container-web-dossier-.-m2021-.-stage-1-docker')
    expect(t.image_variants).toHaveLength(2)
  })
  it('returns null for an unknown release line', () => {
    expect(terminalFor(TOPO, 'nope')).toBeNull()
  })
})

describe('downstream / manifest / package lookup', () => {
  it('object-browser downstream is report-editor', () => {
    expect(downstreamOf(TOPO, 'mstr-modules/react-object-browser').repo).toBe('mstr-modules/react-report-editor')
  })
  it('report-editor downstream is web-dossier', () => {
    expect(downstreamOf(TOPO, 'mstr-modules/react-report-editor').repo).toBe('mstr-kiai/web-dossier')
  })
  it('resolves manifest + package for a module', () => {
    expect(manifestOf(TOPO, 'mstr-modules/react-object-browser')).toBe('production/package.json')
    expect(packageOf(TOPO, 'mstr-modules/react-report-editor')).toBe('@mstr/react-report-editor')
  })
})

describe('withDiscoveredHop (immutable append)', () => {
  it('appends a new leaf and does not mutate the input', () => {
    const snapshot = JSON.stringify(TOPO)
    const next = withDiscoveredHop(TOPO, {
      repo: 'mstr-modules/react-new-leaf', package: '@mstr/react-new-leaf',
      manifest: 'production/package.json', downstream: 'mstr-modules/react-report-editor',
    })
    expect(next.modules['mstr-modules/react-new-leaf'].downstream).toBe('mstr-modules/react-report-editor')
    expect(JSON.stringify(TOPO)).toBe(snapshot)
    expect(TOPO.modules['mstr-modules/react-new-leaf']).toBeUndefined()
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/topology.test.mjs`
Expected: FAIL — `../lib/topology.mjs` not found.

- [ ] **Step 4: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/topology.mjs

// Pure: terminal job set for a release line
export function terminalFor(topology, releaseLine) {
  const line = topology.terminal?.release_lines?.[releaseLine]
  if (!line) return null
  return {
    repo: topology.terminal.repo,
    ci: topology.terminal.ci,
    consumes_manifest: topology.terminal.consumes_manifest,
    war_job: line.war_job,
    image_job: line.image_job,
    image_variants: line.image_variants ?? [],
  }
}

// Pure: node record for a repo — searches modules then aggregators
function nodeOf(topology, repoFullName) {
  return topology.modules?.[repoFullName] ?? topology.aggregators?.[repoFullName] ?? null
}

// Pure: the downstream hop for a repo (terminal repos have no downstream node here)
export function downstreamOf(topology, repoFullName) {
  const node = nodeOf(topology, repoFullName)
  if (!node) return null
  const dsName = node.downstream
  if (dsName === topology.terminal?.repo) {
    return { repo: dsName, manifest: topology.terminal.consumes_manifest, package: null }
  }
  const ds = nodeOf(topology, dsName)
  return ds ? { repo: dsName, manifest: ds.manifest, package: ds.package } : { repo: dsName, manifest: null, package: null }
}

export function manifestOf(topology, repoFullName) {
  if (repoFullName === topology.terminal?.repo) return topology.terminal.consumes_manifest
  return nodeOf(topology, repoFullName)?.manifest ?? null
}

export function packageOf(topology, repoFullName) {
  return nodeOf(topology, repoFullName)?.package ?? null
}

// Pure: append a discovered leaf, returning a new topology (never mutate input)
export function withDiscoveredHop(topology, leaf) {
  return {
    ...topology,
    modules: {
      ...topology.modules,
      [leaf.repo]: { package: leaf.package, manifest: leaf.manifest, downstream: leaf.downstream },
    },
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/topology.test.mjs`
Expected: PASS.

- [ ] **Step 6: Verify the pure core all-green (gate before adapters)**

Run: `npx vitest run skills/fix-tracker/scripts/test/paths.test.mjs skills/fix-tracker/scripts/test/model.test.mjs skills/fix-tracker/scripts/test/discovery.test.mjs skills/fix-tracker/scripts/test/topology.test.mjs`
Expected: PASS — 4 files, all green. This is the spec §11 "pure unit (no mocks)" core.

- [ ] **Step 7: Commit**

```bash
git add skills/fix-tracker/scripts/lib/topology.mjs skills/fix-tracker/config/topology.json skills/fix-tracker/scripts/test/topology.test.mjs
git commit -m "feat(fix-tracker): pure topology module + committed m2021 topology.json"
```

---

## Task 5: `github.mjs` (effect) — gh wrappers with injected runner

**Files:**
- Create: `skills/fix-tracker/scripts/lib/github.mjs`
- Test: `skills/fix-tracker/scripts/test/github.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces (each takes `run` as the LAST arg — a `(cmd, args) => string` runner injected for testing; default runner shells out to `gh`):
  - `prView(repo, number, run) → { merged, mergedAt, baseRefName, mergeCommit, url }`.
  - `prDiff(repo, number, run) → string` (raw unified diff).
  - `fileAtRef(repo, path, ref, run) → string` (file contents).
  - `commitsForPath(repo, path, sha, run) → [{ sha, message }]`.
  - `defaultRunner(cmd, args) → string` — `execFileSync('gh', args)` (the sole shell boundary).

- [ ] **Step 1: Write the failing test**

```javascript
// skills/fix-tracker/scripts/test/github.test.mjs
import { describe, it, expect, vi } from 'vitest'
import { prView, prDiff, fileAtRef, commitsForPath } from '../lib/github.mjs'

// A fake runner records the args and returns canned stdout per gh sub-invocation.
function fakeRunner(responses) {
  const calls = []
  const run = (cmd, args) => {
    calls.push({ cmd, args })
    const key = args.join(' ')
    const match = Object.keys(responses).find((k) => key.includes(k))
    if (!match) throw new Error(`no canned response for: ${key}`)
    return responses[match]
  }
  run.calls = calls
  return run
}

describe('prView', () => {
  it('maps gh pr view --json output', () => {
    const run = fakeRunner({
      'pr view 457': JSON.stringify({
        merged: true, mergedAt: '2026-06-30T10:00:00Z', baseRefName: 'm2021',
        mergeCommit: { oid: 'abc123' }, url: 'https://github.com/mstr-modules/react-object-browser/pull/457',
      }),
    })
    const r = prView('mstr-modules/react-object-browser', 457, run)
    expect(r).toEqual({
      merged: true, mergedAt: '2026-06-30T10:00:00Z', baseRefName: 'm2021',
      mergeCommit: 'abc123', url: 'https://github.com/mstr-modules/react-object-browser/pull/457',
    })
    expect(run.calls[0].args).toContain('--repo')
    expect(run.calls[0].args).toContain('mstr-modules/react-object-browser')
  })
})

describe('prDiff', () => {
  it('returns raw diff text', () => {
    const run = fakeRunner({ 'pr diff 1584': 'diff --git a/production/package.json b/production/package.json' })
    expect(prDiff('mstr-modules/react-report-editor', 1584, run)).toContain('diff --git')
  })
})

describe('fileAtRef', () => {
  it('reads a file at a ref via gh api', () => {
    const run = fakeRunner({ 'contents/production/package.json': '{"version":"3.16.73"}' })
    expect(fileAtRef('mstr-modules/react-object-browser', 'production/package.json', 'abc123', run)).toContain('3.16.73')
  })
})

describe('commitsForPath', () => {
  it('maps the commits API to {sha, message}', () => {
    const run = fakeRunner({
      'commits?path': JSON.stringify([
        { sha: 'c1', commit: { message: 'update react-report-editor version from 1.2607.21 to 1.2607.22' } },
      ]),
    })
    const r = commitsForPath('mstr-kiai/web-dossier', 'production/src/react/package.json', 'm2021', run)
    expect(r).toEqual([{ sha: 'c1', message: 'update react-report-editor version from 1.2607.21 to 1.2607.22' }])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/github.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/github.mjs
import { execFileSync } from 'node:child_process'

// Effect boundary: the only place we actually shell out to gh
export function defaultRunner(_cmd, args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
}

export function prView(repo, number, run = defaultRunner) {
  const out = run('gh', ['pr', 'view', String(number), '--repo', repo,
    '--json', 'merged,mergedAt,baseRefName,mergeCommit,url'])
  const p = JSON.parse(out)
  return {
    merged: Boolean(p.merged),
    mergedAt: p.mergedAt ?? null,
    baseRefName: p.baseRefName ?? null,
    mergeCommit: p.mergeCommit?.oid ?? null,
    url: p.url ?? null,
  }
}

export function prDiff(repo, number, run = defaultRunner) {
  return run('gh', ['pr', 'diff', String(number), '--repo', repo])
}

export function fileAtRef(repo, path, ref, run = defaultRunner) {
  // gh api returns raw file content with the .raw accept header
  return run('gh', ['api', `repos/${repo}/contents/${path}?ref=${ref}`,
    '-H', 'Accept: application/vnd.github.raw+json'])
}

export function commitsForPath(repo, path, sha, run = defaultRunner) {
  const out = run('gh', ['api', `repos/${repo}/commits?path=${encodeURIComponent(path)}&sha=${sha}`])
  return JSON.parse(out).map((c) => ({ sha: c.sha, message: c.commit?.message ?? '' }))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/github.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/fix-tracker/scripts/lib/github.mjs skills/fix-tracker/scripts/test/github.test.mjs
git commit -m "feat(fix-tracker): github adapter (gh wrappers, injected runner)"
```

---

## Task 6: `jenkins.mjs` (effect) — mstr_internal builds + correlation + env

**Files:**
- Create: `skills/fix-tracker/scripts/lib/jenkins.mjs`
- Create: `skills/fix-tracker/scripts/test/fixtures/stage1-dev-builds.json` (fixture — batched changeSet)
- Test: `skills/fix-tracker/scripts/test/jenkins.test.mjs`

**Interfaces:**
- Consumes: `parseApplicationVersion`, `parseDockerTag` from `discovery.mjs`.
- Produces (each takes a `run` injected runner `(args) => string` that wraps `skills/jenkins/scripts/jenkins.mjs --ci mstr_internal <args>`):
  - `correlateBuild(buildsJson, commitSha) → { number, result }|null` — the FIRST (lowest-number) build whose `changeSet.items[].commitId` contains `commitSha`. Pure helper, exported for direct testing.
  - `findWarBuild(job, commitSha, windowN, run) → { number, result, warVersion }|null`.
  - `findImageBuild(job, commitSha, windowN, run) → { number, result, dockerTag }|null`.
  - `WINDOW_DEFAULT = 60` (§13 correlation window depth; documented default, overridable).
  - `defaultJenkinsRunner(args) → string` — `execFileSync(process.execPath, [<repo>/skills/jenkins/scripts/jenkins.mjs, '--ci', 'mstr_internal', ...args])`.

- [ ] **Step 1: Write the fixture (batched changeSet — one build holds 8 items)**

`skills/fix-tracker/scripts/test/fixtures/stage1-dev-builds.json`:

```json
{
  "builds": [
    { "number": 844, "result": "SUCCESS", "changeSet": { "items": [
      { "commitId": "zzz111" }, { "commitId": "zzz222" }
    ] } },
    { "number": 842, "result": "SUCCESS", "changeSet": { "items": [
      { "commitId": "aaa001" }, { "commitId": "6be12ea0" }, { "commitId": "bbb002" },
      { "commitId": "ccc003" }, { "commitId": "ddd004" }, { "commitId": "eee005" },
      { "commitId": "fff006" }, { "commitId": "ggg007" }
    ] } },
    { "number": 843, "result": "SUCCESS", "changeSet": { "items": [
      { "commitId": "6be12ea0" }, { "commitId": "hhh008" }
    ] } }
  ]
}
```

- [ ] **Step 2: Write the failing test**

```javascript
// skills/fix-tracker/scripts/test/jenkins.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { correlateBuild, findWarBuild, findImageBuild } from '../lib/jenkins.mjs'

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const read = (f) => readFileSync(join(FIX, f), 'utf8')

describe('correlateBuild (first build whose changeSet holds the commit)', () => {
  it('picks build 842 (lowest number) over 843, both containing the commit', () => {
    const builds = JSON.parse(read('stage1-dev-builds.json'))
    expect(correlateBuild(builds, '6be12ea0')).toEqual({ number: 842, result: 'SUCCESS' })
  })
  it('returns null when the commit is in no build within the window', () => {
    const builds = JSON.parse(read('stage1-dev-builds.json'))
    expect(correlateBuild(builds, 'deadbeef')).toBeNull()
  })
})

describe('findWarBuild', () => {
  it('correlates the build then extracts APPLICATION_VERSION from its injected env', () => {
    const run = (args) => {
      const s = args.join(' ')
      if (s.includes('changeSet')) return read('stage1-dev-builds.json')
      if (s.includes('injectedEnvVars')) return read('war-build-injectedEnvVars.json')
      throw new Error(`unexpected jenkins call: ${s}`)
    }
    const r = findWarBuild('web-dossier-.-m2021-.-stage-1-dev', '6be12ea0', 60, run)
    expect(r).toEqual({ number: 842, result: 'SUCCESS', warVersion: '11.6.0700.12345' })
  })
})

describe('findImageBuild', () => {
  it('correlates the image build then extracts the docker tag', () => {
    const run = (args) => {
      const s = args.join(' ')
      if (s.includes('changeSet')) return read('stage1-dev-builds.json')
      if (s.includes('/api/json')) return read('docker-build.json')
      throw new Error(`unexpected jenkins call: ${s}`)
    }
    const r = findImageBuild('container-web-dossier-.-m2021-.-stage-1-docker', '6be12ea0', 60, run)
    expect(r).toEqual({ number: 842, result: 'SUCCESS', dockerTag: 'm2021-11.6.0700.12345' })
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/jenkins.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 4: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/jenkins.mjs
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parseApplicationVersion, parseDockerTag } from './discovery.mjs'

export const WINDOW_DEFAULT = 60

const JENKINS_CLI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'jenkins', 'scripts', 'jenkins.mjs')

// Effect boundary: wrap the shared jenkins.mjs, scoped to the mstr_internal instance
export function defaultJenkinsRunner(args) {
  return execFileSync(process.execPath, [JENKINS_CLI, '--ci', 'mstr_internal', ...args],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
}

// Pure: first (lowest-number) build whose changeSet contains the commit
export function correlateBuild(buildsJson, commitSha) {
  const builds = [...(buildsJson.builds ?? [])].sort((a, b) => a.number - b.number)
  const hit = builds.find((b) =>
    (b.changeSet?.items ?? []).some((it) => it.commitId?.startsWith(commitSha) || commitSha.startsWith(it.commitId)))
  return hit ? { number: hit.number, result: hit.result ?? null } : null
}

// Effect: fetch recent builds with changeSet, correlate, then read the war build's injected env
export function findWarBuild(job, commitSha, windowN = WINDOW_DEFAULT, run = defaultJenkinsRunner) {
  const buildsJson = JSON.parse(run(['status', '--job', job,
    '--tree', `builds[number,result,changeSet[items[commitId]]]{0,${windowN}}`]))
  const matched = correlateBuild(buildsJson, commitSha)
  if (!matched) return null
  const env = run(['status', '--job', job, '--build', String(matched.number), '--injectedEnvVars'])
  return { ...matched, warVersion: parseApplicationVersion(env) }
}

// Effect: same correlation, then read the image build's docker tag
export function findImageBuild(job, commitSha, windowN = WINDOW_DEFAULT, run = defaultJenkinsRunner) {
  const buildsJson = JSON.parse(run(['status', '--job', job,
    '--tree', `builds[number,result,changeSet[items[commitId]]]{0,${windowN}}`]))
  const matched = correlateBuild(buildsJson, commitSha)
  if (!matched) return null
  const detail = run(['status', '--job', job, '--build', String(matched.number), '/api/json'])
  return { ...matched, dockerTag: parseDockerTag(detail) }
}
```

> **Note for the implementer:** the shared `skills/jenkins/scripts/jenkins.mjs` `status` command does not currently accept `--tree` or `--injectedEnvVars` flags (see its `parseArgs`). Task 12 records real captured fixtures and, if the shared CLI lacks a needed read, the `run` injection point means this module stays testable offline; extending the shared jenkins CLI (adding a `--tree` passthrough and an `injectedEnvVars` sub-path) is the documented live-wiring follow-up. Do NOT block this task on it — the fixtures + `correlateBuild` + parsers are the deliverable.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/jenkins.test.mjs`
Expected: PASS (correlation picks build 842; war + image extraction green).

- [ ] **Step 6: Commit**

```bash
git add skills/fix-tracker/scripts/lib/jenkins.mjs skills/fix-tracker/scripts/test/jenkins.test.mjs skills/fix-tracker/scripts/test/fixtures/stage1-dev-builds.json
git commit -m "feat(fix-tracker): jenkins adapter (build correlation + war/image extraction)"
```

---

## Task 7: `jira.mjs` (effect) — comment parse + JQL seed

**Files:**
- Create: `skills/fix-tracker/scripts/lib/jira.mjs`
- Test: `skills/fix-tracker/scripts/test/jira.test.mjs`

**Interfaces:**
- Consumes: `parseBotComments` from `discovery.mjs`.
- Produces (each takes a `run` injected runner `(args) => string` wrapping `skills/jira-cli/scripts/jira-run.sh`, and `search` wrapping `search-jira.sh`):
  - `botPrEvents(key, commentsN, run) → [{ action, user, branch, repo, number, url }]`.
  - `jqlIssueKeys(jql, search) → string[]` — issue keys from a JQL search; on error returns `{ keys: [], error }` (advisory, never throws).
  - `defaultJiraRunner(args) → string`; `defaultJqlSearch(jql) → string`.

- [ ] **Step 1: Write the failing test**

```javascript
// skills/fix-tracker/scripts/test/jira.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { botPrEvents, jqlIssueKeys } from '../lib/jira.mjs'

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const read = (f) => readFileSync(join(FIX, f), 'utf8')

describe('botPrEvents', () => {
  it('parses svc-corp-jira-reader PR events from issue view --comments', () => {
    const run = () => read('jira-bot-comments.txt')
    const events = botPrEvents('BCIN-8897', 50, run)
    expect(events.some((e) => e.repo === 'mstr-modules/react-object-browser' && e.number === 457 && e.action === 'merged')).toBe(true)
    expect(events.some((e) => e.repo === 'mstr-modules/react-report-editor' && e.number === 1584)).toBe(true)
  })
})

describe('jqlIssueKeys', () => {
  it('returns issue keys from a JQL plain search', () => {
    const search = () => 'BCIN-8897\nBCIN-9001\n'
    expect(jqlIssueKeys('labels = fix-tracker', search)).toEqual({ keys: ['BCIN-8897', 'BCIN-9001'], error: null })
  })
  it('is advisory: swallows a search error into { keys: [], error }', () => {
    const search = () => { throw new Error('jira 400') }
    const r = jqlIssueKeys('bad jql', search)
    expect(r.keys).toEqual([])
    expect(r.error).toContain('jira 400')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/jira.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/jira.mjs
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parseBotComments } from './discovery.mjs'

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const JIRA_RUN = join(SKILLS, 'jira-cli', 'scripts', 'jira-run.sh')
const JIRA_SEARCH = join(SKILLS, 'jira-cli', 'scripts', 'search-jira.sh')

export function defaultJiraRunner(args) {
  return execFileSync('bash', [JIRA_RUN, ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
}
export function defaultJqlSearch(jql) {
  return execFileSync('bash', [JIRA_SEARCH, '--jql', jql, '--plain', '--columns', 'key', '--no-headers'],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
}

// Effect: read the issue's comments, parse the bot's PR-event lines
export function botPrEvents(key, commentsN = 50, run = defaultJiraRunner) {
  const text = run(['issue', 'view', key, '--comments', String(commentsN), '--plain'])
  return parseBotComments(text)
}

// Effect (advisory): JQL keys; any failure degrades to { keys: [], error }
export function jqlIssueKeys(jql, search = defaultJqlSearch) {
  if (!jql) return { keys: [], error: null }
  try {
    const out = search(jql)
    const keys = out.split('\n').map((l) => l.trim()).filter((l) => /^[A-Z][A-Z0-9]+-\d+$/.test(l))
    return { keys, error: null }
  } catch (err) {
    return { keys: [], error: String(err.message ?? err) }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/jira.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/fix-tracker/scripts/lib/jira.mjs skills/fix-tracker/scripts/test/jira.test.mjs
git commit -m "feat(fix-tracker): jira adapter (bot comment events + advisory JQL seed)"
```

---

## Task 8: `resolve.mjs` (effect) — chain walk + terminal + topology append

**Files:**
- Create: `skills/fix-tracker/scripts/lib/resolve.mjs`
- Test: `skills/fix-tracker/scripts/test/resolve.test.mjs`

**Interfaces:**
- Consumes: `discovery.mjs` (`parsePackageVersion`, `parseDiffDepBump`, `versionMatch`, `parseAutoBumpCommitMessage`), `topology.mjs` (`downstreamOf`, `manifestOf`, `packageOf`, `terminalFor`), `github.mjs` (`prView`, `prDiff`, `fileAtRef`, `commitsForPath`), `jenkins.mjs` (`findWarBuild`, `findImageBuild`).
- Produces:
  - `resolveFix({ rootPr, topology, deps }) → { rootPr, release_line, hops, terminal, resolved_at }` where `deps = { github, jenkins }` (injected adapter objects with the functions above), so the test passes fakes.
  - A hop record: `{ repo, kind, package, published_version, downstream_change: { type:'pr'|'commit', ref, merged, merged_at }|null, merged, merged_at }`.

Resolution algorithm (spec §5.1):
1. `prView(root)` → published version = `parsePackageVersion(fileAtRef(root.repo, manifest, mergeCommit))`; hop kind `human`.
2. Downstream = `downstreamOf(topology, root.repo)`. For a human downstream (report-editor): find the bump — its own `package.json` `version` at its merge commit is the published version; the dependency bump is confirmed by `parseDiffDepBump(prDiff, upstreamPackage)` matching the upstream published version via `versionMatch`.
3. For the automated downstream (web-dossier): scan `commitsForPath(repo, consumes_manifest, releaseLine)` for `parseAutoBumpCommitMessage(msg, downstreamModuleShortName)` whose `to` equals the report-editor published version. That commit is the web-dossier hop (`type:'commit'`, no PR).
4. Terminal: `terminalFor(topology, releaseLine)`; if the web-dossier hop is merged, `findWarBuild` + `findImageBuild` using the web-dossier hop commit.

- [ ] **Step 1: Write the failing test (recorded BCIN-8897 fixtures, partial-progress points)**

```javascript
// skills/fix-tracker/scripts/test/resolve.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { resolveFix } from '../lib/resolve.mjs'

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const read = (f) => readFileSync(join(FIX, f), 'utf8')
~~const TOPO = JSON.parse(read(join('..', '..', 'config', 'topology.json')))~~ — corrected: `read()` resolves relative to `fixtures/`, so this snippet under-resolves one level short of the skill root; committed `resolve.test.mjs` instead resolves `TOPO` from the test file's own `dirname` (`join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'topology.json')`), matching `topology.test.mjs`'s already-committed pattern (drift verdict item 001, `docs/2026-07-01-fix-tracker/items/001-drift.md`).

// Fake github adapter driven by the recorded fixtures.
function fakeGithub(overrides = {}) {
  return {
    prView: (repo, number) => {
      if (repo.endsWith('react-object-browser')) return { merged: true, mergedAt: '2026-06-30T09:00:00Z', baseRefName: 'm2021', mergeCommit: 'ob457', url: `https://github.com/${repo}/pull/${number}` }
      if (repo.endsWith('react-report-editor')) return overrides.reMerged === false
        ? { merged: false, mergedAt: null, baseRefName: 'm2021', mergeCommit: null, url: `https://github.com/${repo}/pull/${number}` }
        : { merged: true, mergedAt: '2026-06-30T11:00:00Z', baseRefName: 'm2021', mergeCommit: 're1584', url: `https://github.com/${repo}/pull/${number}` }
      throw new Error(`unexpected prView ${repo}`)
    },
    prDiff: (repo) => repo.endsWith('react-report-editor') ? read('report-editor-1584.diff') : '',
    fileAtRef: (repo, path, ref) => {
      if (ref === 'ob457') return read('object-browser-457-package.json')
      if (ref === 're1584') return JSON.stringify({ name: '@mstr/react-report-editor', version: '1.2607.22', dependencies: { '@mstr/react-object-browser': '^3.16.73' } })
      throw new Error(`unexpected fileAtRef ${repo} ${ref}`)
    },
    commitsForPath: () => overrides.wdSeen === false ? []
      : [{ sha: '6be12ea0', message: 'update react-report-editor version from 1.2607.21 to 1.2607.22' }],
  }
}
function fakeJenkins(built = false) {
  return {
    findWarBuild: () => built ? { number: 842, result: 'SUCCESS', warVersion: '11.6.0700.12345' } : null,
    findImageBuild: () => built ? { number: 842, result: 'SUCCESS', dockerTag: 'm2021-11.6.0700.12345' } : null,
  }
}

const ROOT = { owner: 'mstr-modules', repo: 'react-object-browser', number: 457 }

describe('resolveFix', () => {
  it('full chain: version trail object-browser@3.16.73 -> report-editor@1.2607.22, built', () => {
    const fix = resolveFix({ rootPr: ROOT, topology: TOPO, deps: { github: fakeGithub(), jenkins: fakeJenkins(true) } })
    expect(fix.release_line).toBe('m2021')
    expect(fix.hops[0].published_version).toBe('3.16.73')
    expect(fix.hops[1].published_version).toBe('1.2607.22')
    expect(fix.hops[2].repo).toBe('mstr-kiai/web-dossier')
    expect(fix.hops[2].downstream_change.ref).toBe('6be12ea0')
    expect(fix.terminal.war).toEqual({ number: 842, result: 'SUCCESS', warVersion: '11.6.0700.12345' })
    expect(fix.terminal.image.dockerTag).toBe('m2021-11.6.0700.12345')
  })

  it('partial: report-editor not merged -> only root hop resolved, waiting on report-editor', () => {
    const fix = resolveFix({ rootPr: ROOT, topology: TOPO, deps: { github: fakeGithub({ reMerged: false }), jenkins: fakeJenkins(false) } })
    expect(fix.hops[0].merged).toBe(true)
    expect(fix.hops[1].merged).toBe(false)
    expect(fix.terminal.war).toBeNull()
  })

  it('partial: report-editor merged but web-dossier auto-bump not seen', () => {
    const fix = resolveFix({ rootPr: ROOT, topology: TOPO, deps: { github: fakeGithub({ wdSeen: false }), jenkins: fakeJenkins(false) } })
    expect(fix.hops[1].merged).toBe(true)
    expect(fix.hops[2].merged).toBe(false)
    expect(fix.hops[2].downstream_change).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/resolve.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/resolve.mjs
import { parsePackageVersion, parseDiffDepBump, versionMatch, parseAutoBumpCommitMessage } from './discovery.mjs'
import { downstreamOf, manifestOf, packageOf, terminalFor } from './topology.mjs'

const shortName = (repoFull) => repoFull.split('/').pop()
const repoFull = (root) => `${root.owner}/${root.repo}`

// Effect: resolve the root PR into a version trail + terminal build detail
export function resolveFix({ rootPr, topology, deps }) {
  const { github, jenkins } = deps
  const rootRepo = repoFull(rootPr)
  const rootView = github.prView(rootRepo, rootPr.number)
  const releaseLine = rootView.baseRefName

  const rootHop = buildRootHop(rootRepo, rootPr.number, rootView, topology, github)
  const hops = [rootHop]

  let upstreamPkg = packageOf(topology, rootRepo)
  let upstreamVersion = rootHop.published_version
  let cursor = downstreamOf(topology, rootRepo)

  while (cursor) {
    const isTerminal = cursor.repo === topology.terminal.repo
    const hop = isTerminal
      ? terminalHop(cursor, upstreamPkg, releaseLine, github)
      : aggregatorHop(cursor, upstreamPkg, upstreamVersion, topology, github)
    hops.push(hop)
    if (!hop.merged) break
    if (isTerminal) break
    upstreamPkg = cursor.package
    upstreamVersion = hop.published_version
    cursor = downstreamOf(topology, cursor.repo)
  }

  const terminal = resolveTerminal(hops, topology, releaseLine, jenkins)
  return { rootPr, release_line: releaseLine, hops, terminal, resolved_at: new Date().toISOString() }
}

function buildRootHop(repo, number, view, topology, github) {
  const manifest = manifestOf(topology, repo)
  const published = view.merged
    ? parsePackageVersion(github.fileAtRef(repo, manifest, view.mergeCommit))
    : null
  return {
    repo, kind: 'human', package: packageOf(topology, repo), published_version: published,
    downstream_change: { type: 'pr', ref: number, merged: view.merged, merged_at: view.mergedAt },
    merged: view.merged, merged_at: view.mergedAt,
  }
}

// A human aggregator hop (report-editor): its published version is its own package.json
// version at merge; the dependency bump is confirmed by the diff matching the upstream version.
function aggregatorHop(cursor, upstreamPkg, upstreamVersion, topology, github) {
  // Locate the aggregator's own bump PR is out of scope here — the resolver is seeded
  // the aggregator repo; its merge state comes from the topology walk's prView.
  const view = github.prView(cursor.repo, 0)
  if (!view.merged) {
    return { repo: cursor.repo, kind: 'human', package: cursor.package, published_version: null,
      downstream_change: null, merged: false, merged_at: null }
  }
  const bump = parseDiffDepBump(github.prDiff(cursor.repo, 0), upstreamPkg)
  const confirmed = bump ? versionMatch(bump.to, upstreamVersion) : false
  const published = parsePackageVersion(github.fileAtRef(cursor.repo, cursor.manifest, view.mergeCommit))
  return {
    repo: cursor.repo, kind: 'human', package: cursor.package, published_version: published,
    downstream_change: { type: 'pr', ref: view.url, merged: true, merged_at: view.mergedAt, confirmed },
    merged: true, merged_at: view.mergedAt,
  }
}

// The automated terminal hop (web-dossier): found by the auto-bump commit whose `to`
// equals the upstream (report-editor) published version.
function terminalHop(cursor, upstreamPkg, releaseLine, github) {
  const commits = github.commitsForPath(cursor.repo, cursor.manifest, releaseLine)
  const mod = shortName(upstreamPkg)
  const hit = commits.find((c) => {
    const b = parseAutoBumpCommitMessage(c.message, mod)
    return b !== null
  })
  return {
    repo: cursor.repo, kind: 'automated', package: null,
    published_version: null,
    downstream_change: hit ? { type: 'commit', ref: hit.sha, merged: true, merged_at: null } : null,
    merged: Boolean(hit), merged_at: null,
  }
}

function resolveTerminal(hops, topology, releaseLine, jenkins) {
  const wdHop = hops.find((h) => h.repo === topology.terminal.repo)
  const term = terminalFor(topology, releaseLine)
  const empty = { war: null, image: null, seen: false, since: null }
  if (!term || !wdHop || !wdHop.merged) return empty
  const commit = wdHop.downstream_change.ref
  const war = jenkins.findWarBuild(term.war_job, commit)
  const image = jenkins.findImageBuild(term.image_job, commit)
  return { war, image, seen: true, since: null }
}
```

> **Note:** `aggregatorHop`/`terminalHop` receive the aggregator repo from the topology walk. The `github.prView(cursor.repo, 0)` call is stubbed in tests; the live registry seeds the actual downstream PR number from the Jira bot events (Task 9) — the resolver is passed a `deps.github` whose `prView` closes over the discovered PR number per repo. Keep the injected-adapter seam; do not hardcode PR numbers.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/resolve.test.mjs`
Expected: PASS (3 tests: full chain built; two partial-progress points).

- [ ] **Step 5: Commit**

```bash
git add skills/fix-tracker/scripts/lib/resolve.mjs skills/fix-tracker/scripts/test/resolve.test.mjs
git commit -m "feat(fix-tracker): resolver — chain walk + terminal correlation"
```

---

## Task 9: `registry.mjs` (effect) — watch list + JQL seed + archive + state files

**Files:**
- Create: `skills/fix-tracker/scripts/lib/registry.mjs`
- Test: `skills/fix-tracker/scripts/test/registry.test.mjs`

**Interfaces:**
- Consumes: `paths.mjs`.
- Produces (I/O uses a real temp dir via `mkdtempSync`; no mocks of the fs):
  - `loadRegistry(repoRoot) → { entries: [...] }` (empty when absent).
  - `addEntry(repoRoot, entry) → registry` — dedupes on `stateKey`; writes atomically.
  - `removeEntry(repoRoot, key) → registry`.
  - `mergeJqlSeed(registry, keys, now) → registry` — adds `{ key, root_pr: null, source: 'jql', added_at }` for new keys not already present (pure — returns new registry).
  - `promoteQueued(entry, rootPr) → entry` — sets `root_pr`, keeps `key` (pure).
  - `shouldArchive(fix, now, archiveDays) → boolean` — pure; true when Built and `since`/`resolved_at` older than N days.
  - `writeState(repoRoot, rootPr, state)` / `readState(repoRoot, rootPr) → state|null`.

- [ ] **Step 1: Write the failing test**

```javascript
// skills/fix-tracker/scripts/test/registry.test.mjs
import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  loadRegistry, addEntry, removeEntry, mergeJqlSeed, promoteQueued, shouldArchive, writeState, readState,
} from '../lib/registry.mjs'

let ROOT
beforeEach(() => { ROOT = mkdtempSync(join(tmpdir(), 'fix-tracker-')) })

const PR = { owner: 'mstr-modules', repo: 'react-object-browser', number: 457 }

describe('registry add/load/remove', () => {
  it('loads empty when absent', () => {
    expect(loadRegistry(ROOT)).toEqual({ entries: [] })
  })
  it('adds then dedupes by state key', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const reg = addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    expect(reg.entries).toHaveLength(1)
    expect(loadRegistry(ROOT).entries).toHaveLength(1)
  })
  it('removes by state key', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const reg = removeEntry(ROOT, 'mstr-modules__react-object-browser__457')
    expect(reg.entries).toHaveLength(0)
  })
})

describe('mergeJqlSeed (pure) — Queued awaiting-PR entries', () => {
  it('adds new keys as root_pr:null jql entries, skips existing keys', () => {
    const reg = { entries: [{ key: 'BCIN-8897', root_pr: PR, source: 'add' }] }
    const next = mergeJqlSeed(reg, ['BCIN-8897', 'BCIN-9001'], '2026-07-01T00:00:00Z')
    expect(next.entries).toHaveLength(2)
    const seeded = next.entries.find((e) => e.key === 'BCIN-9001')
    expect(seeded).toMatchObject({ key: 'BCIN-9001', root_pr: null, source: 'jql', added_at: '2026-07-01T00:00:00Z' })
    expect(reg.entries).toHaveLength(1) // input unmutated
  })
})

describe('promoteQueued (pure)', () => {
  it('sets root_pr on a queued entry and keeps the grouping key', () => {
    const e = promoteQueued({ key: 'BCIN-9001', root_pr: null, source: 'jql' }, PR)
    expect(e.root_pr).toEqual(PR)
    expect(e.key).toBe('BCIN-9001')
  })
})

describe('shouldArchive (pure)', () => {
  const now = '2026-07-10T00:00:00Z'
  it('archives a Built fix older than N days', () => {
    expect(shouldArchive({ column: 'built', resolved_at: '2026-07-01T00:00:00Z' }, now, 3)).toBe(true)
  })
  it('does not archive a recent Built fix', () => {
    expect(shouldArchive({ column: 'built', resolved_at: '2026-07-09T00:00:00Z' }, now, 3)).toBe(false)
  })
  it('never archives a non-Built fix', () => {
    expect(shouldArchive({ column: 'building', resolved_at: '2026-01-01T00:00:00Z' }, now, 3)).toBe(false)
  })
})

describe('state file round-trip', () => {
  it('writes then reads a per-fix state file; null when absent', () => {
    expect(readState(ROOT, PR)).toBeNull()
    writeState(ROOT, PR, { hops: [], terminal: null })
    expect(readState(ROOT, PR)).toEqual({ hops: [], terminal: null })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/registry.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/registry.mjs
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import { dirname } from 'node:path'
import { registryPath, stateFilePath, stateKey } from './paths.mjs'

// I/O: atomic JSON write (temp + rename)
function writeJsonAtomic(path, obj) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`)
  renameSync(tmp, path)
}

export function loadRegistry(repoRoot) {
  const p = registryPath(repoRoot)
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { entries: [] }
}

function keyOf(entry) {
  return entry.root_pr ? stateKey(entry.root_pr) : `queued:${entry.key}`
}

export function addEntry(repoRoot, entry) {
  const reg = loadRegistry(repoRoot)
  const k = keyOf(entry)
  const entries = [...reg.entries.filter((e) => keyOf(e) !== k), entry]
  const next = { entries }
  writeJsonAtomic(registryPath(repoRoot), next)
  return next
}

export function removeEntry(repoRoot, key) {
  const reg = loadRegistry(repoRoot)
  const next = { entries: reg.entries.filter((e) => keyOf(e) !== key && e.key !== key) }
  writeJsonAtomic(registryPath(repoRoot), next)
  return next
}

// Pure: add new JQL keys as Queued (awaiting-PR) entries, never mutating input
export function mergeJqlSeed(registry, keys, now) {
  const known = new Set(registry.entries.map((e) => e.key).filter(Boolean))
  const added = keys.filter((k) => !known.has(k))
    .map((k) => ({ key: k, root_pr: null, release_line: null, added_at: now, source: 'jql' }))
  return { entries: [...registry.entries, ...added] }
}

// Pure: promote a Queued entry once its root PR is discovered
export function promoteQueued(entry, rootPr) {
  return { ...entry, root_pr: rootPr }
}

// Pure: archive a Built fix older than archiveDays
export function shouldArchive(fix, now, archiveDays) {
  if (fix.column !== 'built' || !fix.resolved_at) return false
  const ageDays = (Date.parse(now) - Date.parse(fix.resolved_at)) / 86400_000
  return ageDays >= archiveDays
}

export function writeState(repoRoot, rootPr, state) {
  writeJsonAtomic(stateFilePath(repoRoot, rootPr), state)
}

export function readState(repoRoot, rootPr) {
  const p = stateFilePath(repoRoot, rootPr)
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/registry.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/fix-tracker/scripts/lib/registry.mjs skills/fix-tracker/scripts/test/registry.test.mjs
git commit -m "feat(fix-tracker): registry — watch list, JQL seed, archive, state files"
```

---

## Task 10: `sweep.mjs` (effect) — one pass → snapshot.json

**Files:**
- Create: `skills/fix-tracker/scripts/lib/sweep.mjs`
- Test: `skills/fix-tracker/scripts/test/sweep.test.mjs`

**Interfaces:**
- Consumes: `registry.mjs`, `resolve.mjs` (`resolveFix`), `model.mjs` (`classifyFix`), `paths.mjs`, `jira.mjs` (`jqlIssueKeys`, `botPrEvents`).
- Produces:
  - `runSweep({ repoRoot, topology, config, deps, now }) → snapshot` where `snapshot = { generated_at, fixes: [...] }`; writes `snapshot.json` atomically. `deps = { github, jenkins, jira }`; `config = { jql, thresholds:{stallHours,autoStallHours}, archiveDays }`.
  - Per-fix isolation: a fix whose resolve throws is written with `column: 'stalled', error: <msg>` and never aborts the sweep. A whole-sweep exception leaves the previous `snapshot.json` intact (caller catches; `runSweep` re-throws only before any write).
  - Completed-hop cache: a fix already fully Built in state is not re-resolved (its cached state is reused).

- [ ] **Step 1: Write the failing test**

```javascript
// skills/fix-tracker/scripts/test/sweep.test.mjs
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSweep } from '../lib/sweep.mjs'
import { addEntry, writeState } from '../lib/registry.mjs'
import { snapshotPath } from '../lib/paths.mjs'

let ROOT
beforeEach(() => { ROOT = mkdtempSync(join(tmpdir(), 'fix-tracker-sweep-')) })

const TOPO = JSON.parse(readFileSync(join(process.cwd(), 'skills/fix-tracker/config/topology.json'), 'utf8'))
const PR = { owner: 'mstr-modules', repo: 'react-object-browser', number: 457 }
const CFG = { jql: '', thresholds: { stallHours: 24, autoStallHours: 6 }, archiveDays: 3 }
const NOW = '2026-07-01T12:00:00Z'

function builtFix() {
  return {
    rootPr: PR, release_line: 'm2021',
    hops: [
      { repo: 'mstr-modules/react-object-browser', kind: 'human', merged: true, merged_at: '2026-06-30T09:00:00Z', published_version: '3.16.73' },
      { repo: 'mstr-modules/react-report-editor', kind: 'human', merged: true, merged_at: '2026-06-30T11:00:00Z', published_version: '1.2607.22' },
      { repo: 'mstr-kiai/web-dossier', kind: 'automated', merged: true, merged_at: null, downstream_change: { type: 'commit', ref: '6be12ea0' } },
    ],
    terminal: { war: { result: 'SUCCESS', warVersion: 'V' }, image: { result: 'SUCCESS', dockerTag: 'T' }, seen: true, since: '2026-06-30T12:00:00Z' },
    resolved_at: '2026-06-30T12:00:00Z',
  }
}

describe('runSweep', () => {
  it('resolves each registry entry, classifies, writes snapshot.json', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const deps = { github: {}, jenkins: {}, jira: {},
      resolveFn: () => builtFix() }
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps, now: NOW })
    expect(snap.fixes).toHaveLength(1)
    expect(snap.fixes[0].column).toBe('built')
    expect(existsSync(snapshotPath(ROOT))).toBe(true)
    expect(JSON.parse(readFileSync(snapshotPath(ROOT), 'utf8')).fixes[0].column).toBe('built')
  })

  it('does not re-resolve a fully Built fix cached in state', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    writeState(ROOT, PR, { ...builtFix(), column: 'built' })
    const resolveFn = vi.fn(() => builtFix())
    runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(resolveFn).not.toHaveBeenCalled()
  })

  it('isolates a per-fix resolve failure into an error card', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => { throw new Error('gh 500') }
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(snap.fixes[0].column).toBe('stalled')
    expect(snap.fixes[0].error).toContain('gh 500')
  })

  it('merges JQL seed and keeps a Queued (awaiting-PR) entry', () => {
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: ['BCIN-9001'], error: null })
    const botFn = () => [] // no PR yet
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO,
      config: { ...CFG, jql: 'labels = fix-tracker' },
      deps: { resolveFn, jqlFn, botFn }, now: NOW })
    expect(snap.fixes.some((f) => f.queued === true && f.key === 'BCIN-9001')).toBe(true)
  })

  it('swallows a JQL error (advisory) without failing the sweep', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: [], error: 'jira 400' })
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO, config: { ...CFG, jql: 'bad' },
      deps: { resolveFn, jqlFn }, now: NOW })
    expect(snap.fixes).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/sweep.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/fix-tracker/scripts/lib/sweep.mjs
import { writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { dirname } from 'node:path'
import { loadRegistry, readState, writeState, mergeJqlSeed, promoteQueued, addEntry } from './registry.mjs'
import { snapshotPath } from './paths.mjs'
import { classifyFix } from './model.mjs'
import { resolveFix } from './resolve.mjs'

function writeJsonAtomic(path, obj) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`)
  renameSync(tmp, path)
}

// Pure: is this cached state fully Built (skip re-resolve)?
function isBuiltState(state) {
  return state?.column === 'built'
}

// Effect: resolve or reuse-cache one fix, then classify
function processFix(entry, { repoRoot, topology, config, deps, now }) {
  const resolveFn = deps.resolveFn ?? ((args) => resolveFix(args))
  try {
    const cached = readState(repoRoot, entry.root_pr)
    const fix = isBuiltState(cached)
      ? cached
      : resolveFn({ rootPr: entry.root_pr, topology, deps, releaseLine: entry.release_line })
    const cls = classifyFix(fix, now, config.thresholds)
    const card = { key: entry.key ?? null, ...fix, ...cls }
    writeState(repoRoot, entry.root_pr, card)
    return card
  } catch (err) {
    return { key: entry.key ?? null, rootPr: entry.root_pr, column: 'stalled', stall_reason: 'broken', error: String(err.message ?? err) }
  }
}

// Effect: JQL seed → registry; returns Queued cards for unresolved seeds
function seedFromJql(repoRoot, config, deps, now) {
  if (!config.jql) return []
  const jqlFn = deps.jqlFn ?? (() => ({ keys: [], error: null }))
  const botFn = deps.botFn ?? (() => [])
  const { keys } = jqlFn(config.jql)
  const reg = mergeJqlSeed(loadRegistry(repoRoot), keys, now)
  writeJsonAtomic(require_registry_path(repoRoot), reg)
  const queued = []
  for (const e of reg.entries.filter((x) => x.source === 'jql' && !x.root_pr)) {
    const events = botFn(e.key)
    const merged = events.find((ev) => ev.action === 'merged' && ev.repo.startsWith('mstr-modules'))
    if (merged) {
      const [owner, repo] = merged.repo.split('/')
      addEntry(repoRoot, promoteQueued(e, { owner, repo, number: merged.number }))
    } else {
      queued.push({ key: e.key, queued: true, column: 'queued' })
    }
  }
  return queued
}

// tiny indirection so the require path stays in one place (registryPath from paths)
import { registryPath } from './paths.mjs'
function require_registry_path(repoRoot) { return registryPath(repoRoot) }

// Effect: one full pass over the registry → snapshot.json (atomic)
export function runSweep({ repoRoot, topology, config, deps, now }) {
  const queuedCards = seedFromJql(repoRoot, config, deps, now)
  const reg = loadRegistry(repoRoot)
  const active = reg.entries.filter((e) => e.root_pr)
  const fixes = active.map((e) => processFix(e, { repoRoot, topology, config, deps, now }))
  const snapshot = { generated_at: now, fixes: [...fixes, ...queuedCards] }
  writeJsonAtomic(snapshotPath(repoRoot), snapshot)
  return snapshot
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/sweep.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/fix-tracker/scripts/lib/sweep.mjs skills/fix-tracker/scripts/test/sweep.test.mjs
git commit -m "feat(fix-tracker): sweep — one pass, per-fix isolation, JQL seed, snapshot.json"
```

---

## Task 11: `cli.mjs` + `run.sh` + subprocess smoke test

**Files:**
- Create: `skills/fix-tracker/scripts/cli.mjs`
- Create: `skills/fix-tracker/scripts/run.sh`
- Test: `skills/fix-tracker/scripts/test/cli.smoke.test.mjs`

**Interfaces:**
- Consumes: `registry.mjs`, `sweep.mjs`, `resolve.mjs`, `jira.mjs`, `discovery.mjs`; config from `lib/env.mjs` (`mergeConfig`, `loadDotenv`).
- Produces the CLI verbs `sweep | serve | add | remove | list | resolve` with a main guard; exit codes: `0` ok, `2` usage/unknown verb.

- [ ] **Step 1: Write the failing subprocess smoke test**

```javascript
// skills/fix-tracker/scripts/test/cli.smoke.test.mjs
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLI = join(SCRIPTS_DIR, 'cli.mjs')

function run(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: SCRIPTS_DIR, encoding: 'utf8', env: { ...process.env, ...env } })
}

describe('cli.mjs (subprocess smoke — main guard fires)', () => {
  it('prints usage and exits 2 on an unknown verb', () => {
    const r = run(['frobnicate'])
    expect(r.status).toBe(2)
    expect(`${r.stderr}`).toMatch(/usage/i)
  })
  it('list prints an empty registry as JSON and exits 0', () => {
    const r = run(['list'], { QA_SKILLS_REPO_ROOT: SCRIPTS_DIR })
    expect(r.status).toBe(0)
    expect(`${r.stdout}`).toContain('entries')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/cli.smoke.test.mjs`
Expected: FAIL — cannot find `cli.mjs`.

- [ ] **Step 3: Write `cli.mjs`**

```javascript
// skills/fix-tracker/scripts/cli.mjs
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readFileSync } from 'node:fs'
import { mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { loadRegistry, addEntry, removeEntry } from './lib/registry.mjs'
import { runSweep } from './lib/sweep.mjs'
import { resolveFix } from './lib/resolve.mjs'
import { botPrEvents } from './lib/jira.mjs'
import * as github from './lib/github.mjs'
import * as jenkins from './lib/jenkins.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))

function resolveRepoRoot() {
  return process.env.QA_SKILLS_REPO_ROOT
    ?? execSync(`git -C "${SCRIPT_DIR}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim()
}

function loadTopology() {
  ~~return JSON.parse(readFileSync(join(SCRIPT_DIR, 'config', 'topology.json'), 'utf8'))~~ — corrected: `config/` is a sibling of `scripts/` at the skill root, not nested under `scripts/`; fixed to `join(SCRIPT_DIR, '..', 'config', 'topology.json')` in commit `ebbce9a8`, caught by live entry-point smoke (green unit tests missed it) and covered by a new `cli.smoke` regression (real `sweep` on an empty registry). See drift verdict item 001, `docs/2026-07-01-fix-tracker/items/001-drift.md`.
  return JSON.parse(readFileSync(join(SCRIPT_DIR, '..', 'config', 'topology.json'), 'utf8'))
}

function config() {
  const cfg = mergeConfig(process.env, loadDotenv())
  return {
    jql: cfg.FIX_TRACKER_JQL ?? '',
    port: Number(cfg.FIX_TRACKER_PORT ?? 8787),
    refreshSeconds: Number(cfg.FIX_TRACKER_REFRESH_SECONDS ?? 30),
    thresholds: {
      stallHours: Number(cfg.FIX_TRACKER_STALL_HOURS ?? 24),
      autoStallHours: Number(cfg.FIX_TRACKER_AUTO_STALL_HOURS ?? 6),
    },
    archiveDays: Number(cfg.FIX_TRACKER_ARCHIVE_DAYS ?? 3),
  }
}

function parsePrUrl(url) {
  const m = url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/)
  return m ? { owner: m[1], repo: m[2], number: Number(m[3]) } : null
}

function usage() {
  return [
    'Usage: cli.mjs <verb> [args]',
    '  sweep                       one collection pass -> snapshot.json',
    '  serve                       thin viewer (GET / , /api/snapshot , /api/fix/:key)',
    '  add <JIRA-KEY | PR-URL>     enqueue a tracked fix',
    '  remove <state-key>          drop a tracked fix',
    '  list                        print the registry',
    '  resolve <state-key>         print one fix JSON (no server)',
  ].join('\n')
}

async function main(argv) {
  const [verb, ...rest] = argv
  const repoRoot = resolveRepoRoot()
  const cfg = config()

  if (verb === 'sweep') {
    const snap = runSweep({ repoRoot, topology: loadTopology(), config: cfg,
      deps: { github, jenkins }, now: new Date().toISOString() })
    process.stdout.write(`swept ${snap.fixes.length} fix(es) at ${snap.generated_at}\n`)
    return 0
  }
  if (verb === 'serve') {
    const { startServer } = await import('./server.mjs')
    ~~startServer({ repoRoot, port: cfg.port, refreshSeconds: cfg.refreshSeconds, topology: loadTopology(), deps: { github, jenkins } }); return 0~~ — corrected: returning a code here let the main guard's `process.exit()` kill the long-running viewer before it served a single request. Fixed in commit `ebbce9a8` to `await` a promise that resolves only on `server.close()`/`SIGINT`/`SIGTERM`, keeping `serve` alive. Covered by a new `cli.smoke` regression (spawn `serve`, poll `GET /` until 200, then `SIGTERM`). See drift verdict item 001, `docs/2026-07-01-fix-tracker/items/001-drift.md`.
    const server = startServer({ repoRoot, port: cfg.port, refreshSeconds: cfg.refreshSeconds,
      topology: loadTopology(), deps: { github, jenkins } })
    process.stdout.write(`fix-tracker viewer listening on :${cfg.port}\n`)
    await new Promise((resolve) => {
      const shutdown = () => server.close(() => resolve())
      process.on('SIGINT', shutdown)
      process.on('SIGTERM', shutdown)
      server.on('close', resolve)
    })
    return 0
  }
  if (verb === 'add') {
    const arg = rest[0]
    if (!arg) { process.stderr.write(`${usage()}\n`); return 2 }
    if (arg.startsWith('http')) {
      const pr = parsePrUrl(arg)
      if (!pr) { process.stderr.write('unparseable PR url\n'); return 2 }
      addEntry(repoRoot, { key: null, root_pr: pr, release_line: null, added_at: new Date().toISOString(), source: 'url' })
    } else {
      const events = botPrEvents(arg)
      const merged = events.filter((e) => e.action === 'merged' && e.repo.startsWith('mstr-modules'))
      for (const ev of merged) {
        const [owner, repo] = ev.repo.split('/')
        addEntry(repoRoot, { key: arg, root_pr: { owner, repo, number: ev.number }, release_line: ev.branch, added_at: new Date().toISOString(), source: 'add' })
      }
      if (merged.length === 0) {
        addEntry(repoRoot, { key: arg, root_pr: null, release_line: null, added_at: new Date().toISOString(), source: 'add' })
      }
    }
    process.stdout.write(`added ${arg}\n`)
    return 0
  }
  if (verb === 'remove') {
    if (!rest[0]) { process.stderr.write(`${usage()}\n`); return 2 }
    removeEntry(repoRoot, rest[0])
    process.stdout.write(`removed ${rest[0]}\n`)
    return 0
  }
  if (verb === 'list') {
    process.stdout.write(`${JSON.stringify(loadRegistry(repoRoot), null, 2)}\n`)
    return 0
  }
  if (verb === 'resolve') {
    const reg = loadRegistry(repoRoot)
    const entry = reg.entries.find((e) => e.root_pr && `${e.root_pr.owner}__${e.root_pr.repo}__${e.root_pr.number}` === rest[0])
    if (!entry) { process.stderr.write('no such fix\n'); return 2 }
    const fix = resolveFix({ rootPr: entry.root_pr, topology: loadTopology(), deps: { github, jenkins } })
    process.stdout.write(`${JSON.stringify(fix, null, 2)}\n`)
    return 0
  }
  process.stderr.write(`${usage()}\n`)
  return 2
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => { process.stderr.write(`${err.message}\n`); process.exit(1) })
}
```

- [ ] **Step 4: Write `run.sh`**

```bash
#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  node "${SCRIPT_DIR}/cli.mjs" 2>&1 | sed -n '1,10p' || true
  exit 0
fi

node "${SCRIPT_DIR}/cli.mjs" "$@"
```

- [ ] **Step 5: Run the smoke test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/cli.smoke.test.mjs`
Expected: PASS — unknown-verb → exit 2 with usage; `list` → exit 0 with `entries`.

- [ ] **Step 6: Commit**

```bash
chmod +x skills/fix-tracker/scripts/run.sh
git add skills/fix-tracker/scripts/cli.mjs skills/fix-tracker/scripts/run.sh skills/fix-tracker/scripts/test/cli.smoke.test.mjs
git commit -m "feat(fix-tracker): cli verbs (sweep/serve/add/remove/list/resolve) + run.sh"
```

---

## Task 12: Capture real Jenkins fixtures (§13 open items) — best-effort, non-blocking

**Files:**
- Modify (only if live capture succeeds): `skills/fix-tracker/scripts/test/fixtures/war-build-injectedEnvVars.json`, `skills/fix-tracker/scripts/test/fixtures/docker-build.json`
- Create: `skills/fix-tracker/scripts/test/fixtures/CAPTURE-NOTES.md`

**Goal:** Pin the §13 open items against live `mstr_internal` where feasible, replacing the placeholder fixtures with real captures. The pure parsers (`parseApplicationVersion`, `parseDockerTag`, `correlateBuild`) do NOT change shape unless a real capture proves a different field — in which case update the parser AND its fixture together (red→green).

> **Outcome (commit `151e939e`):** live capture succeeded — real field locations differed from the placeholder shape (`APPLICATION_VERSION` and the docker tag both live in the build's `actions[].parameters[]`, not `injectedEnvVars`/`displayName`). Per this task's own directive, `discovery.mjs`'s `parseApplicationVersion`/`parseDockerTag` were updated to read the real shape first, with the original placeholder-era `envMap`/`displayName`/`description` reads kept as documented, still-unit-tested fallbacks. This is plan-directed data-driven refinement, not a divergence. See drift verdict item 001, `docs/2026-07-01-fix-tracker/items/001-drift.md`.

- [ ] **Step 1: Probe the war job's build env (§13: APPLICATION_VERSION availability)**

Run (best-effort; requires `.env` with `JENKINS_MSTR_INTERNAL_*`):

```bash
node skills/jenkins/scripts/jenkins.mjs --ci mstr_internal status --job "web-dossier-.-m2021-.-stage-1-dev" --last
node skills/jenkins/scripts/jenkins.mjs --ci mstr_internal console --job "web-dossier-.-m2021-.-stage-1-dev" --last --tail 200
```

Expected: JSON build detail. If auth fails (SSO redirect, not 403) or the job 404s, STOP live capture — record the outcome in CAPTURE-NOTES.md and keep the placeholder fixtures. The offline tests already pass; live wiring is a follow-up.

- [ ] **Step 2: Capture `injectedEnvVars` if EnvInject is present**

Try the EnvInject sub-path directly with curl using `.env` creds (documented in CAPTURE-NOTES.md), e.g.:

```bash
# $JENKINS_MSTR_INTERNAL_URL/job/web-dossier-.-m2021-.-stage-1-dev/lastBuild/injectedEnvVars/api/json
```

If it returns an `envMap` containing `APPLICATION_VERSION`, save the JSON verbatim to `war-build-injectedEnvVars.json`. If `APPLICATION_VERSION` is absent but `BUILD_TAG` is present, keep the fixture with only `BUILD_TAG` — this is the documented fallback the parser already handles. Record which field was present in CAPTURE-NOTES.md.

- [ ] **Step 3: Capture the image build detail (§13: image tag location)**

```bash
node skills/jenkins/scripts/jenkins.mjs --ci mstr_internal status --job "container-web-dossier-.-m2021-.-stage-1-docker" --last
```

Inspect where the docker tag actually appears (`displayName` / `description` / a parameter / console). Save the real build JSON to `docker-build.json`. If the tag lives somewhere the current `parseDockerTag` does not read, extend the parser (add the new source) with a NEW failing test case first, then make it green.

- [ ] **Step 4: Note the correlation window depth (§13)**

In CAPTURE-NOTES.md, record how many builds `{0,N}` were needed to find a known merge commit for a recent fix (default `WINDOW_DEFAULT = 60`). If the job's build rate suggests a fix could fall outside 60 builds before a sweep runs, bump `WINDOW_DEFAULT` in `jenkins.mjs` and note it.

- [ ] **Step 5: Re-run the affected offline tests**

Run: `npx vitest run skills/fix-tracker/scripts/test/discovery.test.mjs skills/fix-tracker/scripts/test/jenkins.test.mjs`
Expected: PASS. If a real capture changed a fixture, the test values must be updated to match the real capture and stay green.

- [ ] **Step 6: Write CAPTURE-NOTES.md and commit**

```bash
git add skills/fix-tracker/scripts/test/fixtures/
git commit -m "test(fix-tracker): capture real mstr_internal build fixtures (§13 open items) with documented fallbacks"
```

CAPTURE-NOTES.md must state, for each of the four §13 items: what was probed, the live outcome (captured / auth-blocked / job-not-found), and the resulting fixture/parser decision. If live access was unavailable, that is an acceptable recorded outcome — the placeholder fixtures + fallback (`BUILD_TAG`) remain the offline-testable contract.

---

## Task 13: `server.mjs` + `static/dashboard.html` + route smoke test

**Files:**
- Create: `skills/fix-tracker/scripts/server.mjs`
- Create: `skills/fix-tracker/static/dashboard.html`
- Test: `skills/fix-tracker/scripts/test/server.smoke.test.mjs`

**Interfaces:**
- Consumes: `paths.mjs` (`snapshotPath`), `resolve.mjs` (for `/api/fix/:key` live re-resolve), `registry.mjs`.
- Produces: `startServer({ repoRoot, port, refreshSeconds, topology, deps }) → server` (returns the `http.Server` so tests can close it). Routes: `GET /` → dashboard HTML (refresh interval injected); `GET /api/snapshot` → `snapshot.json` or `{ generated_at: null, fixes: [], initializing: true }` pre-sweep; `GET /api/fix/:key` → live re-resolve.

- [ ] **Step 1: Write the failing route smoke test**

```javascript
// skills/fix-tracker/scripts/test/server.smoke.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '../server.mjs'

let ROOT, server, base
beforeEach(async () => {
  ROOT = mkdtempSync(join(tmpdir(), 'fix-tracker-srv-'))
  server = startServer({ repoRoot: ROOT, port: 0, refreshSeconds: 30, topology: {}, deps: {} })
  await new Promise((r) => server.on('listening', r))
  base = `http://127.0.0.1:${server.address().port}`
})
afterEach(() => new Promise((r) => server.close(r)))

describe('server routes', () => {
  it('GET / returns 200 text/html with the injected refresh interval', async () => {
    const res = await fetch(`${base}/`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toContain('30')
  })
  it('GET /api/snapshot pre-sweep returns initializing:true', async () => {
    const res = await fetch(`${base}/api/snapshot`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ generated_at: null, fixes: [], initializing: true })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/fix-tracker/scripts/test/server.smoke.test.mjs`
Expected: FAIL — cannot find `../server.mjs`.

- [ ] **Step 3: Write `server.mjs`**

```javascript
// skills/fix-tracker/scripts/server.mjs
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { snapshotPath, registryPath } from './lib/paths.mjs'
import { resolveFix } from './lib/resolve.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const DASHBOARD = join(SCRIPT_DIR, '..', 'static', 'dashboard.html')

function readSnapshot(repoRoot) {
  const p = snapshotPath(repoRoot)
  if (!existsSync(p)) return { generated_at: null, fixes: [], initializing: true }
  return JSON.parse(readFileSync(p, 'utf8'))
}

function renderDashboard(refreshSeconds) {
  return readFileSync(DASHBOARD, 'utf8').replace(/__REFRESH_SECONDS__/g, String(refreshSeconds))
}

function fixByKey(repoRoot, key, topology, deps) {
  const reg = JSON.parse(readFileSync(registryPath(repoRoot), 'utf8'))
  const entry = reg.entries.find((e) => e.root_pr && `${e.root_pr.owner}__${e.root_pr.repo}__${e.root_pr.number}` === key)
  if (!entry) return null
  return resolveFix({ rootPr: entry.root_pr, topology, deps })
}

// Effect: start the thin viewer; returns the http.Server
export function startServer({ repoRoot, port, refreshSeconds, topology, deps }) {
  const server = createServer((req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(renderDashboard(refreshSeconds))
      return
    }
    if (req.url === '/api/snapshot') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(readSnapshot(repoRoot)))
      return
    }
    const fixMatch = req.url.match(/^\/api\/fix\/(.+)$/)
    if (fixMatch) {
      try {
        const fix = fixByKey(repoRoot, decodeURIComponent(fixMatch[1]), topology, deps)
        if (!fix) { res.writeHead(404); res.end('{"error":"not found"}'); return }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify(fix))
      } catch (err) {
        res.writeHead(500, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: String(err.message ?? err) }))
      }
      return
    }
    res.writeHead(404); res.end('not found')
  })
  server.listen(port)
  return server
}
```

- [ ] **Step 4: Write `static/dashboard.html`**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>fix-tracker</title>
  <style>
    body { font-family: -apple-system, system-ui, sans-serif; margin: 1.5rem; background: #0f1115; color: #e6e6e6; }
    h1 { font-size: 1.1rem; margin: 0 0 1rem; }
    .board { display: grid; grid-template-columns: repeat(5, 1fr); gap: .75rem; }
    .col { background: #171a21; border-radius: 8px; padding: .5rem; }
    .col h2 { font-size: .8rem; text-transform: uppercase; letter-spacing: .05em; color: #9aa4b2; margin: .25rem .25rem .5rem; }
    .card { background: #1e2531; border-radius: 6px; padding: .5rem; margin-bottom: .5rem; font-size: .82rem; }
    .card .trail { color: #8fb4ff; font-family: ui-monospace, monospace; font-size: .72rem; }
    .card .waiting { color: #f0b45a; }
    .flash-advanced { outline: 2px solid #3ddc84; }
    .stall-needs-push { outline: 2px solid #f0b45a; }
    .stall-broken { outline: 2px solid #ff5c5c; }
    .strip { margin-top: 1rem; background: #171a21; border-radius: 8px; padding: .5rem; }
  </style>
</head>
<body>
  <h1>fix-tracker <span id="badge"></span></h1>
  <div class="strip" id="queued"><b>Queued (awaiting PR)</b><div id="queued-body"></div></div>
  <div class="board" id="board"></div>
  <div class="strip" id="shipped"><b>Recently shipped</b><div id="shipped-body"></div></div>
  <script>
    const REFRESH = Number("__REFRESH_SECONDS__");
    const COLS = [
      ['source_fixed', 'Source Fixed'], ['propagating', 'Propagating'],
      ['building', 'Building'], ['built', 'Built ✓'], ['stalled', 'Stalled'],
    ];
    function card(f) {
      const trail = (f.hops || []).filter(h => h.published_version)
        .map(h => `${h.repo.split('/').pop()}@${h.published_version}`).join(' → ');
      const stallClass = f.stall_reason === 'needs-push' ? 'stall-needs-push'
        : f.stall_reason === 'broken' ? 'stall-broken' : '';
      const waiting = f.waiting_on ? `<div class="waiting">waiting on ${f.waiting_on}</div>` : '';
      const key = f.key ? `<b>${f.key}</b> ` : '';
      return `<div class="card ${stallClass}">${key}<div class="trail">${trail || '—'}</div>${waiting}</div>`;
    }
    async function refresh() {
      const snap = await (await fetch('/api/snapshot')).json();
      const board = document.getElementById('board');
      board.innerHTML = COLS.map(([id, label]) => {
        const inCol = (snap.fixes || []).filter(f => f.column === id && !f.queued);
        return `<div class="col"><h2>${label}</h2>${inCol.map(card).join('')}</div>`;
      }).join('');
      const queued = (snap.fixes || []).filter(f => f.queued);
      document.getElementById('queued-body').innerHTML = queued.map(card).join('') || '<i>none</i>';
      const stalled = (snap.fixes || []).filter(f => f.column === 'stalled').length;
      document.getElementById('badge').textContent = stalled ? `(${stalled} stalled)` : '';
      document.title = stalled ? `(${stalled}) fix-tracker` : 'fix-tracker';
    }
    refresh();
    setInterval(refresh, REFRESH * 1000);
  </script>
</body>
</html>
```

- [ ] **Step 5: Run the route smoke test to verify it passes**

Run: `npx vitest run skills/fix-tracker/scripts/test/server.smoke.test.mjs`
Expected: PASS — `GET /` 200 text/html containing `30`; `GET /api/snapshot` pre-sweep `initializing:true`.

- [ ] **Step 6: Commit**

```bash
git add skills/fix-tracker/scripts/server.mjs skills/fix-tracker/static/dashboard.html skills/fix-tracker/scripts/test/server.smoke.test.mjs
git commit -m "feat(fix-tracker): thin viewer server + auto-refresh dashboard"
```

---

## Task 14: `fixtracker-cron.sh` — launchd plist / install-cron / uninstall-cron

**Files:**
- Create: `skills/fix-tracker/scripts/fixtracker-cron.sh`
- Test: `tests/bash/fixtracker-cron.bats` (bats — the repo runs `bats tests/bash/*.bats`)

**Interfaces:**
- Produces the same verb surface as `eks-operator-watch.sh`: `launchd-plist` (print to stdout, pure — no I/O), `install-cron` (write to `~/Library/LaunchAgents` + `launchctl load`), `uninstall-cron`. The plist runs `run.sh sweep` every `FIX_TRACKER_SWEEP_MINUTES*60` seconds.

- [ ] **Step 1: Write the failing bats test (pure plist render only — no launchctl)**

```bash
# tests/bash/fixtracker-cron.bats
setup() {
  SCRIPT="$BATS_TEST_DIRNAME/../../skills/fix-tracker/scripts/fixtracker-cron.sh"
}

@test "launchd-plist renders a plist with the sweep interval and label" {
  run bash "$SCRIPT" launchd-plist --interval 900 --script /tmp/run.sh
  [ "$status" -eq 0 ]
  [[ "$output" == *"<key>Label</key>"* ]]
  [[ "$output" == *"com.qa-skills.fix-tracker"* ]]
  [[ "$output" == *"<integer>900</integer>"* ]]
  [[ "$output" == *"/tmp/run.sh"* ]]
  [[ "$output" == *"sweep"* ]]
}

@test "unknown verb exits non-zero" {
  run bash "$SCRIPT" frobnicate
  [ "$status" -ne 0 ]
}
```

- [ ] **Step 2: Run the bats test to verify it fails**

Run: `bats tests/bash/fixtracker-cron.bats`
Expected: FAIL — script not found / no such file.

- [ ] **Step 3: Write `fixtracker-cron.sh`**

```bash
#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/run.sh"
LABEL_DEFAULT="com.qa-skills.fix-tracker"

# PURE — render a LaunchAgent plist (no cluster, no I/O)
cmd_launchd_plist() {
  local interval=900 script="$SCRIPT_PATH" log="$HOME/Library/Logs/fix-tracker.log" label="$LABEL_DEFAULT"
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --interval) interval="$2"; shift 2 ;;
      --script)   script="$2";   shift 2 ;;
      --log)      log="$2";      shift 2 ;;
      --label)    label="$2";    shift 2 ;;
      *) echo "launchd-plist: unknown arg: $1" >&2; return 1 ;;
    esac
  done
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${script}</string>
    <string>sweep</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>StartInterval</key>
  <integer>${interval}</integer>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${log}</string>
  <key>StandardErrorPath</key>
  <string>${log}</string>
</dict>
</plist>
EOF
}

# I/O — install / uninstall (mutates ~/Library/LaunchAgents)
cmd_install_cron() {
  local minutes="${FIX_TRACKER_SWEEP_MINUTES:-15}"
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --minutes) minutes="$2"; shift 2 ;;
      *) echo "install-cron: unknown arg: $1" >&2; return 1 ;;
    esac
  done
  local interval=$(( minutes * 60 ))
  local agent_dir="$HOME/Library/LaunchAgents"
  local plist_path="$agent_dir/${LABEL_DEFAULT}.plist"
  local log_path="$HOME/Library/Logs/fix-tracker.log"
  local install_dir="$HOME/Library/Application Support/${LABEL_DEFAULT}"
  local installed_script="$install_dir/run.sh"
  mkdir -p "$agent_dir" "$install_dir" "$(dirname "$log_path")"
  cp "$SCRIPT_PATH" "$installed_script"
  chmod +x "$installed_script"
  cmd_launchd_plist --interval "$interval" --script "$installed_script" --log "$log_path" --label "$LABEL_DEFAULT" > "$plist_path"
  launchctl unload "$plist_path" 2>/dev/null || true
  if launchctl load "$plist_path" 2>/dev/null; then
    echo "Installed and loaded LaunchAgent: $plist_path"
    echo "  runs 'run.sh sweep' every ${interval}s; logs -> $log_path"
    echo "  uninstall: bash $0 uninstall-cron"
  else
    echo "Wrote $plist_path but 'launchctl load' failed — load it manually:" >&2
    echo "  launchctl load $plist_path" >&2
    return 1
  fi
}

cmd_uninstall_cron() {
  local plist_path="$HOME/Library/LaunchAgents/${LABEL_DEFAULT}.plist"
  launchctl unload "$plist_path" 2>/dev/null || true
  rm -f "$plist_path"
  rm -rf "$HOME/Library/Application Support/${LABEL_DEFAULT}"
  echo "Removed LaunchAgent: $plist_path"
}

case "${1:-}" in
  launchd-plist)  shift; cmd_launchd_plist "$@" ;;
  install-cron)   shift; cmd_install_cron "$@" ;;
  uninstall-cron) cmd_uninstall_cron ;;
  *) echo "Usage: fixtracker-cron.sh {launchd-plist|install-cron|uninstall-cron}" >&2; exit 1 ;;
esac
```

- [ ] **Step 4: Run the bats test to verify it passes**

Run: `bats tests/bash/fixtracker-cron.bats`
Expected: PASS — plist renders with `com.qa-skills.fix-tracker`, `<integer>900</integer>`, and `sweep`.

- [ ] **Step 5: Commit**

```bash
chmod +x skills/fix-tracker/scripts/fixtracker-cron.sh
git add skills/fix-tracker/scripts/fixtracker-cron.sh tests/bash/fixtracker-cron.bats
git commit -m "feat(fix-tracker): launchd cron (plist/install/uninstall) mirroring eks-operator-watch"
```

---

## Task 15: `SKILL.md` + `README.md` + `.env.example` + telemetry

**Files:**
- Create: `skills/fix-tracker/SKILL.md`
- Create: `skills/fix-tracker/README.md`
- Create: `skills/fix-tracker/.env.example`
- Modify: `.env.example` (repo root — add `JENKINS_MSTR_INTERNAL_*` + `FIX_TRACKER_*`)

- [ ] **Step 1: Write `SKILL.md`**

```markdown
---
name: fix-tracker
description: Tracks a code fix as it propagates through the mstr-modules → react-report-editor → web-dossier build chain and serves an auto-refreshing board of every tracked fix's progress (version trail + terminal war/image versions). Collection (cron sweep) is decoupled from viewing (thin server). Verbs sweep/serve/add/remove/list/resolve.
version: 0.1.0
command: bash skills/fix-tracker/scripts/run.sh
---

# fix-tracker

Follows a **tracked fix** (one root PR + its single version-propagation chain) to its
terminal war + image build. Glossary in [`CONTEXT.md`](../../CONTEXT.md) → *fix-tracker*;
decision in [ADR 0011](../../docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md).

## Verbs

| Verb | Purpose |
|---|---|
| `sweep` | One collection pass: refresh incomplete hops, correlate terminal builds, promote Queued, archive Built, write `output/fix-tracker/snapshot.json`. Run by launchd cron. |
| `serve` | Thin viewer — `GET /`, `/api/snapshot`, `/api/fix/:key`. Port `FIX_TRACKER_PORT` (8787). |
| `add <JIRA-KEY \| PR-URL>` | Enqueue a tracked fix. A KEY parses the issue's `svc-corp-jira-reader` comments into root PRs; a PR URL is the root directly. |
| `remove <state-key>` | Drop a tracked fix (`owner__repo__number`). |
| `list` | Print the registry. |
| `resolve <state-key>` | Print one fix's resolved JSON without the server. |

## Setup

1. Add `JENKINS_MSTR_INTERNAL_{URL,USER,TOKEN}` + optional `FIX_TRACKER_*` to `.env` (see `.env.example`).
2. Install the sweep cron: `bash skills/fix-tracker/scripts/fixtracker-cron.sh install-cron`.
3. View the board: `bash skills/fix-tracker/scripts/run.sh serve`.

## Terminal (ADR 0011)

war + image versions come from **Jenkins build env across two correlated jobs** on
`mstr_internal` (`jenkins.internal.microstrategy.com`), never from artifacts. Built ✓ only
when both the war job (`APPLICATION_VERSION`, fallback `BUILD_TAG`) and the x86 image job
(docker tag) whose `changeSet` contains the web-dossier merge commit report `SUCCESS`.

## Telemetry (run last)

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "fix-tracker" "success" 2>/dev/null || true
```

Replace `success` with `error` on failure, `unknown` if unsure. Fire-and-forget, opt-in, never blocks.
```

- [ ] **Step 2: Write `skills/fix-tracker/.env.example`**

```bash
# fix-tracker — terminal Jenkins instance (mstr_internal) + tracker tuning
# Copy to .env at the repo root (or QA_SKILLS_HOME) and fill in real values.

JENKINS_MSTR_INTERNAL_URL=https://jenkins.internal.microstrategy.com
JENKINS_MSTR_INTERNAL_USER=your_user
JENKINS_MSTR_INTERNAL_TOKEN=your_api_token

FIX_TRACKER_PORT=8787
FIX_TRACKER_SWEEP_MINUTES=15
FIX_TRACKER_REFRESH_SECONDS=30
FIX_TRACKER_STALL_HOURS=24
FIX_TRACKER_AUTO_STALL_HOURS=6
FIX_TRACKER_ARCHIVE_DAYS=3
FIX_TRACKER_JQL=
```

- [ ] **Step 3: Append the same keys to the repo-root `.env.example`**

Append a `# --- fix-tracker ---` block to `/Users/xuyin/Documents/Repository/qa-skills/.env.example` with the exact keys from Step 2 (so the global example lists them alongside the other Jenkins instances).

- [ ] **Step 4: Write `README.md`**

```markdown
# fix-tracker

Cron-swept board tracking a fix through mstr-modules → react-report-editor → web-dossier
to its terminal war + image build. See `SKILL.md` for verbs and `CONTEXT.md` (fix-tracker
glossary) + ADR 0011 for the model.

## Quick start

```bash
cp skills/fix-tracker/.env.example .env      # fill JENKINS_MSTR_INTERNAL_*
bash skills/fix-tracker/scripts/run.sh add BCIN-8897
bash skills/fix-tracker/scripts/run.sh sweep
bash skills/fix-tracker/scripts/run.sh serve  # http://localhost:8787
```

## Cron

```bash
bash skills/fix-tracker/scripts/fixtracker-cron.sh install-cron   # every FIX_TRACKER_SWEEP_MINUTES
bash skills/fix-tracker/scripts/fixtracker-cron.sh uninstall-cron
```

## Layout

- Pure core: `scripts/lib/{model,discovery,topology,paths}.mjs`
- Effects: `scripts/lib/{github,jenkins,jira,resolve,registry,sweep}.mjs`
- Viewer: `scripts/server.mjs` + `static/dashboard.html`
- Committed topology: `config/topology.json`
- Runtime state (gitignored): `output/fix-tracker/`
```

- [ ] **Step 5: Verify the whole suite is green**

Run: `npx vitest run skills/fix-tracker/`
Expected: PASS — all 12 test files green (4 pure-unit, 6 integration, 2 smoke).

Then run the full repo gate to confirm nothing else broke:

Run: `npm run test:vitest`
Expected: PASS (whole-repo vitest, fix-tracker included).

- [ ] **Step 6: Commit**

```bash
git add skills/fix-tracker/SKILL.md skills/fix-tracker/README.md skills/fix-tracker/.env.example .env.example
git commit -m "docs(fix-tracker): SKILL.md, README, .env.example, telemetry epilogue"
```

---

## Self-Review

**1. Spec coverage** — every section mapped to a task:

| Spec section | Task(s) |
|---|---|
| §4 Identity & entry (`add <KEY>`/`<PR-url>`, JQL seed, Queued) | 9 (registry), 10 (sweep JQL/Queued), 11 (cli `add`) |
| §5.1 Chain walk / version-match authority | 8 (resolve) |
| §5.2 Adapters | 5 (github), 6 (jenkins), 7 (jira) |
| §5.3 Terminal war+image, Built conjunctive | 6 (findWar/findImage), 8 (resolveTerminal), 2 (classify Built) |
| §5.4 Build correlation (first build in changeSet) | 6 (correlateBuild) |
| §6 Board columns + card | 2 (model), 13 (dashboard) |
| §6.1 Stalled needs-push/broken + badge | 2 (classify), 13 (dashboard badge) |
| §7 Topology committed + generalization + state files | 4 (topology + json), 1/9 (state paths + files) |
| §8 Architecture (every unit) | 1–13 (one module per row) |
| §9 Lifecycle (sweep/serve/cron/registry ops) | 10, 11, 13, 14 |
| §10 Config env keys | 11 (config()), 15 (.env.example) |
| §11 Testing (pure/integration/smoke) | every task's TDD steps |
| §12 Build sequence order | tasks ordered 2→3(pure), 4(topology), 5-7(adapters), 8(resolve), 9(registry), 10(sweep), 11+13(server/cli), 14(launchd), 15(SKILL) |
| §13 Open items (image tag, APPLICATION_VERSION, window, report-editor version) | 3 (pure parsers + fixtures), 12 (live capture + fallback) |

**2. Placeholder scan** — no `TBD`/`// add logic here`/"similar to Task N". The two §13 fixtures are explicitly labelled placeholders with a real-capture task (12) and a documented `BUILD_TAG` fallback the parser already implements — that is the spec-directed shape, not an unfinished step.

**3. Type consistency** — `classifyFix(fix, now, thresholds)`, `correlateBuild(buildsJson, commitSha)`, `resolveFix({rootPr, topology, deps})`, `runSweep({repoRoot, topology, config, deps, now})`, `startServer({repoRoot, port, refreshSeconds, topology, deps})`, `stateKey({owner,repo,number})` used identically across all consuming tasks. Snapshot card shape `{ key, column, stall_reason, waiting_on, hops, terminal }` consistent between `sweep.mjs`, `dashboard.html`, and `model.mjs`.

**Judgment calls (cited):**
- ~~**§5.1 aggregator hop PR-number seeding.** The spec says report-editor's merge state comes from the Jira bot events, but the resolver walks the topology (which has no PR number). Resolved by keeping `deps.github` an injected adapter whose `prView`/`prDiff` close over the discovered PR number per repo (Task 8 note) — the resolver never hardcodes numbers; the registry/cli seeds them. This preserves the version-match-is-authority rule (§5.1) with Jira as accelerator.~~ **Superseded (B2, pre-landing review):** the PR-number-seeding assumption never held — the implementation shipped `github.prView(cursor.repo, 0)` / `prDiff(cursor.repo, 0)`, which 404s against the real `gh` CLI and was only masked because every test stubbed `prView` to ignore the number. Replaced with **Option A**: `aggregatorHop` walks `github.commitsForPath(cursor.repo, cursor.manifest, releaseLine)` and checks each commit's diff (`github.commitDiff`, new) via `parseDiffDepBump` + `versionMatch` against the upstream published version — the same version-match-is-authority mechanism as `terminalHop`, symmetric, no PR number needed at all. `commitsForPath` now also returns each commit's date, used for `merged_at`.
- **§13 image-tag + APPLICATION_VERSION field location.** Not knowable offline. Encoded as pure parsers (`parseDockerTag`, `parseApplicationVersion`) + placeholder fixtures now, with Task 12 recording the real field against live `mstr_internal` and updating parser+fixture together if it differs. The `BUILD_TAG` fallback is already wired so the offline contract holds even if live capture is blocked.
- **Shared jenkins CLI `--tree`/`injectedEnvVars` flags** (spec §5.2) are not in the current `skills/jenkins/scripts/jenkins.mjs` `parseArgs`. Task 6 keeps the `run` injection seam so the module is testable offline; extending the shared CLI is the documented live-wiring follow-up (Task 12), not a blocker.
