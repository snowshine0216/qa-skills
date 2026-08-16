import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { inspectOperationsSurface, validateSupervision } from '../../lib/operations/supervision.mjs'
import { JENKINS_PATH, PLIST_PATH } from './fixtures.mjs'

describe('Jenkins and launchd supervision', () => {
  it('keeps hourly 24x7 Jenkins run-once separate from launchd serve', async () => {
    const jenkins = await readFile(JENKINS_PATH, 'utf8')
    const plist = await readFile(PLIST_PATH, 'utf8')
    const check = validateSupervision({ jenkins, plist })
    expect(check).toMatchObject({
      hourlyCron: true,
      timezone: 'Asia/Shanghai',
      aroundTheClock: true,
      jenkinsRunsOnceOnly: true,
      jenkinsDoesNotSuperviseServe: true,
      launchdSupervisesServe: true,
      launchdDoesNotRunOnce: true,
      bindHost: '0.0.0.0',
      bindPort: 4319,
      qaSkillsHomeSet: true,
      serveSupervisionPass: true,
      bindCheckPass: true,
    })
  })

  it('rejects in-process timers, hosted model clients, and agent CLI spawn', async () => {
    const jenkins = await readFile(JENKINS_PATH, 'utf8')
    const plist = await readFile(PLIST_PATH, 'utf8')
    expect(inspectOperationsSurface({ jenkins, plist }).forbiddenHits).toEqual([])
    expect(inspectOperationsSurface({
      jenkins: "setInterval(() => {}, 3600000)\nfetch('https://api.openai.com')",
      plist: "spawn('codex')",
    }).forbiddenHits.length).toBeGreaterThan(0)
  })
})
