// D7 hand check: a secrets file holds a key ref, never the password; hand-login types the stored value.
import { describe, expect, it } from 'vitest'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { saveCredentials } from '../../../../../lib/credential-store/storeIo.mjs'
import { credentialKey } from '../../../../../lib/credential-store/keys.mjs'
import { runLogin } from '../../lib/hand/login.mjs'
import { writeHandSecrets, secretRecord } from '../../lib/hand/secrets.mjs'
import { refsOfGroup } from '../../lib/credentials/resolveRef.mjs'
import { loginAccount } from '../../lib/hand/setup/account.mjs'
import { credentialsCommand } from '../../lib/cli/credentials.mjs'

const PW = 'Stored-Pw #9 "q"'
const field = (value) => ({ value, source: 'console:L1', secret: true })
const kase = () => ({
  caseId: 'c1', baseUrl: { value: 'https://h.example.com/L/', source: 'console:L1' },
  account: { user: { value: 'u1', source: 'console:L1' }, password: field(PW) },
})
const store = async () => {
  const root = mkdtempSync(join(tmpdir(), 'ar-ref-'))
  await saveCredentials({
    envPath: join(root, '.env'), indexPath: join(root, 'output', 'automation-review', 'registry', 'credentials.json'),
    records: [{ host: 'h.example.com', user: 'u1', role: 'ci', password: PW, source: 'J#1' }],
  })
  return root
}
const sink = () => ({ chunks: [], write(s) { this.chunks.push(s) }, text() { return this.chunks.join('') } })

describe('hand secrets with the store', () => {
  it('a stored key is written as passwordRef, with no password', async () => {
    const root = await store()
    const runDir = join(root, 'run')
    const group = { slug: 'a', kase: kase(), packet: {} }
    const refs = await refsOfGroup(group, join(root, '.env'))
    expect(refs.password).toBe(`env:${credentialKey({ host: 'h.example.com', user: 'u1' })}`)
    const [rel] = await writeHandSecrets(runDir, [group], () => null, async () => refs)
    const text = readFileSync(join(runDir, rel), 'utf8')
    expect(text).not.toContain('Stored-Pw')
    expect(JSON.parse(text).passwordRef).toBe(refs.password)
  })
  it('falls back to the password field when the store lacks the key', () => {
    expect(secretRecord(kase(), {}, null, {}).password).toBe(PW)
  })
  it('hand-login types the stored value (ref resolved through the main-root override)', async () => {
    const root = await store()
    const dir = join(mkdtempSync(join(tmpdir(), 'ar-ref-run-')), 'hand', 'secrets')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, 'a.json')
    writeFileSync(file, JSON.stringify(secretRecord(kase(), {}, null, { password: `env:${credentialKey({ host: 'h.example.com', user: 'u1' })}` })))
    chmodSync(file, 0o600)
    const calls = []
    const prev = process.env.QA_SKILLS_MAIN_ROOT
    process.env.QA_SKILLS_MAIN_ROOT = root
    try {
      const out = sink()
      const spawn = (cmd, args) => { calls.push(args); return { status: 0, stdout: args.includes('eval') ? 'true\n' : `ran ${args.join(' ')}\n`, stderr: '' } }
      expect(runLogin([file, 'e3'], { spawn, out, err: sink() })).toBe(0)
      expect(calls.find((a) => a.includes('fill'))).toEqual(['--raw', 'fill', 'e3', PW])
      expect(out.text()).not.toContain('Stored-Pw')
    } finally {
      if (prev === undefined) delete process.env.QA_SKILLS_MAIN_ROOT
      else process.env.QA_SKILLS_MAIN_ROOT = prev
    }
  })
  it('hand-setup account resolves a ref for the setup and case accounts', async () => {
    const root = await store()
    const ref = `env:${credentialKey({ host: 'h.example.com', user: 'u1' })}`
    const prev = process.env.QA_SKILLS_MAIN_ROOT
    process.env.QA_SKILLS_MAIN_ROOT = root
    try {
      expect(loginAccount({ user: 'u1', passwordRef: ref, setupAccount: { user: 'u1', passwordRef: ref } }).password).toBe(PW)
      expect(loginAccount({ user: 'u1', passwordRef: ref }, 'case').password).toBe(PW)
      expect(loginAccount({ user: 'u1', password: 'plain' }).password).toBe('plain')
    } finally {
      if (prev === undefined) delete process.env.QA_SKILLS_MAIN_ROOT
      else process.env.QA_SKILLS_MAIN_ROOT = prev
    }
  })
})

describe('run.sh credentials', () => {
  it('list prints the index only; forget removes the key (subprocess, temp main root)', async () => {
    const root = await store()
    const env = { ...process.env, QA_SKILLS_MAIN_ROOT: root }
    const run = (...args) => spawnSync(process.execPath, [join(import.meta.dirname, '..', '..', 'run.mjs'), ...args], { env, encoding: 'utf8', timeout: 30_000 })
    const listed = run('credentials', 'list')
    expect(listed.status).toBe(0)
    expect(listed.stdout).not.toContain('Stored-Pw')
    const key = credentialKey({ host: 'h.example.com', user: 'u1' })
    expect(JSON.parse(listed.stdout).credentials[0]).toMatchObject({ key, host: 'h.example.com', user: 'u1', role: 'ci', source: 'J#1' })
    expect(JSON.parse(run('credentials', 'forget', '--key', key).stdout).removed).toBe(true)
    expect(readFileSync(join(root, '.env'), 'utf8')).not.toContain('Stored-Pw')
    expect(JSON.parse(run('credentials', 'list').stdout).credentials).toEqual([])
    expect(run('credentials', 'forget').status).toBe(1)
  }, 130_000) // 4 spawns × 30 s + setup (spawn-timeout-budget guard, #374)
  it('credentialsCommand rejects a malformed key', async () => {
    expect((await credentialsCommand(['forget', '--key', 'bad'], { env: {} })).exitCode).toBe(1)
  })
})
