// PURE: local-green WDIO argv, cwd, env patch, and operator receipt.
import { join } from 'node:path'

export const LOCAL_RUN_XML = 'specs/regression/config/ItemInfo_Description.config.xml'
export const LOCAL_RUN_CWD = 'tests/wdio'

export function buildLocalRunCommand({ worktreePath, baseUrl, username }) {
  const cwd = join(worktreePath, LOCAL_RUN_CWD)
  const xml = `--xml=${LOCAL_RUN_XML}`
  const base = `--baseUrl=${baseUrl}`
  const user = `--params.credentials.username=${username}`
  const password = '--params.credentials.password='
  const argv = ['run', 'regression', '--', xml, base, user, password]
  const receiptText = [
    'HEADLESS=1 npm run regression -- \\',
    `  ${xml} \\`,
    `  ${base} \\`,
    `  ${user} \\`,
    `  ${password}`,
  ].join('\n')
  return { cwd, argv, envPatch: { HEADLESS: '1' }, receiptText }
}
