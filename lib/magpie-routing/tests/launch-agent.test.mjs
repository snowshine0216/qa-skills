import { describe, expect, it } from 'vitest'

import { renderLaunchAgentPlist } from '../gateway/launch-agent.mjs'

const INPUT = {
  node: '/Users/test/.nvm/versions/node/v25.8.1/bin/node',
  serveCli: '/Users/test/repo/lib/magpie-routing/cli/serve.mjs',
  home: '/Users/test',
  path: '/Users/test/.local/bin:/Users/test/.nvm/versions/node/v25.8.1/bin:/usr/bin:/bin',
}

describe('renderLaunchAgentPlist', () => {
  const plist = renderLaunchAgentPlist(INPUT)

  it('runs the guarded serve launcher in the foreground under node', () => {
    expect(plist).toContain('<key>Label</key>\n  <string>com.qa-skills.magpie-pilot</string>')
    expect(plist).toContain(
      '<key>ProgramArguments</key>\n  <array>\n    <string>/Users/test/.nvm/versions/node/v25.8.1/bin/node</string>\n    <string>/Users/test/repo/lib/magpie-routing/cli/serve.mjs</string>\n  </array>',
    )
  })

  it('starts at login, restarts when it stops, and throttles restarts', () => {
    expect(plist).toContain('<key>RunAtLoad</key>\n  <true/>')
    expect(plist).toContain('<key>KeepAlive</key>\n  <true/>')
    expect(plist).toContain('<key>ThrottleInterval</key>\n  <integer>30</integer>')
  })

  it('logs to the pilot gateway log', () => {
    expect(plist).toContain('<key>StandardOutPath</key>\n  <string>/Users/test/.cache/qa-skills-magpie-pilot/gateway.log</string>')
    expect(plist).toContain('<key>StandardErrorPath</key>\n  <string>/Users/test/.cache/qa-skills-magpie-pilot/gateway.log</string>')
  })

  it('sets only HOME and PATH, so no host Claude session leaks in', () => {
    expect(plist).toContain(
      '<key>EnvironmentVariables</key>\n  <dict>\n    <key>HOME</key>\n    <string>/Users/test</string>\n    <key>PATH</key>\n    <string>/Users/test/.local/bin:/Users/test/.nvm/versions/node/v25.8.1/bin:/usr/bin:/bin</string>\n  </dict>',
    )
    expect(plist).not.toMatch(/CLAUDE_|ANTHROPIC_/)
  })

  it('escapes XML special characters in paths', () => {
    expect(renderLaunchAgentPlist({ ...INPUT, home: '/Users/a&b' })).toContain('<string>/Users/a&amp;b</string>')
  })

  it('is a well-formed plist document', () => {
    expect(plist.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist')).toBe(true)
    expect(plist.trimEnd().endsWith('</plist>')).toBe(true)
  })
})
