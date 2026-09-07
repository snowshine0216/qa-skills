import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { assertCandidateHunt } from '../diagnosis/candidate-hunt.mjs'
import { assertDeploymentLineage } from '../diagnosis/deployment-lineage.mjs'
import { renderCodePathFindings, validateSmokingGun } from '../diagnosis/smoking-gun.mjs'
import { assertRuntimeEvidenceFiles, classifyFailureLayer, validateFailureLayerInput, validateRuntimeEvidence } from '../diagnosis/runtime-evidence.mjs'
import { decideDiagnosis } from '../diagnosis/rca-gate.mjs'
import { validateReproductionEquivalence } from '../reproduction/complaint-equivalence.mjs'
import { assertAttachmentEvidenceFiles } from '../intake/attachment-evidence-files.mjs'
import { validateAttachmentReviewLedger } from '../intake/attachment-review.mjs'
import { extractJiraAttachments } from '../intake/jira-attachments.mjs'
import { assertComplaintIdentityArtifacts } from '../intake/complaint-identity.mjs'
import { decideIntakeMode, validateCapturedEvidenceLocators } from '../intake/mode-routing.mjs'
import { buildObjectSelection, canCreateObject, hasAdequacyRationale } from '../reproduction/object-selection.mjs'
import { renderRecommendedOwnership, validateTeamRouting } from '../routing/team-routing.mjs'
import { isEvidenceLocator } from '../causation/evidence-values.mjs'
import { assertDraftMode, assertLockedInvestigationResult } from '../causation/draft-preflight.mjs'
import { assertEnvironmentLogins, customerEnvWasUsed, validateReproLogins } from '../draft/environment-logins.mjs'

const ARTIFACT_ONLY = 'artifact-only', REPRODUCE = 'reproduce-and-diagnose'
function readJson(path, label) {
  if (!existsSync(path)) throw new Error(`${label} is required before publish`)
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw new Error(`${label} must be valid JSON`)
  }
}
function analysisRoot(analysisDir) {
  return join(analysisDir, '..')
}

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (!value || typeof value !== 'object') return JSON.stringify(value)
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
}

