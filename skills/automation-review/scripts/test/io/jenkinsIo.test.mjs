import { describe, it, expect } from 'vitest'
import { childEnv, capConsole, createJenkinsIo, CONSOLE_CAP_BYTES, CONSOLE_TAIL_BYTES } from '../../lib/io/jenkinsIo.mjs'

const PROXY = 'http://10.23.37.244:8888'

describe('childEnv', () => {
  it('adds the proxy for the child only and leaves the parent env untouched', () => {
    const parent = Object.freeze({ PATH: '/bin', HOME: '/h' })
    const env = childEnv(parent, PROXY)
    expect(env).toEqual({ PATH: '/bin', HOME: '/h', NODE_USE_ENV_PROXY: '1', HTTP_PROXY: PROXY, HTTPS_PROXY: PROXY, http_proxy: PROXY, https_proxy: PROXY })
    expect(parent).toEqual({ PATH: '/bin', HOME: '/h' })
  })
})

describe('capConsole', () => {
  it('uses a 20 MB cap with a 5 MB tail by default', () => {
    expect(CONSOLE_CAP_BYTES).toBe(20 * 1024 * 1024)
    expect(CONSOLE_TAIL_BYTES).toBe(5 * 1024 * 1024)
  })

  it('keeps a console under the cap unchanged', () => {
    expect(capConsole('a\nb\n', { cap: 100, tail: 10 })).toBe('a\nb\n')
  })

  it('keeps the head and the tail on whole lines with a truncation marker line', () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${String(i).padStart(3, '0')}`)
    const out = capConsole(lines.join('\n'), { cap: 200, tail: 60 }).split('\n')
    const marker = out.findIndex((l) => l.startsWith('----- automation-review: console truncated'))
    expect(marker).toBeGreaterThan(0)
    expect(out[0]).toBe('line 000')
    expect(out.at(-1)).toBe('line 099')
    expect(out.slice(0, marker).every((l) => /^line \d{3}$/.test(l))).toBe(true)
    expect(out.slice(marker + 1).every((l) => /^line \d{3}$/.test(l))).toBe(true)
    expect(out[marker]).toMatch(/\d+ bytes omitted/)
  })
})

const fakeRun = (responses) => {
  const calls = []
  const run = async (args, options) => {
    calls.push({ args, options })
    const key = args.slice(2, 3)[0]
    const response = responses[key]
    if (response instanceof Error) throw response
    return { stdout: response }
  }
  return { calls, run }
}

describe('createJenkinsIo', () => {
  const view = { view: 'ReportEditor', jobs: [] }
  const responses = {
    'view-snapshot': JSON.stringify(view),
    console: JSON.stringify({ job: 'J', build: '23', console: 'hello console' }),
    status: JSON.stringify({ number: 23, url: 'http://j/job/J/23/', result: 'FAILURE', timestamp: 5, actions: [] }),
  }

  it('spawns jenkins.mjs verbs with --ci and the proxy env, never touching process.env', async () => {
    const before = { ...process.env }
    const { calls, run } = fakeRun(responses)
    const io = createJenkinsIo({ ci: 'web_dossier_ci', proxy: PROXY, run, env: { PATH: '/bin' } })
    expect(await io.viewSnapshot('ReportEditor')).toEqual(view)
    expect(await io.console('J', 23)).toBe('hello console')
    expect(await io.build('J', 23)).toEqual({ number: 23, url: 'http://j/job/J/23/', result: 'FAILURE', timestamp: 5 })
    expect(calls.map((c) => c.args)).toEqual([
      ['--ci', 'web_dossier_ci', 'view-snapshot', '--view', 'ReportEditor'],
      ['--ci', 'web_dossier_ci', 'console', '--job', 'J', '--build', '23'],
      ['--ci', 'web_dossier_ci', 'status', '--job', 'J', '--build', '23'],
    ])
    expect(calls.every((c) => c.options.env.HTTPS_PROXY === PROXY && c.options.env.NODE_USE_ENV_PROXY === '1')).toBe(true)
    expect(calls.every((c) => c.options.timeout > 0)).toBe(true)
    expect(process.env).toEqual(before)
  })

  it('reports a failed child as an error naming the verb and job, without secrets', async () => {
    const failure = Object.assign(new Error('Command failed'), { code: 10, stderr: '{"ok":false,"status":401,"url":"https://admin:pw@j/x"}' })
    const { run } = fakeRun({ console: failure })
    const io = createJenkinsIo({ ci: 'web_dossier_ci', proxy: PROXY, run, env: {} })
    await expect(io.console('J', 23)).rejects.toThrow(/^jenkins console J#23 failed \(exit 10\)/)
    await expect(io.console('J', 23)).rejects.not.toThrow(/admin:pw/)
  })
})
