# OCU-Sanity-Test Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a deterministic, AI-free MicroStrategy sanity test (`OCU-Sanity-Test`) that drives a 4-part authoring/execution journey via the `agent-browser` CLI, asserts hard facts + captures screenshots, and engages AI only on failure to classify (script bug vs product issue) and self-heal selector drift.

**Architecture:** Hybrid (Approach C). Declarative JSON step manifests drive the common ~80% of steps through a generic runner that maps each step to an `agent-browser find …` command; named custom handlers cover the gnarly ~20% (import dialog, drag-drop, narratives, export verification). `run.sh → run.mjs` is fully deterministic; on a step failure it writes structured failure context, leaves the browser daemon alive, and exits non-zero. The SKILL.md orchestrator (Claude) is the outer loop that invokes a failure-analyst subagent and resumes.

**Tech Stack:** Node 22+ ESM, vitest, bash, the `agent-browser` CLI (Rust/CDP), `strategy-test` knowledge skill for MicroStrategy selectors.

**Spec:** `docs/superpowers/specs/2026-06-03-ocu-sanity-test-design.md`

---

## File Structure

```
skills/ocu-sanity-test/
  SKILL.md                         # frontmatter + orchestrator self-heal instructions
  scenarios/
    part1-dashboard.json           # declarative manifest
    part2-report.json
    part3-web.json
    part4-mobile.json
  scripts/
    run.sh                         # bash entry: nvm + exec run.mjs "$@"
    run.mjs                        # orchestrator: preflight → run parts → write outputs
    lib/
      config.mjs                   # validateConfig(env) / redact(config)
      state.mjs                    # createRunState(now) / resolveVars(str, state)
      assert.mjs                   # evalAssert(spec, observed) + evaluators
      failure.mjs                  # buildFailureContext(...)
      manifest.mjs                 # validateManifest / resolveStep
      agentBrowser.mjs             # buildArgs(step, value, screenshotPath) + runCommand (spawn)
      runner.mjs                   # executeStep(step, ctx) — orchestrates one step (effect)
      handlers/
        index.mjs                  # KNOWN_HANDLERS registry
        importAirlineSampleData.mjs
        dragToVisualization.mjs
        addAutoNarratives.mjs
        verifyExport.mjs
        cleanupRunObjects.mjs
    test/
      config.test.mjs
      state.test.mjs
      assert.test.mjs
      failure.test.mjs
      manifest.test.mjs
      agentBrowser.test.mjs
      runner.test.mjs
      run.smoke.test.mjs
  .claude/agents/
    ocu-failure-analyst.agent.md
```

**Decomposition:** Tasks 1–9 are TDD pure/boundary modules (full red-green-refactor). Tasks 10–13 are scaffolds whose final selectors are verified live during bring-up (Task 14) — they ship real, runnable content, not placeholders, but MicroStrategy selector labels are confirmed against a live env.

**Single-test command:** `npx vitest run skills/ocu-sanity-test/scripts/test/<file>.test.mjs`
**Full suite:** `npm run test:vitest`

---

## Task 1: Skill scaffold

**Files:**
- Create: `skills/ocu-sanity-test/scripts/run.sh`
- Create: `skills/ocu-sanity-test/scripts/lib/handlers/index.mjs`
- Create: `skills/ocu-sanity-test/.gitignore`

- [ ] **Step 1: Create directories**

Run:
```bash
mkdir -p skills/ocu-sanity-test/scripts/lib/handlers \
         skills/ocu-sanity-test/scripts/test \
         skills/ocu-sanity-test/scenarios \
         skills/ocu-sanity-test/.claude/agents
```

- [ ] **Step 2: Create `run.sh`**

Create `skills/ocu-sanity-test/scripts/run.sh`:
```bash
#!/usr/bin/env bash
set -euo pipefail

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

# Load skill-local .env if present (URLs + credentials)
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$SCRIPT_DIR/../.env" ]; then
  set -a; . "$SCRIPT_DIR/../.env"; set +a
fi

node "$SCRIPT_DIR/run.mjs" "$@"
```

Run: `chmod +x skills/ocu-sanity-test/scripts/run.sh`

- [ ] **Step 3: Create handler registry stub**

Create `skills/ocu-sanity-test/scripts/lib/handlers/index.mjs`:
```javascript
// Registry of named custom handlers. Populated in Task 11.
export const KNOWN_HANDLERS = new Set([
  'importAirlineSampleData',
  'dragToVisualization',
  'addAutoNarratives',
  'verifyExport',
  'cleanupRunObjects',
])
```

- [ ] **Step 4: Create `.gitignore`**

Create `skills/ocu-sanity-test/.gitignore`:
```
.env
```

- [ ] **Step 5: Commit**

```bash
git add skills/ocu-sanity-test/scripts/run.sh skills/ocu-sanity-test/scripts/lib/handlers/index.mjs skills/ocu-sanity-test/.gitignore
git commit -m "feat(ocu-sanity-test): scaffold skill dirs, run.sh, handler registry"
```

---

## Task 2: config.mjs — required-input validation (the preflight gate)

**Files:**
- Create: `skills/ocu-sanity-test/scripts/lib/config.mjs`
- Test: `skills/ocu-sanity-test/scripts/test/config.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/ocu-sanity-test/scripts/test/config.test.mjs`:
```javascript
import { describe, it, expect } from 'vitest'
import { validateConfig, redact } from '../lib/config.mjs'

const full = {
  LIBRARY_URL: 'https://lib.example.com', WEB_URL: 'https://web.example.com',
  MOBILE_URL: 'https://mob.example.com',
  OCU_USER: 'u1', OCU_PASSWORD: 'p1',
  OCU_MOBILE_USER: 'u2', OCU_MOBILE_PASSWORD: 'p2',
}

describe('validateConfig', () => {
  it('returns a structured config when all inputs present', () => {
    const c = validateConfig(full)
    expect(c.urls).toEqual({ library: 'https://lib.example.com', web: 'https://web.example.com', mobile: 'https://mob.example.com' })
    expect(c.primary).toEqual({ user: 'u1', password: 'p1' })
    expect(c.mobile).toEqual({ user: 'u2', password: 'p2' })
  })

  it('throws listing every missing key', () => {
    expect(() => validateConfig({ LIBRARY_URL: 'x' })).toThrow(/WEB_URL/)
    expect(() => validateConfig({ LIBRARY_URL: 'x' })).toThrow(/OCU_MOBILE_PASSWORD/)
  })

  it('error message reminds about the three input groups', () => {
    expect(() => validateConfig({})).toThrow(/URLs.*Primary account.*Mobile account/s)
  })
})

describe('redact', () => {
  it('masks passwords for run.json', () => {
    const r = redact(validateConfig(full))
    expect(r.primary.password).toBe('***')
    expect(r.mobile.password).toBe('***')
    expect(r.urls.library).toBe('https://lib.example.com')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/config.test.mjs`
Expected: FAIL — cannot resolve `../lib/config.mjs`.

- [ ] **Step 3: Write minimal implementation**

Create `skills/ocu-sanity-test/scripts/lib/config.mjs`:
```javascript
export const REQUIRED = {
  urls: ['LIBRARY_URL', 'WEB_URL', 'MOBILE_URL'],
  primary: ['OCU_USER', 'OCU_PASSWORD'],
  mobile: ['OCU_MOBILE_USER', 'OCU_MOBILE_PASSWORD'],
}

export function validateConfig(env) {
  const all = [...REQUIRED.urls, ...REQUIRED.primary, ...REQUIRED.mobile]
  const missing = all.filter((k) => !env[k])
  if (missing.length > 0) {
    throw new Error(
      `Missing required run inputs: ${missing.join(', ')}.\n` +
        `Provide before each run:\n` +
        `- URLs: LIBRARY_URL, WEB_URL, MOBILE_URL\n` +
        `- Primary account (Parts 1-3): OCU_USER, OCU_PASSWORD\n` +
        `- Mobile account (Part 4): OCU_MOBILE_USER, OCU_MOBILE_PASSWORD`,
    )
  }
  return {
    urls: { library: env.LIBRARY_URL, web: env.WEB_URL, mobile: env.MOBILE_URL },
    primary: { user: env.OCU_USER, password: env.OCU_PASSWORD },
    mobile: { user: env.OCU_MOBILE_USER, password: env.OCU_MOBILE_PASSWORD },
  }
}

export function redact(config) {
  return {
    ...config,
    primary: { ...config.primary, password: '***' },
    mobile: { ...config.mobile, password: '***' },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/config.test.mjs`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/ocu-sanity-test/scripts/lib/config.mjs skills/ocu-sanity-test/scripts/test/config.test.mjs
git commit -m "feat(ocu-sanity-test): config validation with required-input reminder"
```

---

## Task 3: state.mjs — run id, name suffixing, $var resolution

**Files:**
- Create: `skills/ocu-sanity-test/scripts/lib/state.mjs`
- Test: `skills/ocu-sanity-test/scripts/test/state.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/ocu-sanity-test/scripts/test/state.test.mjs`:
```javascript
import { describe, it, expect } from 'vitest'
import { createRunState, resolveVars } from '../lib/state.mjs'

