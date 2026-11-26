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

const PARENT_TREE = 'number,building,timestamp,result,actions[parameters[name,value]]'
const SECRET = 'S3cr3t-Pa55!'
const parentBody = (version) => JSON.stringify({
  _class: 'multijob', number: 922, building: false, timestamp: 1795646412892, result: 'FAILURE',
  url: 'http://j/job/LibraryWeb_Report_MultiJob/922/',
  actions: [
    { _class: 'cause', causes: [{ upstreamProject: 'Tanzu_Report_Env_Upgrade', upstreamBuild: 1755 }] },
    {
      _class: 'hudson.model.ParametersAction',
      parameters: [
        { _class: 'p', name: 'webServerPassword', value: SECRET },
        { _class: 'p', name: 'webServerUser', value: 'admin-user' },
        { _class: 'p', name: 'MSTR_PLATFORM_VERSION', value: version },
        { _class: 'p', name: 'libraryUrl', value: 'https://library.internal/MicroStrategyLibrary/' },
      ],
    },
  ],
})

describe('createJenkinsIo.parentBuild', () => {
  it('reads one build with the parameter tree and returns only the five round keys', async () => {
    const { calls, run } = fakeRun({ status: parentBody('11.6.1200.0167') })
    const io = createJenkinsIo({ ci: 'web_dossier_ci', proxy: PROXY, run, env: {} })
    const result = await io.parentBuild('LibraryWeb_Report_MultiJob', 922)
    expect(calls[0].args).toEqual(['--ci', 'web_dossier_ci', 'status', '--job', 'LibraryWeb_Report_MultiJob', '--build', '922', '--tree', PARENT_TREE])
    expect(result).toEqual({ number: 922, building: false, timestamp: 1795646412892, result: 'FAILURE', platformVersion: '11.6.1200.0167' })
    expect(Object.keys(result).sort()).toEqual(['building', 'number', 'platformVersion', 'result', 'timestamp'])
    const text = JSON.stringify(result)
    for (const leaked of ['webServerPassword', SECRET, 'webServerUser', 'admin-user', 'libraryUrl', 'library.internal', 'MSTR_PLATFORM_VERSION', 'parameters', 'Tanzu_Report_Env_Upgrade']) {
      expect(text).not.toContain(leaked)
    }
  })

  it('an empty or missing version is null', async () => {
    const io = (body) => createJenkinsIo({ ci: 'c', proxy: PROXY, run: fakeRun({ status: body }).run, env: {} })
    expect((await io(parentBody('')).parentBuild('D', 68)).platformVersion).toBeNull()
    expect((await io(JSON.stringify({ number: 1, building: true, timestamp: 2, result: null })).parentBuild('D', 1)))
      .toEqual({ number: 1, building: true, timestamp: 2, result: null, platformVersion: null })
  })

  it('a 404 throws the failure error with kind "http" and httpStatus 404', async () => {
    const failure = Object.assign(new Error('Command failed'), { code: 10, stderr: JSON.stringify({ ok: false, status: 404, url: 'https://j/job/X/38/api/json', error: 'x' }) })
    const io = createJenkinsIo({ ci: 'c', proxy: PROXY, run: fakeRun({ status: failure }).run, env: {} })
    const error = await io.parentBuild('LibraryWeb_Cutomapp_Multijob', 38).catch((e) => e)
    expect(error.message).toBe('jenkins status LibraryWeb_Cutomapp_Multijob#38 failed (HTTP 404)')
    expect(error).toMatchObject({ kind: 'http', httpStatus: 404 })
  })
})

describe('createJenkinsIo.recentBuilds', () => {
  const recentTree = (n) => `builds[number,building,result,timestamp,actions[causes[upstreamProject,upstreamBuild]]]{0,${n}}`
  const body = JSON.stringify({
    _class: 'job',
    builds: [
      { _class: 'b', number: 393, building: false, result: 'FAILURE', timestamp: 30, actions: [{ causes: [{ upstreamProject: 'AG', upstreamBuild: 252 }, { userId: 'u' }] }, {}, { causes: [{ upstreamProject: 'AGGrid_FitTo', upstreamBuild: 392 }] }] },
      { _class: 'b', number: 392, building: true, result: null, timestamp: 20, actions: [{ causes: [{ userName: 'x' }] }] },
      { _class: 'b', number: 391, timestamp: 10 },
    ],
  })

  it('reads the job builds tree (last 10 by default) and normalizes causes', async () => {
    const { calls, run } = fakeRun({ status: body })
    const io = createJenkinsIo({ ci: 'c', proxy: PROXY, run, env: {} })
    expect(await io.recentBuilds('AGGrid_FitTo')).toEqual([
      { number: 393, building: false, result: 'FAILURE', timestamp: 30, causes: [{ upstreamProject: 'AG', upstreamBuild: 252 }, { upstreamProject: 'AGGrid_FitTo', upstreamBuild: 392 }] },
      { number: 392, building: true, result: null, timestamp: 20, causes: [] },
      { number: 391, building: false, result: null, timestamp: 10, causes: [] },
    ])
    expect(calls[0].args).toEqual(['--ci', 'c', 'status', '--job', 'AGGrid_FitTo', '--tree', recentTree(10)])
  })

  it('honours a limit and tolerates a body without builds', async () => {
    const { calls, run } = fakeRun({ status: JSON.stringify({}) })
    const io = createJenkinsIo({ ci: 'c', proxy: PROXY, run, env: {} })
    expect(await io.recentBuilds('J', 3)).toEqual([])
    expect(calls[0].args.at(-1)).toBe(recentTree(3))
  })
})
