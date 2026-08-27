// skills/qa-browser-test/scripts/test/runStageEnsureLanesAuthed.test.mjs
//
// Subprocess smoke test for the `ensure-lanes-authed <runDir>` CLI verb (Checklist 3
// Task 5, A6). A real playwright-cli can't be stubbed at the subprocess boundary (it's an
// external binary, not something we can vi.mock across a process fork), so this follows
// the same env-var-injected fake-cli-path mechanism already used elsewhere in this repo for
// swapping out an external command at the subprocess boundary (see
// skills/qa-plan-orchestrator/scripts/run.sh's FQPO_RUN_PHASE_BIN, exercised by
// runShLifecycle.test.mjs): ensureLanesAuthed.mjs's default runCli honors
// QA_BROWSER_PLAYWRIGHT_CLI_BIN to run a fake executable instead of the real `playwright-cli`.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, chmodSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// Every subprocess below goes through spawnResilient rather than raw spawnSync.
//
// WHY. These suites failed only under load from CONCURRENT worktrees, never in
// isolation. The cause is not this repo: on a saturated host every external
// `exec` costs ~0.25s (measured under two concurrent full-suite runs), and a
// `bash run.sh <verb>` invocation execs several processes, so a spawn that takes
// 50ms idle can take seconds. spawnSync then returns `status: null` with EMPTY
// stderr, which reads as "the error message vanished" rather than "the host was
// busy". run.sh's prologue was cut from five execs to two, and spawnResilient
// covers the remaining tail by retrying ONLY when the child produced no exit
// status at all — a child that ran and exited non-zero is never retried, so a
// genuine failure can never be retried into a pass.
//
// BUDGETS. A retry multiplies the worst case, so every test's vitest budget is
// spawns x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS. lib/spawnTimeoutBudget.mjs enforces
// that arithmetic and fails the build when it does not hold; the explicit
// per-test timeouts below exist to satisfy it, not because the tests are slow.
const SPAWN_TIMEOUT_MS = 15000

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')
const RUN_SH = resolve(SCRIPT_DIR, '../run.sh')
const APP_URL = 'http://fake-app.test/MicroStrategyLibrary'

// A fake playwright-cli: 'list' reports no existing sessions (forces 'open'); every
// eval that asks "is a login form present" says yes (forces the fill sequence); the final
// `location.href` eval reports either the app dashboard or the login page, driven by
// FAKE_CLI_OUTCOME so both exit-code branches are exercisable from one fixture.
const FAKE_CLI_BODY = `#!/usr/bin/env node
const args = process.argv.slice(2)
const outcome = process.env.FAKE_CLI_OUTCOME || 'authed'
const appUrl = process.env.FAKE_CLI_APP_URL || 'http://fake-app.test'
if (args[0] === 'list') { process.stdout.write(''); process.exit(0) }
if (args.includes('eval')) {
  const expr = args[args.length - 1]
  if (expr.includes('location.href')) {
    const href = outcome === 'authed' ? \`\${appUrl}/#/dashboards\` : \`\${appUrl}/auth/ui/loginPage\`
    process.stdout.write(\`\${href}\\n\`)
    process.exit(0)
  }
  if (expr.includes('querySelector')) {
    process.stdout.write('true\\n')
    process.exit(0)
  }
}
process.exit(0)
`

function writeFakeCli(dir) {
  const path = join(dir, 'fake-playwright-cli')
  writeFileSync(path, FAKE_CLI_BODY, 'utf8')
  chmodSync(path, 0o755)
  return path
}

function run(runDir, fakeCliPath, outcome) {
  return spawnResilient(process.execPath, [RUNSTAGE, 'ensure-lanes-authed', runDir], {
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
    env: {
      ...process.env,
      QA_APP_URL: APP_URL,
      QA_LIBRARY_DEFAULT_USER: 'mstr1',
      QA_LIBRARY_DEFAULT_PASS: 'default-pw',
      QA_BROWSER_PARALLEL: 'false', // force serial (1 lane) — no lane-specific vars needed
      QA_BROWSER_PLAYWRIGHT_CLI_BIN: fakeCliPath,
      FAKE_CLI_APP_URL: APP_URL,
      FAKE_CLI_OUTCOME: outcome,
    },
  })
}

describe('runStage.mjs ensure-lanes-authed <runDir> (subprocess)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'cli-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('exits 0 and writes an authed lane_auth.json when the lane lands on the app', { timeout: 45000 }, () => {
    const fakeCliPath = writeFakeCli(runDir)
    const r = run(runDir, fakeCliPath, 'authed')
    expect(r.status).toBe(0)
    const printed = JSON.parse(r.stdout)
    expect(printed.mode).toBe('serial')
    expect(printed.lanes).toEqual([{ lane: 1, session: expect.any(String), user: 'mstr1', status: 'authed', final_origin: 'http://fake-app.test' }])
    const onDisk = JSON.parse(readFileSync(join(runDir, 'lane_auth.json'), 'utf8'))
    expect(onDisk).toEqual(printed)
  })

  it('exits 1 when the lane lands on the login page', { timeout: 45000 }, () => {
    const fakeCliPath = writeFakeCli(runDir)
    const r = run(runDir, fakeCliPath, 'failed')
    expect(r.status).toBe(1)
    const printed = JSON.parse(r.stdout)
    expect(printed.lanes[0].status).toBe('failed')
    expect(printed.lanes[0].error).toMatch(/login page/i)
  })

  it('exits 1 (no runDir) with a usage message', { timeout: 45000 }, () => {
    // Caught by main()'s generic `!opts.runDir` guard before dispatch ever reaches
    // ensure-lanes-authed's own handler — same behavior as every other sub-verb.
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'ensure-lanes-authed'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/Usage: runStage\.mjs/)
  })
})

// Minor review finding (commit ccfca489): run.sh's `ensure-lanes-authed` block silently
// ignored extra positional args, unlike the `migrate-run-artifacts` precedent (see
// migrateObjectsArtifact.test.mjs's "has no --force option" test), which rejects
// `$# -gt 2` with an unrecognized-option error. These subprocess tests exercise
// run.sh's own bash-level dispatch directly (the tests above only exercise
// runStage.mjs, bypassing run.sh's arg-count guard entirely).
describe('run.sh ensure-lanes-authed dispatch (bash)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'runs-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function runBashEnsureLanesAuthed(args) {
    return spawnResilient('bash', [RUN_SH, 'ensure-lanes-authed', ...args], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
  }

  it('requires a runDir argument', () => {
    const r = runBashEnsureLanesAuthed([])
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/requires a runDir/)
  })

  // Mirrors migrate-run-artifacts's "has no --force option" test exactly: an extra
  // positional argument is a usage error and never reaches the node CLI (no
  // lane_auth.json is written), matching the migrate-run-artifacts precedent's error
  // message shape ("takes no options (unrecognized: ...)") and exit code.
  it('rejects an extra positional argument as a usage error, never reaching the node CLI', () => {
    const r = runBashEnsureLanesAuthed([runDir, '--force'])
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/ensure-lanes-authed takes no options \(unrecognized: --force\)/)
    expect(existsSync(join(runDir, 'lane_auth.json'))).toBe(false)
  })
})
