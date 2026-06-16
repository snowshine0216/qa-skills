import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const runMjs = join(here, '..', 'run.mjs')

const fullEnv = () => ({
  PATH: process.env.PATH,
  LIBRARY_URL: 'http://lib',
  WEB_URL: 'http://web',
  MOBILE_URL: 'http://mobile',
  OCU_USER: 'u',
  OCU_PASSWORD: 'p',
  OCU_MOBILE_USER: 'mu',
  OCU_MOBILE_PASSWORD: 'mp',
})

describe('run.mjs preflight', () => {
  it('exits non-zero and prints the required-input reminder when env is empty', () => {
    const res = spawnSync(process.execPath, [runMjs], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH }, // strip all OCU_*/URL vars
    })
    expect(res.status).not.toBe(0)
    expect(res.stderr + res.stdout).toMatch(/LIBRARY_URL/)
    expect(res.stderr + res.stdout).toMatch(/OCU_MOBILE_PASSWORD/)
  })

  it('rejects --from-step without --part', () => {
    const res = spawnSync(process.execPath, [runMjs, '--from-step', 'foo'], {
      encoding: 'utf8',
      env: fullEnv(),
    })
    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/from-step requires --part/)
  })

  it('rejects --resume without --run-id', () => {
    const res = spawnSync(
      process.execPath,
      [runMjs, '--resume', '--part', 'part1-dashboard', '--from-step', 'foo'],
      { encoding: 'utf8', env: fullEnv() },
    )
    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/resume requires --run-id/)
  })
})
