import { describe, expect, it } from 'vitest'
import { buildPlist, buildWrapper, LABEL } from '../../lib/schedule/plist.mjs'

const options = {
  wrapper: '/Users/me/Library/Application Support/qa-skills/harness-scorecard/collect.sh',
  logFile: '/primary/output/harness-scorecard/logs/collect.log',
  env: { QA_SKILLS_MAIN_ROOT: '/primary', PATH: '/opt/homebrew/bin:/usr/bin:/bin', HTTPS_PROXY: 'http://proxy.example:8080' },
  times: [{ hour: 9, minute: 0 }, { hour: 15, minute: 0 }],
}

describe('buildPlist (pure)', () => {
  const xml = buildPlist(options)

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
})

describe('buildWrapper (pure)', () => {
  it('execs the absolute node binary on run.mjs collect, reading nothing under ~/Documents itself', () => {
    const sh = buildWrapper({ node: '/Users/me/.nvm/versions/node/v25.8.1/bin/node', runMjs: '/Users/me/Documents/repo/skills/harness-scorecard/scripts/run.mjs' })
    expect(sh.split('\n')[0]).toBe('#!/bin/bash')
    expect(sh).toContain("exec '/Users/me/.nvm/versions/node/v25.8.1/bin/node' '/Users/me/Documents/repo/skills/harness-scorecard/scripts/run.mjs' collect")
    expect(sh).not.toMatch(/source|\. /)
  })
  it('quotes paths with single quotes safely', () => {
    expect(buildWrapper({ node: "/a b/node", runMjs: "/x/it's/run.mjs" })).toContain("exec '/a b/node' '/x/it'\\''s/run.mjs' collect")
  })
})
