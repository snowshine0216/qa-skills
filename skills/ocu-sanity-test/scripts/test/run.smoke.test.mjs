import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { parseArgs, resolvePartsToRun } from '../run.mjs'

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
  it('parses comma-separated resume parts without losing the from-step target', () => {
    const opts = parseArgs(['--resume', '--run-id', 'r1', '--part', 'part1-dashboard,part2-report', '--from-step', 'p1-s15'])
    expect(resolvePartsToRun(opts)).toEqual({
      partsToRun: ['part1-dashboard', 'part2-report'],
      resumePart: 'part1-dashboard',
    })
  })

  it('adds P5 to the default workflow only when CatchErrorDetect is enabled', () => {
    expect(resolvePartsToRun({}).partsToRun).toEqual(['part1-dashboard', 'part2-report', 'part3-web', 'part4-mobile'])
    expect(resolvePartsToRun({ CatchErrorDetect: true }).partsToRun).toEqual([
      'part1-dashboard',
      'part2-report',
      'part3-web',
      'part4-mobile',
      'part5-unpublish-cube-error',
    ])
  })

  it('appends P5 to an explicit non-resume part list when CatchErrorDetect is enabled', () => {
    expect(resolvePartsToRun({ CatchErrorDetect: true, part: 'part1-dashboard,part2-report' }).partsToRun).toEqual([
      'part1-dashboard',
      'part2-report',
      'part5-unpublish-cube-error',
    ])
  })

  it('does not append P5 to an explicit resume part list', () => {
    expect(resolvePartsToRun({ CatchErrorDetect: true, resume: true, part: 'part1-dashboard,part2-report' }).partsToRun).toEqual([
      'part1-dashboard',
      'part2-report',
    ])
  })

  it('parses the P5 dashboard URL flag', () => {
    expect(parseArgs(['--CatchErrorDetect', '--p5-dashboard-url', 'https://lib/p5'])).toMatchObject({
      CatchErrorDetect: true,
      p5DashboardUrl: 'https://lib/p5',
    })
  })

  it('exits non-zero and prints the required-input reminder when env is empty', () => {
    const res = spawnSync(process.execPath, [runMjs], {
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
      env: { PATH: process.env.PATH }, // strip all OCU_*/URL vars
    })
    expect(res.status).not.toBe(0)
    expect(res.stderr + res.stdout).toMatch(/LIBRARY_URL/)
    expect(res.stderr + res.stdout).toMatch(/OCU_MOBILE_PASSWORD/)
  })

  it('rejects --from-step without --part', () => {
    const res = spawnSync(process.execPath, [runMjs, '--from-step', 'foo'], {
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
      env: fullEnv(),
    })
    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/from-step requires --part/)
  })

  it('rejects --resume without --run-id', () => {
    const res = spawnSync(
      process.execPath,
      [runMjs, '--resume', '--part', 'part1-dashboard', '--from-step', 'foo'],
      { encoding: 'utf8', env: fullEnv(), timeout: NODE_TIMEOUT_MS },
    )
    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/resume requires --run-id/)
  })
})
