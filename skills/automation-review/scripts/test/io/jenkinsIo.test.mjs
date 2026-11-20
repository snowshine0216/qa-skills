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
    await expect(io.console('J', 23)).rejects.toThrow(/^jenkins console J#23 failed \(HTTP 401\)$/)
    await expect(io.console('J', 23)).rejects.not.toThrow(/admin:pw/)
  })

  // jenkins.mjs exits 10 on a non-ok HTTP response and prints pretty JSON { ok, status, url, error } on stderr.
  const httpFailure = (status, body = '<html><body>Not Found</body></html>') =>
    Object.assign(new Error('Command failed'), { code: 10, stderr: `${JSON.stringify({ ok: false, status, url: `https://j/job/Reset_WDIO/54/consoleText`, error: body }, null, 2)}\n` })
  const failedConsole = async (failure, verb = 'console') => {
    const { run } = fakeRun({ [verb]: failure })
    const io = createJenkinsIo({ ci: 'web_dossier_ci', proxy: PROXY, run, env: {} })
    return (verb === 'console' ? io.console('Reset_WDIO', 54) : io.build('Reset_WDIO', 54)).catch((error) => error)
  }

  it('a console 404 states the HTTP status and is kind "discarded" (Jenkins dropped the build), never the body', async () => {
    const error = await failedConsole(httpFailure(404))
    expect(error.message).toBe('jenkins console Reset_WDIO#54 failed (HTTP 404)')
    expect(error).toMatchObject({ kind: 'discarded', httpStatus: 404 })
  })

  it('another HTTP failure states its status and is kind "http"', async () => {
    const error = await failedConsole(httpFailure(500, 'x'.repeat(5000)))
    expect(error.message).toBe('jenkins console Reset_WDIO#54 failed (HTTP 500)')
    expect(error).toMatchObject({ kind: 'http', httpStatus: 500 })
  })

  it('a 404 for a verb other than console is kind "http", not "discarded"', async () => {
    const error = await failedConsole(httpFailure(404), 'status')
    expect(error.message).toBe('jenkins status Reset_WDIO#54 failed (HTTP 404)')
    expect(error.kind).toBe('http')
  })

  it('stderr that is not JSON keeps the exit code and its first line, redacted', async () => {
    const error = await failedConsole(Object.assign(new Error('Command failed'), { code: 2, stderr: 'Error: connect ECONNREFUSED https://admin:pw@j\nmore' }))
    expect(error.message).toMatch(/^jenkins console Reset_WDIO#54 failed \(exit 2\): Error: connect ECONNREFUSED/)
    expect(error.message).not.toMatch(/admin:pw|more/)
    expect(error).toMatchObject({ kind: 'exit', httpStatus: null })
  })

  it('a timed-out child is kind "timeout"', async () => {
    const error = await failedConsole(Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM', stderr: '' }))
    expect(error.message).toBe('jenkins console Reset_WDIO#54 failed (timeout)')
    expect(error.kind).toBe('timeout')
  })
})
