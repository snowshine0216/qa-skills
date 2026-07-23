// Task 3 Step 4: the pure cross-artifact blocking rules behind postValidatePhase3's
// risk gate. Every source/change/design reference must resolve against the run's
// FROZEN evidence inventory; a GitHub change row needs a mapped risk or an
// evidence-backed non-risk disposition; a recorded contradiction must BECOME a risk
// (field precedence: approved Jira AC/design is expected behavior, a conflicting
// implementation/observation is a risk) — the validator never silently picks a
// winner; a platform/surface N/A needs positive evidence; a silent candidate
// surface yields exactly ONE P3 presence smoke per platform family; coordinates
// outside the candidate universe are unbounded expansion. Pure — no I/O.
import { normalizeRiskVector, WORKSTATION_ROUTES } from './riskVectorContract.mjs'

const trimmed = (value) => String(value ?? '').trim()
const fileOf = (ref) => trimmed(ref).split('#')[0]
const tokenOf = (coordinate) => trimmed(coordinate).split('/')[0]

// Finding 4: a ref's fragment (the part after `#`), or '' when the ref carries none.
const fragmentOf = (ref) => {
  const raw = trimmed(ref)
  const hashIndex = raw.indexOf('#')
  return hashIndex === -1 ? '' : raw.slice(hashIndex + 1)
}

// Platform family = the first token segment (the delivery client per the
// surface-coordinate registry's token grammar `<Platform>-<Object>...`).
export function platformFamilyOf(coordinate) {
  return tokenOf(coordinate).split('-')[0]
}

const resolvesToArtifact = (ref, contextArtifactNames) => contextArtifactNames.includes(fileOf(ref))

// Finding 4: exact (case-sensitive) substring containment of the fragment token in
// the resolved artifact's content. `artifactContents` is a lookup (Map or plain
// object keyed by filename) built at the gate's I/O edge — this stays pure, taking
// content as data rather than reading the filesystem itself.
const artifactContainsFragment = (file, fragment, artifactContents) => {
  const content = artifactContents instanceof Map ? artifactContents.get(file) : artifactContents?.[file]
  return typeof content === 'string' && content.includes(fragment)
}

function validateReferenceResolution(rows, { contextArtifactNames, traceabilityChangeIds, designContractIds, artifactContents }, fail) {
  for (const row of rows) {
    const label = row.display_id || row.id || 'risk row'
    for (const ref of row.source_refs) {
      if (!resolvesToArtifact(ref, contextArtifactNames)) {
        fail(`${label}: source_ref "${ref}" does not resolve to a context artifact in the frozen evidence inventory`)
        continue
      }
      const fragment = fragmentOf(ref)
      if (fragment && !artifactContainsFragment(fileOf(ref), fragment, artifactContents)) {
        fail(`${label}: source_ref "${ref}" fragment "#${fragment}" was not found in the resolved artifact's content — fabricated fragment references are rejected`)
      }
    }
    for (const changeId of row.change_ids) {
      if (!Array.isArray(traceabilityChangeIds) || !traceabilityChangeIds.includes(changeId)) {
        fail(`${label}: change_id "${changeId}" does not resolve to a github traceability change row`)
      }
    }
    for (const contractId of (Array.isArray(row.design_contract_ids) ? row.design_contract_ids : [])) {
      if (designContractIds === null) fail(`${label}: cites design contract "${contractId}" but the design-contracts artifact is absent from the run`)
      else if (!designContractIds.includes(contractId)) fail(`${label}: design contract "${contractId}" does not resolve against the design-contracts artifact`)
    }
  }
}

function validateChangeDispositions(rows, changeDispositions, { traceabilityChangeIds, contextArtifactNames }, fail) {
  const mapped = new Set(rows.flatMap((row) => row.change_ids))
  const dispositionByChange = new Map(changeDispositions.map((d) => [trimmed(d.change_id), d]))
  for (const changeId of traceabilityChangeIds || []) {
    if (mapped.has(changeId)) continue
    const disposition = dispositionByChange.get(changeId)
    if (!disposition || trimmed(disposition.disposition) !== 'no_qa_impact') {
      fail(`GitHub change ${changeId} has neither a mapped risk vector nor an evidence-backed non-risk disposition`)
      continue
    }
    const evidence = Array.isArray(disposition.evidence_refs) ? disposition.evidence_refs : []
    if (evidence.length === 0 || !evidence.every((ref) => resolvesToArtifact(ref, contextArtifactNames))) {
      fail(`GitHub change ${changeId}: non-risk disposition lacks resolvable positive evidence (evidence_refs)`)
    }
  }
}

function validateContradictions(contradictions, riskIds, fail) {
  for (const contradiction of contradictions) {
    const label = trimmed(contradiction.id) || 'contradiction row'
    if (!riskIds.has(trimmed(contradiction.risk_id))) {
      fail(`${label}: contradiction between "${contradiction.expected_ref}" and "${contradiction.conflicting_ref}" must map to a risk vector (approved Jira AC/design = expected behavior; a conflicting implementation/observation is a risk) — never silently pick a winner`)
    }
  }
}

