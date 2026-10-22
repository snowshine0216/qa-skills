import { afterEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { prepareEditedPlan } from '../../lib/edited-plan/runner.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
it('cleans unpublished manifest bytes on replacement failure and retains immutable snapshots', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'edited-plan-persistence-'))
  roots.push(runDir)
  await mkdir(join(runDir, 'test_progress/shards'), { recursive: true })
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-base' }))
  const credentialsFile = join(runDir, '.credentials.env')
  await writeFile(credentialsFile, 'QA_LANE_1_USER=sales.author\nQA_LANE_1_PASS=test-secret\n')
  await writeFile(join(runDir, 'test_progress/shards/library-01.md'), `### save-report — Save Revenue Overview
**Status:** pending
**Setup:**
1. [ ] Open Revenue Overview.
**Checks:**
- [ ] Revenue Overview saves.
`)
  const manifestPath = join(runDir, 'edited-plan/spawn-manifest-library-01.json')
  await mkdir(manifestPath, { recursive: true })
  await writeFile(join(manifestPath, 'keep.txt'), 'Existing publication must survive.')
  const input = { runDir, shard: 'library-01.md', credentialsFile }
  await expect(prepareEditedPlan(input)).rejects.toThrow()
  expect((await readdir(join(runDir, 'edited-plan'))).filter((name) => name.endsWith('.tmp'))).toEqual([])
  expect(await readFile(join(manifestPath, 'keep.txt'), 'utf8')).toBe('Existing publication must survive.')
  await rm(manifestPath, { recursive: true })
  const prepared = await prepareEditedPlan(input)
  const manifest = JSON.parse(await readFile(prepared.manifestPath, 'utf8'))
  const snapshot = await readFile(manifest.source_snapshot, 'utf8')
  await prepareEditedPlan(input)
  expect(await readFile(manifest.source_snapshot, 'utf8')).toBe(snapshot)
  await writeFile(manifest.source_snapshot, 'Conflicting prior snapshot bytes.')
  await expect(prepareEditedPlan(input)).rejects.toThrow('EDITED_PLAN_SNAPSHOT_CONFLICT')
  expect(await readFile(manifest.source_snapshot, 'utf8')).toBe('Conflicting prior snapshot bytes.')
})
