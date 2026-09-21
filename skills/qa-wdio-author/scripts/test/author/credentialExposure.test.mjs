import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  credentialFindingsInText,
  credentialKeyPaths,
  credentialPathsInJson,
} from '../../../../../lib/credentialExposure.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { contractPath } from '../../lib/contract/paths.mjs'
import { AUTHOR_WORK_DIR, authorReceiptPath } from '../../lib/author/artifactPaths.mjs'
import { driveAuthor } from '../../lib/author/driveAuthor.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { createGitOrigin } from './fixtures/gitOrigin.mjs'
import { seedSqlView } from './fixtures/seedSqlView.mjs'
import {
  envFor,
  passingPolicy,
  seedAuthorApproval,
} from './fixtures/authorHarness.mjs'

const CONTRACT = loadContractFixture('tc-shape')
const FEATURE = 'BCIN-9122'
const RUN_ID = '20260826T000000Z-author-a4'
const SECRET = 's3-author-secret-xyz'
const PASSWORD_ENV = 'QA_LIBRARY_S3_PASS'
const PASSWORD_ASSIGNMENT = /^\s*password\s*[:=]\s*\S+/im

function listRelFiles(dir, prefix = '') {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    return entry.isDirectory() ? listRelFiles(join(dir, entry.name), rel) : [rel]
  })
}

function artifactFormat(relative) {
  return relative.endsWith('.json') ? 'json' : 'text'
}

function assertWorkFileSafe(relative, bytes) {
  const format = artifactFormat(relative)
  const findings = credentialFindingsInText(bytes, { format, secretValues: [SECRET] })
  expect(findings, relative).toEqual([])
  expect(bytes.includes(SECRET), relative).toBe(false)
  if (format !== 'json') return
  expect(credentialKeyPaths(JSON.parse(bytes)), relative).toEqual([])
  expect(credentialPathsInJson(bytes), relative).toEqual([])
}

describe('author-stage work/ artifacts never persist secrets', () => {
  let fixture
  let runDir
  let restoreEnv

  beforeEach(() => {
    fixture = createGitOrigin()
    seedSqlView(fixture.originRoot)
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-a4-'))
    const previous = process.env[PASSWORD_ENV]
    process.env[PASSWORD_ENV] = SECRET
    restoreEnv = () => {
      if (previous === undefined) delete process.env[PASSWORD_ENV]
      else process.env[PASSWORD_ENV] = previous
    }
  })

  afterEach(() => {
    restoreEnv?.()
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('keeps the planted secret out of every work/ file after spawn and close', async () => {
    await writeJsonAtomic(contractPath(runDir), cloneJson(CONTRACT))
    const env = Object.freeze({
      ...envFor(fixture),
      [PASSWORD_ENV]: SECRET,
      password: SECRET,
    })
    let task = {
      ...defaultTask(FEATURE, { passwordEnv: { primary: PASSWORD_ENV } }, { runId: RUN_ID }),
      ...await seedAuthorApproval({ fixture, runDir, contract: CONTRACT }),
      qa_plan: join(runDir, 'qa_plan_final.md'),
      password: SECRET,
    }
    const save = async (next) => {
      task = next
    }
    const spawned = await driveAuthor({
      runDir, runId: RUN_ID, task, save, env, policyFn: passingPolicy,
    })
    expect(spawned.spawn).toBeDefined()
    await writeJsonAtomic(authorReceiptPath(runDir), { ok: true })
    const closed = await driveAuthor({
      runDir, runId: RUN_ID, task: spawned.task, save, env, policyFn: passingPolicy,
    })
    expect(closed.task.stages.author.status).toBe('completed')

    const workDir = join(runDir, AUTHOR_WORK_DIR)
    const names = listRelFiles(workDir)
    expect(names.length).toBeGreaterThan(0)
    expect(names).toEqual(expect.arrayContaining([
      'spawn_manifest_author.json',
      'author.prompt.txt',
      'author-diff.txt',
      'author-validation.json',
      'author_spawn_receipt.json',
    ]))
    for (const relative of names) {
      assertWorkFileSafe(relative, readFileSync(join(workDir, relative), 'utf8'))
    }

    const filled = dispatchOf((await readJson(join(workDir, 'spawn_manifest_author.json'))).requests[0]).args.task
    const prompt = readFileSync(join(workDir, 'author.prompt.txt'), 'utf8')
    expect(prompt).toBe(filled)
    expect(filled).toContain('tqmsuser')
    expect(filled.includes(SECRET)).toBe(false)
    expect(filled).not.toMatch(PASSWORD_ASSIGNMENT)
    expect(prompt).not.toMatch(PASSWORD_ASSIGNMENT)
  })
})
