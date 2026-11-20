// LaunchAgent plist + wrapper builder, used by harness-scorecard (twice-daily collect); automation-review
// uses only parseClock since F2 (no LaunchAgent). Moved from harness-scorecard in T23.
import { describe, expect, it } from 'vitest'
import { buildPlist, buildWrapper, formatTime, parseClock } from '../plist.mjs'

const LABEL = 'com.qa-skills.harness-scorecard.collect'
const options = {
  label: LABEL,
  wrapper: '/Users/me/Library/Application Support/qa-skills/harness-scorecard/collect.sh',
  logFile: '/primary/output/harness-scorecard/logs/collect.log',
  env: { QA_SKILLS_MAIN_ROOT: '/primary', PATH: '/opt/homebrew/bin:/usr/bin:/bin', HTTPS_PROXY: 'http://proxy.example:8080' },
  times: [{ hour: 9, minute: 0 }, { hour: 15, minute: 0 }],
}

// The scorecard's plist byte for byte as the builder wrote it before the move.
const SCORECARD_SNAPSHOT = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.qa-skills.harness-scorecard.collect</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>/Users/me/Library/Application Support/qa-skills/harness-scorecard/collect.sh</string>
  </array>
  <key>StartCalendarInterval</key>
  <array>
    <dict><key>Hour</key>
      <integer>9</integer>
      <key>Minute</key>
      <integer>0</integer></dict>
    <dict><key>Hour</key>
      <integer>15</integer>
      <key>Minute</key>
      <integer>0</integer></dict>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HTTPS_PROXY</key><string>http://proxy.example:8080</string>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/bin:/bin</string>
    <key>QA_SKILLS_MAIN_ROOT</key><string>/primary</string>
  </dict>
  <key>StandardOutPath</key>
  <string>/primary/output/harness-scorecard/logs/collect.log</string>
  <key>StandardErrorPath</key>
  <string>/primary/output/harness-scorecard/logs/collect.log</string>
</dict>
</plist>
`

describe('buildPlist (pure)', () => {
  const xml = buildPlist(options)

  it('keeps the scorecard plist unchanged after the move (snapshot)', () => {
    expect(xml).toBe(SCORECARD_SNAPSHOT)
  })

  it('runs the wrapper outside ~/Documents with bash at 09:00 and 15:00 (TCC blocks bash on ~/Documents)', () => {
    expect(xml).toContain(`<string>${LABEL}</string>`)
    expect(xml).toMatch(/<key>ProgramArguments<\/key>\s*<array>\s*<string>\/bin\/bash<\/string>\s*<string>\/Users\/me\/Library\/Application Support\/qa-skills\/harness-scorecard\/collect.sh<\/string>\s*<\/array>/)
    expect(xml).toMatch(/<key>Hour<\/key>\s*<integer>9<\/integer>\s*<key>Minute<\/key>\s*<integer>0<\/integer>/)
    expect(xml).toMatch(/<key>Hour<\/key>\s*<integer>15<\/integer>/)
  })

  it('logs to one file and passes the environment, escaping XML', () => {
    expect(xml).toContain('<key>StandardOutPath</key>\n  <string>/primary/output/harness-scorecard/logs/collect.log</string>')
    expect(xml).toContain('<key>QA_SKILLS_MAIN_ROOT</key><string>/primary</string>')
    expect(buildPlist({ ...options, env: { X: 'a&b<c>' } })).toContain('<string>a&amp;b&lt;c&gt;</string>')
  })

  it('is a valid plist document with no RunAtLoad (a schedule, not a daemon)', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(xml).not.toContain('RunAtLoad')
  })

  it('takes any label, one daily time and separate stdout / stderr files (automation-review)', () => {
    const other = buildPlist({
      label: 'com.qa-skills.automation-review.afternoon', wrapper: '/w/afternoon.sh', env: {},
      logFile: '/d/logs/afternoon.out.log', errLogFile: '/d/logs/afternoon.err.log', times: [{ hour: 13, minute: 30 }],
    })
    expect(other).toContain('<string>com.qa-skills.automation-review.afternoon</string>')
    expect(other).toContain('<key>StandardOutPath</key>\n  <string>/d/logs/afternoon.out.log</string>')
    expect(other).toContain('<key>StandardErrorPath</key>\n  <string>/d/logs/afternoon.err.log</string>')
    expect(other.match(/<key>Hour<\/key>/g)).toHaveLength(1)
    expect(other).toMatch(/<integer>13<\/integer>\s*<key>Minute<\/key>\s*<integer>30<\/integer>/)
  })
})

describe('buildWrapper (pure)', () => {
  const comment = 'harness-scorecard twice-daily collect (written by run.sh schedule install)'

  it('execs the absolute node binary on run.mjs collect, reading nothing under ~/Documents itself', () => {
    const sh = buildWrapper({ comment, argv: ['/Users/me/.nvm/versions/node/v25.8.1/bin/node', '/Users/me/Documents/repo/skills/harness-scorecard/scripts/run.mjs', 'collect'] })
    expect(sh).toBe(`#!/bin/bash\n# ${comment}\nexec '/Users/me/.nvm/versions/node/v25.8.1/bin/node' '/Users/me/Documents/repo/skills/harness-scorecard/scripts/run.mjs' collect\n`)
    expect(sh).not.toMatch(/source|\. /)
  })

  it('quotes paths with single quotes safely', () => {
    expect(buildWrapper({ comment, argv: ['/a b/node', "/x/it's/run.mjs", 'collect'] })).toContain("exec '/a b/node' '/x/it'\\''s/run.mjs' collect")
  })

  it('quotes an argument only when it needs quoting (a profile id or a verb stays bare)', () => {
    expect(buildWrapper({ comment: 'c', argv: ['/bin/bash', '/r/scheduled.sh', 'afternoon'] })).toContain("exec '/bin/bash' '/r/scheduled.sh' afternoon")
  })
})

describe('clock helpers (pure)', () => {
  it('formats and parses HH:MM', () => {
    expect(formatTime({ hour: 9, minute: 5 })).toBe('09:05')
    expect(parseClock('13:30')).toEqual({ hour: 13, minute: 30 })
    expect(parseClock('24:00')).toBeNull()
    expect(parseClock('9:00')).toBeNull()
  })
})
