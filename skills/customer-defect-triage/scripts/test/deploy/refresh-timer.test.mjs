import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy')

const read = (name) => readFileSync(join(deployDir, name), 'utf8')

describe('30-minute refresh timer', () => {
  it('fires at :00 and :30 Asia/Shanghai from Application Support', () => {
    const plist = read('com.qa-skills.customer-defect-triage.refresh.plist')
    expect(plist).toContain('<key>StartCalendarInterval</key>')
    expect(plist).toContain('<integer>0</integer>')
    expect(plist).toContain('<integer>30</integer>')
    expect(plist).toContain('Asia/Shanghai')
    expect(plist).toContain(
      '/Users/xuyin/Library/Application Support/com.qa-skills.customer-defect-triage.refresh/refresh-and-serve.sh',
    )
    expect(plist).toContain('<key>AbandonProcessGroup</key>')
    expect(plist).toContain('<true/>')
    expect(plist).toContain('<key>RunAtLoad</key>')
    expect(plist).toContain('<false/>')
    expect(plist).toContain('QA_SKILLS_HOME')
    expect(plist).toContain('v25.8.1')
    expect(plist).not.toContain('StartInterval')
  })

  it('wrapper logs a missing projection to the refresh .log and stderr', () => {
    const script = read('refresh-and-serve.sh')
    const miss = script.slice(script.indexOf('if [[ -z "${PROJ}"'))
    const missBlock = miss.slice(0, miss.indexOf('exit 1') + 'exit 1'.length)
    expect(missBlock).toContain('log "refresh-and-serve: no hour projection found"')
    expect(missBlock).toMatch(/echo ["']refresh-and-serve: no hour projection found["'] >&2/)
    expect(missBlock.indexOf('log "refresh-and-serve: no hour projection found"'))
      .toBeLessThan(missBlock.indexOf('exit 1'))
  })

  it('wrapper fails loud when node is missing and does not source nodeRuntime', () => {
    const script = read('refresh-and-serve.sh')
    expect(script).toMatch(/command -v node/)
    expect(script).toContain('/Users/xuyin/.nvm/versions/node/v25.8.1/bin/node')
    expect(script).not.toContain('nodeRuntime.sh')
    expect(script).not.toContain('load_node_runtime')
    const guard = script.match(/if ! command -v node[\s\S]*?\nfi/)
    expect(guard?.[0]).toMatch(/\blog\b/)
    expect(guard?.[0]).toMatch(/>&2/)
    expect(guard?.[0]).toMatch(/exit 1/)
    expect(guard?.[0]).not.toContain('source')
    expect(guard?.[0]).toContain('v25.8.1')
  })

  it('wrapper rebuilds the hour snapshot then restarts serve-live', () => {
    const script = read('refresh-and-serve.sh')
    expect(script).toContain('refresh-hour.mjs')
    expect(script).toContain('serve-live.mjs')
    expect(script).toContain('projectionPath')
    expect(script).not.toContain('ls -1dt')
    expect(script).not.toContain('run-*/projection.json')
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

  it('install script copies the wrapper to Application Support and bootstraps', () => {
    const script = read('install-refresh.sh')
    expect(script).toContain('Library/Application Support/com.qa-skills.customer-defect-triage.refresh')
    expect(script).toContain('refresh-and-serve.sh')
    expect(script).toContain('chmod +x')
    expect(script).toContain('Library/LaunchAgents/com.qa-skills.customer-defect-triage.refresh.plist')
    expect(script).toContain('launchctl bootout')
    expect(script).toContain('launchctl bootstrap')
    expect(script).not.toContain('kickstart')
    expect(script).not.toContain('TEAMS_WEBHOOK_URL')
  })
})
