// BCIN-8194 pilot landmine 2: the session-liveness guard in every generated bootstrap
// and preflight block used `grep -qw "$QA_BROWSER_PW_SESSION"`. `-w` bounds the match on
// NON-word characters, and `-` is not a word character — so the base session name
// `qa-BCIN-8194` matches inside the lane line `- qa-BCIN-8194-w1:`. A unit then concludes
// the base session is already open when only lanes exist, skips `open`, and every later
// bare `playwright-cli` call answers "is not open".
//
// These tests execute the emitted guard in a real bash shell against real
// `playwright-cli list` output (captured live on 2026-07-29), because the defect lives in
// the shell semantics of the snippet, not in its text. A pure string assertion would have
// passed against the broken version.

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSessionBootstrapBlock } from '../../lib/browser-session/sessionBootstrap.mjs'
import { buildSessionPreflightBlock } from '../../lib/browser-session/sessionPreflight.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS
const ONE_SPAWN_BUDGET_MS = 65000

// Verbatim shape of `playwright-cli list` when five lane sessions are open and the base
// session is NOT. This is the exact state a resumed Stage 6 finds after a parallel batch.
const LANES_ONLY_LIST = `### Browsers
- qa-BCIN-8194-w1:
  - status: open
  - browser-type: chrome
- qa-BCIN-8194-w2:
  - status: open
  - browser-type: chrome
`

const BASE_OPEN_LIST = `### Browsers
- qa-BCIN-8194:
  - status: open
  - browser-type: chrome
`

let binDir

beforeAll(() => {
  binDir = mkdtempSync(join(tmpdir(), 'pw-stub-'))
})

afterAll(() => {
  rmSync(binDir, { recursive: true, force: true })
})

// Install a `playwright-cli` stub that prints $LIST_FIXTURE for `list` and echoes a
// marker for `open`, then run the guard lines extracted from the generated block.
function runGuard(snippet, listOutput) {
  const stub = join(binDir, 'playwright-cli')
  writeFileSync(stub, `#!/bin/bash\nif [ "$1" = "list" ]; then printf '%s' "$LIST_FIXTURE"; exit 0; fi\necho "OPEN_CALLED"\n`)
  chmodSync(stub, 0o755)
  // No `QA_BROWSER_PW_SESSION=` seed: BOTH guards name their session as a literal now — the
  // preflight was the last one interpolating the var, and a seed line here would keep passing
  // if it ever came back. `set -u` is what makes that stick: an unset var would abort.
  const script = `set -u\n${snippet}\n`
  return spawnResilient('bash', ['-c', script], {
    timeout: SPAWN_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${binDir}:${process.env.PATH}`, LIST_FIXTURE: listOutput },
  })
}

// Pull the `if ! playwright-cli list ... fi` guard out of the generated markdown so the
// test executes the SAME text the subagent is handed, never a paraphrase of it.
function extractGuard(md) {
  const match = md.match(/if ! playwright-cli list[\s\S]*?\nfi/)
  expect(match, 'generated block must contain a playwright-cli list guard').not.toBeNull()
  return match[0]
}

describe('session-liveness guard vs. lane session names', () => {
  for (const [label, build] of [
    ['bootstrap', () => buildSessionBootstrapBlock({ headless: true, sessionName: 'qa-BCIN-8194' })],
    ['preflight', () => buildSessionPreflightBlock({ headless: true, sessionName: 'qa-BCIN-8194', dashboardUrl: 'https://example/app/x/edit' })],
  ]) {
    describe(label, () => {
      it('opens the base session when ONLY lane sessions are listed', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
        const result = runGuard(extractGuard(build()), LANES_ONLY_LIST)
        expect(result.status).toBe(0)
        expect(result.stdout).toContain('OPEN_CALLED')
      })

      it('reuses the base session when it is genuinely listed', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
        const result = runGuard(extractGuard(build()), BASE_OPEN_LIST)
        expect(result.status).toBe(0)
        expect(result.stdout).not.toContain('OPEN_CALLED')
      })
    })
  }
})
