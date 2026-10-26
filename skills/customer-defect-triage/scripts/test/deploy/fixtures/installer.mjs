import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

const deployDir = fileURLToPath(new URL('../../../../deploy/', import.meta.url))
const write = (path, value) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}
const executable = (path, value) => {
  write(path, `#!/bin/sh\n${value}\n`)
  chmodSync(path, 0o755)
}

export function installerFixture(root, { existing = true } = {}) {
  const home = join(root, 'isolated home')
  const dataRoot = join(root, 'primary data checkout')
  const bin = join(root, 'bin')
  const calls = join(root, 'service-calls')
  const installDir = join(home, 'Library/Application Support/com.qa-skills.customer-defect-triage.refresh')
  const labels = ['com.qa-skills.customer-defect-triage', 'com.qa-skills.customer-defect-triage.refresh']
  const projection = join(dataRoot, 'output/customer-defect-triage/runtime/hours/run-1/projection.json')
  write(projection, '{}')
  if (existing) {
    for (const name of ['refresh-and-serve.sh', 'serve-live.sh', 'last-projection.path']) {
      write(join(installDir, name), `prior ${name}\n`)
    }
    labels.forEach((label) => write(join(home, 'Library/LaunchAgents', `${label}.plist`), `prior ${label}\n`))
  }
  executable(join(bin, 'launchctl'), 'echo "launchctl $*" >> "$CDT_CALLS"\nif [ -n "${CDT_GIT_ENV_CAPTURE:-}" ]; then printf "%s\\n" "$GIT_DIR" > "$CDT_GIT_ENV_CAPTURE"; fi')
  executable(join(bin, 'signal-listeners'), 'echo "kill $*" >> "$CDT_CALLS"')
  executable(join(bin, 'lsof'), 'if grep -q kickstart "$CDT_CALLS" 2>/dev/null; then echo new-listener; elif ! grep -q "^kill " "$CDT_CALLS" 2>/dev/null; then echo prior-listener; fi\necho lsof >> "$CDT_CALLS"')
  const { QA_SKILLS_CODE_ROOT: _override, ...baseEnv } = process.env
  const env = { ...baseEnv, HOME: home, PATH: `${bin}:${process.env.PATH}`, QA_SKILLS_HOME: dataRoot,
    CDT_CALLS: calls, CDT_LSOF_BIN: join(bin, 'lsof'), CDT_KILL_BIN: join(bin, 'signal-listeners') }
  const run = (codeRoot, overrides = {}) => spawnSync('bash', [join(deployDir, 'install-refresh.sh')], {
    encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
    env: { ...env, ...(codeRoot == null ? {} : { QA_SKILLS_CODE_ROOT: codeRoot }), ...overrides },
  })
  return { home, dataRoot, calls, installDir, labels, projection, run }
}

export const treeContents = (root) => !existsSync(root) ? null : Object.fromEntries(
  readdirSync(root, { recursive: true, withFileTypes: true }).map((entry) => {
    const path = join(entry.parentPath, entry.name)
    return [path.slice(root.length), entry.isDirectory() ? 'directory' : readFileSync(path).toString('base64')]
  }),
)
