import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { FALLBACK_ENV_DEFAULT, bucketOf, fallbackEnabledOf, fallbackSlotOf, runTriage, slotOf } from '../../lib/verify/triage.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'

const SKILL_ROOT = resolve(import.meta.dirname, '..', '..', '..')
const ROOT = '/m/output/defect-verify'
const inc = (nextAction, env = 'PQ2SM') => ({ nextAction, target: { env } })

describe('fallback slot (P3.1)', () => {
  it('defaults to TEC_L_1183620; DEFECT_VERIFY_FALLBACK_ENV (host or slot) overrides', () => {
    expect(FALLBACK_ENV_DEFAULT).toBe('TEC_L_1183620')
    expect(fallbackSlotOf({})).toBe('TEC_L_1183620')
    expect(fallbackSlotOf(undefined)).toBe('TEC_L_1183620')
    expect(fallbackSlotOf({ DEFECT_VERIFY_FALLBACK_ENV: 'tec-l-99' })).toBe('TEC_L_99')
    expect(fallbackSlotOf({ DEFECT_VERIFY_FALLBACK_ENV: 'TEC_L_7' })).toBe('TEC_L_7')
    expect(fallbackSlotOf({ DEFECT_VERIFY_FALLBACK_ENV: '  ' })).toBe('TEC_L_1183620')
  })
  it('slotOf normalises a host to a slot; non-strings are null', () => {
    expect(slotOf('tec-l-1183620')).toBe('TEC_L_1183620')
    expect(slotOf(null)).toBeNull()
  })
})

describe('fallback toggle (V2.1)', () => {
  it('is off by default; only DEFECT_VERIFY_FALLBACK=true turns it on', () => {
    expect(fallbackEnabledOf(undefined)).toBe(false)
    expect(fallbackEnabledOf({})).toBe(false)
    for (const v of ['false', '1', 'yes', '', 'on']) expect(fallbackEnabledOf({ DEFECT_VERIFY_FALLBACK: v })).toBe(false)
    expect(fallbackEnabledOf({ DEFECT_VERIFY_FALLBACK: 'true' })).toBe(true)
    expect(fallbackEnabledOf({ DEFECT_VERIFY_FALLBACK: ' TRUE ' })).toBe(true)
  })
})

describe('bucketOf with the fallback off (V2.2)', () => {
  it('AWAIT_ENV_UPGRADE / WAITING_FOR_BUILD are wait, never fallback', () => {
    for (const next of ['AWAIT_ENV_UPGRADE', 'WAITING_FOR_BUILD']) {
      expect(bucketOf({ inclusion: inc(next), hasOriginal: false, fallbackSlot: 'TEC_L_1183620', fallbackEnabled: false })).toBe('wait')
      expect(bucketOf({ inclusion: inc(next), hasOriginal: false, fallbackSlot: 'TEC_L_1183620' })).toBe('wait')
    }
  })
  it('VERIFY, INSTALL_APP and UNKNOWN are unchanged', () => {
    expect(bucketOf({ inclusion: inc('VERIFY'), hasOriginal: false, fallbackSlot: 'X' })).toBe('verify')
    expect(bucketOf({ inclusion: inc('INSTALL_APP'), hasOriginal: false, fallbackSlot: 'X' })).toBe('install')
    expect(bucketOf({ inclusion: inc('UNKNOWN'), hasOriginal: false, fallbackSlot: 'X' })).toBe('unknown')
  })
})

describe('bucketOf with the fallback on (P2.1)', () => {
  const slot = 'TEC_L_1183620'
  const bucketOn = (args) => bucketOf({ ...args, fallbackEnabled: true })
  it('VERIFY and CONFIRM_IN_UI are verify; INSTALL_APP is install', () => {
    expect(bucketOn({ inclusion: inc('VERIFY'), hasOriginal: false, fallbackSlot: slot })).toBe('verify')
    expect(bucketOn({ inclusion: inc('CONFIRM_IN_UI'), hasOriginal: true, fallbackSlot: slot })).toBe('verify')
    expect(bucketOn({ inclusion: inc('INSTALL_APP'), hasOriginal: false, fallbackSlot: slot })).toBe('install')
  })
  it('AWAIT_ENV_UPGRADE / WAITING_FOR_BUILD off the fallback env, never fallen back, is fallback', () => {
    expect(bucketOn({ inclusion: inc('AWAIT_ENV_UPGRADE'), hasOriginal: false, fallbackSlot: slot })).toBe('fallback')
    expect(bucketOn({ inclusion: inc('WAITING_FOR_BUILD', null), hasOriginal: false, fallbackSlot: slot })).toBe('fallback')
  })
  it('the same on the fallback env (host or slot), or after a fallback, is wait', () => {
    expect(bucketOn({ inclusion: inc('WAITING_FOR_BUILD', 'tec-l-1183620'), hasOriginal: false, fallbackSlot: slot })).toBe('wait')
    expect(bucketOn({ inclusion: inc('AWAIT_ENV_UPGRADE', 'TEC_L_1183620'), hasOriginal: false, fallbackSlot: slot })).toBe('wait')
    expect(bucketOn({ inclusion: inc('AWAIT_ENV_UPGRADE'), hasOriginal: true, fallbackSlot: slot })).toBe('wait')
  })
  it('UNKNOWN, anything else, or no inclusion is unknown', () => {
    expect(bucketOn({ inclusion: inc('UNKNOWN'), hasOriginal: false, fallbackSlot: slot })).toBe('unknown')
    expect(bucketOn({ inclusion: inc('SOMETHING'), hasOriginal: false, fallbackSlot: slot })).toBe('unknown')
    expect(bucketOn({ inclusion: null, hasOriginal: false, fallbackSlot: slot })).toBe('unknown')
  })
})

