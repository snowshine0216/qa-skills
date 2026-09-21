import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { readReuseEvidence, reuseEvidencePath } from '../readReuseEvidence.mjs'
import { ensureReusePreedit, reusePreeditPath } from '../reuseAuthorization.mjs'

const OWNER = 'tests/wdio/pageObjects/report/ReportFilter.js'
const SPEC = 'tests/wdio/specs/regression/reportFilter/example.spec.js'
const SOURCE = 'export default class ReportFilter {\n  existingMethod() {}\n}\n'
const git = (cwd, args) => execFileSync('git', args, {
  cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS,
}).trim()
const write = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}
const contract = (changes = []) => ({
  version: 'wdio-author-contract/v2',
  declared_changes: changes,
  selected_cases: [{
    id: 'CASE_01',
    procedure: { steps: [{ action: 'Open filter', expected: 'Filter opens' }] },
  }],
})

describe('ensureReusePreedit', () => {
  let root
  let runDir
  let revision

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'reuse-auth-source-'))
    runDir = mkdtempSync(join(tmpdir(), 'reuse-auth-run-'))
    git(root, ['init', '-q'])
    git(root, ['config', 'user.email', 'qa@example.test'])
    git(root, ['config', 'user.name', 'QA'])
    write(root, OWNER, SOURCE)
    write(root, SPEC, 'it("opens")\n')
    git(root, ['add', '.'])
    git(root, ['commit', '-qm', 'source'])
    revision = git(root, ['rev-parse', 'HEAD'])
    write(runDir, 'context/source_inventory.json', JSON.stringify({
      checkout_root: root, wdio_paths: [OWNER, SPEC],
    }))
    write(runDir, 'context/page_object_reuse.json', JSON.stringify({
      version: 'wdio-page-object-reuse/v1',
      sourceRevision: revision,
      newPageObjectFiles: [],
      operations: [{
        id: 'open-filter',
        caseStepRefs: ['CASE_01#1'],
        behavior: 'Open filter',
        searches: ['rg -n existingMethod tests/wdio'],
        similarSpecs: [{ path: SPEC, line: 1 }],
        candidates: [{
          path: OWNER,
          method: 'existingMethod',
          sourceSha256: createHash('sha256').update(SOURCE).digest('hex'),
          compatibility: 'Existing owner',
        }],
        decision: 'reuse_existing',
        ownerPath: OWNER,
        method: 'existingMethod',
        minimalChange: '',
        newSurfaceReason: '',
      }],
    }))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  async function authorization(currentContract = contract()) {
    const loaded = await readReuseEvidence({ runDir, contract: currentContract })
    const digest = 'sha256:contract'
    return {
      loaded,
      fields: {
        runDir,
        contract: currentContract,
        contractDigest: digest,
        task: {
          plan_digest: digest,
          plan_reuse_digest: loaded.digest,
          plan_approval: { approved: true, digest, reuse_digest: loaded.digest },
        },
        worktreePath: root,
        changedPaths: [],
      },
    }
  }

  it('keeps the exact pre-edit receipt after an intended owner edit', async () => {
    const path = reuseEvidencePath(runDir)
    const evidence = JSON.parse(await import('node:fs/promises').then(({ readFile }) => readFile(path)))
    evidence.operations[0] = {
      ...evidence.operations[0],
      decision: 'extend_existing', method: 'newMethod', minimalChange: 'Add method',
    }
    writeFileSync(path, JSON.stringify(evidence))
    const approved = await authorization(contract([{ path: OWNER, action: 'modify' }]))
    const first = await ensureReusePreedit(approved.fields)
    write(root, OWNER, 'export default class ReportFilter {\n  newMethod() {}\n}\n')
    const resumed = await ensureReusePreedit({
      ...approved.fields, changedPaths: [OWNER],
    })
    expect(resumed.ok).toBe(true)
    expect(resumed.receipt).toEqual(first.receipt)
    expect(reusePreeditPath(runDir)).toBe(join(runDir, 'work', 'reuse_preedit.json'))
  })

  it.each([
    [OWNER, 'export default class ReportFilter {\n  changed() {}\n}', /ReportFilter\.js changed/],
    [SPEC, 'it("changed")\n', /example\.spec\.js changed/],
  ])('rejects fresh drift in every cited source: %s', async (path, text, expected) => {
    const approved = await authorization()
    write(root, path, text)
    const result = await ensureReusePreedit(approved.fields)
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(expected)
  })
})
