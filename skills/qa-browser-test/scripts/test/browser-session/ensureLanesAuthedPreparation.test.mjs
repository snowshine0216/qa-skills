import { afterEach, expect, it, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { prepareLaneAuthentication } from '../../lib/browser-session/ensureLanesAuthedPreparation.mjs'
import { ensureLanesAuthed } from '../../lib/browser-session/ensureLanesAuthed.mjs'
import { successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { capabilityExecutionFixture, capabilityRoot, recordCapabilities } from '../dispatch-control/capabilityAuthenticationFixtures.mjs'

const roots = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  vi.unstubAllEnvs()
})

it.each([true, false])('preserves explicit inventory root across authentication and revalidation (capable: %s)', async (capable) => {
  const fixture = capabilityExecutionFixture('classic')
  const repoRoot = capabilityRoot()
  const defaultRoot = capabilityRoot()
  roots.push(fixture.runDir, repoRoot, defaultRoot)
  await recordCapabilities(repoRoot, capable ? ['report-authoring'] : [])
  await recordCapabilities(defaultRoot, capable ? [] : ['report-authoring'])
  vi.stubEnv('QA_STRATEGY_TEST_REPO_ROOT', defaultRoot)
  const input = { runDir: fixture.runDir, envInfo: fixture.env, lanes: 5,
    repoRoot, runnableUnits: fixture.state.task.scenarios }
  const runCli = vi.fn(successfulBrowser)
  if (!capable) {
    await expect(ensureLanesAuthed({ ...input, runCli, sessionOwnerDir: fixture.runDir }))
      .rejects.toThrow(/SETUP_BLOCKED.*CAPABILITIES/)
    await expect(prepareLaneAuthentication(input)).rejects.toThrow(/SETUP_BLOCKED.*CAPABILITIES/)
    expect(runCli).not.toHaveBeenCalled()
    return
  }
  const authentication = await ensureLanesAuthed({ ...input, runCli, sessionOwnerDir: fixture.runDir })
  expect(authentication.lanes).toHaveLength(5)
  expect(authentication.lanes.every((lane) => lane.status === 'authed')).toBe(true)
  await expect(prepareLaneAuthentication(input)).resolves.toMatchObject({ required: true })
  await recordCapabilities(repoRoot, [])
  await expect(prepareLaneAuthentication(input)).rejects.toThrow(/SETUP_BLOCKED.*CAPABILITIES/)
})
