import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy')

const read = (name) => readFileSync(join(deployDir, name), 'utf8')

describe('30-minute refresh timer', () => {
  it('uses a 1800-second StartInterval and does not fire at load', () => {
    const plist = read('com.qa-skills.customer-defect-triage.refresh.plist')
    expect(plist).toContain('<key>StartInterval</key>')
    expect(plist).toContain('<integer>1800</integer>')
    expect(plist).toContain('<key>RunAtLoad</key>')
    expect(plist).toContain('<false/>')
    expect(plist).toContain('<key>AbandonProcessGroup</key>')
    expect(plist).toContain('<true/>')
    expect(plist).toContain('refresh-and-serve.sh')
  })

  it('wrapper rebuilds the hour snapshot then restarts serve-live', () => {
    const script = read('refresh-and-serve.sh')
    expect(script).toContain('refresh-hour.mjs')
    expect(script).toContain('serve-live.mjs')
    expect(script).toContain('runtime/hours')
    expect(script).toContain('refresh.lockdir')
    expect(script).not.toContain('flock')
    expect(script).not.toContain('TEAMS_WEBHOOK_URL')
  })

  it('wrapper writes LOCKDIR/pid and reclaims a stale lockdir', () => {
    const script = read('refresh-and-serve.sh')
    expect(script).toContain('"$LOCKDIR/pid"')
    expect(script).toMatch(/echo ["']\$\$["'] > "\$LOCKDIR\/pid"/)
    expect(script).toContain('kill -0')
    expect(script).toMatch(/reclaim/i)
    expect(script).toContain('rmdir "$LOCKDIR"')
    expect(script).not.toContain('rm -rf')
    expect(script).toMatch(/trap .*rm -f "\$LOCKDIR\/pid".*rmdir "\$LOCKDIR"/s)
    expect(script).not.toContain('flock')
  })

  it('wrapper waits for :4319 LISTEN after nohup or fails if the child died', () => {
    const script = read('refresh-and-serve.sh')
    const afterKill = script.slice(script.search(/kill \$\{PIDS\}|kill \$PIDS/))
    expect(afterKill).toMatch(/lsof.*TCP:4319.*LISTEN/)
    expect(afterKill).toMatch(/15/)
    expect(afterKill).toMatch(/exit 1/)
    const afterNohup = script.slice(script.indexOf('nohup'))
    expect(afterNohup).toMatch(/lsof.*TCP:4319.*LISTEN/)
    expect(afterNohup).toContain('kill -0')
    expect(afterNohup).toMatch(/45/)
    expect(afterNohup).toMatch(/exit 1/)
    expect(script).not.toContain('flock')
  })

  it('serve-live reports listen errors instead of crashing unhandled', () => {
    const source = read('serve-live.mjs')
    expect(source).toContain("server.on('error'")
  })
})
