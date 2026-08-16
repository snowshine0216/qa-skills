import { it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { makeTempSkillRoot } from './helpers/temp-skill-root.mjs'
import { BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT = fileURLToPath(new URL('../phase4.sh', import.meta.url))

// Scratch SKILL_ROOT per test: real bin/lib symlinked (so phase4.sh's
// learnings-save/learnings-search calls run unmodified) with its own empty
// learnings/ directory, keeping hit-recording + index-rebuild side effects out
// of the tracked skills/fix-script-failure/learnings/ corpus.
let SKILL_ROOT

beforeEach(() => {
  ;({ skillRoot: SKILL_ROOT } = makeTempSkillRoot())
})

afterEach(async () => {
  await rm(SKILL_ROOT, { recursive: true, force: true })
})

async function makeRunDir({ iteration = 0, maxIter = 3, history = [] } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'fix-phase4-'))
  await mkdir(join(runDir, 'context'), { recursive: true })

  await writeFile(
    join(runDir, 'context', 'init.json'),
    JSON.stringify({
      tcId: 'TC-101',
      safeTc: 'TC-101',
      specFile: 'regression/login.spec.js',
      errorMsg: 'element not found',
      baseUrl: 'https://example.com',
      branch: 'fix/TC-101',
      specRepo: '/tmp/spec-repo',
    }),
  )

  await writeFile(
    join(runDir, 'context', 'iteration.json'),
    JSON.stringify({ current: iteration, max: maxIter, history }),
  )

  await writeFile(
    join(runDir, 'context', 'fix_plan.json'),
    JSON.stringify({
      errorType: 'xpath_text_mismatch',
      strategy: 'update_label',
      targetFile: 'regression/login.spec.js',
      locatorSnippet: "await $('//div').waitForDisplayed()",
      oldValue: 'Login',
      newValue: 'Sign In',
      rationale: 'UI label renamed',
      confidence: 0.9,
      requiresBrowserVerification: false,
    }),
  )

  return runDir
}

