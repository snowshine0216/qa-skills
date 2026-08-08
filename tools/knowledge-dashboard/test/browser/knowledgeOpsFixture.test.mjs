import { access, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { startServer } from '../../server.mjs'
import { createKnowledgeOpsFixture, seedLegacyEvaluation } from './knowledgeOpsFixture.mjs'

describe('knowledge operations fixture workspace', () => {
  test('copies tracked inputs and isolates every mutable root', async () => {
    const fixture = await createKnowledgeOpsFixture()
    try {
      const index = JSON.parse(await readFile(join(fixture.roots.knowledgeRoot, 'inventory', 'artifacts.json'), 'utf8'))
      expect(index.snapshot_id).toBe('sha256:fixture-knowledge-inventory')
      await expect(access(fixture.roots.stateRoot)).resolves.toBeUndefined()
      expect(fixture.root).toBe(await realpath(fixture.root))
      expect(fixture.roots.stateRoot).toContain(fixture.root)
      expect(fixture.roots.syncRoot).toContain(fixture.root)
      expect(fixture.roots.evaluationRoot).toContain(fixture.root)
    } finally {
      await fixture.dispose()
    }
    await expect(access(fixture.root)).rejects.toThrow(/ENOENT/)
  })

  test('starts the production server without operator output', async () => {
    const fixture = await createKnowledgeOpsFixture()
    const server = await startServer({ testRoots: fixture.roots, port: 0, syncMode: 'fixture' })
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/summary`)
      expect(response.status).toBe(200)
      expect((await response.json()).counts.releases).toBe(1)
    } finally {
      await new Promise(resolveClose => server.close(resolveClose))
      await fixture.dispose()
    }
  })

  test('resets projected review state with journals and feedback', async () => {
    const fixture = await createKnowledgeOpsFixture()
    try {
      for (const name of ['journal', 'feedback', 'review-state']) {
        const root = join(fixture.roots.stateRoot, name)
        await mkdir(root, { recursive: true })
        await writeFile(join(root, 'stale.json'), '{}\n')
      }

      await fixture.resetReviewState()

      for (const name of ['journal', 'feedback', 'review-state']) {
        const root = join(fixture.roots.stateRoot, name)
        await expect(access(root)).resolves.toBeUndefined()
        await expect(access(join(root, 'stale.json'))).rejects.toThrow(/ENOENT/)
      }
    } finally {
      await fixture.dispose()
    }
  })

  test('serves the focused Golden Plans renderer modules', async () => {
    const fixture = await createKnowledgeOpsFixture()
    const server = await startServer({ testRoots: fixture.roots, port: 0, syncMode: 'fixture' })
    try {
      const baseUrl = `http://127.0.0.1:${server.address().port}`
      const responses = await Promise.all([
        fetch(`${baseUrl}/renderGoldenPlans.js`),
        fetch(`${baseUrl}/renderGoldenPlanDetail.js`),
      ])
      expect(responses.map(response => response.status)).toEqual([200, 200])
      expect(await Promise.all(responses.map(response => response.text()))).toEqual([
        expect.stringContaining('export'), expect.stringContaining('export'),
      ])
    } finally {
      await new Promise(resolveClose => server.close(resolveClose))
      await fixture.dispose()
    }
  })

  test('seeds the legacy browser evaluation from deterministic tracked inputs', async () => {
    const fixture = await createKnowledgeOpsFixture()
    try {
      await seedLegacyEvaluation(fixture.roots.evaluationRoot)
      const runRoot = join(fixture.roots.evaluationRoot, 'legacy-v1-all-fixture')
      const result = JSON.parse(await readFile(join(runRoot, 'result.json'), 'utf8'))
      const cases = result.suites.flatMap(suite => suite.cases)
      expect(cases).toHaveLength(33)
      expect(cases.find(item => item.case_id === 'P0-document-object')?.trace.rejected[0].artifact_id).toBe('knowledge:dashboard')
      expect(cases.find(item => item.case_id === 'BCFR-4963')?.hierarchy_metrics.hierarchy_digest_match).toBe(true)
      await expect(access(join(runRoot, 'eval-report.html'))).resolves.toBeUndefined()
      await expect(access(join(runRoot, 'result-digest.txt'))).resolves.toBeUndefined()
    } finally {
      await fixture.dispose()
    }
  })
})