function validateCoordinateScope(rows, dispositions, universe, { contextArtifactNames, riskById }, fail) {
  if (universe.size === 0) return
  const universeTokens = new Set([...universe].map(tokenOf))
  for (const row of rows) {
    for (const coordinate of row.coordinates) {
      if (!universe.has(trimmed(coordinate)) && !universeTokens.has(tokenOf(coordinate))) {
        fail(`${row.display_id || row.id}: coordinate "${coordinate}" is outside the candidate coordinate universe (capability-supported + evidence-named surfaces) — unbounded global-platform expansion is rejected`)
      }
    }
  }
  const coveredTokens = new Set(rows.flatMap((row) => row.coordinates.map(tokenOf)))
  const smokesByFamily = new Map()
  for (const disposition of dispositions) {
    const kind = trimmed(disposition.disposition)
    if (kind === 'not_applicable') {
      const evidence = Array.isArray(disposition.evidence_refs) ? disposition.evidence_refs : []
      if (evidence.length === 0 || !evidence.every((ref) => resolvesToArtifact(ref, contextArtifactNames))) {
        fail(`coordinate "${disposition.coordinate}": N/A requires positive evidence — silence or an unresolvable ref never excludes a surface`)
      }
    } else if (kind === 'presence_smoke') {
      const family = platformFamilyOf(disposition.coordinate)
      const smoke = riskById.get(trimmed(disposition.risk_id))
      if (!smoke || smoke.priority !== 'P3' || smoke.kind !== 'platform') {
        fail(`coordinate "${disposition.coordinate}": presence_smoke must reference a P3 platform risk vector`)
      } else if (!smoke.coordinates.some((c) => platformFamilyOf(c) === family)) {
        fail(`coordinate "${disposition.coordinate}": presence_smoke risk ${smoke.display_id || smoke.id} carries no coordinate in platform family ${family} — a presence smoke must actually cover the silent family it vouches for`)
      }
      smokesByFamily.set(family, new Set([...(smokesByFamily.get(family) || []), trimmed(disposition.risk_id)]))
    }
  }
  for (const [family, smokeIds] of smokesByFamily) {
    if (smokeIds.size > 1) fail(`platform family ${family}: presence smoke multiplied across values/modes (${smokeIds.size} distinct smokes) — exactly one P3 presence smoke per family`)
  }
  const dispositionedTokens = new Set(dispositions.map((d) => tokenOf(d.coordinate)))
  for (const candidate of universeTokens) {
    if (coveredTokens.has(candidate) || dispositionedTokens.has(candidate)) continue
    const family = platformFamilyOf(candidate)
    if (smokesByFamily.has(family)) continue
    fail(`silent candidate surface "${candidate}" (family ${family}): no risk coverage, no evidence-backed N/A, and no presence smoke — add exactly one P3 primary-behavior presence smoke for the family`)
  }
}

function validateWorkstationRoutes(rows, contextArtifactNames, fail) {
  for (const row of rows) {
    if (!row.coordinates.some((c) => platformFamilyOf(c) === 'Workstation')) continue
    const route = trimmed(row.workstation_route)
    if (!WORKSTATION_ROUTES.includes(route)) {
      fail(`${row.display_id || row.id}: Workstation coordinate requires workstation_route (${WORKSTATION_ROUTES.join(' or ')})`)
    } else if (route === 'workstation_via_webstation' && !resolvesToArtifact(row.parity_evidence_ref, contextArtifactNames)) {
      fail(`${row.display_id || row.id}: workstation_via_webstation requires confirmed parity evidence (parity_evidence_ref)`)
    }
  }
}

function validateIdMigrations(idMigrations, riskIds, fail) {
  for (const migration of idMigrations) {
    if (!/^risk_[0-9a-f]{8}$/.test(trimmed(migration.from_id))) fail(`id_migrations: from_id "${migration.from_id}" is not a risk_<8-hex> id`)
    if (!riskIds.has(trimmed(migration.to_id))) fail(`id_migrations: to_id "${migration.to_id}" is not a current risk vector id`)
    if (!trimmed(migration.reason)) fail(`id_migrations: migration ${migration.from_id} -> ${migration.to_id} has no reason`)
  }
}

// Pure aggregate: every failure is a blocking finding.
export function validateRiskLedgerAlignment({
  riskVectors = [],
  idMigrations = [],
  changeDispositions = [],
  contradictions = [],
  coordinateDispositions = [],
  contextArtifactNames = [],
  artifactContents = new Map(),
  traceabilityChangeIds = null,
  supportedCoordinates = [],
  evidenceNamedCoordinates = [],
  designContractIds = null,
} = {}) {
  const failures = []
  const fail = (message) => failures.push(message)
  const rows = riskVectors.map(normalizeRiskVector)
  const riskIds = new Set(rows.map((row) => trimmed(row.id)).filter(Boolean))
  const riskById = new Map(rows.map((row) => [trimmed(row.id), row]))
  const universe = new Set([...supportedCoordinates, ...evidenceNamedCoordinates].map(trimmed).filter(Boolean))

  validateReferenceResolution(rows, { contextArtifactNames, traceabilityChangeIds, designContractIds, artifactContents }, fail)
  validateChangeDispositions(rows, changeDispositions, { traceabilityChangeIds, contextArtifactNames }, fail)
  validateContradictions(contradictions, riskIds, fail)
  validateCoordinateScope(rows, coordinateDispositions, universe, { contextArtifactNames, riskById }, fail)
  validateWorkstationRoutes(rows, contextArtifactNames, fail)
  validateIdMigrations(idMigrations, riskIds, fail)
  return { ok: failures.length === 0, failures }
}
