// PURE: local-green WDIO argv, cwd, env patch, and operator receipt.
import { join } from 'node:path'
import { CONTRACT_PATH_ROOT } from '../contract/schema.mjs'

export const LOCAL_RUN_CWD = 'tests/wdio'

function xmlRelativePath(configPath) {
  const path = String(configPath ?? '')
  if (path.startsWith(CONTRACT_PATH_ROOT)) return path.slice(CONTRACT_PATH_ROOT.length)
  return path
}

function receiptText({ xml, base, user, password, passwordEnvName }) {
  const lines = [
    'HEADLESS=1 npm run regression -- \\',
    `  ${xml} \\`,
    `  ${base} \\`,
    `  ${user} \\`,
    `  ${password}`,
  ]
  const envName = String(passwordEnvName ?? '').trim()
  if (!envName) return lines.join('\n')
  return [...lines, `# password env ${envName}`].join('\n')
}

export function buildLocalRunCommand({
  worktreePath, configPath, baseUrl, username, passwordEnvName,
} = {}) {
  const cwd = join(worktreePath, LOCAL_RUN_CWD)
  const xml = `--xml=${xmlRelativePath(configPath)}`
  const base = `--baseUrl=${baseUrl}`
  const user = `--params.credentials.username=${username}`
  const password = '--params.credentials.password='
  const argv = ['run', 'regression', '--', xml, base, user, password]
  return {
    cwd,
    argv,
    envPatch: { HEADLESS: '1' },
    receiptText: receiptText({ xml, base, user, password, passwordEnvName }),
  }
}
