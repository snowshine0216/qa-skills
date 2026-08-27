import { spawnSync } from 'node:child_process'

const spawnFailure = (bin, error) => ({
  code: 1,
  stdout: '',
  stderr: `${bin} spawn failed: ${error?.code || error?.name || 'unknown'}`,
})

export function runPlaywrightCli(args, options = {}) {
  const bin = process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN || 'playwright-cli'
  const { spawn = spawnSync, ...spawnOptions } = options
  let result
  try {
    result = spawn(bin, args, { encoding: 'utf8', ...spawnOptions })
  } catch (error) {
    return Promise.resolve(spawnFailure(bin, error))
  }
  if (result.error) return Promise.resolve(spawnFailure(bin, result.error))
  return Promise.resolve({
    code: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  })
}
