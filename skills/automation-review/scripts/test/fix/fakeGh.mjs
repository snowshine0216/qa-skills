// A fake `gh` for the run.sh fix-record tests, first on PATH: `gh pr view <url> --json isDraft,url,headRefName`
// prints the PR per env (FAKE_GH ok | fail, FAKE_GH_DRAFT true | false, FAKE_GH_HEAD <branch>); every call is
// recorded under <dir>/calls. Any other verb exits 99 (create, edit, ready, merge…): fix-record only reads.
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const GH = `#!/bin/bash
calls="\${FAKE_DIR}/calls"; mkdir -p "\${calls}"
n=$(( $(ls "\${calls}" | grep -c '\\.argv$') + 1 ))
printf '%s\\n' "$@" > "\${calls}/\${n}.argv"
if [ "$1 $2" != "pr view" ]; then echo "fake gh: unexpected verb $1 $2" >&2; exit 99; fi
[ "\${FAKE_GH:-ok}" = ok ] || { echo 'HTTP 401: Bad credentials' >&2; exit 1; }
printf '{"isDraft":%s,"url":"%s","headRefName":"%s"}\\n' "\${FAKE_GH_DRAFT:-true}" "$3" "\${FAKE_GH_HEAD}"
`

/** Writes the fake into <dir>/bin; returns the env that puts it first on PATH. */
export const fakeGh = (dir, behaviour = {}) => {
  mkdirSync(join(dir, 'bin'), { recursive: true })
  writeFileSync(join(dir, 'bin', 'gh'), GH)
  chmodSync(join(dir, 'bin', 'gh'), 0o755)
  return { PATH: `${join(dir, 'bin')}:${process.env.PATH}`, FAKE_DIR: dir, ...behaviour }
}

export const ghCalls = (dir) => {
  const calls = join(dir, 'calls')
  if (!existsSync(calls)) return []
  return readdirSync(calls).filter((f) => f.endsWith('.argv')).sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
    .map((f) => readFileSync(join(calls, f), 'utf8').trim().split('\n'))
}
