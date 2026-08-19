import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy')

const read = (name) => readFileSync(join(deployDir, name), 'utf8')

describe('KeepAlive serve-live LaunchAgent', () => {
  it('runs serve-live.sh from Application Support at load with KeepAlive', () => {
    const plist = read('com.qa-skills.customer-defect-triage.plist')
    expect(plist).toContain('<key>RunAtLoad</key>')
    expect(plist).toMatch(/<key>RunAtLoad<\/key>\s*<true\/>/)
    expect(plist).toContain('<key>KeepAlive</key>')
    expect(plist).toMatch(/<key>KeepAlive<\/key>\s*<true\/>/)
    expect(plist).toContain('<key>ThrottleInterval</key>')
    expect(plist).toContain('<integer>10</integer>')
    expect(plist).toContain('/bin/bash')
    expect(plist).toContain(
      '/Users/xuyin/Library/Application Support/com.qa-skills.customer-defect-triage.refresh/serve-live.sh',
    )
    expect(plist).toContain('v25.8.1')
    expect(plist).toContain('/usr/sbin')
    expect(plist).toContain('0.0.0.0')
    expect(plist).toContain('4319')
    expect(plist).toContain('QA_SKILLS_HOME')
    expect(plist).not.toContain('nvm.sh')
    expect(plist).not.toContain('nvm use')
    expect(plist).not.toContain('run.sh serve')
    expect(plist).not.toContain('bash -lc')
    expect(plist).not.toContain('-lc')
    expect(plist).not.toContain('AbandonProcessGroup')
  })

  it('wrapper execs serve-live.mjs from last-projection.path and refuses escape', () => {
    expect(existsSync(join(deployDir, 'serve-live.sh'))).toBe(true)
    const script = read('serve-live.sh')
    expect(script).toMatch(/\bexec node\b/)
    expect(script).toContain('serve-live.mjs')
    expect(script).toContain('last-projection.path')
    expect(script).toContain('runtime/hours')
    expect(script).toContain('projection.json')
    expect(script).toMatch(/\.\./)
    expect(script).toContain('exit 1')
    expect(script).not.toContain('ls -1dt')
    expect(script).not.toContain('readdir')
    expect(script).not.toContain('Documents')
    expect(script).not.toContain('nohup')
    expect(script).toContain('realpath')
    expect(script).not.toMatch(/realpath "\$PROJ" 2>\/dev\/null \|\| true/)
    expect(script).not.toMatch(/realpath "\$HOURS" 2>\/dev\/null \|\| true/)
  })
})
