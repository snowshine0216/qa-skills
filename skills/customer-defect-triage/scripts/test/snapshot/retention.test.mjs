import { expect, it } from 'vitest'
import { cp, mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { LIVE_ACCOUNT_IDS } from '../../lib/owner/liveRoster.mjs'

const repoRoot = fileURLToPath(new URL('../../../../../', import.meta.url))
const skillPath = 'skills/customer-defect-triage'
const copiedPaths = [`${skillPath}/scripts/lib`, `${skillPath}/config`, `${skillPath}/static`,
  `${skillPath}/scripts/test/snapshot/fixtures`, `${skillPath}/scripts/test/snapshot/fixtures.mjs`, 'lib/jira/adf.mjs', 'lib/teams/adaptive-cards.mjs',
  'lib/jira/client.mjs', 'lib/env.mjs', 'lib/sliding-semaphore.mjs', 'lib/run-trace/paths.mjs',
  'lib/run-trace/managedCheckout.mjs', 'lib/run-trace/grokWorktreeSource.mjs', 'lib/nodeSqlite.mjs']
const copyRuntime = async (root) => {
  for (const path of copiedPaths) {
    await mkdir(join(root, path, '..'), { recursive: true })
    await cp(join(repoRoot, path), join(root, path), { recursive: true })
  }
}
const resultOf = (child) => {
  expect(child.error).toBeUndefined()
  expect(child.status, child.stderr).toBe(0)
  return JSON.parse(child.stdout)
}
const assertRetained = (retained) => {
  expect(retained).toHaveLength(4)
  for (const item of retained) {
    expect(item).toMatchObject({ readable: true, valid: true })
    expect(item.view.jqlExport).toMatchObject({ count: 3, jql: 'key in ("BCVE-1", "BCVE-2", "BCVE-3")' })
    expect(item.view.snapshot.id).toBe(item.id)
  }
  for (const item of retained.slice(0, 2)) {
    expect(item.view.groups.find(({ displayName }) => displayName === 'yatong'))
      .toMatchObject({ groupId: LIVE_ACCOUNT_IDS.yatong, count: 2,
        jqlExport: { count: 2, jql: 'key in ("BCVE-1", "BCVE-2")' } })
    expect(item.html).toContain('yatong_Q3')
    expect(item.html).toContain('YAOLI_q2')
  }
  expect(retained.slice(2).every(({ view }) => view.processorEvidenceAvailable === false)).toBe(true)
}

it.each(['eligibility', 'eligibility-and-policy'])('retains unchanged snapshot/store/reminder/view evidence after copied roster %s changes', async (edit) => {
  const root = await mkdtemp(join(tmpdir(), 'cdt-retention-runtime-'))
  try {
    await copyRuntime(root)
    const outputDir = join(root, 'saved')
    const entry = join(root, skillPath, 'scripts/test/snapshot/fixtures/retention-runtime.mjs')
    const before = resultOf(spawnSync(process.execPath, [entry, 'capture', outputDir],
      { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS }))
    assertRetained(before.retained)
    const rosterPath = join(root, skillPath, 'config/live-eligible-roster.json')
    const roster = JSON.parse(await readFile(rosterPath, 'utf8'))
    const candidates = roster.candidates.map((person) => person.candidateName !== 'yatong' ? person : {
      ...person, eligible: false, ...(edit === 'eligibility-and-policy'
        ? { managerRestriction: 'deny', availabilityRestriction: 'unavailable', effectiveUntil: '2026-10-26T00:00:00Z' } : {}),
    })
    await writeFile(rosterPath, JSON.stringify({ ...roster, candidates }))
    const after = resultOf(spawnSync(process.execPath, [entry, 'read', outputDir],
      { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS }))
    assertRetained(after.retained)
    expect(after.retained).toEqual(before.retained)
    expect(before.current[0].map(({ displayName }) => displayName)).toEqual(['yatong', 'yaolli'])
    expect(after.current.map((people) => people.map(({ displayName }) => displayName))).toEqual([['yaolli'], [], []])
  } finally { await rm(root, { recursive: true, force: true }) }
}, 2 * NODE_TIMEOUT_MS + 5000)
