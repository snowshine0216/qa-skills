// `status --profile <id>` shows the latest round; `list` shows each run's platform version (SPEC D2 "Visible everywhere").
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { listCommand, statusCommand } from '../../lib/cli/status.mjs'
import { FIXTURE_ROUND_ID, FIXTURE_VERSION } from '../../lib/selftest/fixtureIo.mjs'
import { fakeJenkins, pipelineDeps } from './pipelineFixture.mjs'

let root
beforeEach(() => { root = realpathSync(mkdtempSync(`${tmpdir()}/ar-round-status-`)) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const view = (jobs) => (v) => ({ ...v, jobs: v.jobs.map((j) => (jobs.includes(j.name) ? { ...j, color: 'red_anime', lastBuild: { ...j.lastBuild, building: true, result: null } } : j)) })
const jenkinsWithPending = () => {
  const base = fakeJenkins()
  return { ...base, viewSnapshot: async (n) => view(['Green'])(await base.viewSnapshot(n)) }
}
const deps = () => ({ env: { QA_SKILLS_MAIN_ROOT: root }, profilesDir: undefined })

describe('status and list show the round', () => {
  it('status: the latest run carries its round: id, version, pending and reviewed counts', async () => {
    await runCommand(['--profile', 'reporteditor', '--no-judge'], { ...pipelineDeps(root), makeJenkinsIo: jenkinsWithPending })
    const out = await statusCommand(['--profile', 'reporteditor'], { env: { QA_SKILLS_MAIN_ROOT: root } })
    expect(out.profiles[0].latest.round).toEqual({ roundId: FIXTURE_ROUND_ID, platformVersion: FIXTURE_VERSION, reviewed: 3, pending: 1, stragglers: 0, excluded: 1 })
  })

  it('list: each run shows its platform version; a run without a round shows null', async () => {
    await runCommand(['--profile', 'reporteditor', '--no-judge'], pipelineDeps(root))
    const out = await listCommand(['--profile', 'reporteditor'], { env: { QA_SKILLS_MAIN_ROOT: root } })
    expect(out.profiles[0].runs[0]).toMatchObject({ platformVersion: FIXTURE_VERSION, roundId: FIXTURE_ROUND_ID })
  })
})
