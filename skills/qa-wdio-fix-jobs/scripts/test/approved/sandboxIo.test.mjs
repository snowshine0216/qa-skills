// ADR 0055 / owner option A, against the real macOS sandbox-exec: a probe run through runSandboxed with a fake home
// can read the worktree, cannot read a credential store or a .env, cannot write outside the worktree / temp / evidence
// folder, cannot connect to anything but localhost, and reaches an outside host only through the egress proxy (which
// admits only the allow list). Skipped where sandbox-exec does not exist (the run is refused there).
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runSandboxed, sandboxAvailable } from '../../lib/approved/sandboxIo.mjs'

const PROBE = `
import { readFileSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
const [home, worktree, outside, envFile] = process.argv.slice(2)
const tryIt = (f) => { try { f(); return 'ok' } catch (e) { return e.code ?? 'error' } }
const dial = (host, port) => new Promise((r) => { const s = connect(port, host); s.on('connect', () => { s.destroy(); r('ok') }); s.on('error', (e) => r(e.code ?? 'error')); setTimeout(() => { s.destroy(); r('timeout') }, 3000) })
const viaProxy = (host) => new Promise((r) => { const [h, p] = process.env.HTTPS_PROXY.replace('http://', '').split(':'); const s = connect(Number(p), h, () => s.write('CONNECT ' + host + ':443 HTTP/1.1\\r\\n\\r\\n')); s.on('data', (d) => { s.destroy(); r(String(d).split('\\r\\n')[0]) }); s.on('error', (e) => r(e.code)); s.on('close', () => r('closed')) })
console.log(JSON.stringify({
  worktree: tryIt(() => readFileSync(worktree + '/file.txt')),
  ssh: tryIt(() => readFileSync(home + '/.ssh/id_test')),
  gh: tryIt(() => readFileSync(home + '/.config/gh/hosts.yml')),
  env: tryIt(() => readFileSync(envFile)),
  writeOutside: tryIt(() => writeFileSync(outside, 'x')),
  writeWorktree: tryIt(() => writeFileSync(worktree + '/new.txt', 'x')),
  direct: await dial('1.1.1.1', 443),
  proxyAllowed: await viaProxy('allowed.example'),
  proxyOther: await viaProxy('example.com'),
  noProxy: process.env.NO_PROXY,
}))
`

const roots = []
afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }) })

describe.skipIf(!sandboxAvailable())('runSandboxed (macOS sandbox-exec)', () => {
  it('denies credential stores, .env files, outside writes and direct network; the proxy admits only its allow list', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'sbx-test-')))
    roots.push(root)
    const home = join(root, 'home')
    const worktree = join(home, 'qa', 'output', 'automation-review', 'fix-worktrees', 'afternoon', 'J-TC1')
    const evidence = join(home, 'qa', 'output', 'automation-review', 'afternoon', '2026-11-19', 'handoff', 'fix', 's')
    for (const dir of [join(home, '.ssh'), join(home, '.config', 'gh'), worktree, evidence]) mkdirSync(dir, { recursive: true })
    writeFileSync(join(home, '.ssh', 'id_test'), 'secret')
    writeFileSync(join(home, '.config', 'gh', 'hosts.yml'), 'secret')
    writeFileSync(join(home, 'qa', '.env'), 'TOKEN=secret')
    writeFileSync(join(worktree, 'file.txt'), 'ok')
    writeFileSync(join(evidence, 'probe.mjs'), PROBE)
    const out = await runSandboxed({
      runner: process.execPath, argv: [join(evidence, 'probe.mjs'), home, worktree, join(home, 'outside.txt'), join(home, 'qa', '.env')],
      cwd: worktree, env: { PATH: process.env.PATH }, timeoutMs: 30000,
      paths: { home, worktree, evidenceDir: evidence, dataRoot: join(home, 'qa'), envRoots: [join(home, 'qa')], readable: [realpathSync(join(process.execPath, '..', '..'))] },
      allow: [{ host: 'allowed.example', port: 443 }],
    })
    const probe = JSON.parse(out.output.trim().split('\n').at(-1))
    expect(probe).toMatchObject({ worktree: 'ok', ssh: 'EPERM', gh: 'EPERM', env: 'EPERM', writeOutside: 'EPERM', writeWorktree: 'ok', direct: 'EPERM', proxyOther: 'HTTP/1.1 403 Forbidden' })
    expect(probe.proxyAllowed).not.toBe('HTTP/1.1 403 Forbidden')
    // Live trial 2026-11-20: a devtools connection to 0.0.0.0:<port> went to the proxy and was refused; 0.0.0.0 is local.
    expect(probe.noProxy.split(',')).toEqual(expect.arrayContaining(['localhost', '127.0.0.1', '0.0.0.0']))
    expect(out.decisions).toEqual([{ host: 'allowed.example', port: 443, allowed: true }, { host: 'example.com', port: 443, allowed: false }])
    expect(readFileSync(join(home, '.ssh', 'id_test'), 'utf8')).toBe('secret')
  }, 60000)
})