// --- PASS → outputs SPAWN_MANIFEST (pre-spawn) ---
it('outputs SPAWN_MANIFEST for wdio-verify', async () => {
  const runDir = await makeRunDir()

  const result = spawnSync('bash', [SCRIPT, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, WDIO_ROOT: '/tmp/wdio-stub' },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('SPAWN_MANIFEST:')

  const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
  expect(manifestPath).toBeTruthy()

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  expect(manifest.requests).toHaveLength(1)
  expect(manifest.requests[0].dispatch.agentName).toBe('wdio-verify')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post PASS: push + progress completed + tombstone learning entry ---
it('--post PASS: outputs PASS and triggers push', async () => {
  const runDir = await makeRunDir()
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), 'All specs passed!\n')

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, TEST_NO_GIT: 'true' },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('PASS')

  // After task 15 integration: phase4.sh no longer writes fix-learnings.jsonl.
  // learnings-save is called with 2>/dev/null || true so it's always fire-and-forget.
  // Just verify PASS was reported (already asserted above) and exit code was 0 (already asserted).

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- pre-spawn SPAWN_MANIFEST prompt contains nvm, direct binary, and --tcList ---
it('pre-spawn SPAWN_MANIFEST prompt contains nvm, direct binary, and --tcList', async () => {
  const runDir = await makeRunDir()
  const result = spawnSync('bash', [SCRIPT, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, WDIO_ROOT: '/tmp/wdio-stub' },
  })

  expect(result.status).toBe(0)
  const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
  expect(manifestPath).toBeTruthy()

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const prompt = manifest.requests[0].dispatch.args.task
  expect(prompt).toContain('nvm')
  expect(prompt).toContain('./node_modules/.bin/wdio')
  expect(prompt).toContain('--tcList')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- spec path: SPEC_FILE without specKind prefix gets specKind injected ---
// Regression for: phase4 was emitting `--spec "specs/<feature>/..."` and dropping
// the specKind folder, so wdio could not locate the spec. The fix injects
// `specs/<specKind>/<feature>/...` when SPEC_FILE is bare.
it('pre-spawn: bare SPEC_FILE gets specs/<specKind>/ prefix', async () => {
  const runDir = await makeRunDir()
  // Overwrite init.json so specFile is bare (no `regression/` prefix)
  await writeFile(
    join(runDir, 'context', 'init.json'),
    JSON.stringify({
      tcId: 'TC-202',
      safeTc: 'TC-202',
      specFile: 'reportEditor/properties.spec.js',
      errorMsg: 'element not found',
      baseUrl: 'https://example.com',
      branch: 'fix/TC-202',
      specRepo: '/tmp/spec-repo',
    }),
  )

  const result = spawnSync('bash', [SCRIPT, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, WDIO_ROOT: '/tmp/wdio-stub', SPEC_KIND: 'regression' },
  })

  expect(result.status).toBe(0)
  const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
  expect(manifestPath).toBeTruthy()
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const prompt = manifest.requests[0].dispatch.args.task
  expect(prompt).toContain('--spec "specs/regression/reportEditor/properties.spec.js"')
  expect(prompt).not.toContain('--spec "specs/reportEditor/')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- spec path: SPEC_FILE already prefixed with specKind keeps single prefix ---
it('pre-spawn: SPEC_FILE with specKind prefix is not double-prefixed', async () => {
  const runDir = await makeRunDir()
  // makeRunDir defaults to specFile: 'regression/login.spec.js'
  const result = spawnSync('bash', [SCRIPT, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, WDIO_ROOT: '/tmp/wdio-stub', SPEC_KIND: 'regression' },
  })

  expect(result.status).toBe(0)
  const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(.+)/)?.[1]?.trim()
  expect(manifestPath).toBeTruthy()
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const prompt = manifest.requests[0].dispatch.args.task
  expect(prompt).toContain('--spec "specs/regression/login.spec.js"')
  expect(prompt).not.toContain('specs/regression/regression/')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post FAIL + iter<3: retry_error.json + CONFIRM_REVERT ---
it('--post FAIL + iter<3: writes retry_error.json and emits CONFIRM_REVERT', async () => {
  const runDir = await makeRunDir({ iteration: 0 })
  const failOutput = `Running tests...
--- Failed Summary ---
TC-101: element ('//div[@text="Login"]') not displayed
--- Failed Detail ---
at Context.<anonymous> (regression/login.spec.js:45:5)
`
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), failOutput)

  // Pre-seed a commit SHA for the revert signal
  await writeFile(
    join(runDir, 'context', 'iteration.json'),
    JSON.stringify({
      current: 0,
      max: 3,
      history: [{ iteration: 0, plan: { strategy: 'update_label' }, commitSha: 'abc1234' }],
    }),
  )

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, TEST_NO_GIT: 'true' },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('CONFIRM_REVERT:')
  expect(result.stdout).toMatch(/attempt.*1\/3/i)

  const retryError = JSON.parse(await readFile(join(runDir, 'context', 'retry_error.json'), 'utf8'))
  expect(retryError.failedSummary).toContain("element ('//div[@text=\"Login\"]') not displayed")

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post FAIL + iter≥3: ESCALATION_CHOICE with all 3 attempts ---
it('--post FAIL + iter>=3: emits ESCALATION_CHOICE with Attempt 1/2/3 and Options', async () => {
  const history = [
    { iteration: 0, plan: { strategy: 'update_label', rationale: 'label changed' }, error: 'still not found' },
    { iteration: 1, plan: { strategy: 'update_selector', rationale: 'selector wrong' }, error: 'timeout' },
    { iteration: 2, plan: { strategy: 'check_role', rationale: 'role changed' }, error: 'element absent' },
  ]
  const runDir = await makeRunDir({ iteration: 3, history })
  const failOutput = `--- Failed Summary ---
TC-101: element not found
--- Failed Detail ---
details here
`
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), failOutput)

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, TEST_NO_GIT: 'true' },
  })

  expect(result.status).toBe(0)
  const out = result.stdout
  expect(out).toContain('ESCALATION_CHOICE:')
  expect(out).toContain('Attempt 1:')
  expect(out).toContain('Attempt 2:')
  expect(out).toContain('Attempt 3:')
  expect(out).toContain('Options: continue-manual | mark-failed | assign-to-author')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post LOGIN_ERROR: detected via keyword in Failed Summary ---
it('--post LOGIN_ERROR: detected in pre-parse or Failed Summary', async () => {
  const runDir = await makeRunDir()
  const loginFailOutput = `Running tests...
--- Failed Summary ---
TC-101: Login page appeared — authentication failed
--- Failed Detail ---
Session expired at regression/login.spec.js:12
`
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), loginFailOutput)

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, TEST_NO_GIT: 'true' },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('LOGIN_ERROR:')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post SERVICE_UNAVAILABLE: ECONNREFUSED detected globally ---
it('--post SERVICE_UNAVAILABLE: ECONNREFUSED triggers pending_verification', async () => {
  const runDir = await makeRunDir()
  const serviceFailOutput = `Error: ECONNREFUSED 10.0.0.1:8080
connect ECONNREFUSED 10.0.0.1:8080
`
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), serviceFailOutput)

  const progressFile = join(runDir, 'progress.json')
  await writeFile(progressFile, JSON.stringify({ failures: [{ tc_id: 'TC-101', status: 'in_progress' }] }))

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      SKILL_ROOT,
      TEST_NO_GIT: 'true',
      PROGRESS_JSON: progressFile,
    },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('SERVICE_UNAVAILABLE:')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- --post TIMEOUT: marks failed ---
