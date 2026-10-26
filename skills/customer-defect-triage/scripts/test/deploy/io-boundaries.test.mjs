import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy')
const read = (name) => readFileSync(join(deployDir, name), 'utf8')

describe('deployment I/O boundaries', () => {
  it('exposes the installer signal executable with the production SIGTERM default', () => {
    const script = read('install-refresh.sh')
    expect(script).toContain('KILL_BIN="${CDT_KILL_BIN:-/bin/kill}"')
    expect(script).toContain('"$KILL_BIN" $OLD_PIDS')
    expect(script).not.toMatch(/^\s*kill \$OLD_PIDS/m)
  })

  it('exposes both refresh logs while retaining the operational defaults', () => {
    const script = read('refresh-and-serve.sh')
    expect(script).toContain('LOG="${CDT_REFRESH_LOG:-/tmp/qa-skills-customer-defect-triage.refresh.log}"')
    expect(script).toContain('ERR="${CDT_REFRESH_ERR:-/tmp/qa-skills-customer-defect-triage.refresh.err}"')
    expect(script).toContain('tee -a "$LOG"')
    expect(script).toContain('>>"$LOG" 2>>"$ERR"')
  })
})
