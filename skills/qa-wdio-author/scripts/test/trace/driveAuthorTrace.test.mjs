import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { contractPath } from '../../lib/contract/paths.mjs'
import { authorReceiptPath } from '../../lib/author/artifactPaths.mjs'
import { createGitOrigin } from '../author/fixtures/gitOrigin.mjs'
import { seedSqlView } from '../author/fixtures/seedSqlView.mjs'
import { envFor, makeAuthorRun } from '../author/fixtures/authorHarness.mjs'
import { foldedLlmOf, llmOf } from './helpers.mjs'

const CONTRACT = loadContractFixture('tc-shape')
const FEATURE = 'BCIN-9122'
const RUN_ID = '20260826T000000Z-author-trace'

describe('driveAuthor llm dispatch identity', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    seedSqlView(fixture.originRoot)
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-trace-'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('completes the same author call_id when the receipt lands', async () => {
    await writeJsonAtomic(contractPath(runDir), cloneJson(CONTRACT))
    const run = makeAuthorRun({ fixture, runDir, feature: FEATURE, runId: RUN_ID })
    const spawned = await run.drive()
    expect(spawned.spawn).toBeTruthy()
    const dispatched = llmOf(runDir)
    expect(dispatched).toHaveLength(1)
    expect(dispatched[0]).toMatchObject({
      lifecycle: 'dispatched',
      stage: 'author',
      agent_id: 'author-wdio',
    })
    expect(dispatched[0].call_id).toContain('author-wdio')
    expect(foldedLlmOf(runDir)).toHaveLength(1)

    await writeJsonAtomic(authorReceiptPath(runDir), { ok: true })
    const closed = await run.drive(spawned.task)
    expect(closed.task.stages.author.status).toBe('completed')
    expect(envFor(fixture).WEB_DOSSIER_ROOT).toBe(fixture.originRoot)

    const folded = foldedLlmOf(runDir)
    expect(folded).toHaveLength(1)
    expect(folded[0].call_id).toBe(dispatched[0].call_id)
    expect(folded[0].lifecycle).toBe('completed')
    expect(folded[0].halves).toEqual(['dispatched', 'completed'])
    expect(llmOf(runDir).filter((row) => row.lifecycle === 'dispatched')).toHaveLength(1)
  })
})
