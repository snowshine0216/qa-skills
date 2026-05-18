# qa-browser-test Shared Browser Session Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace per-scenario `playwright-cli attach --cdp=chrome` with a single shared, named `playwright-cli` session that the first scenario launches and every subsequent Stage 5/6 unit reuses, so CDP-attach mode can be retired.

**Architecture:** Stage 1 derives a deterministic session name (`qa-<RUN_ID>`) and exports it as `QA_BROWSER_PW_SESSION` into every Stage 5 (object-creator) and Stage 6 (scenario-executor) spawn manifest `env` block. Each subagent prompt begins with an idempotent **session bootstrap** snippet: if `playwright-cli list` does not show the session, `playwright-cli -s=$QA_BROWSER_PW_SESSION open --headed`; then `export PLAYWRIGHT_CLI_SESSION=$QA_BROWSER_PW_SESSION` so every subsequent bare `playwright-cli <cmd>` targets the shared browser. A post-Stage-9 cleanup hook calls `playwright-cli -s=$session close` so nothing leaks across runs. CDP-attach references in strategy-test are replaced by a new `named-session.md` interaction skill; the file `cdp-attach.md` is retired only after one green end-to-end run validates the new path.

**Tech Stack:** Node.js 22+ (ESM), vitest, bash, `playwright-cli` named sessions and daemon, `lib/cost-tracker/` (unchanged).

---

## Files: created vs modified

**Create:**
- `skills/qa-browser-test/scripts/lib/sessionName.mjs` — `deriveSessionName(runDir)`
- `skills/qa-browser-test/scripts/lib/sessionBootstrap.mjs` — `buildSessionBootstrapBlock({ launchUrl, headless })`
- `skills/qa-browser-test/scripts/test/sessionName.test.mjs`
- `skills/qa-browser-test/scripts/test/sessionBootstrap.test.mjs`
- `skills/strategy-test/interaction-skills/named-session.md` — replacement for `cdp-attach.md`

**Modify:**
- `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` — inject `QA_BROWSER_PW_SESSION` into `buildScenarioManifest` env; swap attach copy in `buildPlaywrightSkillRef`; prepend bootstrap block in `buildScenarioPrompt`
- `skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs` — same env injection + bootstrap block (strategy-object subagents only)
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — Stage 1 writes `pw_session_name` into `run.json`; final-stage cleanup closes the session
- `skills/qa-browser-test/SKILL.md` — replace CDP-attach mention with shared-session contract; document new env var; document cleanup
- `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs` — add session-env + bootstrap assertions
- `skills/qa-browser-test/scripts/test/playwrightSkillRef.test.mjs` — replace any attach assertions with named-session ones
- `skills/strategy-test/SKILL.md` — Quick start (line 13–15), escalation (line 215), topic map (line 127)
- `skills/strategy-test/interaction-skills/login.md` — `Related:` line
- `skills/strategy-test/workflows/custom-application-banner.md` — preconditions block
- `skills/strategy-test/workflows/report-based-authoring.md` — preconditions block

**Delete (only after Task 11 validates):**
- `skills/strategy-test/interaction-skills/cdp-attach.md`

---

## Task 1: `deriveSessionName(runDir)` pure helper

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/sessionName.mjs`
- Test: `skills/qa-browser-test/scripts/test/sessionName.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/qa-browser-test/scripts/test/sessionName.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { deriveSessionName } from '../lib/sessionName.mjs'

