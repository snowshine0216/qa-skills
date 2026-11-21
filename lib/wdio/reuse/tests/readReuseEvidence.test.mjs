import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { readReuseEvidence, reuseEvidencePath } from '../readReuseEvidence.mjs'

const OWNER = 'tests/wdio/pageObjects/report/ReportFilter.js'
const SPEC = 'tests/wdio/specs/regression/reportFilter/example.spec.js'
const OWNER_SOURCE = 'export default class ReportFilter {\n  existingMethod() {}\n}\n'

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS,
  }).trim()
}

function write(root, path, text) {
  const full = join(root, path)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, text)
}

function contract() {
  return {
    version: 'wdio-author-contract/v2',
    declared_changes: [],
    selected_cases: [{
      id: 'CASE_01',
      procedure: { steps: [{ action: 'Open filter', expected: 'Filter opens' }] },
    }],
  }
}

describe('readReuseEvidence', () => {
  let root
  let runDir
  let revision

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'reuse-source-'))
    runDir = mkdtempSync(join(tmpdir(), 'reuse-run-'))
    git(root, ['init', '-q'])
    git(root, ['config', 'user.email', 'qa@example.test'])
    git(root, ['config', 'user.name', 'QA'])
    write(root, OWNER, OWNER_SOURCE)
    write(root, SPEC, 'it("opens")\n')
    git(root, ['add', '.'])
    git(root, ['commit', '-qm', 'source'])
    revision = git(root, ['rev-parse', 'HEAD'])
    const ownerSha = createHash('sha256').update(OWNER_SOURCE).digest('hex')
    write(runDir, 'context/source_inventory.json', JSON.stringify({
      checkout_root: root,
      wdio_paths: [OWNER, SPEC],
    }))
    write(runDir, 'context/page_object_reuse.json', JSON.stringify({
      version: 'wdio-page-object-reuse/v1',
      sourceRevision: revision,
      newPageObjectFiles: [],
      operations: [{
        id: 'open-filter',
        caseStepRefs: ['CASE_01#1'],
        behavior: 'Open the filter',
        searches: ['rg -n existingMethod tests/wdio'],
        similarSpecs: [{ path: SPEC, line: 1 }],
        candidates: [{
          path: OWNER,
          method: 'existingMethod',
          sourceSha256: ownerSha,
          compatibility: 'Exact owner and equivalent behavior',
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

  it('validates immutable sourceRevision bytes and returns a canonical digest', async () => {
    write(root, OWNER, 'intentionally edited after approval\n')
    const result = await readReuseEvidence({ runDir, contract: contract() })
    expect(result.ok).toBe(true)
    expect(result.digest).toMatch(/^sha256:[a-f0-9]{64}$/)
    expect(result.sourceFiles[OWNER].text).toBe(OWNER_SOURCE)
    expect(reuseEvidencePath(runDir)).toBe(join(runDir, 'context', 'page_object_reuse.json'))
  })

  // Checkpoint F H2(c): approved-draft pins git to the recorded gitdir ({ args, env }); every git call honours it.
  it('runs every git call with gitIsolation (args prefixed, env merged)', async () => {
    const realGitDir = join(root, '.git')
    const pinned = await readReuseEvidence({ runDir, contract: contract(), gitIsolation: { args: ['-c', 'core.fsmonitor=false'], env: { GIT_DIR: realGitDir, GIT_WORK_TREE: root } } })
    expect(pinned.ok).toBe(true)
    const elsewhere = await readReuseEvidence({ runDir, contract: contract(), gitIsolation: { args: [], env: { GIT_DIR: join(runDir, 'no-such-gitdir') } } })
    expect(elsewhere).toMatchObject({ ok: false, errors: [expect.stringMatching(/sourceRevision cannot be resolved/)] })
  })

  it('fails closed when the reuse sidecar is missing', async () => {
    rmSync(reuseEvidencePath(runDir))
    const result = await readReuseEvidence({ runDir, contract: contract() })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/page_object_reuse\.json.*required/)
  })

  it('fails when a referenced source path is not present at sourceRevision', async () => {
    const path = reuseEvidencePath(runDir)
    const input = JSON.parse(await import('node:fs/promises').then(({ readFile }) => readFile(path)))
    input.operations[0].similarSpecs[0].path = 'tests/wdio/specs/missing.spec.js'
    writeFileSync(path, JSON.stringify(input))
    const result = await readReuseEvidence({ runDir, contract: contract() })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/missing\.spec\.js/)
  })

  it('accepts a declared page-object create that is absent at sourceRevision', async () => {
    const newOwner = 'tests/wdio/pageObjects/report/NewReportFilter.js'
    const path = reuseEvidencePath(runDir)
    const input = JSON.parse(await import('node:fs/promises').then(({ readFile }) => readFile(path)))
    input.newPageObjectFiles = [newOwner]
    input.operations[0] = {
      ...input.operations[0],
      decision: 'new_surface',
      ownerPath: newOwner,
      method: 'openFilter',
      newSurfaceReason: 'No existing page object owns this behavior',
    }
    writeFileSync(path, JSON.stringify(input))
    const createContract = {
      ...contract(),
      declared_changes: [{ path: newOwner, action: 'create' }],
    }

    const result = await readReuseEvidence({ runDir, contract: createContract })

    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.sourceFiles).not.toHaveProperty(newOwner)
  })

  it('rejects a declared page-object create that already exists at sourceRevision', async () => {
    const existingOwner = 'tests/wdio/pageObjects/report/ExistingReportFilter.js'
    write(root, existingOwner, 'export default class ExistingReportFilter {}\n')
    git(root, ['add', '.'])
    git(root, ['commit', '-qm', 'existing proposed owner'])
    const path = reuseEvidencePath(runDir)
    const input = JSON.parse(await import('node:fs/promises').then(({ readFile }) => readFile(path)))
    input.sourceRevision = git(root, ['rev-parse', 'HEAD'])
    input.newPageObjectFiles = [existingOwner]
    input.operations[0] = {
      ...input.operations[0],
      decision: 'new_surface',
      ownerPath: existingOwner,
      method: 'openFilter',
      newSurfaceReason: 'No existing page object owns this behavior',
    }
    writeFileSync(path, JSON.stringify(input))
    const createContract = {
      ...contract(),
      declared_changes: [{ path: existingOwner, action: 'create' }],
    }

    const result = await readReuseEvidence({ runDir, contract: createContract })

    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      `new_surface owner ${existingOwner} already exists at sourceRevision`,
    )
  })

})