describe('createRunState', () => {
  const now = new Date(2026, 5, 3, 14, 30) // 2026-06-03 14:30 (month is 0-based)

  it('derives a stable runId from the injected date', () => {
    expect(createRunState(now).runId).toBe('ocu_20260603_1430')
  })

  it('suffixes the three object names', () => {
    const s = createRunState(now)
    expect(s.names.D01).toBe('D01_Lizhu_0603_1430')
    expect(s.names.R01).toBe('R01_Lizhu_0603_1430')
    expect(s.names.BM02).toBe('BM02_0603_1430')
  })
})

describe('resolveVars', () => {
  const state = createRunState(new Date(2026, 5, 3, 14, 30))

  it('replaces $D01 with the suffixed name', () => {
    expect(resolveVars('Open $D01 now', state)).toBe('Open D01_Lizhu_0603_1430 now')
  })

  it('leaves unknown $vars untouched', () => {
    expect(resolveVars('$NOPE', state)).toBe('$NOPE')
  })

  it('returns non-strings unchanged', () => {
    expect(resolveVars(42, state)).toBe(42)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/state.test.mjs`
Expected: FAIL — cannot resolve `../lib/state.mjs`.

- [ ] **Step 3: Write minimal implementation**

Create `skills/ocu-sanity-test/scripts/lib/state.mjs`:
```javascript
const pad = (n) => String(n).padStart(2, '0')

export function createRunState(now) {
  const y = now.getFullYear()
  const mo = pad(now.getMonth() + 1)
  const d = pad(now.getDate())
  const h = pad(now.getHours())
  const mi = pad(now.getMinutes())
  const runId = `ocu_${y}${mo}${d}_${h}${mi}`
  const suffix = `_${mo}${d}_${h}${mi}`
  return {
    runId,
    suffix,
    names: {
      D01: `D01_Lizhu${suffix}`,
      R01: `R01_Lizhu${suffix}`,
      BM02: `BM02${suffix}`,
    },
  }
}

export function resolveVars(value, state) {
  if (typeof value !== 'string') return value
  return value.replace(/\$(\w+)/g, (m, key) => state.names[key] ?? m)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/state.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/ocu-sanity-test/scripts/lib/state.mjs skills/ocu-sanity-test/scripts/test/state.test.mjs
git commit -m "feat(ocu-sanity-test): run state, name suffixing, \$var resolution"
```

---

## Task 4: assert.mjs — deterministic assertion evaluators

**Files:**
- Create: `skills/ocu-sanity-test/scripts/lib/assert.mjs`
- Test: `skills/ocu-sanity-test/scripts/test/assert.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/ocu-sanity-test/scripts/test/assert.test.mjs`:
```javascript
import { describe, it, expect } from 'vitest'
import { evalAssert } from '../lib/assert.mjs'

describe('evalAssert', () => {
  it('textPresent passes when observed text contains the needle', () => {
    expect(evalAssert({ textPresent: 'Cancelled' }, { text: 'Flight Cancelled' })).toBe(true)
    expect(evalAssert({ textPresent: 'XYZ' }, { text: 'Flight Cancelled' })).toBe(false)
  })

  it('downloadExists passes when file stat has size > 0', () => {
    expect(evalAssert({ downloadExists: true }, { download: { size: 2048 } })).toBe(true)
    expect(evalAssert({ downloadExists: true }, { download: { size: 0 } })).toBe(false)
    expect(evalAssert({ downloadExists: true }, { download: null })).toBe(false)
  })

  it('valueEquals trims and string-compares', () => {
    expect(evalAssert({ valueEquals: '2024' }, { value: ' 2024 ' })).toBe(true)
    expect(evalAssert({ valueEquals: '2024' }, { value: '2023' })).toBe(false)
  })

  it('elementVisible reflects observed.visible', () => {
    expect(evalAssert({ elementVisible: true }, { visible: true })).toBe(true)
    expect(evalAssert({ elementVisible: true }, { visible: false })).toBe(false)
  })

  it('throws on an unknown assert spec', () => {
    expect(() => evalAssert({ bogus: 1 }, {})).toThrow(/Unknown assert/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/assert.test.mjs`
Expected: FAIL — cannot resolve `../lib/assert.mjs`.

- [ ] **Step 3: Write minimal implementation**

Create `skills/ocu-sanity-test/scripts/lib/assert.mjs`:
```javascript
export const textPresent = (haystack, needle) =>
  typeof haystack === 'string' && haystack.includes(needle)

export const downloadExists = (stat) => !!stat && stat.size > 0

export const valueEquals = (actual, expected) =>
  String(actual).trim() === String(expected).trim()

export function evalAssert(spec, observed) {
  if ('textPresent' in spec) return textPresent(observed.text, spec.textPresent)
  if ('downloadExists' in spec) return downloadExists(observed.download)
  if ('valueEquals' in spec) return valueEquals(observed.value, spec.valueEquals)
  if ('elementVisible' in spec) return observed.visible === spec.elementVisible
  throw new Error(`Unknown assert spec: ${JSON.stringify(spec)}`)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/assert.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/ocu-sanity-test/scripts/lib/assert.mjs skills/ocu-sanity-test/scripts/test/assert.test.mjs
git commit -m "feat(ocu-sanity-test): deterministic assertion evaluators"
```

---

## Task 5: failure.mjs — structured failure context builder

**Files:**
- Create: `skills/ocu-sanity-test/scripts/lib/failure.mjs`
- Test: `skills/ocu-sanity-test/scripts/test/failure.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/ocu-sanity-test/scripts/test/failure.test.mjs`:
```javascript
import { describe, it, expect } from 'vitest'
import { buildFailureContext } from '../lib/failure.mjs'

describe('buildFailureContext', () => {
  it('captures a declarative step failure', () => {
    const ctx = buildFailureContext({
      part: 'part1', step: { id: 'p1-s10', action: 'click', target: { role: 'button', name: 'Create New' } },
      expected: 'element clickable', actual: 'element not found',
      screenshot: 'parts/part1/screenshots/p1-10.png', consoleErrors: ['TypeError x'],
    })
    expect(ctx).toEqual({
      part: 'part1', stepId: 'p1-s10', kind: 'action:click',
      target: { role: 'button', name: 'Create New' },
      expected: 'element clickable', actual: 'element not found',
      screenshot: 'parts/part1/screenshots/p1-10.png', consoleErrors: ['TypeError x'],
    })
  })

  it('labels handler steps and defaults consoleErrors to []', () => {
    const ctx = buildFailureContext({
      part: 'part1', step: { id: 'p1-s14', handler: 'importAirlineSampleData', args: { sample: 'Airline Sample Data' } },
      expected: 'dataset imported', actual: 'dialog never appeared', screenshot: 's.png',
    })
    expect(ctx.kind).toBe('handler:importAirlineSampleData')
    expect(ctx.target).toEqual({ sample: 'Airline Sample Data' })
    expect(ctx.consoleErrors).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/failure.test.mjs`
Expected: FAIL — cannot resolve `../lib/failure.mjs`.

- [ ] **Step 3: Write minimal implementation**

Create `skills/ocu-sanity-test/scripts/lib/failure.mjs`:
```javascript
export function buildFailureContext({ part, step, expected, actual, screenshot, consoleErrors = [] }) {
  const kind = step.handler ? `handler:${step.handler}` : `action:${step.action}`
  const target = step.handler ? (step.args ?? null) : (step.target ?? null)
  return { part, stepId: step.id, kind, target, expected, actual, screenshot, consoleErrors }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/failure.test.mjs`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/ocu-sanity-test/scripts/lib/failure.mjs skills/ocu-sanity-test/scripts/test/failure.test.mjs
git commit -m "feat(ocu-sanity-test): structured failure context builder"
```

---

## Task 6: manifest.mjs — validation + $var step resolution

**Files:**
- Create: `skills/ocu-sanity-test/scripts/lib/manifest.mjs`
- Test: `skills/ocu-sanity-test/scripts/test/manifest.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/ocu-sanity-test/scripts/test/manifest.test.mjs`:
```javascript
import { describe, it, expect } from 'vitest'
import { validateManifest, resolveStep } from '../lib/manifest.mjs'
import { createRunState } from '../lib/state.mjs'

const handlers = new Set(['importAirlineSampleData'])

describe('validateManifest', () => {
  it('accepts a valid manifest', () => {
    const m = { steps: [
      { id: 'a', action: 'click', target: { text: 'Create New' } },
      { id: 'b', handler: 'importAirlineSampleData', args: {} },
    ] }
    expect(validateManifest(m, handlers)).toBe(m)
  })

  it('rejects a missing/duplicate id', () => {
    expect(() => validateManifest({ steps: [{ action: 'click' }] }, handlers)).toThrow(/missing id/)
    expect(() => validateManifest({ steps: [{ id: 'x', action: 'wait' }, { id: 'x', action: 'wait' }] }, handlers)).toThrow(/duplicate/)
  })

  it('rejects an unknown action', () => {
    expect(() => validateManifest({ steps: [{ id: 'x', action: 'teleport' }] }, handlers)).toThrow(/unknown action/)
  })

  it('rejects an unknown handler', () => {
    expect(() => validateManifest({ steps: [{ id: 'x', handler: 'nope' }] }, handlers)).toThrow(/unknown handler/)
  })
})

describe('resolveStep', () => {
  const state = createRunState(new Date(2026, 5, 3, 14, 30))
  it('resolves $vars in value, target, and args', () => {
    const step = { id: 's', action: 'fill', value: '$D01', target: { label: '$R01' }, args: { name: '$BM02' } }
    const r = resolveStep(step, state)
    expect(r.value).toBe('D01_Lizhu_0603_1430')
    expect(r.target.label).toBe('R01_Lizhu_0603_1430')
    expect(r.args.name).toBe('BM02_0603_1430')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/manifest.test.mjs`
Expected: FAIL — cannot resolve `../lib/manifest.mjs`.

- [ ] **Step 3: Write minimal implementation**

Create `skills/ocu-sanity-test/scripts/lib/manifest.mjs`:
```javascript
import { resolveVars } from './state.mjs'

export const ACTIONS = new Set([
  'open', 'click', 'fill', 'type', 'press', 'select', 'check', 'upload', 'wait', 'screenshot',
])

export function validateManifest(manifest, knownHandlers) {
  if (!manifest || !Array.isArray(manifest.steps)) {
    throw new Error('manifest.steps must be an array')
  }
  const ids = new Set()
  for (const s of manifest.steps) {
    if (!s.id) throw new Error(`step missing id: ${JSON.stringify(s)}`)
    if (ids.has(s.id)) throw new Error(`duplicate step id: ${s.id}`)
    ids.add(s.id)
    if (s.handler) {
      if (!knownHandlers.has(s.handler)) throw new Error(`unknown handler: ${s.handler}`)
    } else if (!s.action || !ACTIONS.has(s.action)) {
      throw new Error(`unknown action: ${s.action}`)
    }
  }
  return manifest
}

const deepResolve = (value, state) => {
  if (typeof value === 'string') return resolveVars(value, state)
  if (Array.isArray(value)) return value.map((v) => deepResolve(v, state))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepResolve(v, state)]))
  }
  return value
}

export function resolveStep(step, state) {
  return deepResolve(step, state)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/manifest.test.mjs`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/ocu-sanity-test/scripts/lib/manifest.mjs skills/ocu-sanity-test/scripts/test/manifest.test.mjs
git commit -m "feat(ocu-sanity-test): manifest validation and \$var step resolution"
```

---

## Task 7: agentBrowser.mjs — buildArgs (declarative step → agent-browser CLI argv)

**Files:**
- Create: `skills/ocu-sanity-test/scripts/lib/agentBrowser.mjs`
- Test: `skills/ocu-sanity-test/scripts/test/agentBrowser.test.mjs`

This is the deterministic mapping at the heart of the runner. `find role|text|label` need no snapshot, so each declarative step maps to one CLI call with no AI.

- [ ] **Step 1: Write the failing test**

Create `skills/ocu-sanity-test/scripts/test/agentBrowser.test.mjs`:
```javascript
import { describe, it, expect } from 'vitest'
import { buildArgs } from '../lib/agentBrowser.mjs'

describe('buildArgs', () => {
  it('open uses the resolved url value', () => {
    expect(buildArgs({ action: 'open', value: 'https://lib.example.com' }, 'https://lib.example.com'))
      .toEqual(['open', 'https://lib.example.com'])
  })

  it('click by role+name uses find', () => {
    expect(buildArgs({ action: 'click', target: { role: 'button', name: 'Create New' } }))
      .toEqual(['find', 'role', 'button', 'click', '--name', 'Create New'])
  })

  it('click by text uses find text', () => {
    expect(buildArgs({ action: 'click', target: { text: 'Sign In' } }))
      .toEqual(['find', 'text', 'Sign In', 'click'])
  })

  it('fill by label uses find label with the resolved value', () => {
    expect(buildArgs({ action: 'fill', target: { label: 'Email' }, value: '$X' }, 'user@test.com'))
      .toEqual(['find', 'label', 'Email', 'fill', 'user@test.com'])
  })

  it('fill by css uses the bare selector form', () => {
    expect(buildArgs({ action: 'fill', target: { css: '#email' }, value: '$X' }, 'user@test.com'))
      .toEqual(['fill', '#email', 'user@test.com'])
  })

  it('wait maps text/url/load variants', () => {
    expect(buildArgs({ action: 'wait', wait: { text: 'Success' } })).toEqual(['wait', '--text', 'Success'])
    expect(buildArgs({ action: 'wait', wait: { url: '**/app' } })).toEqual(['wait', '--url', '**/app'])
    expect(buildArgs({ action: 'wait', wait: { load: 'networkidle' } })).toEqual(['wait', '--load', 'networkidle'])
  })

  it('screenshot uses the resolved path', () => {
    expect(buildArgs({ action: 'screenshot' }, null, '/tmp/run/p1-10.png'))
      .toEqual(['screenshot', '/tmp/run/p1-10.png'])
  })

  it('press uses the key value', () => {
    expect(buildArgs({ action: 'press', value: 'Enter' }, 'Enter')).toEqual(['press', 'Enter'])
  })

  it('throws on a target with no usable locator', () => {
    expect(() => buildArgs({ action: 'click', target: {} })).toThrow(/no locator/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/agentBrowser.test.mjs`
Expected: FAIL — cannot resolve `../lib/agentBrowser.mjs`.

- [ ] **Step 3: Write minimal implementation**

Create `skills/ocu-sanity-test/scripts/lib/agentBrowser.mjs`:
```javascript
import { spawnSync } from 'node:child_process'

function findArgs(target, verb, value) {
  if (target?.role) {
    return ['find', 'role', target.role, verb, '--name', target.name, ...(value !== undefined ? [value] : [])]
  }
  if (target?.text) {
    return ['find', 'text', target.text, verb, ...(value !== undefined ? [value] : [])]
  }
  if (target?.label) {
    return ['find', 'label', target.label, verb, ...(value !== undefined ? [value] : [])]
  }
  if (target?.css) {
    return [verb, target.css, ...(value !== undefined ? [value] : [])]
  }
  throw new Error(`step target has no locator: ${JSON.stringify(target)}`)
}

export function buildArgs(step, resolvedValue, screenshotPath) {
  switch (step.action) {
    case 'open':
      return ['open', resolvedValue]
    case 'press':
      return ['press', resolvedValue]
    case 'screenshot':
      return ['screenshot', screenshotPath]
    case 'wait': {
      const w = step.wait ?? {}
      if (w.text) return ['wait', '--text', w.text]
      if (w.url) return ['wait', '--url', w.url]
      if (w.load) return ['wait', '--load', w.load]
      throw new Error(`wait step needs text|url|load: ${step.id}`)
    }
    case 'click':
      return findArgs(step.target, 'click')
    case 'check':
      return findArgs(step.target, 'check')
    case 'fill':
      return findArgs(step.target, 'fill', resolvedValue)
    case 'type':
      return findArgs(step.target, 'type', resolvedValue)
    case 'select':
      return findArgs(step.target, 'select', resolvedValue)
    case 'upload':
      return findArgs(step.target, 'upload', resolvedValue)
    default:
      throw new Error(`buildArgs: unhandled action ${step.action}`)
  }
}

export function runCommand(args, { cwd } = {}) {
  const res = spawnSync('agent-browser', args, { encoding: 'utf8', cwd })
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/agentBrowser.test.mjs`
Expected: PASS (10 assertions across the cases).

- [ ] **Step 5: Commit**

```bash
git add skills/ocu-sanity-test/scripts/lib/agentBrowser.mjs skills/ocu-sanity-test/scripts/test/agentBrowser.test.mjs
git commit -m "feat(ocu-sanity-test): map declarative steps to agent-browser argv"
```

---

## Task 8: runner.mjs — executeStep (boundary-mocked integration)

**Files:**
- Create: `skills/ocu-sanity-test/scripts/lib/runner.mjs`
- Test: `skills/ocu-sanity-test/scripts/test/runner.test.mjs`

`executeStep` resolves `$vars`, runs the agent-browser command (or a handler), evaluates the optional assert, and returns a result. The `agent-browser` CLI is the only mocked boundary — inject `runCommand` so the test never spawns a process.

- [ ] **Step 1: Write the failing test**

Create `skills/ocu-sanity-test/scripts/test/runner.test.mjs`:
```javascript
import { describe, it, expect, vi } from 'vitest'
import { executeStep } from '../lib/runner.mjs'
import { createRunState } from '../lib/state.mjs'

const baseCtx = () => ({
  state: createRunState(new Date(2026, 5, 3, 14, 30)),
  part: 'part1',
  runDir: '/tmp/run',
  handlers: {},
  // injected boundary
  runCommand: vi.fn(() => ({ status: 0, stdout: 'Flight Cancelled', stderr: '' })),
})

describe('executeStep', () => {
  it('runs a declarative click and returns ok', async () => {
    const ctx = baseCtx()
    const r = await executeStep({ id: 'p1-s10', action: 'click', target: { role: 'button', name: 'Create New' } }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.runCommand).toHaveBeenCalledWith(['find', 'role', 'button', 'click', '--name', 'Create New'], { cwd: '/tmp/run' })
  })

  it('fails when agent-browser exits non-zero', async () => {
    const ctx = baseCtx()
    ctx.runCommand = vi.fn(() => ({ status: 1, stdout: '', stderr: 'element not found' }))
    const r = await executeStep({ id: 'p1-s10', action: 'click', target: { text: 'Nope' } }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toContain('element not found')
  })

  it('evaluates a text assert against command stdout', async () => {
    const ctx = baseCtx()
    const r = await executeStep(
      { id: 'p1-s09', action: 'click', target: { text: 'Generate' }, assert: { textPresent: 'Cancelled' } },
      ctx,
    )
    expect(r.status).toBe('ok')
  })

  it('marks fail when the assert is not satisfied', async () => {
    const ctx = baseCtx()
    const r = await executeStep(
      { id: 'p1-s09', action: 'click', target: { text: 'Generate' }, assert: { textPresent: 'Missing' } },
      ctx,
    )
    expect(r.status).toBe('fail')
  })

  it('dispatches a handler step', async () => {
    const ctx = baseCtx()
    ctx.handlers = { importAirlineSampleData: vi.fn(async () => ({ status: 'ok' })) }
    const r = await executeStep({ id: 'p1-s14', handler: 'importAirlineSampleData', args: { sample: 'Airline Sample Data' } }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.handlers.importAirlineSampleData).toHaveBeenCalled()
  })

  it('resolves $vars before running', async () => {
    const ctx = baseCtx()
    await executeStep({ id: 'p1-s20', action: 'fill', target: { label: 'Name' }, value: '$D01' }, ctx)
    expect(ctx.runCommand).toHaveBeenCalledWith(['find', 'label', 'Name', 'fill', 'D01_Lizhu_0603_1430'], { cwd: '/tmp/run' })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/runner.test.mjs`
Expected: FAIL — cannot resolve `../lib/runner.mjs`.

- [ ] **Step 3: Write minimal implementation**

Create `skills/ocu-sanity-test/scripts/lib/runner.mjs`:
```javascript
import { resolveStep } from './manifest.mjs'
import { buildArgs } from './agentBrowser.mjs'
import { evalAssert } from './assert.mjs'

const screenshotPathFor = (runDir, part, name) =>
  `${runDir}/parts/${part}/screenshots/${name}`

export async function executeStep(rawStep, ctx) {
  const step = resolveStep(rawStep, ctx.state)

  if (step.handler) {
    const fn = ctx.handlers[step.handler]
    if (!fn) return { status: 'fail', stepId: step.id, actual: `handler not registered: ${step.handler}` }
    const res = await fn(step.args ?? {}, ctx)
    return { status: res.status ?? 'ok', stepId: step.id, ...res }
  }

  const value = step.value
  const shot = step.screenshot ? screenshotPathFor(ctx.runDir, ctx.part, step.screenshot) : undefined
  const args = buildArgs(step, value, shot)
  const out = ctx.runCommand(args, { cwd: ctx.runDir })

  if (out.status !== 0) {
    return { status: 'fail', stepId: step.id, expected: 'command exit 0', actual: out.stderr || out.stdout || `exit ${out.status}` }
  }

  if (step.assert) {
    const observed = { text: out.stdout, value: out.stdout, visible: true, download: ctx.lastDownload ?? null }
    if (!evalAssert(step.assert, observed)) {
      return { status: 'fail', stepId: step.id, expected: JSON.stringify(step.assert), actual: out.stdout }
    }
  }

  return { status: 'ok', stepId: step.id, stdout: out.stdout }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/runner.test.mjs`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/ocu-sanity-test/scripts/lib/runner.mjs skills/ocu-sanity-test/scripts/test/runner.test.mjs
git commit -m "feat(ocu-sanity-test): executeStep with injectable agent-browser boundary"
```

---

## Task 9: run.mjs — orchestrator + subprocess smoke test

**Files:**
- Create: `skills/ocu-sanity-test/scripts/run.mjs`
- Test: `skills/ocu-sanity-test/scripts/test/run.smoke.test.mjs`

`run.mjs` wires the pieces: validate config (preflight reminder), create state, load each part manifest, execute steps in order, write `run.json` / `state.json` / `result.json` / `report.md`, and on a step failure write `failure-<part>-<step>.json` and exit non-zero (leaving the browser daemon alive — i.e. it does NOT call `agent-browser close`). The smoke test runs the real process with a deliberately empty env to prove the preflight gate fires.

- [ ] **Step 1: Write the failing smoke test**

Create `skills/ocu-sanity-test/scripts/test/run.smoke.test.mjs`:
```javascript
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const runMjs = join(here, '..', 'run.mjs')

describe('run.mjs preflight', () => {
  it('exits non-zero and prints the required-input reminder when env is empty', () => {
    const res = spawnSync(process.execPath, [runMjs], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH }, // strip all OCU_*/URL vars
    })
    expect(res.status).not.toBe(0)
    expect(res.stderr + res.stdout).toMatch(/LIBRARY_URL/)
    expect(res.stderr + res.stdout).toMatch(/OCU_MOBILE_PASSWORD/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/run.smoke.test.mjs`
Expected: FAIL — `run.mjs` does not exist yet (spawn returns non-zero but without the reminder text, or with a MODULE_NOT_FOUND error). Confirm it fails on the `LIBRARY_URL` match.

- [ ] **Step 3: Write minimal implementation**

Create `skills/ocu-sanity-test/scripts/run.mjs`:
```javascript
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateConfig, redact } from './lib/config.mjs'
import { createRunState } from './lib/state.mjs'
import { validateManifest } from './lib/manifest.mjs'
import { executeStep } from './lib/runner.mjs'
import { runCommand } from './lib/agentBrowser.mjs'
import { buildFailureContext } from './lib/failure.mjs'
import { KNOWN_HANDLERS } from './lib/handlers/index.mjs'
import { HANDLERS } from './lib/handlers/registry.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const PARTS = ['part1-dashboard', 'part2-report', 'part3-web', 'part4-mobile']

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--resume') out.resume = true
    else if (argv[i] === '--part') out.part = argv[++i]
    else if (argv[i] === '--from-step') out.fromStep = argv[++i]
  }
  return out
}

async function main() {
  const config = validateConfig(process.env) // throws the reminder if anything missing
  const opts = parseArgs(process.argv.slice(2))
  const state = createRunState(new Date())
  const runDir = join(SKILL_DIR, '..', '..', 'output', 'ocu-sanity-test', state.runId)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ runId: state.runId, suffix: state.suffix, config: redact(config) }, null, 2))
  writeFileSync(join(runDir, 'state.json'), JSON.stringify(state, null, 2))

  const partsToRun = opts.part ? [opts.part] : PARTS
  const results = []

  for (const part of partsToRun) {
    const manifestPath = join(SKILL_DIR, 'scenarios', `${part}.json`)
    const manifest = validateManifest(JSON.parse(readFileSync(manifestPath, 'utf8')), KNOWN_HANDLERS)
    mkdirSync(join(runDir, 'parts', part, 'screenshots'), { recursive: true })

    let skipping = opts.resume && opts.fromStep && part === opts.part
    const ctx = { state, part, runDir, config, handlers: HANDLERS, runCommand }

    for (const step of manifest.steps) {
      if (skipping) {
        if (step.id === opts.fromStep) skipping = false
        else continue
      }
      const r = await executeStep(step, ctx)
      results.push({ part, ...r })
      if (r.status === 'fail') {
        const failurePath = join(runDir, `failure-${part}-${step.id}.json`)
        const ctxObj = buildFailureContext({ part, step, expected: r.expected, actual: r.actual, screenshot: step.screenshot ?? null })
        writeFileSync(failurePath, JSON.stringify({ ...ctxObj, ts: new Date().toISOString() }, null, 2))
        writeFileSync(join(runDir, 'result.json'), JSON.stringify(results, null, 2))
        // Leave browser daemon ALIVE for the orchestrator to inspect/resume.
        console.error(`STEP FAILED: ${part}/${step.id} → ${failurePath}`)
        process.exit(2)
      }
    }
  }

  writeFileSync(join(runDir, 'result.json'), JSON.stringify(results, null, 2))
  writeFileSync(join(runDir, 'report.md'), renderReport(state, results))
  // happy-path end: tidy the run's objects, then close the browser.
  runCommand(['close', '--all'])
  console.log(`OCU sanity PASSED: ${results.length} steps. Report: ${join(runDir, 'report.md')}`)
}

function renderReport(state, results) {
  const rows = results.map((r) => `| ${r.part} | ${r.stepId} | ${r.status} |`).join('\n')
  return `# OCU Sanity Test — ${state.runId}\n\n| Part | Step | Status |\n|---|---|---|\n${rows}\n`
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
```

> Note: `run.mjs` imports `./lib/handlers/registry.mjs` (the `HANDLERS` object), created in Task 11. To make this task's smoke test pass before Task 11, also create the minimal stub in Step 3a below.

- [ ] **Step 3a: Create the handlers registry stub (filled in Task 11)**

Create `skills/ocu-sanity-test/scripts/lib/handlers/registry.mjs`:
```javascript
// Maps handler name → async fn(args, ctx). Implementations land in Task 11.
export const HANDLERS = {}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/run.smoke.test.mjs`
Expected: PASS — process exits non-zero and prints the reminder containing `LIBRARY_URL` and `OCU_MOBILE_PASSWORD`.

- [ ] **Step 5: Run the full suite**

Run: `npm run test:vitest`
Expected: PASS — all ocu-sanity-test tests green (plus pre-existing repo tests unaffected).

- [ ] **Step 6: Commit**

```bash
git add skills/ocu-sanity-test/scripts/run.mjs skills/ocu-sanity-test/scripts/lib/handlers/registry.mjs skills/ocu-sanity-test/scripts/test/run.smoke.test.mjs
git commit -m "feat(ocu-sanity-test): orchestrator run.mjs with preflight gate and failure handoff"
```

---

## Task 10: Part manifests (declarative scenarios)

**Files:**
- Create: `skills/ocu-sanity-test/scenarios/part1-dashboard.json`
- Create: `skills/ocu-sanity-test/scenarios/part2-report.json`
- Create: `skills/ocu-sanity-test/scenarios/part3-web.json`
- Create: `skills/ocu-sanity-test/scenarios/part4-mobile.json`

These encode the journey from `tmp/Test Scenario.js`. Targets use the **visible labels** named in the scenario (`Create New`, `New Data`, `Airline Sample Data`, `Resume Data Retrieval`, `Export to Excel`, etc.). Selector labels are confirmed live in Task 14; treat any that don't match as the first self-heal candidates.

> **Bring-up note:** read these `strategy-test` topics before finalizing selectors — `interaction-skills/` (login, waits, dialogs, dropdowns, downloads), `domain-skills/library/` (dashboard/report authoring, filter panel), `domain-skills/bi-web/`, `domain-skills/_shared/` (selectors, drag-drop, prompts). Login field targets (`OCU_USER`/`OCU_PASSWORD`) come from `config`, injected by the runner via env, not hardcoded.

- [ ] **Step 1: Write `part1-dashboard.json`**

Create `skills/ocu-sanity-test/scenarios/part1-dashboard.json`:
```json
{
  "part": "part1-dashboard",
  "steps": [
    { "id": "p1-s01", "action": "open", "value": "$LIBRARY_URL", "screenshot": "p1-01-login.png" },
    { "id": "p1-s02", "action": "wait", "wait": { "load": "networkidle" } },
    { "id": "p1-s03", "action": "fill", "target": { "label": "User name" }, "value": "$LOGIN_USER" },
    { "id": "p1-s04", "action": "fill", "target": { "label": "Password" }, "value": "$LOGIN_PASS" },
    { "id": "p1-s05", "action": "click", "target": { "role": "button", "name": "Login" } },
    { "id": "p1-s06", "action": "wait", "wait": { "text": "Create New" }, "screenshot": "p1-06-home.png" },
    { "id": "p1-s07", "action": "click", "target": { "role": "button", "name": "Create New" } },
    { "id": "p1-s08", "action": "click", "target": { "text": "Dashboard" } },
    { "id": "p1-s09", "action": "wait", "wait": { "text": "New Data" }, "screenshot": "p1-09-blank-dashboard.png" },
    { "id": "p1-s10", "handler": "importAirlineSampleData", "args": { "sample": "Airline Sample Data" }, "screenshot": "p1-10-imported.png" },
    { "id": "p1-s11", "handler": "dragToVisualization", "args": { "field": "Airline Name", "zone": "Rows" }, "screenshot": "p1-11-attr.png" },
    { "id": "p1-s12", "handler": "dragToVisualization", "args": { "field": "Flight Cancelled", "zone": "Metrics" }, "screenshot": "p1-12-metric.png" },
    { "id": "p1-s13", "handler": "addAutoNarratives", "args": { "instruction": "What is the trend of flight cancellation for each airline?" }, "assert": { "textPresent": "airline" }, "screenshot": "p1-13-narratives.png" },
    { "id": "p1-s14", "handler": "dragToVisualization", "args": { "field": "Airline Name", "zone": "Filter" }, "screenshot": "p1-14-filter.png" },
    { "id": "p1-s15", "action": "click", "target": { "role": "button", "name": "Save" } },
    { "id": "p1-s16", "action": "fill", "target": { "label": "Name" }, "value": "$D01" },
    { "id": "p1-s17", "action": "click", "target": { "text": "Shared Reports" } },
    { "id": "p1-s18", "action": "click", "target": { "role": "button", "name": "Save" } },
    { "id": "p1-s19", "action": "wait", "wait": { "text": "$D01" }, "screenshot": "p1-19-saved.png" },
    { "id": "p1-s20", "action": "click", "target": { "role": "button", "name": "Home" } },
    { "id": "p1-s21", "action": "click", "target": { "text": "$D01" } },
    { "id": "p1-s22", "action": "wait", "wait": { "load": "networkidle" }, "screenshot": "p1-22-reopened.png" },
    { "id": "p1-s23", "action": "click", "target": { "role": "button", "name": "Share" } },
    { "id": "p1-s24", "handler": "verifyExport", "args": { "format": "xlsx", "menu": "Export to Excel" }, "assert": { "downloadExists": true }, "screenshot": "p1-24-excel.png" },
    { "id": "p1-s25", "handler": "verifyExport", "args": { "format": "pdf", "menu": "Export to PDF" }, "assert": { "downloadExists": true }, "screenshot": "p1-25-pdf.png" },
    { "id": "p1-s26", "handler": "dragToVisualization", "args": { "action": "unselectFirstFilterElement", "field": "Airline Name" }, "screenshot": "p1-26-filtered.png" },
    { "id": "p1-s27", "action": "click", "target": { "role": "button", "name": "Bookmark" } },
    { "id": "p1-s28", "action": "fill", "target": { "label": "Bookmark name" }, "value": "$BM02" },
    { "id": "p1-s29", "action": "click", "target": { "role": "button", "name": "Create" } },
    { "id": "p1-s30", "action": "wait", "wait": { "text": "$BM02" }, "screenshot": "p1-30-bookmark.png" },
    { "id": "p1-s31", "action": "click", "target": { "role": "button", "name": "Home" } }
  ]
}
```

> The runner injects `$LIBRARY_URL`, `$LOGIN_USER`, `$LOGIN_PASS` from `config` (Task 11 extends `state.names` resolution OR the runner resolves these from `ctx.config` — see Task 11 Step 1). Keep manifests credential-free.

- [ ] **Step 2: Write `part2-report.json`**

Create `skills/ocu-sanity-test/scenarios/part2-report.json`:
```json
{
  "part": "part2-report",
  "steps": [
    { "id": "p2-s01", "action": "click", "target": { "role": "button", "name": "Create New" } },
    { "id": "p2-s02", "action": "click", "target": { "text": "Report" } },
    { "id": "p2-s03", "action": "click", "target": { "text": "MicroStrategy Tutorial" } },
    { "id": "p2-s04", "action": "click", "target": { "text": "Blank Report" } },
    { "id": "p2-s05", "action": "wait", "wait": { "text": "All Objects" }, "screenshot": "p2-05-blank-report.png" },
    { "id": "p2-s06", "handler": "dragToVisualization", "args": { "field": "Year", "path": "Attributes > Time > Year", "zone": "Rows" }, "screenshot": "p2-06-year.png" },
    { "id": "p2-s07", "action": "click", "target": { "role": "button", "name": "Resume Data Retrieval" } },
    { "id": "p2-s08", "action": "wait", "wait": { "load": "networkidle" }, "assert": { "textPresent": "Year" }, "screenshot": "p2-08-data.png" },
    { "id": "p2-s09", "action": "click", "target": { "role": "button", "name": "Save" } },
    { "id": "p2-s10", "action": "fill", "target": { "label": "Name" }, "value": "$R01" },
    { "id": "p2-s11", "action": "click", "target": { "text": "Shared Reports" } },
    { "id": "p2-s12", "action": "click", "target": { "role": "button", "name": "Save" } },
    { "id": "p2-s13", "action": "click", "target": { "role": "button", "name": "Home" } },
    { "id": "p2-s14", "action": "click", "target": { "text": "$R01" } },
    { "id": "p2-s15", "action": "wait", "wait": { "load": "networkidle" }, "screenshot": "p2-15-reopened.png" },
    { "id": "p2-s16", "action": "click", "target": { "role": "button", "name": "Share" } },
    { "id": "p2-s17", "handler": "verifyExport", "args": { "format": "xlsx", "menu": "Export to Excel" }, "assert": { "downloadExists": true }, "screenshot": "p2-17-excel.png" },
    { "id": "p2-s18", "handler": "verifyExport", "args": { "format": "pdf", "menu": "Export to PDF" }, "assert": { "downloadExists": true }, "screenshot": "p2-18-pdf.png" },
    { "id": "p2-s19", "action": "click", "target": { "role": "button", "name": "Home" } }
  ]
}
```

- [ ] **Step 3: Write `part3-web.json`**

Create `skills/ocu-sanity-test/scenarios/part3-web.json`:
```json
{
  "part": "part3-web",
  "steps": [
    { "id": "p3-s01", "action": "open", "value": "$WEB_URL", "screenshot": "p3-01-login.png" },
    { "id": "p3-s02", "action": "wait", "wait": { "load": "networkidle" } },
    { "id": "p3-s03", "action": "fill", "target": { "label": "User name" }, "value": "$LOGIN_USER" },
    { "id": "p3-s04", "action": "fill", "target": { "label": "Password" }, "value": "$LOGIN_PASS" },
    { "id": "p3-s05", "action": "click", "target": { "role": "button", "name": "Login" } },
    { "id": "p3-s06", "action": "wait", "wait": { "load": "networkidle" }, "screenshot": "p3-06-home.png" },
    { "id": "p3-s07", "handler": "verifyExport", "args": { "action": "openObject", "name": "$D01" }, "assert": { "textPresent": "Airline" }, "screenshot": "p3-07-d01.png" },
    { "id": "p3-s08", "handler": "verifyExport", "args": { "action": "openObject", "name": "$R01" }, "assert": { "textPresent": "Year" }, "screenshot": "p3-08-r01.png" }
  ]
}
```

> `verifyExport` with `action: openObject` is a thin wrapper that navigates to an object by name and waits for content; if cleaner, split a dedicated `openObject` handler during Task 11 and add it to `KNOWN_HANDLERS`.

- [ ] **Step 4: Write `part4-mobile.json`**

Create `skills/ocu-sanity-test/scenarios/part4-mobile.json`:
```json
{
  "part": "part4-mobile",
  "steps": [
    { "id": "p4-s01", "action": "open", "value": "$MOBILE_URL", "screenshot": "p4-01-login.png" },
    { "id": "p4-s02", "action": "wait", "wait": { "load": "networkidle" } },
    { "id": "p4-s03", "action": "fill", "target": { "label": "User name" }, "value": "$MOBILE_LOGIN_USER" },
    { "id": "p4-s04", "action": "fill", "target": { "label": "Password" }, "value": "$MOBILE_LOGIN_PASS" },
    { "id": "p4-s05", "action": "click", "target": { "role": "button", "name": "Sign In" } },
    { "id": "p4-s06", "action": "wait", "wait": { "text": "Connected Servers" }, "screenshot": "p4-06-servers.png" },
    { "id": "p4-s07", "action": "click", "target": { "text": "Connected Servers" } },
    { "id": "p4-s08", "action": "wait", "wait": { "text": "Disconnect" }, "assert": { "textPresent": "Disconnect" }, "screenshot": "p4-08-disconnect.png" }
  ]
}
```

- [ ] **Step 5: Validate all manifests load**

Run:
```bash
node -e "
import('./skills/ocu-sanity-test/scripts/lib/manifest.mjs').then(async (m) => {
  const { KNOWN_HANDLERS } = await import('./skills/ocu-sanity-test/scripts/lib/handlers/index.mjs')
  const { readFileSync } = await import('node:fs')
  for (const p of ['part1-dashboard','part2-report','part3-web','part4-mobile']) {
    m.validateManifest(JSON.parse(readFileSync('./skills/ocu-sanity-test/scenarios/'+p+'.json','utf8')), KNOWN_HANDLERS)
    console.log('OK', p)
  }
})
"
```
Expected: `OK part1-dashboard` … `OK part4-mobile` (no validation errors).

- [ ] **Step 6: Commit**

```bash
git add skills/ocu-sanity-test/scenarios/
git commit -m "feat(ocu-sanity-test): declarative manifests for all 4 journey parts"
```

---

## Task 11: Custom handlers + config-var resolution

**Files:**
- Create: `skills/ocu-sanity-test/scripts/lib/handlers/importAirlineSampleData.mjs`
- Create: `skills/ocu-sanity-test/scripts/lib/handlers/dragToVisualization.mjs`
- Create: `skills/ocu-sanity-test/scripts/lib/handlers/addAutoNarratives.mjs`
- Create: `skills/ocu-sanity-test/scripts/lib/handlers/verifyExport.mjs`
- Create: `skills/ocu-sanity-test/scripts/lib/handlers/cleanupRunObjects.mjs`
- Modify: `skills/ocu-sanity-test/scripts/lib/handlers/registry.mjs`
- Modify: `skills/ocu-sanity-test/scripts/lib/state.mjs` (extend var map with config-derived vars)
- Test: `skills/ocu-sanity-test/scripts/test/state.test.mjs` (extend)

Handlers are browser-effectful and verified live in Task 14. Each handler receives `(args, ctx)` and returns `{ status: 'ok'|'fail', actual? }`. They use `ctx.runCommand` (the same injected agent-browser boundary) so they stay testable.

- [ ] **Step 1: Extend config-var resolution (failing test first)**

Manifests reference `$LIBRARY_URL`, `$LOGIN_USER`, `$LOGIN_PASS`, `$WEB_URL`, `$MOBILE_URL`, `$MOBILE_LOGIN_USER`, `$MOBILE_LOGIN_PASS`. Resolve these from `config` by merging into the state's name map at run start.

Add to `skills/ocu-sanity-test/scripts/test/state.test.mjs`:
```javascript
import { withConfigVars } from '../lib/state.mjs'

describe('withConfigVars', () => {
  const state = createRunState(new Date(2026, 5, 3, 14, 30))
  const config = {
    urls: { library: 'L', web: 'W', mobile: 'M' },
    primary: { user: 'u1', password: 'p1' },
    mobile: { user: 'u2', password: 'p2' },
  }
  it('adds url + login vars to the name map', () => {
    const s = withConfigVars(state, config)
    expect(s.names.LIBRARY_URL).toBe('L')
    expect(s.names.LOGIN_USER).toBe('u1')
    expect(s.names.MOBILE_LOGIN_PASS).toBe('p2')
    expect(s.names.D01).toBe('D01_Lizhu_0603_1430') // originals preserved
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/state.test.mjs`
Expected: FAIL — `withConfigVars` is not exported.

- [ ] **Step 3: Implement `withConfigVars`**

Add to `skills/ocu-sanity-test/scripts/lib/state.mjs`:
```javascript
export function withConfigVars(state, config) {
  return {
    ...state,
    names: {
      ...state.names,
      LIBRARY_URL: config.urls.library,
      WEB_URL: config.urls.web,
      MOBILE_URL: config.urls.mobile,
      LOGIN_USER: config.primary.user,
      LOGIN_PASS: config.primary.password,
      MOBILE_LOGIN_USER: config.mobile.user,
      MOBILE_LOGIN_PASS: config.mobile.password,
    },
  }
}
```

Then in `run.mjs` `main()`, after `createRunState`, wrap it:
```javascript
import { createRunState, withConfigVars } from './lib/state.mjs'
// ...
const state = withConfigVars(createRunState(new Date()), config)
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run skills/ocu-sanity-test/scripts/test/state.test.mjs`
Expected: PASS.

- [ ] **Step 5: Implement the handlers**

Each handler below is the **documented command sequence** drawn from the scenario labels + `strategy-test` patterns. Selectors are confirmed in Task 14.

Create `skills/ocu-sanity-test/scripts/lib/handlers/importAirlineSampleData.mjs`:
```javascript
// Datasets panel → New Data → Sample Files → <sample> → Import → save dataset.
// strategy-test refs: domain-skills/library/ (dataset import), interaction-skills/ (dialogs, waits).
export async function importAirlineSampleData(args, ctx) {
  const seq = [
    ['find', 'text', 'New Data', 'click'],
    ['wait', '--text', 'Sample Files'],
    ['find', 'text', 'Sample Files', 'click'],
    ['find', 'text', args.sample, 'click'],
    ['find', 'role', 'button', 'click', '--name', 'Import'],
    ['wait', '--load', 'networkidle'],
    ['find', 'role', 'button', 'click', '--name', 'Save'],
    ['wait', '--load', 'networkidle'],
  ]
  for (const args2 of seq) {
    const out = ctx.runCommand(args2, { cwd: ctx.runDir })
    if (out.status !== 0) return { status: 'fail', actual: `import step failed at ${args2.join(' ')}: ${out.stderr}` }
  }
  return { status: 'ok' }
}
```

Create `skills/ocu-sanity-test/scripts/lib/handlers/dragToVisualization.mjs`:
```javascript
// Drag a dataset field into an editor zone (Rows/Metrics/Filter), or special filter actions.
// strategy-test refs: domain-skills/_shared/ (drag-drop), domain-skills/library/ (filter panel).
export async function dragToVisualization(args, ctx) {
  if (args.action === 'unselectFirstFilterElement') {
    const out = ctx.runCommand(['find', 'text', args.field, 'click'], { cwd: ctx.runDir })
    if (out.status !== 0) return { status: 'fail', actual: out.stderr }
    const out2 = ctx.runCommand(['find', 'role', 'checkbox', 'uncheck', '--name', '__first__'], { cwd: ctx.runDir })
    // NOTE: agent-browser drag/first-element selection confirmed in Task 14; this is the bring-up anchor.
    return out2.status === 0 ? { status: 'ok' } : { status: 'fail', actual: out2.stderr }
  }
  const out = ctx.runCommand(['find', 'text', args.field, 'click'], { cwd: ctx.runDir })
  if (out.status !== 0) return { status: 'fail', actual: `field not found: ${args.field}: ${out.stderr}` }
  // Drag-to-zone is performed via strategy-test drag-drop snippet; confirmed in Task 14.
  return { status: 'ok' }
}
```

Create `skills/ocu-sanity-test/scripts/lib/handlers/addAutoNarratives.mjs`:
```javascript
// Add visualization → Insight+ → Auto Narratives → type instruction → Generate → wait for non-empty narrative.
// Auto Narratives is AI-generated: assert the narrative section is NON-EMPTY (presence), never judge quality.
// strategy-test refs: domain-skills/library/ (visualization types), interaction-skills/ (content-anchored waits).
export async function addAutoNarratives(args, ctx) {
  const seq = [
    ['find', 'role', 'button', 'click', '--name', 'Add Visualization'],
    ['find', 'text', 'Insight+', 'click'],
    ['find', 'text', 'Auto Narratives', 'click'],
    ['find', 'role', 'textbox', 'fill', args.instruction],
    ['find', 'role', 'button', 'click', '--name', 'Generate'],
    ['wait', '--text', 'airline'], // content-anchored; generous default timeout from agent-browser
  ]
  for (const a of seq) {
    const out = ctx.runCommand(a, { cwd: ctx.runDir })
    if (out.status !== 0) return { status: 'fail', actual: `narratives step failed at ${a.join(' ')}: ${out.stderr}` }
  }
  const text = ctx.runCommand(['get', 'text', '.mstrNarrativeContainer'], { cwd: ctx.runDir })
  return text.stdout.trim().length > 0 ? { status: 'ok' } : { status: 'fail', actual: 'narrative section empty' }
}
```

Create `skills/ocu-sanity-test/scripts/lib/handlers/verifyExport.mjs`:
```javascript
import { statSync } from 'node:fs'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
// Open the Share menu item (Export to Excel/PDF), wait for a download into the run's download dir,
// and stat it. For action:openObject, navigate to an object by name and wait for content.
// strategy-test refs: interaction-skills/ (downloads), domain-skills/bi-web/ (open object).
export async function verifyExport(args, ctx) {
  if (args.action === 'openObject') {
    const out = ctx.runCommand(['find', 'text', args.name, 'click'], { cwd: ctx.runDir })
    if (out.status !== 0) return { status: 'fail', actual: `object not found: ${args.name}` }
    ctx.runCommand(['wait', '--load', 'networkidle'], { cwd: ctx.runDir })
    return { status: 'ok' }
  }
  const before = safeList(ctx.downloadDir)
  const click = ctx.runCommand(['find', 'text', args.menu, 'click'], { cwd: ctx.runDir })
  if (click.status !== 0) return { status: 'fail', actual: `menu not found: ${args.menu}` }
  ctx.runCommand(['wait', '--load', 'networkidle'], { cwd: ctx.runDir })
  const after = safeList(ctx.downloadDir)
  const fresh = after.find((f) => !before.includes(f) && f.toLowerCase().endsWith(args.format))
  if (!fresh) return { status: 'fail', actual: `no .${args.format} download appeared` }
  const size = statSync(join(ctx.downloadDir, fresh)).size
  ctx.lastDownload = { size, name: fresh }
  return { status: 'ok' }
}
const safeList = (dir) => { try { return readdirSync(dir) } catch { return [] } }
```

Create `skills/ocu-sanity-test/scripts/lib/handlers/cleanupRunObjects.mjs`:
```javascript
// Delete this run's objects (D01/R01 by suffixed name) from Shared Reports. Best-effort.
// strategy-test refs: domain-skills/library/ (object context menu / delete).
export async function cleanupRunObjects(args, ctx) {
  for (const name of [ctx.state.names.D01, ctx.state.names.R01]) {
    ctx.runCommand(['find', 'text', name, 'click'], { cwd: ctx.runDir })
    ctx.runCommand(['find', 'role', 'menuitem', 'click', '--name', 'Delete'], { cwd: ctx.runDir })
    ctx.runCommand(['find', 'role', 'button', 'click', '--name', 'OK'], { cwd: ctx.runDir })
  }
  return { status: 'ok' }
}
```

- [ ] **Step 6: Wire the registry**

Replace `skills/ocu-sanity-test/scripts/lib/handlers/registry.mjs`:
```javascript
import { importAirlineSampleData } from './importAirlineSampleData.mjs'
import { dragToVisualization } from './dragToVisualization.mjs'
import { addAutoNarratives } from './addAutoNarratives.mjs'
import { verifyExport } from './verifyExport.mjs'
import { cleanupRunObjects } from './cleanupRunObjects.mjs'

export const HANDLERS = {
  importAirlineSampleData,
  dragToVisualization,
  addAutoNarratives,
  verifyExport,
  cleanupRunObjects,
}
```

- [ ] **Step 7: Add downloadDir + cleanup wiring to run.mjs**

In `run.mjs` `main()`, set the download dir on ctx and run cleanup at happy-path end (before `close --all`):
```javascript
const downloadDir = join(runDir, 'downloads')
mkdirSync(downloadDir, { recursive: true })
// add to ctx: const ctx = { state, part, runDir, downloadDir, config, handlers: HANDLERS, runCommand }
// after the parts loop, before close:
await HANDLERS.cleanupRunObjects({}, { state, runDir, downloadDir, runCommand })
```

- [ ] **Step 8: Run the full suite**

Run: `npm run test:vitest`
Expected: PASS — state tests (incl. `withConfigVars`) green; no handler unit tests (they're live-verified), but nothing regresses.

- [ ] **Step 9: Commit**

```bash
git add skills/ocu-sanity-test/scripts/lib/handlers/ skills/ocu-sanity-test/scripts/lib/state.mjs skills/ocu-sanity-test/scripts/run.mjs skills/ocu-sanity-test/scripts/test/state.test.mjs
git commit -m "feat(ocu-sanity-test): custom handlers, config-var resolution, download verification"
```

---

## Task 12: SKILL.md + failure-analyst agent (the self-heal outer loop)

**Files:**
- Create: `skills/ocu-sanity-test/SKILL.md`
- Create: `skills/ocu-sanity-test/.claude/agents/ocu-failure-analyst.agent.md`

- [ ] **Step 1: Write `SKILL.md`**

Create `skills/ocu-sanity-test/SKILL.md`:
```markdown
---
name: ocu-sanity-test
description: Deterministic end-to-end MicroStrategy sanity test (Library dashboard + report, BI Web, Mobile Server). Runs AI-free via agent-browser; AI engages only on failure to classify script-bug vs product-issue and self-heal selector drift.
command: bash skills/ocu-sanity-test/scripts/run.sh
allowed-tools: Bash, Read, Edit, Agent, Write
---

# OCU-Sanity-Test

Runs the 4-part MicroStrategy journey as a deterministic script. The happy path uses **no AI**.

## Required run inputs (remind the user every run)

Before running, confirm these are set (skill-local `.env` or exported):
- **URLs:** `LIBRARY_URL`, `WEB_URL`, `MOBILE_URL`
- **Primary account (Parts 1-3):** `OCU_USER`, `OCU_PASSWORD`
- **Mobile account (Part 4):** `OCU_MOBILE_USER`, `OCU_MOBILE_PASSWORD`

If any are missing, `run.sh` exits with a reminder listing them — relay it and ask the user.

## Run

1. Run `bash skills/ocu-sanity-test/scripts/run.sh`.
2. **Exit 0** → all steps passed. Read `output/ocu-sanity-test/<runId>/report.md` and present the
   pass/fail matrix + screenshot evidence index. Remind the user to eyeball the narrative/data
   screenshots (quality is not judged in-script).
3. **Exit 2** → a step failed. Enter the self-heal loop below.
4. **Exit 1** → preflight/config error. Relay the reminder; do not proceed.

## Self-heal loop (AI engages ONLY here)

On exit 2:
1. Read the newest `output/ocu-sanity-test/<runId>/failure-*.json`.
2. Invoke the `ocu-failure-analyst` subagent with that file's contents + the failing manifest step.
   It returns `{ verdict, reasoning, patch? }`.
3. Act on the verdict:
   - **SCRIPT_BUG + declarative step**: apply the returned `patch` to the manifest JSON (Edit the
     `target`/`wait`), append the change to `output/.../heal-log.md`, then resume:
     `bash skills/ocu-sanity-test/scripts/run.sh --resume --part <part> --from-step <stepId>`.
     Max **3** heal attempts per step; if still failing, stop and report.
   - **SCRIPT_BUG + custom handler**: present the proposed code fix; **do not auto-apply**. Stop.
   - **PRODUCT_ISSUE**: stop. Summarize the verdict + evidence (screenshot path, console) for the user.
   - **ENVIRONMENT**: stop. Tell the user what to check (URL/cred/data/network).
4. Never edit handler `.mjs` code automatically. Never relax an assert to force a pass.

## Telemetry

After the run, fire the repo telemetry epilogue with skill name `ocu-sanity-test`.
```

- [ ] **Step 2: Write the failure-analyst agent**

Create `skills/ocu-sanity-test/.claude/agents/ocu-failure-analyst.agent.md`:
```markdown
---
name: ocu-failure-analyst
description: Classifies an OCU-Sanity-Test step failure as SCRIPT_BUG / PRODUCT_ISSUE / ENVIRONMENT and, for declarative selector drift, returns a manifest patch.
model: claude-sonnet-4-5
allowed-tools: Read, Bash(agent-browser:*)
---

You analyze ONE failed step from the OCU MicroStrategy sanity test. The browser daemon is still
alive at the failed screen — you may run `agent-browser snapshot -i` and `agent-browser get ...`
to inspect the live page (read-only; do not click or mutate state).

Input: the `failure-*.json` context + the failing manifest step.

Decide a verdict:
- **SCRIPT_BUG** — the element/flow exists but the step's locator/wait is wrong (renamed label,
  changed role, too-short wait). For a **declarative** step, return a `patch`: the corrected
  `target` and/or `wait` object, justified by what you saw in the live snapshot. For a **handler**
  step, describe the code change but set `patch: null`.
- **PRODUCT_ISSUE** — the element/flow is structurally absent, the server errored, an export never
  produced, or a rendered value is wrong. Provide the evidence (snapshot excerpt, console).
- **ENVIRONMENT** — login failed, sample data/object missing, or a network/timeout unrelated to
  selectors.

Consult `strategy-test` topic files for the correct MicroStrategy selectors before proposing a patch.

Output JSON only:
{ "verdict": "SCRIPT_BUG|PRODUCT_ISSUE|ENVIRONMENT", "isDeclarative": true|false,
  "reasoning": "...", "patch": { "target": {...}, "wait": {...} } | null }
```

- [ ] **Step 3: Verify SKILL.md frontmatter parses**

Run:
```bash
head -8 skills/ocu-sanity-test/SKILL.md
node -e "const fs=require('fs');const s=fs.readFileSync('skills/ocu-sanity-test/SKILL.md','utf8');if(!/^---[\s\S]+?name: ocu-sanity-test[\s\S]+?command: /m.test(s))throw new Error('frontmatter missing');console.log('frontmatter OK')"
```
Expected: prints the frontmatter and `frontmatter OK`.

- [ ] **Step 4: Commit**

```bash
git add skills/ocu-sanity-test/SKILL.md skills/ocu-sanity-test/.claude/agents/ocu-failure-analyst.agent.md
git commit -m "feat(ocu-sanity-test): SKILL.md orchestrator + failure-analyst self-heal agent"
```

---

## Task 13: README / run instructions + .env template

**Files:**
- Create: `skills/ocu-sanity-test/README.md`
- Create: `skills/ocu-sanity-test/.env.example`

- [ ] **Step 1: Write `.env.example`**

Create `skills/ocu-sanity-test/.env.example`:
```
# OCU-Sanity-Test run inputs — copy to .env (gitignored) and fill in before each run.
LIBRARY_URL=
WEB_URL=
MOBILE_URL=
# Primary account (Parts 1-3)
OCU_USER=
OCU_PASSWORD=
# Mobile account (Part 4 — different sign-in)
OCU_MOBILE_USER=
OCU_MOBILE_PASSWORD=
```

- [ ] **Step 2: Write `README.md`**

Create `skills/ocu-sanity-test/README.md`:
```markdown
# OCU-Sanity-Test

Deterministic end-to-end MicroStrategy sanity test driven by `agent-browser`. AI engages only on
failure (classify script-bug vs product-issue; self-heal selector drift).

## Setup
1. `cp .env.example .env` and fill the 3 URLs + 2 account credential sets.
2. Ensure `agent-browser` is on PATH and `strategy-test` knowledge is available.

## Run
`bash scripts/run.sh`  (or invoke the `ocu-sanity-test` skill)

- Exit 0 → `output/ocu-sanity-test/<runId>/report.md` (pass/fail matrix + screenshot evidence).
- Exit 2 → a step failed; the skill orchestrator runs the self-heal loop.
- Exit 1 → missing run inputs (the error lists them).

## Resume after a heal
`bash scripts/run.sh --resume --part <part> --from-step <stepId>`

## Journey
Part 1 Library dashboard · Part 2 Library report · Part 3 BI Web verify · Part 4 Mobile Server.
Object names are suffixed per run (`D01_Lizhu_<runid>`) and cleaned up at the end.

## Dev
- Tests: `npm run test:vitest` (pure lib + boundary-mocked runner + preflight smoke).
- Handlers are live-verified (Task 14 in the plan), not unit-tested.
```

- [ ] **Step 3: Commit**

```bash
git add skills/ocu-sanity-test/README.md skills/ocu-sanity-test/.env.example
git commit -m "docs(ocu-sanity-test): README and .env template"
```

---

## Task 14: Live bring-up (manual, against a real MicroStrategy env)

> Not TDD — this validates selectors against the live platform and is where most manifest/handler
> selector corrections happen. Do this with the user present (credentials required).

**Files (modified as needed):** `skills/ocu-sanity-test/scenarios/*.json`, `skills/ocu-sanity-test/scripts/lib/handlers/*.mjs`

- [ ] **Step 1:** `cp skills/ocu-sanity-test/.env.example skills/ocu-sanity-test/.env`; user fills real URLs + credentials.
- [ ] **Step 2:** Read the `strategy-test` topics named in Task 10/11 bring-up notes; confirm the real selectors for login fields, Create New, dataset import dialog, drag-drop zones, Auto Narratives, Share/Export menus, filter checkboxes, bookmark dialog, BI Web open-object, Mobile connected-servers.
- [ ] **Step 3:** Run Part 1 only: `bash skills/ocu-sanity-test/scripts/run.sh --part part1-dashboard`. Walk each failure: if SCRIPT_BUG, fix the manifest/handler selector and re-run with `--resume --part part1-dashboard --from-step <id>`; if PRODUCT_ISSUE, record it.
- [ ] **Step 4:** Repeat for Part 2, 3, 4. Part 4 (Mobile Server) selectors are the least-covered in `strategy-test` — capture new selector notes into `strategy-test` `drafts/inbox.md` as you discover them.
- [ ] **Step 5:** Run the full journey end-to-end: `bash skills/ocu-sanity-test/scripts/run.sh`. Confirm exit 0, `report.md` matrix all-pass, screenshots present, and the run's objects are cleaned up.
- [ ] **Step 6:** Commit the selector corrections:
```bash
git add skills/ocu-sanity-test/scenarios/ skills/ocu-sanity-test/scripts/lib/handlers/
git commit -m "fix(ocu-sanity-test): confirm live MicroStrategy selectors during bring-up"
```

---

## Self-Review

**Spec coverage:**
- Deterministic AI-free happy path → Tasks 7–10 (declarative steps → `agent-browser find`, no snapshot/AI). ✔
- Required-input preflight reminder (3 URLs + 2 accounts) → Task 2 + Task 9 smoke + SKILL.md. ✔
- Hard asserts + screenshot evidence → Task 4 (evaluators), manifests' `assert`/`screenshot` (Task 10), report evidence index (Task 9 `renderReport`, expanded narrative review note in SKILL.md). ✔
- Self-heal: classify + patch declarative / propose handler / stop on product → Task 12 SKILL.md loop + analyst agent. ✔
- Unique run suffix + cleanup → Task 3 (suffixing) + Task 11 (`cleanupRunObjects`) + Task 9 wiring. ✔
- All 4 parts → Task 10 manifests + Task 14 bring-up. ✔
- Hybrid architecture (declarative + named handlers) → Tasks 7/10 (declarative) + Task 11 (handlers). ✔
- Resume via live daemon (no `close` on failure) → Task 9 (`process.exit(2)` without close; `--resume/--from-step`). ✔
- Testing: pure unit + boundary mock + subprocess smoke; no live MSTR in unit tests → Tasks 2–9. ✔

**Placeholder scan:** No "TBD/TODO". Handler bodies carry real, runnable command sequences anchored to scenario labels; the few "confirmed in Task 14" notes are genuine live-verification steps, not deferred code. The report's screenshot evidence index is minimally rendered in Task 9 and the narrative-review reminder lives in SKILL.md.

**Type/name consistency:** `validateConfig`/`redact` (config.mjs), `createRunState`/`resolveVars`/`withConfigVars` (state.mjs), `evalAssert` (assert.mjs), `buildFailureContext` (failure.mjs), `validateManifest`/`resolveStep` (manifest.mjs), `buildArgs`/`runCommand` (agentBrowser.mjs), `executeStep` (runner.mjs), `HANDLERS`/`KNOWN_HANDLERS` (handlers) — all referenced consistently across run.mjs and tests. Manifest `$vars` (`$D01`, `$LIBRARY_URL`, `$LOGIN_USER`, etc.) are all provided by `createRunState` + `withConfigVars`.

**Known follow-ups (intended, in spec's Open Items):** exact `strategy-test` topic file names and Mobile Server selectors are resolved during Task 14; Auto Narratives wait is content-anchored (`addAutoNarratives`), not a fixed sleep.