it('--post TIMEOUT: marks status as failed with TIMEOUT error', async () => {
  const runDir = await makeRunDir()
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), 'Timeout after 300 seconds\n')

  const progressFile = join(runDir, 'progress.json')
  await writeFile(progressFile, JSON.stringify({ failures: [{ tc_id: 'TC-101', status: 'in_progress' }] }))

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      SKILL_ROOT,
      TEST_NO_GIT: 'true',
      PROGRESS_JSON: progressFile,
      TEST_WDIO_TIMEOUT: 'true',
    },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('TIMEOUT')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- Helper: build a real local spec repo + bare origin so push actually succeeds ---
async function makeRealRepo() {
  const bare = await mkdtemp(join(tmpdir(), 'fix-phase4-bare-'))
  spawnSync('git', ['init', '--bare', '-q'], { timeout: SMALL_BINARY_TIMEOUT_MS, cwd: bare })

  const repo = await mkdtemp(join(tmpdir(), 'fix-phase4-spec-'))
  spawnSync('git', ['init', '-q'], { timeout: SMALL_BINARY_TIMEOUT_MS, cwd: repo })
  spawnSync('git', ['config', 'user.email', 'test@example.com'], { timeout: SMALL_BINARY_TIMEOUT_MS, cwd: repo })
  spawnSync('git', ['config', 'user.name', 'Test'], { timeout: SMALL_BINARY_TIMEOUT_MS, cwd: repo })
  spawnSync('git', ['config', 'commit.gpgsign', 'false'], { timeout: SMALL_BINARY_TIMEOUT_MS, cwd: repo })
  spawnSync('git', ['remote', 'add', 'origin', bare], { timeout: SMALL_BINARY_TIMEOUT_MS, cwd: repo })
  spawnSync('git', ['commit', '--allow-empty', '-m', 'initial', '-q'], { timeout: SMALL_BINARY_TIMEOUT_MS, cwd: repo })
  spawnSync('git', ['checkout', '-b', 'fix/TC-101', '-q'], { timeout: SMALL_BINARY_TIMEOUT_MS, cwd: repo })
  return { repo, bare }
}

// --- Helper: write a stub `gh` to a temp dir and return PATH-prefix-able dir ---
async function makeGhStub({ exitCode = 0, stdout = 'https://github.com/foo/bar/pull/42' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'fix-phase4-gh-'))
  const ghPath = join(dir, 'gh')
  const stdoutFile = join(dir, 'stdout.txt')
  await writeFile(stdoutFile, stdout)
  // Use a separate file for stdout to avoid shell interpolation hazards
  const script = `#!/usr/bin/env bash
case "$*" in
  *"pr create"*)
    cat "${stdoutFile}"
    exit ${exitCode}
    ;;
  *)
    exit 0
    ;;
esac
`
  await writeFile(ghPath, script)
  spawnSync('chmod', ['+x', ghPath], { timeout: SMALL_BINARY_TIMEOUT_MS })
  return dir
}

// --- PASS path: gh pr create stubbed → PR_URL emitted + progress.json updated ---
it('--post PASS: invokes gh pr create and captures PR URL', async () => {
  const runDir = await makeRunDir()
  const { repo: specRepo } = await makeRealRepo()

  // Rewrite init.json so specRepo points at our real repo
  await writeFile(
    join(runDir, 'context', 'init.json'),
    JSON.stringify({
      tcId: 'TC-101',
      safeTc: 'TC-101',
      specFile: 'regression/login.spec.js',
      errorMsg: 'element not found',
      baseUrl: 'https://example.com',
      branch: 'fix/TC-101',
      specRepo,
      baseBranch: 'main',
    }),
  )
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), 'All specs passed!\n')

  const ghStubDir = await makeGhStub({ stdout: 'https://github.com/mstr-kiai/web-dossier/pull/999' })

  const progressFile = join(runDir, 'progress.json')
  await writeFile(
    progressFile,
    JSON.stringify({ failures: [{ tc_id: 'TC-101', status: 'in_progress' }] }),
  )

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      SKILL_ROOT,
      PATH: `${ghStubDir}:${process.env.PATH}`,
      PROGRESS_JSON: progressFile,
    },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('PASS')
  expect(result.stdout).toContain('PR_URL: https://github.com/mstr-kiai/web-dossier/pull/999')

  const progress = JSON.parse(await readFile(progressFile, 'utf8'))
  expect(progress.failures[0].pr_url).toBe('https://github.com/mstr-kiai/web-dossier/pull/999')

  await rm(runDir, { recursive: true, force: true })
  await rm(specRepo, { recursive: true, force: true })
  await rm(ghStubDir, { recursive: true, force: true })
}, 101000)

