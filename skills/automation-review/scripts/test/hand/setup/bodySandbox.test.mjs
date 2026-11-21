// Security audit H1 (b): the body module runs web-dossier code from the run's saved spec sources in a child
// node. On macOS that child runs under sandbox-exec: no network, no reads in the home folder except the
// staged copy, the lodash link and the node install, never hand/secrets. Pure profile tests, then a live
// check of the real sandbox (macOS only) with a module that tries to read a secret and reach the network.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_SECRETS, SANDBOX_EXEC, bodySandboxProfile, sandboxedCommand } from '../../../lib/hand/setup/bodySandbox.mjs'
import { evaluateBody } from '../../../lib/hand/setup/body.mjs'

const INPUT = { home: '/Users/u', stage: '/private/var/folders/x/T/hand-setup-1', readable: ['/Users/u/repo/node_modules/lodash', '/Users/u/.nvm/versions/node/v25'] }

describe('bodySandboxProfile', () => {
  const profile = bodySandboxProfile(INPUT)
  const lines = profile.split('\n')
  const at = (needle) => lines.findIndex((l) => l.includes(needle))

  it('denies all network and reads in the home folder, keeping its metadata readable', () => {
    expect(lines).toContain('(deny network*)')
    expect(lines).toContain('(deny file-read* (subpath "/Users/u"))')
    expect(lines).toContain('(allow file-read-metadata (subpath "/Users/u"))')
  })

  it('allows reading only the stage, the lodash link and the node install inside home', () => {
    for (const p of [INPUT.stage, ...INPUT.readable]) expect(lines).toContain(`(allow file-read* (subpath "${p}"))`)
  })

  it('denies hand/secrets anywhere and the home credential stores, after the allows (the last rule wins)', () => {
    const secrets = at('/hand/secrets')
    expect(secrets).toBeGreaterThan(at(INPUT.stage))
    expect(lines[secrets]).toMatch(/^\(deny file-read\* file-write\*/)
    expect(HOME_SECRETS).toEqual(expect.arrayContaining(['.ssh', '.config/gh', '.netrc', '.aws']))
    expect(lines).toContain('(deny file-read* file-write* (subpath "/Users/u/.config/gh"))')
    expect(at('/Users/u/.config/gh')).toBeGreaterThan(at(INPUT.readable[0]))
  })

  it('denies writes except the stage and the standard devices', () => {
    expect(lines).toContain('(deny file-write*)')
    expect(at('(deny file-write*)')).toBeLessThan(at('(allow file-write*'))
    expect(lines[at('(allow file-write*')]).toContain(INPUT.stage)
  })

  it('escapes quotes and backslashes in paths', () => {
    expect(bodySandboxProfile({ ...INPUT, stage: '/t/a"b\\c' })).toContain('(subpath "/t/a\\"b\\\\c")')
  })
})

describe('sandboxedCommand', () => {
  it('wraps node in sandbox-exec -p <profile> when sandbox-exec is there', () => {
    expect(sandboxedCommand({ sandboxExec: '/usr/bin/sandbox-exec', profile: 'P', node: '/n', args: ['e.mjs', 'm.js'] })).toEqual({ command: '/usr/bin/sandbox-exec', args: ['-p', 'P', '/n', 'e.mjs', 'm.js'], warning: null })
  })

  it('runs node as before with a warning when sandbox-exec is missing', () => {
    const out = sandboxedCommand({ sandboxExec: null, profile: 'P', node: '/n', args: ['e.mjs'] })
    expect(out).toMatchObject({ command: '/n', args: ['e.mjs'] })
    expect(out.warning).toMatch(/sandbox-exec missing/)
  })
})

const LIVE = process.platform === 'darwin' && existsSync(SANDBOX_EXEC)
const MODULE = 'tests/wdio/constants/customApp/customAppBody.js'

describe.runIf(LIVE)('evaluateBody under the real sandbox (macOS)', () => {
  let run, server, port
  beforeEach(async () => {
    run = realpathSync(mkdtempSync(join(tmpdir(), 'body-sandbox-')))
    server = createServer((_, res) => res.end('ok'))
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = server.address().port
    mkdirSync(join(run, 'hand', 'secrets'), { recursive: true })
    writeFileSync(join(run, 'hand', 'secrets', 'c1.json'), '{"password":"x"}')
    const lodash = join(run, 'repo', 'tests', 'wdio', 'node_modules', 'lodash')
    mkdirSync(lodash, { recursive: true })
    writeFileSync(join(lodash, 'package.json'), '{ "name": "lodash", "main": "index.js" }\n')
    writeFileSync(join(lodash, 'index.js'), 'module.exports = {}\n')
    const saved = join(run, 'evidence', '_spec', '7c8d9e0f', 'tests', 'wdio', 'constants', 'customApp')
    mkdirSync(saved, { recursive: true })
    writeFileSync(join(saved, 'customAppBody.js'), [
      "import { readFileSync } from 'node:fs'",
      "import { connect } from 'node:net'",
      `const secret = (() => { try { readFileSync(${JSON.stringify(join(run, 'hand', 'secrets', 'c1.json'))}); return true } catch { return false } })()`,
      // A TCP connect completes from the listen backlog even while the test process waits in spawnSync.
      `const net = await new Promise((resolve) => { const s = connect(${port}, '127.0.0.1'); s.on('connect', () => { s.destroy(); resolve(true) }); s.on('error', () => resolve(false)) })`,
      'export const getCustomAppBody = () => ({ secret, net })',
      '',
    ].join('\n'))
  })
  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve))
    rmSync(run, { recursive: true, force: true })
  })

  const evaluate = (sandboxExec) => evaluateBody({
    runDir: run, sandboxExec,
    setup: { specFiles: 'evidence/_spec/7c8d9e0f', testRepo: { path: join(run, 'repo'), specRoot: 'tests/wdio' } },
    body: { call: 'getCustomAppBody', module: MODULE, args: {} },
  })

  it('the module can neither read hand/secrets nor reach the network', () => {
    expect(evaluate(SANDBOX_EXEC)).toEqual({ ok: true, value: { secret: false, net: false } })
  })

  it('without sandbox-exec the same module can (today\'s behaviour), with a warning', () => {
    expect(evaluate(null)).toMatchObject({ ok: true, value: { secret: true, net: true }, warning: expect.stringMatching(/sandbox-exec missing/) })
  })
})