function assertLocalEvidence({ root, locators, label }) {
  for (const locator of locators) {
    if (!isEvidenceLocator(locator) || /replace-me|\b(?:tbd|unknown|none)\b/i.test(locator)) {
      throw new Error(`${label} must use non-placeholder evidence locators`)
    }
    const trimmed = locator.replace(/#.*$|:\d+(?:-\d+)?$/g, '')
    if (isAbsolute(trimmed)) throw new Error(`${label} escapes the run root`)
    const rootPath = realpathSync(root)
    const path = resolve(rootPath, trimmed)
    const fromRoot = relative(rootPath, path)
    if (!fromRoot || fromRoot === '..' || fromRoot.startsWith(`..${sep}`)) throw new Error(`${label} escapes the run root`)
    const segments = fromRoot.split(sep)
    const checked = segments.reduce((current, segment) => {
      const next = join(current, segment)
      if (lstatSync(next).isSymbolicLink()) throw new Error(`${label} must not use symlinks`)
      return next
    }, rootPath)
    const stat = lstatSync(checked)
    if (!stat.isFile() || stat.size === 0) throw new Error(`${label} must resolve to a readable nonempty file`)
  }
}

function validatedAttachments({ root, analysisDir }) {
  const snapshot = readJson(join(root, 'ticket', 'jira.json'), 'ticket Jira snapshot')
  const ledger = readJson(join(analysisDir, 'attachment-review.json'), 'attachment review')
  const result = validateAttachmentReviewLedger({ attachments: extractJiraAttachments(snapshot), ledger })
  if (!result.valid) throw new Error(`attachment review is invalid:\n- ${result.errors.join('\n- ')}`)
  assertAttachmentEvidenceFiles({ runRoot: root, ledger })
}

function sectionBody(markdown, heading) {
  const match = String(markdown).match(new RegExp(`#{2,3} ${heading}\\s*\\n([\\s\\S]*?)(?=\\n#{2,3} |$)`))
  return match?.[1].trim() ?? ''
}

function validatedRouting({ analysisDir, markdown }) {
  const routing = readJson(join(analysisDir, 'team-routing.json'), 'team routing')
  const result = validateTeamRouting(routing)
  if (!result.valid) throw new Error(`team routing is invalid:\n- ${result.errors.join('\n- ')}`)
  assertLocalEvidence({ root: analysisRoot(analysisDir), locators: routing.evidence, label: 'team routing evidence' })
  for (const alternative of routing.alternatives) assertLocalEvidence({ root: analysisRoot(analysisDir), locators: alternative.evidence, label: 'team routing alternative evidence' })
  if (sectionBody(markdown, 'Recommended ownership') !== renderRecommendedOwnership(routing)) {
    throw new Error('recommended ownership section must exactly match validated team routing')
  }
}

function readMode(analysisDir) {
  const decision = readJson(join(analysisDir, 'intake-decision.json'), 'intake decision')
  const evidenceValidation = validateCapturedEvidenceLocators({ signals: decision?.evidence })
  if (!evidenceValidation.valid) throw new Error(`intake evidence is invalid:\n- ${evidenceValidation.errors.join('\n- ')}`)
  const recomputed = decideIntakeMode({ signals: decision?.evidence })
  if (decision?.mode !== recomputed.mode
    || decision?.rationale !== recomputed.rationale
    || JSON.stringify(decision?.ambiguity) !== JSON.stringify(recomputed.ambiguity)) {
    throw new Error('intake decision must exactly match deterministic routing evidence, rationale, and ambiguity')
  }
  assertLocalEvidence({ root: analysisRoot(analysisDir), locators: Object.values(decision.evidence ?? {}).flat(), label: 'intake evidence' })
  return decision.mode
}

function reproduceArtifacts({ analysisDir, ledger, markdown, publishFiles = [] }) {
  const selection = readJson(join(analysisDir, 'object-selection.json'), 'object selection')
  if (typeof selection?.envId !== 'string' || !selection.envId.trim() || !selection?.criteria
    || !Array.isArray(selection?.candidates) || !selection?.inventoryQuery) {
    throw new Error('object selection requires envId, inventoryQuery, criteria, and candidates')
  }
  const query = selection.inventoryQuery
  if (query.command !== 'strategy-object-inventory query' || query.envId !== selection.envId
    || !Array.isArray(query.terms) || query.terms.length === 0 || typeof selection.criteria.keywords !== 'string') {
    throw new Error('object selection inventoryQuery must record command, matching envId, nonempty terms, and canonical criteria')
  }
  if (selection.outcome !== 'selected' && selection.outcome !== 'no-match') {
    throw new Error('object selection outcome must be selected or a canonical inventory no-match')
  }
  if (selection.outcome === 'selected' && !hasAdequacyRationale(selection.adequacyRationale)) {
    throw new Error('selected object requires a substantive evidence-backed adequacyRationale')
  }
  if (selection.outcome === 'selected') {
    assertLocalEvidence({ root: analysisRoot(analysisDir), locators: selection.adequacyRationale.evidence, label: 'selected object adequacy evidence' })
  }
  if (selection.envId !== 'tec-l-1183620') {
    if (!Array.isArray(selection.overrideEvidence) || selection.overrideEvidence.length === 0) {
      throw new Error('environment override requires overrideEvidence')
    }
    assertLocalEvidence({ root: analysisRoot(analysisDir), locators: selection.overrideEvidence, label: 'environment override evidence' })
  }
  const expectedSelection = {
    envId: selection.envId.trim(), inventoryQuery: selection.inventoryQuery,
    ...(selection.overrideEvidence ? { overrideEvidence: selection.overrideEvidence } : {}),
    ...buildObjectSelection(selection),
  }
  if (stable(selection) !== stable(expectedSelection)) {
    throw new Error('object selection must exactly match deterministic candidate selection')
  }
  if (selection.outcome === 'no-match' && !canCreateObject(selection)) {
    throw new Error('object selection no-match must include canonical inventory query provenance')
  }
  const runtime = readJson(join(analysisDir, 'runtime-evidence.json'), 'runtime evidence')
  const runtimeResult = validateRuntimeEvidence(runtime)
  if (!runtimeResult.valid) throw new Error(`runtime evidence is invalid:\n- ${runtimeResult.errors.join('\n- ')}`)
  assertRuntimeEvidenceFiles({ runRoot: analysisRoot(analysisDir), runtime })
  const layer = readJson(join(analysisDir, 'failure-layer.json'), 'failure layer')
  const layerValidation = validateFailureLayerInput(layer)
  if (!layerValidation.valid) throw new Error(`failure layer is invalid:\n- ${layerValidation.errors.join('\n- ')}`)
  if (classifyFailureLayer(layer) !== layer?.failureLayer || layer.failureLayer !== ledger.failureLayer) {
    throw new Error('failure layer must exactly match the recomputed classifier result and causation ledger')
  }
  const ledgerLayerEvidence = ledger.failureLayerEvidence ?? {}
  const layerEvidence = Object.fromEntries(Object.entries(layer).filter(([key, value]) => /Evidence$/.test(key) && Array.isArray(value)))
  for (const [name, locators] of Object.entries({ ...ledgerLayerEvidence, ...layerEvidence })) {
    assertLocalEvidence({ root: analysisRoot(analysisDir), locators, label: `failure-layer ${name}` })
  }
  if (stable(layerEvidence) !== stable(ledgerLayerEvidence)) {
    throw new Error('failure-layer evidence locators must exactly match ledger evidence projection')
  }
  const expectedRuntime = [runtime.networkArtifact, runtime.consoleArtifact]
  if (stable(ledgerLayerEvidence.runtimeEvidence) !== stable(expectedRuntime)) {
    throw new Error('failure-layer runtime evidence must match validated runtime artifacts')
  }
  const repro = readJson(join(analysisDir, 'repro-status.json'), 'reproduction status')
  const logins = validateReproLogins(repro)
  if (!logins.valid) throw new Error(logins.errors.join('\n'))
  assertEnvironmentLogins({ markdown, reproStatus: repro, customerEnvUsed: customerEnvWasUsed({ runRoot: analysisRoot(analysisDir), publishFiles }) })
  assertEquivalentReproduction({ analysisDir, runtime, inhouseStatus: repro?.inhouseStatus })
  const smokingGun = readJson(join(analysisDir, 'smoking-gun.json'), 'smoking gun')
  const smokingGunResult = validateSmokingGun(smokingGun)
  if (!smokingGunResult.valid) throw new Error(`smoking gun is invalid:\n- ${smokingGunResult.errors.join('\n- ')}`)
  assertLocalEvidence({ root: analysisRoot(analysisDir), locators: [...smokingGun.evidence, ...(smokingGun.status === 'located' ? [smokingGun.locator] : [])], label: 'smoking-gun evidence' })
  if (sectionBody(markdown, 'Code-path findings') !== renderCodePathFindings(smokingGun)) throw new Error('code-path findings section must exactly match validated smoking-gun record')
  assertCandidateHunt({ analysisDir, ledger, smokingGun, readJson, assertLocalEvidence, analysisRoot, nextChecks: sectionBody(markdown, 'Recommended next engineering checks') })
  assertDeploymentLineage({ analysisDir, markdown, readJson, assertLocalEvidence, analysisRoot })
}

function assertEquivalentReproduction({ analysisDir, runtime, inhouseStatus }) {
  const record = readJson(join(analysisDir, 'reproduction-equivalence.json'), 'reproduction equivalence')
  const result = validateReproductionEquivalence(record)
  if (!result.valid) throw new Error(`reproduction equivalence is invalid:\n- ${result.errors.join('\n- ')}`)
  if (record.schemaVersion !== 2) throw new Error('reproduction equivalence schemaVersion must be 2 so surface and objectKind are load-bearing')
  const rcaGate = decideDiagnosis({ mode: REPRODUCE, inhouseStatus, runtimeEvidence: runtime, reproductionEquivalence: record })
  if (rcaGate.start && rcaGate.mode === 'diagnosis-only') return
  throw new Error(record.outcome === 'equivalent'
    ? 'reproduction status must permit diagnosis-only RCA'
    : 'reproduction-equivalence outcome must be equivalent for reproduced-confirmed')
}

export function assertWorkflowArtifacts({ analysisDir, ledger, markdown, publishFiles = [] }) {
  const markers = [join(analysisDir, 'workflow-schema.json'), join(analysisDir, '.cda-v2-init')]
  const siblings = ['intake-decision.json', 'attachment-review.json', 'team-routing.json', 'object-selection.json', 'runtime-evidence.json', 'failure-layer.json']
  const v2Workspace = markers.some(existsSync) || siblings.some((name) => existsSync(join(analysisDir, name)))
  if (v2Workspace && ledger?.schemaVersion !== 2) throw new Error('workflow-schema marker requires schemaVersion 2 causation ledger')
  if (ledger?.schemaVersion !== 2) return
  const root = analysisRoot(analysisDir)
  validatedAttachments({ root, analysisDir })
  assertComplaintIdentityArtifacts({ runRoot: root, analysisDir, readJson })
  assertLockedInvestigationResult({ analysisDir, markdown, ledger })
  validatedRouting({ analysisDir, markdown })
  const mode = readMode(analysisDir)
  assertDraftMode({ markdown, mode })
  if (mode === ARTIFACT_ONLY && ledger.failureLayer !== 'unresolved') throw new Error('artifact-only mode requires causation failureLayer: unresolved')
  if (mode === REPRODUCE) reproduceArtifacts({ analysisDir, ledger, markdown, publishFiles })
}