// In-memory run folders: { [path]: json }; a path absent from files throws on read like a missing file.
const depsOf = (files, env = {}) => ({
  env,
  isFile: (p) => Object.hasOwn(files, p),
  readJson: (p) => {
    if (!Object.hasOwn(files, p)) throw new Error(`ENOENT ${p}`)
    if (files[p] === 'BAD') throw new SyntaxError('bad json')
    return files[p]
  },
})

describe('runTriage', () => {
  const a = `${ROOT}/BCIN-1/20261128T0100Z-claude`
  const b = `${ROOT}/BCIN-2/20261128T0101Z-claude`
  const c = `${ROOT}/BCIN-3/20261128T0102Z-claude`
  const d = `${ROOT}/BCIN-4/20261128T0103Z-claude`
  const files = {
    [`${a}/inclusion.json`]: inc('VERIFY', 'PQ2SM'),
    [`${b}/inclusion.json`]: inc('WAITING_FOR_BUILD', 'PQ2SM'),
    [`${c}/inclusion.json`]: 'BAD',
  }

  const ON = { DEFECT_VERIFY_FALLBACK: 'true' }

  it('--json lists each run and the keys per bucket, with the fallback slot and toggle', async () => {
    const res = await runTriage([a, b, c, d, '--json'], depsOf(files, ON))
    expect(res.code).toBe(0)
    const out = JSON.parse(res.stdout)
    expect(out.fallbackSlot).toBe('TEC_L_1183620')
    expect(out.fallbackEnabled).toBe(true)
    expect(out.runs).toEqual([
      { runDir: a, key: 'BCIN-1', bucket: 'verify', nextAction: 'VERIFY', env: 'PQ2SM' },
      { runDir: b, key: 'BCIN-2', bucket: 'fallback', nextAction: 'WAITING_FOR_BUILD', env: 'PQ2SM' },
      { runDir: c, key: 'BCIN-3', bucket: 'unknown', nextAction: null, env: null },
      { runDir: d, key: 'BCIN-4', bucket: 'unknown', nextAction: null, env: null },
    ])
    expect(out.buckets).toEqual({ verify: ['BCIN-1'], install: [], fallback: ['BCIN-2'], wait: [], unknown: ['BCIN-3', 'BCIN-4'] })
  })

  it('an existing inclusion-original.json turns a fallback into wait; the env override applies', async () => {
    const withOriginal = { ...files, [`${b}/inclusion-original.json`]: inc('WAITING_FOR_BUILD') }
    const out = JSON.parse((await runTriage([b, '--json'], depsOf(withOriginal, ON))).stdout)
    expect(out.buckets.wait).toEqual(['BCIN-2'])
    const onSlot = JSON.parse((await runTriage([b, '--json'], depsOf(files, { ...ON, DEFECT_VERIFY_FALLBACK_ENV: 'pq2sm' }))).stdout)
    expect(onSlot).toMatchObject({ fallbackSlot: 'PQ2SM', buckets: { wait: ['BCIN-2'] } })
  })

  it('text: one tab-separated line per run, then a summary line', async () => {
    const res = await runTriage([a, b], depsOf(files, ON))
    expect(res.stdout).toBe([
      'BCIN-1\tverify\tVERIFY\tPQ2SM',
      'BCIN-2\tfallback\tWAITING_FOR_BUILD\tPQ2SM',
      'verify 1, install 0, fallback 1, wait 0, unknown 0 (fallback env TEC_L_1183620)',
    ].join('\n') + '\n')
  })

  it('fallback off (default): a waiting run is wait, fallbackEnabled is false, the summary says off (V2.2)', async () => {
    const out = JSON.parse((await runTriage([a, b, '--json'], depsOf(files))).stdout)
    expect(out.fallbackEnabled).toBe(false)
    expect(out.buckets).toMatchObject({ verify: ['BCIN-1'], fallback: [], wait: ['BCIN-2'] })
    const text = (await runTriage([a, b], depsOf(files))).stdout
    expect(text).toContain('BCIN-2\twait\tWAITING_FOR_BUILD\tPQ2SM')
    expect(text).toContain('wait 1, unknown 0 (fallback off)')
  })

  it('no run dir, or an argument that is not a run dir, is a usage error (exit 1)', async () => {
    expect((await runTriage([], depsOf(files))).code).toBe(1)
    expect((await runTriage(['--json'], depsOf(files))).code).toBe(1)
    const bad = await runTriage([a, '/tmp/nope'], depsOf(files))
    expect(bad.code).toBe(1)
    expect(bad.stderr).toContain('/tmp/nope')
  })

  it('is wired into runVerify as the triage verb', async () => {
    const res = await runVerify(['triage', a, '--json'], depsOf(files))
    expect(JSON.parse(res.stdout).buckets.verify).toEqual(['BCIN-1'])
  })
})

describe('run.sh triage (subprocess)', () => {
  it('reads real run folders and exits 0', () => {
    const runDir = join(mkdtempSync(join(tmpdir(), 'dv-triage-')), 'output', 'defect-verify', 'BCIN-9', '20261128T0100Z-claude')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'inclusion.json'), JSON.stringify(inc('INSTALL_APP', 'tec-l-5')))
    const res = spawnSync('bash', ['scripts/run.sh', 'triage', runDir, '--json'], { cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(res.status).toBe(0)
    expect(JSON.parse(res.stdout).buckets.install).toEqual(['BCIN-9'])
  })
})
