// Offline guard for the harness-scorecard tests only (skills/harness-scorecard/**). Every other suite is
// left exactly as it was: the guard is decided per test file from vitest's own test path.
//
// Why: the harness-scorecard readers default to the real `gh` (ghRunner.mjs) and the real jira-cli REST
// helper (jira-read.sh / jira-label.sh). A test that forgets its fake would read GitHub or Jira with the
// operator's credentials and still pass. Here such a call fails loudly instead:
//   - a refusing `gh` goes first on PATH (exits 97, "REAL_GH_BLOCKED_IN_TESTS" on stderr);
//   - HARNESS_JIRA_REST_LIB points at a lib whose helpers all fail ("REAL_JIRA_BLOCKED_IN_TESTS").
// A test that needs its own fake sets it after this runs (its PATH entry first, its own
// HARNESS_JIRA_REST_LIB), so it still wins. An outer shell's HARNESS_JIRA_REST_LIB is overridden on
// purpose: it may point at a real lib. Both values are put back when the file's tests finish.
//
// Proven by skills/harness-scorecard/scripts/test/offlineGuard.test.mjs.
import { delimiter, dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, expect } from 'vitest'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCOPE = `${join('skills', 'harness-scorecard')}${sep}`
const OFFLINE = join(REPO_ROOT, 'skills', 'harness-scorecard', 'scripts', 'test', 'offline')
const GUARDED = ['PATH', 'HARNESS_JIRA_REST_LIB']

const inScope = (testPath) => typeof testPath === 'string' && relative(REPO_ROOT, testPath).startsWith(SCOPE)

const restore = (saved) => saved.forEach(([name, value]) => {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
})

if (inScope(expect.getState().testPath)) {
  const saved = GUARDED.map((name) => [name, process.env[name]])
  process.env.PATH = [join(OFFLINE, 'bin'), process.env.PATH].filter(Boolean).join(delimiter)
  process.env.HARNESS_JIRA_REST_LIB = join(OFFLINE, 'jira-rest-blocked.sh')
  afterAll(() => restore(saved))
}
