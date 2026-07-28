// Task 3 Step 4: the phase-3 risk gate I/O edge, called from postValidatePhase3.
// Pure rules live in risk/riskVectorContract.mjs + risk/riskLedgerValidation.mjs +
// risk/semanticId.mjs; this module only reads the run's frozen evidence inventory
// (context artifacts), parses the two machine inputs (github traceability change
// ids, design contract ids), applies the gate, and — on success — writes the
// canonicalized ledger JSON back (semantic ids recomputed, ordinals display-only,
// id_migrations merged).
import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { parseRiskLedgerJson, validateRiskVectors } from '../risk/riskVectorContract.mjs'
import { reconcileRiskVectorIds } from '../risk/semanticId.mjs'
import { validateRiskLedgerAlignment } from '../risk/riskLedgerValidation.mjs'
import { loadCoverageSpineOrThrow } from '../spine/coverageLedgerMapping.mjs'
import { parseDeferredCoverage } from '../risk/riskTraceabilityArtifact.mjs'
import {
  buildUnsatisfiableReport,
  findUnsatisfiableRisks,
  renderUnsatisfiableFailure,
} from '../risk/unsatisfiableCoordinates.mjs'

const TABLE_ROW_RE = /^\|(.+)\|\s*$/
const SEPARATOR_CELL_RE = /^:?-{3,}:?$/

// Pure: first-cell values of a Markdown table, skipping header + separator rows.
function parseFirstTableCells(text, headerCell) {
  const cells = []
  for (const line of String(text || '').split('\n')) {
    const match = line.match(TABLE_ROW_RE)
    if (!match) continue
    const first = match[1].split('|')[0].trim()
    if (!first || first === headerCell || SEPARATOR_CELL_RE.test(first) || first === '—') continue
    cells.push(first)
  }
  return cells
}

export function parseTraceabilityChangeIds(text) {
  return parseFirstTableCells(text, 'change_id')
}

export function parseDesignContractIds(text) {
  return parseFirstTableCells(text, 'contract_id').filter((cell) => /^CT\d+$/.test(cell))
}

// Pure: coverage_spine platform_matrix -> candidate coordinates (token and
// token/mode forms — the capability-supported half of the candidate universe).
export function expandSupportedCoordinates(spine) {
  const entries = Array.isArray(spine?.platform_matrix) ? spine.platform_matrix : []
  return entries.flatMap((entry) => {
    const token = String(entry?.token || '').trim()
    if (!token) return []
    const modes = Array.isArray(entry.modes) ? entry.modes : []
    return [token, ...modes.map((mode) => `${token}/${String(mode).trim()}`)]
  })
}

async function readOptionalText(path) {
  return (await fileExists(path)) ? readFile(path, 'utf8') : null
}

// Finding 4: the fragment-containment lookup validateRiskLedgerAlignment needs to
// check a source_ref's `#fragment` against the real artifact text — built here, at
// the I/O edge, so the pure validator can stay a pure function of data. A file that
// fails to read (race, directory entry, permissions) resolves to '' rather than
// throwing — resolvesToArtifact already gates on contextArtifactNames membership,
// so an unreadable "resolved" file simply fails its fragment check instead.
async function readArtifactContents(contextDir, fileNames) {
  const entries = await Promise.all(fileNames.map(async (name) => {
    try {
      return [name, await readFile(join(contextDir, name), 'utf8')]
    } catch {
      return [name, '']
    }
  }))
  return new Map(entries)
}

function assertMarkdownRiskSections(ledgerMarkdown) {
  const missing = ['## Change Impact Inventory', '## Risk Interaction Matrix']
    .filter((heading) => !String(ledgerMarkdown || '').includes(heading))
  if (missing.length > 0) {
    throw new Error(`phase-3 risk gate: risk_vectors[] present but the Markdown ledger is missing ${missing.join(' and ')} — the JSON and Markdown views must stay aligned`)
  }
}

const mergeMigrations = (agentMigrations, computedMigrations) => {
  const seen = new Set(agentMigrations.map((m) => `${m.from_id}->${m.to_id}`))
  return [...agentMigrations, ...computedMigrations.filter((m) => !seen.has(`${m.from_id}->${m.to_id}`))]
}

