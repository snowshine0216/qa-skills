// The scrubbed environment of whatever approved-draft runs from the fix worktree (security audit D, Checkpoint F H2(d)),
// pure: the sandboxed WDIO runner (HOME / TMPDIR come from the sandbox) and the repository's own hook installer /
// checker (approved/repoIsolation.mjs adds the pinned gitdir). PATH, LANG and HEADLESS=1 only: no token, no SSH agent,
// no cloud key, no HOME. Test variables (FAKE_*) pass only under the test seams.
import { testSeamsOn } from '../../../../../lib/qa-review/testSeams.mjs'

export const runnerEnv = (env) => ({
  PATH: env.PATH ?? '/usr/bin:/bin', LANG: env.LANG ?? 'en_US.UTF-8', HEADLESS: '1',
  ...(testSeamsOn(env) ? Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith('FAKE_'))) : {}),
})
