import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { open } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

const INPUT_MODULE = new URL('../../lib/execution/executionGateAssignmentsInput.mjs', import.meta.url).href
const SOURCE_MODULE = new URL('../../lib/execution/executionGateAssignmentsSource.mjs', import.meta.url).href
const EXAMPLE_URL = new URL('../../../references/execution-gate-assignments.example.json', import.meta.url)
const FEATURE_ID = 'BCIN-8194'
const SCOPE_BY_ROUTE = Object.freeze({
  api: 'api',
  manual: 'general',
  mobile: 'mobile',
  workstation_native_editor: 'workstation',
})

const loadInputModule = () => import(INPUT_MODULE)
const loadSourceModule = () => import(SOURCE_MODULE)

function evidenceSchema(route, identity = route) {
  return {
    evidence_schema_version: '3.0.0',
    schema_id: `assignment-${identity}`,
    route_id: `route-${identity}`,
    scope: SCOPE_BY_ROUTE[route],
    summary: `Typed evidence required for the ${route} execution route.`,
    required_fields: [
      { name: 'operator', type: 'string', required: true },
      { name: 'captured_at', type: 'string', required: true, format: 'date-time' },
      { name: 'result', type: 'string', required: true, enum: ['pass', 'fail', 'blocked'] },
    ],
    required_artifacts: [{
      id: `${identity}-capture`, kind: 'screenshot', required: true,
      artifact_ref_required: true, redaction_profile: 'strict',
    }],
    required_assertions: [{ name: `${identity}-oracle`, evaluator: 'manual', required: true }],
    redaction_rules: [{ field: 'credentials', action: 'redact', proof_required: true }],
  }
}

const assignment = (route, identity = route) => ({
  owner: 'qa-owner@example.test',
  evidence_schema: evidenceSchema(route, identity),
  evidence_instructions: `Capture sanitized ${route} evidence and the pass, fail, or blocked result.`,
})

const validDocument = () => ({
  _comment: 'Operator-confirmed route assignments for this run.',
  api: assignment('api'),
  manual: assignment('manual'),
  mobile: assignment('mobile'),
  workstation_native_editor: assignment('workstation_native_editor'),
})

const failureText = (result) => result.failures.join('\n')
const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}
const semanticSha256 = (value) => createHash('sha256').update(`${canonicalJson(value)}\n`).digest('hex')

describe('validateExecutionGateAssignmentsDocument', () => {
  it('keeps the documented four-route example valid and complete', async () => {
    const { validateExecutionGateAssignmentsDocument: validate } = await loadInputModule()
    const example = JSON.parse(readFileSync(EXAMPLE_URL, 'utf8'))

    expect(validate(example)).toMatchObject({ ok: true, failures: [] })
    expect(Object.keys(SCOPE_BY_ROUTE).every((route) => example[route]?.evidence_schema?.scope === SCOPE_BY_ROUTE[route]))
      .toBe(true)
  })

  it('rejects an empty owner', async () => {
    const { validateExecutionGateAssignmentsDocument: validate } = await loadInputModule()
    const document = validDocument()
    const result = validate({ ...document, api: { ...document.api, owner: '  ' } })

    expect(result.ok).toBe(false)
    expect(failureText(result)).toMatch(/api.*owner.*required/i)
  })

  it.each([
    ['missing', undefined],
    ['non-typed', 'capture a screenshot'],
    ['structurally invalid typed object', { evidence_schema_version: '3.0.0' }],
  ])('rejects a %s evidence schema', async (_label, evidenceSchemaValue) => {
    const { validateExecutionGateAssignmentsDocument: validate } = await loadInputModule()
    const document = validDocument()
    const result = validate({ ...document, manual: { ...document.manual, evidence_schema: evidenceSchemaValue } })

    expect(result.ok).toBe(false)
    expect(failureText(result)).toMatch(/manual.*evidence_schema/i)
  })

  it('rejects an evidence scope that does not match its route', async () => {
    const { validateExecutionGateAssignmentsDocument: validate } = await loadInputModule()
    const document = validDocument()
    const result = validate({
      ...document,
      mobile: { ...document.mobile, evidence_schema: { ...document.mobile.evidence_schema, scope: 'api' } },
    })

    expect(result.ok).toBe(false)
    expect(failureText(result)).toMatch(/mobile.*scope.*api/i)
  })

  it.each([
    ['schema_id', /duplicate.*schema_id/i],
    ['route_id', /duplicate.*route_id/i],
  ])('rejects a duplicate %s across route assignments', async (field, message) => {
    const { validateExecutionGateAssignmentsDocument: validate } = await loadInputModule()
    const document = validDocument()
    const result = validate({
      ...document,
      mobile: {
        ...document.mobile,
        evidence_schema: {
          ...document.mobile.evidence_schema,
          [field]: document.api.evidence_schema[field],
        },
      },
    })

    expect(result.ok).toBe(false)
    expect(failureText(result)).toMatch(message)
  })

  it('accepts valid api, manual, mobile, and workstation-native-editor assignments', async () => {
    const { validateExecutionGateAssignmentsDocument: validate } = await loadInputModule()

    expect(validate(validDocument())).toMatchObject({ ok: true, failures: [] })
  })

  it('accepts string _comment metadata without treating it as a route', async () => {
    const { validateExecutionGateAssignmentsDocument: validate } = await loadInputModule()
    expect(validate({ _comment: 'BCIN-8194 operator source', api: assignment('api') }))
      .toMatchObject({ ok: true, failures: [] })
  })
})

