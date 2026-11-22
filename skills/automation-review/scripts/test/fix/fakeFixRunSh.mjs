// A fake qa-wdio-fix-jobs run.sh for the fix chain tests (fix/chainIo.mjs, run.sh fix / fix-resume), reached only
// through the AUTOMATION_REVIEW_TEST_FIX_RUN_SH seam (honoured under AUTOMATION_REVIEW_TEST_SEAMS=1). Each verb's
// behaviour comes from FAKE_<VERB> (ok by default); every call is logged to <dir>/verbs.log with the session case.
// With FAKE_PROBE_DIR set, <dir>/probe-<verb> says whether that folder existed when the verb ran (yes | no).
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const FAKE_PR = 'https://github.com/mstr-kiai/web-dossier/pull/77'

export const FAKE_RUN_SH = `#!/bin/bash
verb="$1"
echo "$verb|$AUTOMATION_REVIEW_SESSION_CASE|$*" >> "$FAKE_DIR/verbs.log"
[ -z "$FAKE_PROBE_DIR" ] || { [ -d "$FAKE_PROBE_DIR" ] && echo yes || echo no; } > "$FAKE_DIR/probe-$verb"
var="FAKE_$(echo "$verb" | tr 'a-z-' 'A-Z_')"
mode="\${!var:-ok}"
case "$verb:$mode" in
  worktree:ok) echo '{"ok":true,"status":"ready"}' ;;
  worktree:fail) echo '{"ok":false,"status":"refused","reason":"git failed: no origin"}'; exit 3 ;;
  validate:ok) echo '{"ok":true}' ;;
  candidate:ok) echo '{"ok":true,"status":"candidate"}' ;;
  candidate:proposal) echo '{"ok":false,"status":"proposal-only","reason":"the safety scan flagged retry_added"}'; exit 3 ;;
  local-run:ok) echo '{"ok":true,"status":"green"}' ;;
  publish:ok) echo '{"ok":true,"status":"draft-pr","pr":"${FAKE_PR}","ciBuild":"https://ci.example/job/LibraryHome/9/"}' ;;
  publish:garbage) echo 'Usage: nope' >&2; exit 1 ;;
esac
`

/** Writes the fake into <dir>/run.sh; returns the env that enables the seam (FAKE_DIR is the fake gh's too). */
export const fakeFixRunSh = (dir) => {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'run.sh'), FAKE_RUN_SH)
  chmodSync(join(dir, 'run.sh'), 0o755)
  return { FAKE_DIR: dir, AUTOMATION_REVIEW_TEST_SEAMS: '1', AUTOMATION_REVIEW_TEST_FIX_RUN_SH: join(dir, 'run.sh') }
}

/** [verb, session case] per call, in order. */
export const fixVerbs = (dir) => (existsSync(join(dir, 'verbs.log'))
  ? readFileSync(join(dir, 'verbs.log'), 'utf8').trim().split('\n').map((l) => l.split('|').slice(0, 2))
  : [])