describe('deriveSessionName', () => {
  it('returns qa-<basename> for a typical absolute runDir', () => {
    expect(deriveSessionName('/runs/qa-browser-test/BCIN-2681')).toBe('qa-BCIN-2681')
  })

  it('strips trailing slash before deriving basename', () => {
    expect(deriveSessionName('/runs/qa-browser-test/BCFR-3695/')).toBe('qa-BCFR-3695')
  })

  it('replaces characters illegal in a session name with "-"', () => {
    // playwright-cli session names must be alphanumeric / dash / underscore.
    expect(deriveSessionName('/runs/A B@C')).toBe('qa-A-B-C')
  })

  it('throws when runDir is empty or not a string', () => {
    expect(() => deriveSessionName('')).toThrow(/runDir/)
    expect(() => deriveSessionName(undefined)).toThrow(/runDir/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/zen-snyder-495cea
npx vitest run skills/qa-browser-test/scripts/test/sessionName.test.mjs
```

Expected: FAIL with "Cannot find module … sessionName.mjs".

- [ ] **Step 3: Write minimal implementation**

Create `skills/qa-browser-test/scripts/lib/sessionName.mjs`:

```js
// Pure: derive a stable playwright-cli session name from a qa-browser-test run dir.
// Session names must be safe shell tokens — restrict to [A-Za-z0-9_-].

import { basename } from 'node:path'

export function deriveSessionName(runDir) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('deriveSessionName: runDir must be a non-empty string')
  }
  const trimmed = runDir.replace(/\/+$/, '')
  const raw = basename(trimmed)
  const safe = raw.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  return `qa-${safe}`
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run skills/qa-browser-test/scripts/test/sessionName.test.mjs
```

Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/sessionName.mjs skills/qa-browser-test/scripts/test/sessionName.test.mjs
git commit -m "feat(qa-browser-test): add deriveSessionName helper for shared pw session"
```

---

## Task 2: `buildSessionBootstrapBlock` pure helper

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/sessionBootstrap.mjs`
- Test: `skills/qa-browser-test/scripts/test/sessionBootstrap.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/qa-browser-test/scripts/test/sessionBootstrap.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildSessionBootstrapBlock } from '../lib/sessionBootstrap.mjs'

describe('buildSessionBootstrapBlock', () => {
  it('includes the ensure-session bash snippet', () => {
    const md = buildSessionBootstrapBlock({ headless: true })
    expect(md).toMatch(/playwright-cli list/)
    expect(md).toMatch(/\$QA_BROWSER_PW_SESSION/)
    expect(md).toMatch(/PLAYWRIGHT_CLI_SESSION/)
    expect(md).toMatch(/playwright-cli -s="\$QA_BROWSER_PW_SESSION" open/)
  })

  it('omits --headed when headless=true (default)', () => {
    const md = buildSessionBootstrapBlock({ headless: true })
    expect(md).not.toMatch(/--headed/)
    expect(md).not.toMatch(/--no-headless/)
  })

  it('emits --no-headless when headless=false', () => {
    const md = buildSessionBootstrapBlock({ headless: false })
    expect(md).toMatch(/--no-headless/)
  })

  it('warns the executor never to call playwright-cli attach --cdp', () => {
    const md = buildSessionBootstrapBlock({ headless: true })
    expect(md).toMatch(/do NOT call.*attach.*--cdp/i)
  })

  it('returns a section heading "## Browser session"', () => {
    const md = buildSessionBootstrapBlock({ headless: true })
    expect(md).toMatch(/^## Browser session/m)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run skills/qa-browser-test/scripts/test/sessionBootstrap.test.mjs
```

Expected: FAIL with "Cannot find module … sessionBootstrap.mjs".

- [ ] **Step 3: Write minimal implementation**

Create `skills/qa-browser-test/scripts/lib/sessionBootstrap.mjs`:

```js
// Pure: build the "## Browser session" prompt block. Subagents run this once at
// the start of every Stage 5 / Stage 6 unit to ensure the shared playwright-cli
// session is alive. After bootstrap, bare `playwright-cli <cmd>` targets the
// shared browser via PLAYWRIGHT_CLI_SESSION.

export function buildSessionBootstrapBlock({ headless = true } = {}) {
  const headedFlag = headless ? '' : ' --no-headless'
  return `## Browser session

This run shares ONE playwright-cli browser session across every scenario and object-creation step. The session name is provided in the env var \`$QA_BROWSER_PW_SESSION\`. Run this bootstrap **once** at the very start of your unit:

\`\`\`bash
# 1. Ensure the shared session is alive (first unit launches it; later units reuse it).
if ! playwright-cli list 2>/dev/null | grep -qw "$QA_BROWSER_PW_SESSION"; then
  playwright-cli -s="$QA_BROWSER_PW_SESSION" open${headedFlag}
fi

# 2. Bind every subsequent bare \`playwright-cli\` call in this shell to the shared session.
export PLAYWRIGHT_CLI_SESSION="$QA_BROWSER_PW_SESSION"
\`\`\`

After step 2, use \`playwright-cli\` commands exactly as the playwright-cli skill documents them — the \`-s=\` flag is implicit via the env var.

If you discover the session is logged out (login page appears mid-scenario), perform the login flow per \`skills/strategy-test/interaction-skills/login.md\` and continue. Do NOT close the session.

**Do NOT call \`playwright-cli attach --cdp=…\`** — CDP-attach mode is retired for this skill. The shared session replaces it.
`
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run skills/qa-browser-test/scripts/test/sessionBootstrap.test.mjs
```

Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/sessionBootstrap.mjs skills/qa-browser-test/scripts/test/sessionBootstrap.test.mjs
git commit -m "feat(qa-browser-test): add session bootstrap prompt block"
```

---

## Task 3: Inject `QA_BROWSER_PW_SESSION` into scenario manifests

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs:260-282`
- Test: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs:353-365`

- [ ] **Step 1: Extend the failing test in `scenarioRunner.test.mjs`**

Replace the existing `'emits env block with QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID'` test (lines 358–365) with:

```js
  it('emits env block with QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID / QA_BROWSER_PW_SESSION', () => {
    const m = buildScenarioManifest('/runs/R', sc, 'prompt')
    expect(m.requests[0].openclaw.env).toMatchObject({
      QA_BROWSER_SCREENSHOT_DIR: '/runs/R/scenarios/scenario-01/screenshots',
      QA_BROWSER_USAGE_PATH: '/runs/R/scenarios/scenario-01/usage.json',
      QA_BROWSER_UNIT_ID: 'scenario-01',
      QA_BROWSER_PW_SESSION: 'qa-R',
    })
  })
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs -t 'QA_BROWSER_PW_SESSION'
```

Expected: FAIL — env object missing `QA_BROWSER_PW_SESSION`.

- [ ] **Step 3: Modify `buildScenarioManifest`**

In `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`, add the import near the top (after the existing `unitContainer` import):

```js
import { deriveSessionName } from './sessionName.mjs'
```

Replace the `env` literal inside `buildScenarioManifest` (currently lines 273–278):

```js
          env: {
            QA_BROWSER_SCREENSHOT_DIR: unitScreenshotsDir(containerDir),
            QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
            QA_BROWSER_UNIT_ID: scenario.id,
            QA_BROWSER_PW_SESSION: deriveSessionName(runDir),
          },
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
```

Expected: PASS — all scenarioRunner tests green (including the updated env assertion).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/scenarioRunner.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
git commit -m "feat(qa-browser-test): inject QA_BROWSER_PW_SESSION into scenario manifests"
```

---

## Task 4: Replace attach copy in the scenario prompt with the bootstrap block

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs:92-130, 179-184`
- Test: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`, `skills/qa-browser-test/scripts/test/playwrightSkillRef.test.mjs`

- [ ] **Step 1: Write the failing test in `scenarioRunner.test.mjs`**

Append after the `buildScenarioPrompt (per-unit rework)` block (around line 380) inside the same `describe`:

```js
  it('embeds the session bootstrap block and the QA_BROWSER_PW_SESSION env var', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Browser session/)
    expect(prompt).toMatch(/\$QA_BROWSER_PW_SESSION/)
    expect(prompt).toMatch(/PLAYWRIGHT_CLI_SESSION/)
  })

  it('never instructs the executor to call playwright-cli attach --cdp', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).not.toMatch(/attach\s+--cdp/)
  })
```

Also update the existing `'does not contain gstack or $B browser references'` test (lines 159–163) to additionally assert no CDP mention:

```js
    it('does not contain gstack or $B browser references or attach --cdp', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', OPTS)
      expect(prompt).not.toContain('gstack')
      expect(prompt).not.toContain('$B ')
      expect(prompt).not.toContain('attach --cdp')
    })
```

- [ ] **Step 2: Update the legacy `playwrightSkillRef.test.mjs`**

In `skills/qa-browser-test/scripts/test/playwrightSkillRef.test.mjs`, replace the two assertions that check for the old attach-style guidance. Add after line 31 in the legacy `describe`:

```js
  it('does not embed the CDP attach instruction', () => {
    const ref = buildPlaywrightSkillRef(ENV_INFO, true)
    expect(ref).not.toMatch(/attach\s+--cdp/)
  })
```

And after line 71 in the multi-env `describe`, add the same assertion. (Leave existing URL/user assertions intact — those still apply.)

- [ ] **Step 3: Run tests to verify they fail**

```bash
npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs skills/qa-browser-test/scripts/test/playwrightSkillRef.test.mjs
```

Expected: FAIL — the prompt does not yet contain `## Browser session`, and the `## Browser` block in the prompt still references the old attach default via strategy-test SKILL Quick start (indirect — see Task 6).

- [ ] **Step 4: Modify `buildScenarioPrompt`**

In `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`:

(a) Add import near the top (with the other lib imports):

```js
import { buildSessionBootstrapBlock } from './sessionBootstrap.mjs'
```

(b) Replace lines 182–185 — the `## Browser` block — with the bootstrap block. Current:

```js
${envBlock}## Browser
${buildPlaywrightSkillRef(envInfo, headless)}
```

New:

```js
${envBlock}${buildSessionBootstrapBlock({ headless })}
## Browser environment

${buildPlaywrightSkillRef(envInfo, headless)}
```

(c) Update `buildPlaywrightSkillRef` to drop any phrasing about attaching. Replace lines 100–103 (legacy single-env branch):

```js
    return `Use the \`playwright-cli\` skill to drive the browser via the shared session bootstrapped above.
- Environment URL: ${envInfo?.url || ''}
- Credentials: \`$QA_LIBRARY_DEFAULT_USER\` / \`$QA_LIBRARY_DEFAULT_PASS\`${headlessNote}`
```

And replace lines 120–129 (multi-env branch) — change only the opening sentence:

```js
  return `Use the \`playwright-cli\` skill to drive the browser via the shared session bootstrapped above.

URLs (by \`role.slot\`):
${urlLines.join('\n') || '  (none)'}

Users (by \`role.slot\`):
${userLines.join('\n') || '  (none)'}
${headlessNote}

When a step names a slot (e.g. \`{library.admin.user}\`), resolve it using the tables above. Login passwords live in the matching \`$QA_<ROLE>_<SLOT>_PASS\` env var — read them via \`process.env\` or shell interpolation, never prompt the user.`
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs skills/qa-browser-test/scripts/test/playwrightSkillRef.test.mjs
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/scenarioRunner.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs skills/qa-browser-test/scripts/test/playwrightSkillRef.test.mjs
git commit -m "feat(qa-browser-test): replace cdp-attach prompt with shared session bootstrap"
```

---

## Task 5: Wire `QA_BROWSER_PW_SESSION` + bootstrap into object-creator manifests

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs:86-105` and the prompt builder above it
- Test: add to `skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs` (existing file)

- [ ] **Step 1: Locate the existing test file and inspect**

```bash
ls skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
```

If the file does not exist, create it with the test from Step 2 directly. Otherwise add new `it()` cases inside the existing `describe` blocks.

- [ ] **Step 2: Write the failing test**

Append (or create) `skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildObjectCreatorRequest, buildObjectCreatorPrompt } from '../lib/objectCreatorBuilder.mjs'

const OBJ = { name: 'sales-cube', type: 'dataset' }
const OPTS = { strategyTestRunDir: '/st' }

describe('buildObjectCreatorRequest — shared session env injection', () => {
  it('emits QA_BROWSER_PW_SESSION derived from runDir', () => {
    const req = buildObjectCreatorRequest(OBJ, '/runs/BCIN-2681', 0, OPTS)
    expect(req.openclaw.env.QA_BROWSER_PW_SESSION).toBe('qa-BCIN-2681')
  })
})

describe('buildObjectCreatorPrompt — bootstrap', () => {
  it('embeds the session bootstrap block', () => {
    const md = buildObjectCreatorPrompt(OBJ, '/runs/BCIN-2681', OPTS)
    expect(md).toMatch(/## Browser session/)
    expect(md).toMatch(/\$QA_BROWSER_PW_SESSION/)
    expect(md).not.toMatch(/attach\s+--cdp/)
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

```bash
npx vitest run skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
```

Expected: FAIL — env missing the new key; prompt missing bootstrap block.

- [ ] **Step 4: Modify `objectCreatorBuilder.mjs`**

(a) Add imports near the top:

```js
import { deriveSessionName } from './sessionName.mjs'
import { buildSessionBootstrapBlock } from './sessionBootstrap.mjs'
```

(b) Inside `buildObjectCreatorPrompt`, prepend the bootstrap block to the returned prompt. Find the line where the prompt template literal begins and inject before the first heading that references the browser. (Mirror the placement used in `buildScenarioPrompt` — bootstrap block goes between the env block and the browser-instructions block.) If the existing prompt has no explicit `## Browser` heading, insert the bootstrap block immediately after the `${preamble}` line.

(c) Update the env object inside `buildObjectCreatorRequest` (lines 98–102):

```js
      env: {
        QA_BROWSER_SCREENSHOT_DIR: unitScreenshotsDir(containerDir),
        QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
        QA_BROWSER_UNIT_ID: obj.name,
        QA_BROWSER_PW_SESSION: deriveSessionName(runDir),
      },
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
npx vitest run skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
```

Expected: PASS.

> Note: `standaloneFileCreatorBuilder.mjs` does NOT drive the browser (CSV/Excel/text file writer only). Do **not** add the session env to standalone-file manifests.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
git commit -m "feat(qa-browser-test): inject shared pw session into object-creator manifests"
```

---

## Task 6: Persist `pw_session_name` in `run.json` and add post-run cleanup

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (Stage 1 init + workflow termination)
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs` if it exposes a typed `run.json` shape
- Test: add a new subprocess smoke test under `skills/qa-browser-test/scripts/test/runStage.session.test.mjs`

- [ ] **Step 1: Inspect `runStage.mjs` Stage 1 to locate the run.json write site**

```bash
grep -n "run.json\|writeFileSync.*run\|Stage 1\|stage1\|init" skills/qa-browser-test/scripts/lib/runStage.mjs | head -40
```

Note the line number where the initial `run.json` is written.

- [ ] **Step 2: Write the failing test**

Create `skills/qa-browser-test/scripts/test/runStage.session.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const SKILL_ROOT = new URL('../..', import.meta.url).pathname
const ENTRY = join(SKILL_ROOT, 'scripts/lib/runStage.mjs')

describe('Stage 1 — pw_session_name in run.json', () => {
  let tmpRun

  beforeEach(() => {
    tmpRun = mkdtempSync(join(tmpdir(), 'qa-pw-session-'))
  })

  afterEach(() => {
    rmSync(tmpRun, { recursive: true, force: true })
  })

  it('writes pw_session_name = qa-<basename(runDir)> after Stage 1', () => {
    // Use the minimal Stage 1 entrypoint. Exact CLI form mirrors run.sh — invoke
    // with the same QA_LIBRARY_DEFAULT_URL + a tiny synthetic qa_plan to seed.
    const plan = join(tmpRun, 'plan.md')
    require('node:fs').writeFileSync(plan, '# Plan\n## Scenarios\n', 'utf8')
    const result = spawnSync(process.execPath, [
      ENTRY, '--init',
      '--qa-plan', plan,
      '--run-dir', tmpRun,
    ], {
      env: { ...process.env, QA_LIBRARY_DEFAULT_URL: 'http://x', QA_LIBRARY_DEFAULT_USER: 'u:p' },
      cwd: SKILL_ROOT,
    })
    expect(result.status).toBe(0)
    const runJson = JSON.parse(readFileSync(join(tmpRun, 'run.json'), 'utf8'))
    expect(runJson.pw_session_name).toBe(`qa-${tmpRun.split('/').pop()}`)
  })
})
```

> If `runStage.mjs --init` accepts a different CLI shape, mirror the shape used elsewhere in the existing test suite (grep `scripts/test/*.test.mjs` for `spawnSync.*runStage`).

- [ ] **Step 3: Run test to verify it fails**

```bash
npx vitest run skills/qa-browser-test/scripts/test/runStage.session.test.mjs
```

Expected: FAIL — `pw_session_name` is undefined in `run.json`.

- [ ] **Step 4: Modify `runStage.mjs` Stage 1**

Add import at the top of `runStage.mjs`:

```js
import { deriveSessionName } from './sessionName.mjs'
```

At the Stage 1 site where `run.json` is initialized, include the new field:

```js
const runJson = {
  // … existing fields …
  pw_session_name: deriveSessionName(runDir),
}
```

- [ ] **Step 5: Run test to verify it passes**

```bash
npx vitest run skills/qa-browser-test/scripts/test/runStage.session.test.mjs
```

Expected: PASS.

- [ ] **Step 6: Add post-run cleanup hook**

In `runStage.mjs`, locate the success-path that runs at the end of Stage 9 (or the final `--resume` exit when all stages are `completed`). Append a best-effort browser-close call:

```js
import { spawnSync } from 'node:child_process'

function closeSharedSession(runDir) {
  try {
    const sessionName = deriveSessionName(runDir)
    spawnSync('playwright-cli', ['-s=' + sessionName, 'close'], { stdio: 'ignore' })
  } catch {
    // Cleanup is best-effort; never block run completion on it.
  }
}
```

Call `closeSharedSession(runDir)` immediately after the workflow transitions to `completed` (Stage 9 done OR final dispatched-stage with no further manifests). Do NOT call it on intermediate `--resume` iterations.

- [ ] **Step 7: Write a cleanup test**

Append to `runStage.session.test.mjs`:

```js
import { vi } from 'vitest'

it('closeSharedSession invokes playwright-cli with the derived session name', async () => {
  const mod = await import('../lib/runStage.mjs')
  if (typeof mod.closeSharedSession !== 'function') return // exported only when refactored
  const spy = vi.spyOn(await import('node:child_process'), 'spawnSync').mockReturnValue({ status: 0 })
  mod.closeSharedSession('/runs/BCIN-2681')
  expect(spy).toHaveBeenCalledWith('playwright-cli', ['-s=qa-BCIN-2681', 'close'], expect.any(Object))
  spy.mockRestore()
})
```

Export `closeSharedSession` from `runStage.mjs`:

```js
export { closeSharedSession }
```

- [ ] **Step 8: Run cleanup test**

```bash
npx vitest run skills/qa-browser-test/scripts/test/runStage.session.test.mjs
```

Expected: PASS (both tests).

- [ ] **Step 9: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStage.session.test.mjs
git commit -m "feat(qa-browser-test): persist pw_session_name and close shared browser at run end"
```

---

## Task 7: Update qa-browser-test SKILL.md

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

- [ ] **Step 1: Add a new section "Shared browser session" before "Cost Tracking"**

Insert this block right before the existing `## Cost Tracking` heading (around line 300):

````markdown
## Shared Browser Session

This skill reuses a single `playwright-cli` named session across every Stage 5 object-creator and Stage 6 scenario in a run.

- **Name:** `qa-<basename(runDir)>` — e.g. `qa-BCIN-2681`. Derived in Stage 1, written to `run.json.pw_session_name`, and exported into every Stage 5/6 spawn manifest as `QA_BROWSER_PW_SESSION`.
- **First unit launches it.** Each unit's prompt begins with a bootstrap snippet: if `playwright-cli list` shows the session, the unit reuses it; otherwise it calls `playwright-cli -s=$QA_BROWSER_PW_SESSION open` (headed flag follows `--headless` config) and exports `PLAYWRIGHT_CLI_SESSION` so all later bare `playwright-cli` calls hit the shared browser.
- **Cleanup.** After Stage 9 succeeds, the orchestrator calls `playwright-cli -s=qa-<run-id> close`. If a run is interrupted, run `playwright-cli close-all` (or `kill-all` for zombies) manually.
- **CDP attach is retired.** Subagents must NOT call `playwright-cli attach --cdp=…`. The shared session replaces that path entirely. See `skills/strategy-test/interaction-skills/named-session.md`.

| Env var | Description |
|---|---|
| `QA_BROWSER_PW_SESSION` | Shared session name, injected by orchestrator. Subagents read but never write it. |
| `PLAYWRIGHT_CLI_SESSION` | Set by the bootstrap snippet inside each subagent so bare `playwright-cli` targets the shared session. |

> Sequential dispatch: Stage 5 and Stage 6 each run subagents one at a time, so there is no contention on the shared session. Do not parallelize Stage 6 without re-evaluating this contract.
````

- [ ] **Step 2: Run a grep sanity check**

```bash
grep -n "QA_BROWSER_PW_SESSION\|attach --cdp" skills/qa-browser-test/SKILL.md
```

Expected: `QA_BROWSER_PW_SESSION` appears at least 3 times; `attach --cdp` appears 0 times.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): document shared playwright-cli session contract"
```

---

## Task 8: Create `strategy-test/interaction-skills/named-session.md`

**Files:**
- Create: `skills/strategy-test/interaction-skills/named-session.md`

- [ ] **Step 1: Write the file**

```markdown
**Purpose:** Use a single `playwright-cli` named session for a whole qa-browser-test run — first unit launches the browser, every later unit reuses it.
**Related:** [../SKILL.md](../SKILL.md), [./login.md](./login.md), [./session-handling.md](./session-handling.md)

## Bootstrap (every unit)

The orchestrator injects `QA_BROWSER_PW_SESSION=qa-<run-id>` into your env. Run this once at the start of your unit:

\`\`\`bash
if ! playwright-cli list 2>/dev/null | grep -qw "$QA_BROWSER_PW_SESSION"; then
  playwright-cli -s="$QA_BROWSER_PW_SESSION" open
fi
export PLAYWRIGHT_CLI_SESSION="$QA_BROWSER_PW_SESSION"
\`\`\`

After step 2 every bare `playwright-cli <cmd>` targets the shared browser. No CDP attach, no Chrome remote-debugging port.

## When the session is missing

- **First unit of the run:** `playwright-cli list` returns no match → `open` is executed. The unit then runs the login flow per [login.md](./login.md).
- **Browser crashed mid-run:** `open` runs again. The unit must re-log-in before continuing (`grep`-detect login form, then call the credential flow).

## When the session is logged out

The browser is alive but the session token expired (30-min idle — see [session-handling.md](./session-handling.md)). Re-run the login flow; do NOT close or re-open the session.

## Cleanup

The orchestrator calls `playwright-cli -s="$QA_BROWSER_PW_SESSION" close` after Stage 9. If a run is interrupted, the next run reuses the leftover session (idempotent). Manual recovery: `playwright-cli close-all` or `playwright-cli kill-all` for zombies.

## Do not

- Do not call `playwright-cli attach --cdp=…`. CDP-attach is retired for qa-browser-test runs.
- Do not override `PLAYWRIGHT_CLI_SESSION` mid-unit.
- Do not call `playwright-cli close` (without `-s=…`) — that closes the default session, not the shared one.
```

- [ ] **Step 2: Commit**

```bash
git add skills/strategy-test/interaction-skills/named-session.md
git commit -m "docs(strategy-test): add named-session interaction skill"
```

---

## Task 9: Rewrite strategy-test SKILL.md Quick start, escalation, and topic map

**Files:**
- Modify: `skills/strategy-test/SKILL.md` lines 13–15, 21, 127, 215

- [ ] **Step 1: Update the Quick start (lines 13–15)**

Replace:

```bash
# 1. Attach to the user's running Chrome (default)
playwright-cli attach --cdp=chrome
```

With:

```bash
# 1. Bootstrap the shared playwright-cli session (the qa-browser-test orchestrator sets
#    QA_BROWSER_PW_SESSION; standalone manual runs may set it to a fresh string).
if ! playwright-cli list 2>/dev/null | grep -qw "$QA_BROWSER_PW_SESSION"; then
  playwright-cli -s="$QA_BROWSER_PW_SESSION" open
fi
export PLAYWRIGHT_CLI_SESSION="$QA_BROWSER_PW_SESSION"
```

- [ ] **Step 2: Update line 21**

Replace `# 2. On attach failure, consult interaction-skills/cdp-attach.md, then escalate`
with: `# 2. On session-bootstrap failure, consult interaction-skills/named-session.md, then escalate`

- [ ] **Step 3: Update topic map line 127**

Replace:

```
- [interaction-skills/cdp-attach.md](interaction-skills/cdp-attach.md) — attach to Chrome, diagnose connection failures
```

With:

```
- [interaction-skills/named-session.md](interaction-skills/named-session.md) — shared playwright-cli session: bootstrap, re-open after crash, cleanup
```

- [ ] **Step 4: Update escalation line 215**

Replace:

```
- **CDP disconnect** mid-run → reconnect once (`playwright-cli attach --cdp=chrome`) → report on repeat failure.
```

With:

```
- **Session disconnect** mid-run → re-open once via the bootstrap snippet in [interaction-skills/named-session.md](interaction-skills/named-session.md); re-run the login flow → report on repeat failure.
```

- [ ] **Step 5: Sanity-grep for any remaining attach references in SKILL.md**

```bash
grep -n "cdp-attach\|attach --cdp" skills/strategy-test/SKILL.md
```

Expected: no matches.

- [ ] **Step 6: Commit**

```bash
git add skills/strategy-test/SKILL.md
git commit -m "docs(strategy-test): swap cdp-attach references for named-session"
```

---

## Task 10: Repoint other strategy-test files at named-session.md

**Files:**
- Modify: `skills/strategy-test/interaction-skills/login.md`
- Modify: `skills/strategy-test/workflows/custom-application-banner.md`
- Modify: `skills/strategy-test/workflows/report-based-authoring.md`

- [ ] **Step 1: Update `login.md` Related line**

Replace `[./cdp-attach.md](./cdp-attach.md)` with `[./named-session.md](./named-session.md)`.

- [ ] **Step 2: Update `custom-application-banner.md` (lines 4 and 17)**

Replace both occurrences of `cdp-attach.md` with `named-session.md`, and rewrite line 17's text from:

```
- `playwright-cli attach --cdp=chrome` succeeded (see [../interaction-skills/cdp-attach.md](../interaction-skills/cdp-attach.md)).
```

To:

```
- Shared session bootstrap succeeded (see [../interaction-skills/named-session.md](../interaction-skills/named-session.md)).
```

- [ ] **Step 3: Update `report-based-authoring.md`**

Same rewrite as Step 2 for any line referencing `cdp-attach.md`.

- [ ] **Step 4: Final sanity-grep across the strategy-test skill**

```bash
grep -rn "cdp-attach\|attach --cdp" skills/strategy-test/
```

Expected: only `skills/strategy-test/interaction-skills/cdp-attach.md` itself remains (deleted in Task 12 after validation).

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-test/
git commit -m "docs(strategy-test): repoint login + workflows at named-session.md"
```

---

## Task 11: End-to-end validation against a real run

**Files:** none (validation only)

- [ ] **Step 1: Pick a small reference qa_plan**

Use the smallest existing qa-plan that has ≥3 testable scenarios across ≥2 surfaces (Library + Webstation if possible). Example:

```bash
ls output/qa-plan-orchestrator/*/qa_plan_final.md | head -10
```

- [ ] **Step 2: Pre-flight — kill any leftover sessions**

```bash
playwright-cli close-all 2>/dev/null || true
playwright-cli list
```

Expected: `list` returns no sessions.

- [ ] **Step 3: Run the skill end-to-end with --skip-confirm**

```bash
SPAWN_BRIDGE=orchestrator bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan output/qa-plan-orchestrator/<ISSUE>/qa_plan_final.md \
  --library-url "$QA_LIBRARY_DEFAULT_URL" \
  --library-user mstr1:"$QA_LIBRARY_DEFAULT_PASS" \
  --skip-confirm \
  --no-file-issues
```

- [ ] **Step 4: While the run is in progress, verify session reuse**

In a second terminal, observe:

```bash
watch -n 5 playwright-cli list
```

Expected: exactly **one** session named `qa-<ISSUE>` appears after the first scenario starts and remains until Stage 9 completes. The PID does not change between scenarios.

- [ ] **Step 5: After run completes, verify cleanup**

```bash
playwright-cli list
```

Expected: no `qa-<ISSUE>` session — the post-Stage-9 cleanup closed it.

- [ ] **Step 6: Verify run.json**

```bash
jq '.pw_session_name' output/qa-browser-test/<ISSUE>/run.json
```

Expected: `"qa-<ISSUE>"`.

- [ ] **Step 7: Verify per-unit manifests injected the env**

```bash
jq '.requests[0].openclaw.env.QA_BROWSER_PW_SESSION' output/qa-browser-test/<ISSUE>/spawn_manifest_scenario_*.json | sort -u
```

Expected: every manifest reports the same session name.

- [ ] **Step 8: Inspect final_report.md**

Confirm scenarios pass with the same pass-rate as the prior CDP-attach baseline. Open `final_report.md` and scan the Cost Summary — token totals should be **lower or equal** to the prior baseline (no per-scenario re-login should happen after scenario 1).

- [ ] **Step 9: If any of Steps 4–8 fail, do NOT proceed to Task 12.** File findings, revert if necessary, and iterate.

---

## Task 12: Retire `cdp-attach.md`

**Files:**
- Delete: `skills/strategy-test/interaction-skills/cdp-attach.md`

> Only execute this task after Task 11 succeeds.

- [ ] **Step 1: Confirm no remaining references**

```bash
grep -rn "cdp-attach\|attach --cdp" skills/ docs/ 2>/dev/null
```

Expected: zero matches except inside this plan file itself.

- [ ] **Step 2: Delete the file**

```bash
git rm skills/strategy-test/interaction-skills/cdp-attach.md
```

- [ ] **Step 3: Commit**

```bash
git commit -m "chore(strategy-test): retire cdp-attach interaction skill"
```

---

## Task 13: Run the full test suite + lint sweep

**Files:** none

- [ ] **Step 1: Run all vitest suites**

```bash
npm test
```

Expected: all tests green, including the new `sessionName`, `sessionBootstrap`, `runStage.session`, and updated `scenarioRunner` / `playwrightSkillRef` / `objectCreatorBuilder` suites.

- [ ] **Step 2: Run lint_run_dir.sh against the validation run from Task 11**

```bash
bash skills/qa-browser-test/scripts/lint_run_dir.sh output/qa-browser-test/<ISSUE>
```

Expected: exit 0.

- [ ] **Step 3: Final commit if anything was tweaked**

```bash
git status
# If clean, no commit needed. Otherwise commit a small follow-up.
```

---

## Self-review notes (already applied)

- **Spec coverage:** every change from the original brief — env injection, prompt bootstrap, Stage 1 persistence, Stage 9 cleanup, doc rewrite, validation, retire CDP — has a dedicated task.
- **Placeholder scan:** every code block is concrete; the only "<ISSUE>" placeholder is in the validation task where the user supplies a real Jira key.
- **Type / name consistency:** session env var is `QA_BROWSER_PW_SESSION` everywhere; helper export is `deriveSessionName`; bootstrap helper is `buildSessionBootstrapBlock`; cleanup helper is `closeSharedSession`. The `run.json` field is `pw_session_name`.
- **Standalone file creators excluded:** explicitly called out in Task 5 — they do not drive the browser, so no session env is added there.
- **Sequential dispatch:** Task 7 SKILL.md note reminds future maintainers that Stage 6 parallelization would break the shared-session contract.