describe('ingestExecutionGateAssignments resume idempotency', () => {
  let root
  let runDir
  let sourcePath

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'execution-gate-input-'))
    runDir = join(root, 'run')
    sourcePath = join(root, 'assignments.json')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(sourcePath, `${JSON.stringify(validDocument(), null, 2)}\n`)
  })

  afterEach(() => rmSync(root, { recursive: true, force: true }))

  const canonicalPath = () => join(runDir, 'context', `execution_gate_assignments_${FEATURE_ID}.json`)

  it('ingests prevalidated snapshot bytes even when the operator source changes after preflight', async () => {
    const {
      prepareExecutionGateAssignmentsSnapshot: prepareSnapshot,
      ingestExecutionGateAssignmentsSnapshot: ingestSnapshot,
    } = await loadInputModule()
    const snapshotPath = join(root, 'validated.snapshot.json')
    await prepareSnapshot({ sourcePath, snapshotPath })
    expect(statSync(snapshotPath).mode & 0o777).toBe(0o600)
    const changed = validDocument()
    writeFileSync(sourcePath, JSON.stringify({
      ...changed,
      api: { ...changed.api, owner: 'changed-after-preflight@example.test' },
    }))

    await ingestSnapshot({ snapshotPath, runDir, featureId: FEATURE_ID })

    expect(JSON.parse(readFileSync(canonicalPath(), 'utf8')).api.owner).toBe('qa-owner@example.test')
  })

  it('keeps source-input failures actionable through the source flag', async () => {
    const { validateExecutionGateAssignmentsSource: validateSource } = await loadInputModule()
    writeFileSync(sourcePath, '{not-json')

    await expect(validateSource(sourcePath)).rejects.toThrow(
      /Use --execution-gate-assignments-file <path> to provide a valid immutable source/i,
    )
  })

  it('rejects feature-id traversal before constructing run-local output paths', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()

    await expect(ingest({ sourcePath, runDir, featureId: '../../outside' }))
      .rejects.toThrow(/featureId.*safe/i)
    expect(readFileSync(sourcePath, 'utf8')).toContain('qa-owner@example.test')
  })

  it('reuses the canonical copy when a resume omits the source flag', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    const first = await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    const canonicalBytes = readFileSync(canonicalPath())
    const provenanceBytes = readFileSync(first.provenancePath)
    const provenance = JSON.parse(provenanceBytes.toString('utf8'))

    expect(dirname(first.provenancePath)).toBe(join(runDir, 'context'))
    expect(provenance.source_basename).toBe(basename(sourcePath))
    expect(provenance.sha256).toBe(semanticSha256(validDocument()))
    expect(provenanceBytes.toString('utf8')).not.toContain(root)
    expect(provenanceBytes.toString('utf8')).not.toContain(sourcePath)

    const resumed = await ingest({ runDir, featureId: FEATURE_ID })

    expect(resumed).toMatchObject({ reused: true })
    expect(readFileSync(canonicalPath())).toEqual(canonicalBytes)
    expect(readFileSync(first.provenancePath)).toEqual(provenanceBytes)
  })

  it('accepts a repeated source with the same digest', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    const first = await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    const provenanceBytes = readFileSync(first.provenancePath)

    await expect(ingest({ sourcePath, runDir, featureId: FEATURE_ID }))
      .resolves.toMatchObject({ reused: true })
    expect(readFileSync(first.provenancePath)).toEqual(provenanceBytes)
  })

  it('accepts formatting-only source changes with the same semantic digest', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    const first = await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    const provenanceBytes = readFileSync(first.provenancePath)
    writeFileSync(sourcePath, JSON.stringify(validDocument()))

    await expect(ingest({ sourcePath, runDir, featureId: FEATURE_ID }))
      .resolves.toMatchObject({ reused: true, digest: semanticSha256(validDocument()) })
    expect(readFileSync(first.provenancePath)).toEqual(provenanceBytes)
  })

  it('refuses an unreadable canonical copy on resume', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    rmSync(canonicalPath())
    mkdirSync(canonicalPath())

    await expect(ingest({ runDir, featureId: FEATURE_ID }))
      .rejects.toThrow(/canonical file.*not readable/i)
  })

  it('refuses invalid JSON in the canonical copy on resume', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    writeFileSync(canonicalPath(), '{not-json')

    await expect(ingest({ runDir, featureId: FEATURE_ID }))
      .rejects.toThrow(/canonical file.*invalid JSON/i)
  })

  it('refuses a schema-invalid canonical copy on resume', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    writeFileSync(canonicalPath(), JSON.stringify({ api: { owner: '' } }))

    await expect(ingest({ runDir, featureId: FEATURE_ID }))
      .rejects.toThrow(/canonical file.*schema invalid/i)
  })

  it('rejects a canonical symlink instead of reading assignment bytes outside the run', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    const outsidePath = join(root, 'outside-canonical.json')
    writeFileSync(outsidePath, JSON.stringify(validDocument()))
    rmSync(canonicalPath())
    symlinkSync(outsidePath, canonicalPath())

    await expect(ingest({ runDir, featureId: FEATURE_ID })).rejects.toThrow(
      /canonical file.*symbolic link.*restore the complete canonical\/provenance pair.*start a new run/i,
    )
  })

  it('rejects a provenance symlink instead of reading integrity bytes outside the run', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    const first = await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    const outsidePath = join(root, 'outside-provenance.json')
    writeFileSync(outsidePath, readFileSync(first.provenancePath))
    rmSync(first.provenancePath)
    symlinkSync(outsidePath, first.provenancePath)

    await expect(ingest({ runDir, featureId: FEATURE_ID })).rejects.toThrow(
      /provenance.*symbolic link.*restore the complete canonical\/provenance pair.*start a new run/i,
    )
  })

  it('rejects a complete pair reached through a context directory outside the real run', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    const first = await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    const escapedContext = join(root, 'escaped-context')
    renameSync(join(runDir, 'context'), escapedContext)
    symlinkSync(escapedContext, join(runDir, 'context'), 'dir')

    await expect(ingest({ runDir, featureId: FEATURE_ID })).rejects.toThrow(
      /provenance.*escaped.*real run.*restore the complete canonical\/provenance pair.*start a new run/i,
    )
    expect(readFileSync(first.canonicalPath, 'utf8')).toContain('qa-owner@example.test')
  })

  it('rejects a fresh publication when the run context is a symlink outside the real run', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    const escapedContext = join(root, 'fresh-publish-escape')
    rmSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(escapedContext)
    symlinkSync(escapedContext, join(runDir, 'context'), 'dir')

    await expect(ingest({ sourcePath, runDir, featureId: FEATURE_ID })).rejects.toThrow(
      /publication context.*symbolic link.*restore the complete canonical\/provenance pair.*start a new run/i,
    )
    expect(readdirSync(escapedContext)).toEqual([])
  })

  it('opens a run-local leaf once with no-follow so a validation/read swap cannot escape', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    const { readExecutionGateAssignmentsText } = await loadSourceModule()
    await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    const outsidePath = join(root, 'swap-target.json')
    writeFileSync(outsidePath, JSON.stringify(validDocument()))
    let openCalls = 0
    const swapBeforeOpen = async (path, flags) => {
      openCalls += 1
      rmSync(path)
      symlinkSync(outsidePath, path)
      return open(path, flags)
    }

    await expect(readExecutionGateAssignmentsText(canonicalPath(), 'canonical file', {
      runRoot: runDir, openFile: swapBeforeOpen,
    })).rejects.toThrow(/canonical file.*symbolic link/i)
    expect(openCalls).toBe(1)
  })

  it('fails closed on a partial first publication without replacing it', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    const partialBytes = `${JSON.stringify(validDocument())}\n`
    writeFileSync(canonicalPath(), partialBytes)

    await expect(ingest({ sourcePath, runDir, featureId: FEATURE_ID })).rejects.toThrow(
      /publication is partial.*restore the complete canonical\/provenance pair.*start a new run/i,
    )
    expect(readFileSync(canonicalPath(), 'utf8')).toBe(partialBytes)
  })

  it('recovers a provenance-only partial with the same validated snapshot', async () => {
    const {
      prepareExecutionGateAssignmentsSnapshot: prepareSnapshot,
      ingestExecutionGateAssignmentsSnapshot: ingestSnapshot,
    } = await loadInputModule()
    const snapshotPath = join(root, 'validated.snapshot.json')
    await prepareSnapshot({ sourcePath, snapshotPath })
    const first = await ingestSnapshot({ snapshotPath, runDir, featureId: FEATURE_ID })
    const provenanceBytes = readFileSync(first.provenancePath)
    rmSync(canonicalPath())

    await expect(ingestSnapshot({ snapshotPath, runDir, featureId: FEATURE_ID }))
      .resolves.toMatchObject({ recovered: true, reused: false })
    expect(readFileSync(first.provenancePath)).toEqual(provenanceBytes)
    expect(JSON.parse(readFileSync(canonicalPath(), 'utf8'))).toEqual(validDocument())
  })

  it('explains that a changed source cannot recover a provenance-only publication', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    rmSync(canonicalPath())
    const changed = validDocument()
    writeFileSync(sourcePath, JSON.stringify({
      ...changed,
      api: { ...changed.api, owner: 'changed-accountability@example.test' },
    }))

    const message = await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
      .then(() => '', (error) => error.message)
    expect(message).toMatch(/digest changed/i)
    expect(message).toMatch(/repeat the original semantically identical.*--execution-gate-assignments-file/i)
    expect(message).toMatch(/accountability intentionally changed.*start a new run/i)
    expect(message).not.toMatch(/restore the complete canonical\/provenance pair/i)
    expect(readFileSync(join(runDir, 'context', `execution_gate_assignments_${FEATURE_ID}.provenance.json`), 'utf8'))
      .toContain(semanticSha256(validDocument()))
  })

  it('refuses a changed source digest instead of replacing accountability', async () => {
    const { ingestExecutionGateAssignments: ingest } = await loadInputModule()
    await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
    const changed = validDocument()
    writeFileSync(sourcePath, `${JSON.stringify({
      ...changed,
      api: { ...changed.api, owner: 'different-owner@example.test' },
    }, null, 2)}\n`)

    const message = await ingest({ sourcePath, runDir, featureId: FEATURE_ID })
      .then(() => '', (error) => error.message)
    expect(message).toMatch(/digest changed/i)
    expect(message).toMatch(/omit.*--execution-gate-assignments-file.*semantically identical source/i)
    expect(message).toMatch(/accountability intentionally changed.*start a new run/i)
    expect(message).not.toMatch(/restore the complete canonical\/provenance pair/i)
    expect(JSON.parse(readFileSync(canonicalPath(), 'utf8')).api.owner).toBe('qa-owner@example.test')
  })
})