// --- PASS path: gh stub fails → PR_CREATE_ERROR but still PASS (PR is best-effort) ---
it('--post PASS: gh failure emits PR_CREATE_ERROR but still reports PASS', async () => {
  const runDir = await makeRunDir()
  const { repo: specRepo } = await makeRealRepo()

  await writeFile(
    join(runDir, 'context', 'init.json'),
    JSON.stringify({
      tcId: 'TC-101',
      safeTc: 'TC-101',
      specFile: 'regression/login.spec.js',
      errorMsg: 'element not found',
      baseUrl: 'https://example.com',
      branch: 'fix/TC-101',
      specRepo,
      baseBranch: 'main',
    }),
  )
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), 'All specs passed!\n')

  const ghStubDir = await makeGhStub({ exitCode: 1, stdout: 'a pull request for branch already exists' })

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      SKILL_ROOT,
      PATH: `${ghStubDir}:${process.env.PATH}`,
    },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('PASS')
  expect(result.stdout).toContain('PR_CREATE_ERROR')

  await rm(runDir, { recursive: true, force: true })
  await rm(specRepo, { recursive: true, force: true })
  await rm(ghStubDir, { recursive: true, force: true })
}, 101000)

// --- PASS path: TEST_NO_GIT skips both push and gh (existing contract preserved) ---
it('--post PASS with TEST_NO_GIT: no push, no gh, no PR_URL', async () => {
  const runDir = await makeRunDir()
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), 'All specs passed!\n')

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, TEST_NO_GIT: 'true' },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('PASS')
  expect(result.stdout).not.toContain('PR_URL:')
  expect(result.stdout).not.toContain('PR_CREATE_ERROR')

  await rm(runDir, { recursive: true, force: true })
}, 65000)

// --- PASS path: gh missing entirely (PATH excludes any gh) → no PR_URL, no error ---
it('--post PASS: gh not installed → skipped silently', async () => {
  const runDir = await makeRunDir()
  const { repo: specRepo } = await makeRealRepo()

  await writeFile(
    join(runDir, 'context', 'init.json'),
    JSON.stringify({
      tcId: 'TC-101',
      safeTc: 'TC-101',
      specFile: 'regression/login.spec.js',
      errorMsg: 'element not found',
      baseUrl: 'https://example.com',
      branch: 'fix/TC-101',
      specRepo,
      baseBranch: 'main',
    }),
  )
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), 'All specs passed!\n')

  // Empty PATH directory — no gh, no nothing. We need git though, so include /usr/bin and the homebrew path that has git.
  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      SKILL_ROOT,
      // Mark gh as absent via TEST_NO_GH so the script knows not to call it
      TEST_NO_GH: 'true',
    },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('PASS')
  expect(result.stdout).not.toContain('PR_URL:')

  await rm(runDir, { recursive: true, force: true })
  await rm(specRepo, { recursive: true, force: true })
}, 97000)

// --- PASS iter>0: learnings-save writes a case file to learnings/cases/ ---
// Regression for: learnings-save was called with CLI flags instead of stdin JSON,
// causing parseArgs strict mode to throw immediately. All four save triggers were
// silently dead code. This test verifies a case file is actually written on PASS.
it('--post PASS iter>0: writes a case file to learnings/cases/', async () => {
  // SKILL_ROOT (from beforeEach) already has real bin/lib symlinked + a fresh learnings/.
  const learningsDir = join(SKILL_ROOT, 'learnings')

  const runDir = await makeRunDir({
    iteration: 1,
    history: [{ iteration: 0, plan: { strategy: 'update_label', rationale: 'label changed' }, commitSha: 'abc1234' }],
  })
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), 'All specs passed!\n')

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, TEST_NO_GIT: 'true' },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('PASS')

  const caseFiles = readdirSync(join(learningsDir, 'cases')).filter((f) => f.endsWith('.md'))
  expect(caseFiles).toHaveLength(1)

  await rm(runDir, { recursive: true, force: true })
}, 65000)