// I/O: the declarability check plus its machine-readable remedy file. Throws with
// the rendered failure when any risk is unsatisfiable; writes nothing and returns
// quietly otherwise (a stale remedy file from an earlier round is removed, so its
// presence always means "there is something to act on right now").
async function assertRiskCoordinatesAreDeclarable({ featureId, contextDir, spine, riskVectors, ledgerJson, idMigrations }) {
  const reportPath = join(contextDir, `unsatisfiable_risk_coordinates_${featureId}.json`)
  const rows = findUnsatisfiableRisks({
    riskVectors,
    // A scenario's `Applies to:` vocabulary is exactly the spine's platform_matrix
    // (validateVocabulary) — NOT the wider coordinate universe the ledger tracks.
    // That gap is the deadlock: the ledger happily accepts an evidence_named
    // coordinate that no scenario is permitted to name.
    declarableCoordinates: expandSupportedCoordinates(spine),
    deferredRiskIds: parseDeferredCoverage(ledgerJson || {}).map((entry) => String(entry?.risk_id || '').trim()),
    idMigrations,
  })

  if (rows.length === 0) {
    await rm(reportPath, { force: true })
    return
  }

  await writeJson(reportPath, buildUnsatisfiableReport({
    featureId, rows, declarableCoordinates: expandSupportedCoordinates(spine),
  }))
  throw new Error(renderUnsatisfiableFailure({
    featureId, rows, reportPath: `context/unsatisfiable_risk_coordinates_${featureId}.json`,
  }))
}

// The gate. Legacy runs stay legacy: no ledger-JSON risk machinery AND no live
// traceability change rows -> inert. A traceability artifact with >=1 change row
// makes risk_vectors[] mandatory (change impact became a planning input in Task 2;
// dropping it here would silence the blast radius again).
export async function assertPhase3RiskVectors(featureId, runDir, ledgerMarkdown) {
  const contextDir = join(runDir, 'context')
  const ledgerJsonPath = join(contextDir, `coverage_ledger_${featureId}.json`)
  const ledgerJson = await readJson(ledgerJsonPath, null)
  const parsed = parseRiskLedgerJson(ledgerJson || {})

  const traceabilityText = await readOptionalText(join(contextDir, `github_traceability_${featureId}.md`))
  const traceabilityChangeIds = traceabilityText != null ? parseTraceabilityChangeIds(traceabilityText) : null

  if (parsed.riskVectors === null) {
    if ((traceabilityChangeIds || []).length > 0) {
      throw new Error(`phase-3 risk gate: github_traceability_${featureId}.md has ${traceabilityChangeIds.length} change row(s) but coverage_ledger_${featureId}.json emits no risk_vectors[] — every change needs a mapped risk or an evidence-backed non-risk disposition`)
    }
    return
  }
  assertMarkdownRiskSections(ledgerMarkdown)

  const { rows, idMigrations: computedMigrations } = reconcileRiskVectorIds({ rows: parsed.riskVectors })
  const idMigrations = mergeMigrations(parsed.idMigrations, computedMigrations)

  const designText = await readOptionalText(join(contextDir, `design_contracts_${featureId}.md`))
  const spine = await loadCoverageSpineOrThrow(runDir, featureId)
  const contextArtifactNames = await readdir(contextDir)
  const alignment = validateRiskLedgerAlignment({
    riskVectors: rows,
    idMigrations,
    changeDispositions: parsed.changeDispositions,
    contradictions: parsed.contradictions,
    coordinateDispositions: parsed.coordinateDispositions,
    contextArtifactNames,
    artifactContents: await readArtifactContents(contextDir, contextArtifactNames),
    traceabilityChangeIds,
    supportedCoordinates: [...expandSupportedCoordinates(spine), ...parsed.coordinateUniverse.supported],
    evidenceNamedCoordinates: parsed.coordinateUniverse.evidence_named,
    designContractIds: designText != null ? parseDesignContractIds(designText) : null,
  })
  // The unsatisfiable-coordinate check runs BEFORE the general failure throw, so
  // its named remedy is what the operator sees rather than being buried in a
  // semicolon-joined list. See risk/unsatisfiableCoordinates.mjs for why this
  // belongs at phase 3 and not at phase 5a, where it cost the 2026-07-27 pilot
  // two rounds and would have burned three more.
  await assertRiskCoordinatesAreDeclarable({ featureId, contextDir, spine, riskVectors: rows, ledgerJson, idMigrations })

  const failures = [...validateRiskVectors(rows).failures, ...alignment.failures]
  if (failures.length > 0) {
    throw new Error(`phase-3 risk-vector validation failed: ${failures.join('; ')}`)
  }
  await writeJson(ledgerJsonPath, { ...ledgerJson, risk_vectors: rows, id_migrations: idMigrations })
}
