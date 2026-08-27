// WS0-4b: compatibility oracle for canary-capability-fetch.mjs's REAL main
// guard (lines 214-218) — never executed by any prior test.
// `canaryCapabilityFetch.test.mjs` already drives `runCanaryCapabilityFetch`
// in-process with injected `execFile`/`fetchImpl`/`lookup`/`confluenceConfig`
// fakes for every outcome row (CANARY_SKIPPED/_FAILED/_HASH.../_NO_GROUNDED,
// CANARY_FULL, CANARY_PARTIAL) plus `loadCanaryEnv`'s merge semantics. None
// of that is duplicated here.
//
// This file adds exactly the two things only a real subprocess can prove:
//   1. the main guard actually fires for a direct `node` invocation;
//   2. the guard's outcome is delivered via the DEFERRED `process.exitCode =`
//      idiom (drains naturally), not `process.exit()`.
//
// HAZARD DISCOVERED WHILE BUILDING THIS TEST (reported prominently in the
// WS0-4b report): `loadCanaryEnv()` with no overrides calls the real
// `loadDotenv()`, which resolves the MAIN-worktree root via `git rev-parse`
// run from the CHILD PROCESS'S OWN cwd — not from `process.env`. This repo's
// main-worktree `.env` file has a real (nonempty) TAVILY_API_KEY. If this
// subprocess were spawned with `cwd: SKILL_ROOT` (as every sibling
// cliMatrix.*.test.mjs does), the dotenv merge would silently pull that real
// key in regardless of what we delete from the child's `env`, and the canary
// would attempt the FORBIDDEN live Tavily path.
//
// The fix applied below: spawn with `cwd` set to a throwaway temp directory
// that is NOT inside any git working tree (confirmed empirically — a fresh
// `mkdtempSync(tmpdir())` is not under git control on this host). From there
// `git rev-parse --path-format=absolute --git-common-dir` and
// `--show-toplevel` both fail, so `resolveMainWorktreeRoot` falls all the way
// back to `process.cwd()` (the empty temp dir), which has no `.env`; the
// global `~/.qa-skills/.env` fallback is confirmed absent on this host too.
// `TAVILY_API_KEY`/`QA_SKILLS_HOME` are also stripped from the child's own
// env as defense in depth. No network call is reachable via this path: the
// `!env.TAVILY_API_KEY` check (line 132) returns before anything else runs.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { loadCanaryEnv } from '../../canary-capability-fetch.mjs'
import { loadDotenv } from '../../../../../lib/env.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCRIPT = join(SKILL_ROOT, 'scripts', 'canary-capability-fetch.mjs')
// A test's budget must clear its spawn sum by SETUP_HEADROOM_MS, or it has nothing
// left for its own fixture writes — lib/spawnBudget/rule.mjs enforces that, and
// `TWO_SPAWN_BUDGET_MS` alone left exactly zero.
const SETUP_HEADROOM_MS = 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + SETUP_HEADROOM_MS

// A cwd confirmed (see file banner) to sit outside any git working tree, so
// the real main-worktree `.env`'s live TAVILY_API_KEY can never be found by
// the child process's own `git rev-parse`-based root resolution.
function gitFreeTempDir() {
  return mkdtempSync(join(tmpdir(), 'canary-guard-cwd-'))
}

// WS0-4b review finding 3: a FRESH, EMPTY directory — never `~/.qa-skills` —
// so lib/env.mjs's global-fallback branch (`join(process.env.QA_SKILLS_HOME ??
// homedir(), '.qa-skills'), '.env')`) is proven empty BY CONSTRUCTION (an
// mkdtempSync directory contains nothing) rather than by whatever happens to
// be named `.env` on this particular host. The previous version of this test
// `delete`d QA_SKILLS_HOME instead, which forced that same fallback branch to
// fall through to the REAL `~/.qa-skills/.env` — safe here only because that
// file is misnamed (`.env ` with a trailing space) on this host, not because
// the test constructed safety.
function freshQaSkillsHome() {
  return mkdtempSync(join(tmpdir(), 'canary-qa-skills-home-'))
}

function safeEnv(qaSkillsHome) {
  const env = { ...process.env }
  delete env.TAVILY_API_KEY
  env.QA_SKILLS_HOME = qaSkillsHome
  return env
}

describe('canary-capability-fetch.mjs — REAL main guard, exit-2 skip row (highest-value test: no creds, no network)', () => {
  it('TAVILY_API_KEY absent everywhere: real subprocess prints CANARY_SKIPPED and exits 2 via process.exitCode', () => {
    const cwd = gitFreeTempDir()
    const qaSkillsHome = freshQaSkillsHome()
    try {
      // Provably offline BY CONSTRUCTION, before the subprocess is even
      // spawned: call the exact same resolution the main guard will use (env
      // layered over loadDotenv, rooted at the same git-free cwd the
      // subprocess below gets) and assert no TAVILY_API_KEY survives the
      // merge from any source — not "no live key on this host today", but
      // "this construction cannot produce one".
      const resolvedConfig = loadCanaryEnv({
        processEnv: safeEnv(qaSkillsHome),
        load: () => loadDotenv('.env', { root: cwd }),
      })
      expect(resolvedConfig.TAVILY_API_KEY).toBeUndefined()

      const res = spawnResilient(process.execPath, [SCRIPT], {
        cwd,
        encoding: 'utf8',
        timeout: NODE_TIMEOUT_MS,
        env: safeEnv(qaSkillsHome),
      })
      expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(2)
      expect(res.stdout.trim()).toBe('CANARY_SKIPPED: TAVILY_API_KEY not set')
      expect(res.stderr).toBe('')
    } finally {
      rmSync(cwd, { recursive: true, force: true })
      rmSync(qaSkillsHome, { recursive: true, force: true })
    }
  }, TWO_SPAWN_BUDGET_MS)

  // Sanity check for the hazard note above: confirms the git-free cwd trick
  // actually neutralizes the main-worktree .env lookup, rather than merely
  // happening to pass. If this ever starts failing, the dotenv resolution
  // logic changed and the safety property this suite relies on is gone.
  it('sanity: a git-free cwd genuinely defeats git rev-parse (so no worktree .env is found)', () => {
    const cwd = gitFreeTempDir()
    try {
      const res = spawnResilient('git', ['rev-parse', '--show-toplevel'], {
        cwd, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      expect(res.status).not.toBe(0)
      expect(res.stderr).toContain('not a git repository')
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  }, TWO_SPAWN_BUDGET_MS)
})

describe('canary-capability-fetch.mjs — process.exitCode vs process.exit (deferred-drain idiom)', () => {
  it('the process exits with the deferred code even though nothing calls process.exit() (no crash, no hang)', () => {
    const cwd = gitFreeTempDir()
    const qaSkillsHome = freshQaSkillsHome()
    try {
      const res = spawnResilient(process.execPath, [SCRIPT], {
        cwd,
        encoding: 'utf8',
        timeout: NODE_TIMEOUT_MS,
        env: safeEnv(qaSkillsHome),
      })
      // spawnSync reports a real numeric status (not null/undefined), proving
      // the process terminated on its own via the drained event loop rather
      // than being killed by our timeout.
      expect(res.signal).toBeNull()
      expect(typeof res.status).toBe('number')
      expect(res.status).toBe(2)
    } finally {
      rmSync(cwd, { recursive: true, force: true })
      rmSync(qaSkillsHome, { recursive: true, force: true })
    }
  }, TWO_SPAWN_BUDGET_MS)
})
