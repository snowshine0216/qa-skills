// The per-profile LaunchAgent (SPEC-scheduler "Trigger", "Install", "Owner change 2026-11-19"): label,
// files, logs in the data root, passed environment, one daily trigger at settings.at. Pure.
import { describe, expect, it } from 'vitest'
import { agentDocuments, agentEnv, agentFiles, agentLabel, agentLogs } from '../../lib/schedule/agentSpec.mjs'

describe('agentSpec', () => {
  it('one label and plist per profile; the wrapper lives outside ~/Documents (TCC)', () => {
    expect(agentLabel('afternoon')).toBe('com.qa-skills.automation-review.afternoon')
    expect(agentFiles('/Users/me', 'afternoon')).toEqual({
      plist: '/Users/me/Library/LaunchAgents/com.qa-skills.automation-review.afternoon.plist',
      wrapper: '/Users/me/Library/Application Support/qa-skills/automation-review/afternoon.sh',
    })
  })

  it('logs go to the data root, not /tmp', () => {
    expect(agentLogs('/primary', 'reporteditor')).toEqual({
      out: '/primary/output/automation-review/logs/reporteditor.out.log',
      err: '/primary/output/automation-review/logs/reporteditor.err.log',
    })
  })

  it('passes the shell and proxy environment plus QA_SKILLS_MAIN_ROOT, and nothing else', () => {
    const env = { PATH: '/usr/bin', HOME: '/Users/me', HTTPS_PROXY: 'http://p:1', NVM_DIR: '/n', SECRET_TOKEN: 'x', QA_SKILLS_MAIN_ROOT: '/elsewhere' }
    expect(agentEnv(env, '/primary')).toEqual({ PATH: '/usr/bin', HOME: '/Users/me', HTTPS_PROXY: 'http://p:1', NVM_DIR: '/n', QA_SKILLS_MAIN_ROOT: '/primary' })
  })

  // Pilot 2026-11-19: launchd's /bin/bash reading scheduled.sh under ~/Documents fails with "Operation not
  // permitted" (TCC, exit 126); a probe showed node (exec'd by the wrapper) may spawn /bin/bash on it. So the
  // wrapper execs node on scheduledEntry.mjs, which runs scheduled.sh and passes its exit code on.
  it('the plist fires daily at settings.at and runs the wrapper; the wrapper execs node on scheduledEntry.mjs <profile>', () => {
    const docs = agentDocuments({ profile: 'afternoon', at: '13:30', home: '/Users/me', dataRoot: '/primary', env: { PATH: '/usr/bin' }, program: '/repo/skills/automation-review/scripts/scheduled.sh', node: '/n/bin/node' })
    expect(docs.label).toBe('com.qa-skills.automation-review.afternoon')
    expect(docs.plistText).toContain('<string>com.qa-skills.automation-review.afternoon</string>')
    expect(docs.plistText).toContain('<string>/Users/me/Library/Application Support/qa-skills/automation-review/afternoon.sh</string>')
    expect(docs.plistText).toMatch(/<key>Hour<\/key>\s*<integer>13<\/integer>\s*<key>Minute<\/key>\s*<integer>30<\/integer>/)
    expect(docs.plistText.match(/<key>Hour<\/key>/g)).toHaveLength(1)
    expect(docs.plistText).toContain('<key>StandardOutPath</key>\n  <string>/primary/output/automation-review/logs/afternoon.out.log</string>')
    expect(docs.plistText).toContain('<key>StandardErrorPath</key>\n  <string>/primary/output/automation-review/logs/afternoon.err.log</string>')
    expect(docs.plistText).toContain('<key>QA_SKILLS_MAIN_ROOT</key><string>/primary</string>')
    expect(docs.wrapperText).toContain("exec '/n/bin/node' '/repo/skills/automation-review/scripts/scheduledEntry.mjs' afternoon")
    expect(docs.wrapperText).not.toContain('/bin/bash\' ')
    expect(docs.wrapperText).not.toMatch(/claude|codex/)
  })
})
