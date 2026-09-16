#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRunDetail } from '../../../lib/run-trace/dashboard/viewModel.mjs'
import { buildRunReport } from '../../../lib/run-trace/report.mjs'
import { collectRunInputs } from '../../../lib/run-trace/reportIo.mjs'
import { resolveExecutionContract, resolveExecutionEvidence } from '../../../lib/run-trace/executionContract.mjs'
import { scanRunDir } from '../../../tools/run-dashboard/runDirScan.mjs'
import { TRACE_PIPELINE } from './lib/run-context/stagePipeline.mjs'
import { decodePng } from './lib/verification/pngDecoder.mjs'
export { decodePng } from './lib/verification/pngDecoder.mjs'

const OLD_RUN = '20260802T122459Z-361688b5'
const PHASES = TRACE_PIPELINE.map(({ stage }) => stage)
const VISUAL_NAMES = Object.freeze(['01-headline-walltime-token-total.png', '02-s1-seed-not-supplied.png', '03-s2-v3-artifacts-not-applicable.png', '04-s4-contract-ingest-projection.png', '05-s5-deterministic-review-no-agent.png', '06-s6-skip-confirm-reason.png', '07-s7-inventory-reuse-skipped.png', '08-s8-prompt-size-findings.png', '09-s8-png-artifact-rendered.png', '10-final-pass-and-cost.png'])
const TERMINAL = new Set(['closed_clean', 'closed_with_recorded_errors', 'recovered', 'skipped'])
const TOKEN_SOURCES = new Set(['reported', 'exact', 'estimated', 'estimated_chars_div_4', 'estimated_backfill', 'agent_reported', 'mixed'])
const CAMPAIGNS = Object.freeze(['campaign_83808155:master', 'campaign_fcaab110:master'])
const EXPECTED_CALLS = Object.freeze([
  ['dependency_classification::1::dep-classifier::classifier-output.json', 'dependency_classification'],
  ['execution::1::unit::campaign_83808155:master::1', 'execution'],
  ['execution::1::unit::campaign_fcaab110:master::1', 'execution'],
  ['final_report::1::final-report::final_report.md', 'final_report'],
  ['suggestion_generation::1::improvement-suggester::improvement_suggestions.md', 'suggestion_generation'],
])
const list = (value) => (Array.isArray(value) ? value : [])
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const positive = (value) => Number.isFinite(Number(value)) && Number(value) > 0
const check = (id, condition, detail) => ({ id, status: condition ? 'pass' : 'fail', detail })
const phaseOf = (evidence, stage) => list(evidence.phases).find((row) => row?.stage === stage)
const artifactsOf = (phase) => [...list(phase?.artifacts?.in), ...list(phase?.artifacts?.out)]
const artifactOf = (evidence, stage, name) => artifactsOf(phaseOf(evidence, stage)).find((row) => row?.name === name)
const explained = (row) => text(row?.applicability_reason) && text(row?.activation_condition) && text(row?.impact)
const timed = (attempt) => {
  const opened = Date.parse(attempt?.opened_at); const ended = Date.parse(attempt?.ended_at); const duration = Number(attempt?.duration_ms)
  const source = text(attempt?.timing_source)
  return Number.isFinite(opened) && Number.isFinite(ended) && ended >= opened && duration > 0 && duration === ended - opened && source && !['unavailable', 'not_recorded'].includes(source)
}
const ANNOTATIONS = Object.freeze([
  ['00ff7731-ad97-4f80-881c-3e7b8d26a4fb', ['headline-accounting']], ['bccf32f0-219e-4dd5-b7a8-0164b0d60c8b', ['artifact-applicability']], ['c3b1a681-dc7e-42df-bedb-fd8570eff865', ['phase-timing']], ['feb5aad8-f4a8-4086-b7c6-6078c407ea6d', ['artifact-applicability']], ['300255d7-1356-4161-9a21-ff441bf6c74d', ['phase-timing', 'llm-accounting']], ['d6d250db-c6cb-4cd9-a4e4-087f7868ec1a', ['v3-stage-modes', 'artifact-applicability']], ['d1d1e200-f850-4f48-8ab4-eae9a482f3bf', ['v3-stage-modes']], ['9e0f12c4-c502-4c46-961c-b23b6a957fe0', ['v3-stage-modes']], ['9e0f12c4-c502-4c46-961c-b23b6a957fe0', ['v3-stage-modes']], ['e63178f4-1d7a-42b9-9deb-7d62a2eb7ec6', ['v3-stage-modes', 'artifact-applicability']], ['982ce6d3-3216-461a-8df9-d85f00ffd3ea', ['v3-stage-modes']], ['dfa9afba-6127-4df9-96ba-49523cc3da94', ['llm-accounting']], ['9963bb9a-ed9a-4595-9138-037d7aa7fac8', ['usage-backfill']], ['21e41af9-3cd6-4c38-b2f9-ce60bf95a107', ['findings-reconciliation']], ['5e3ab73a-e0ff-482f-8984-0251ab94f197', ['scenario-screenshots']], ['2cc87116-be25-414a-8a6a-c72e5d5dfa8e', ['scenario-results', 'scenario-timing', 'final-report']],
])
const IMPROVEMENTS = Object.freeze([['IMP-1', ['phase-timing', 'llm-accounting', 'usage-backfill']], ['IMP-2', ['scenario-results', 'scenario-timing', 'subscription-recovery']], ['IMP-3', ['scenario-results', 'scenario-screenshots', 'subscription-sidebar-preflight']], ['IMP-4', ['scenario-timing']]])
const VISUAL_MAP = Object.freeze([
  [['headline-accounting'], ['00ff7731-ad97-4f80-881c-3e7b8d26a4fb']], [['artifact-applicability'], ['bccf32f0-219e-4dd5-b7a8-0164b0d60c8b']], [['artifact-applicability'], ['feb5aad8-f4a8-4086-b7c6-6078c407ea6d']], [['v3-stage-modes'], ['d6d250db-c6cb-4cd9-a4e4-087f7868ec1a', 'd1d1e200-f850-4f48-8ab4-eae9a482f3bf']], [['v3-stage-modes'], ['9e0f12c4-c502-4c46-961c-b23b6a957fe0']], [['v3-stage-modes', 'artifact-applicability'], ['e63178f4-1d7a-42b9-9deb-7d62a2eb7ec6']], [['v3-stage-modes'], ['982ce6d3-3216-461a-8df9-d85f00ffd3ea']], [['llm-accounting', 'findings-reconciliation'], ['dfa9afba-6127-4df9-96ba-49523cc3da94', '21e41af9-3cd6-4c38-b2f9-ce60bf95a107']], [['scenario-screenshots'], ['5e3ab73a-e0ff-482f-8984-0251ab94f197']], [['scenario-results', 'scenario-timing', 'final-report'], ['2cc87116-be25-414a-8a6a-c72e5d5dfa8e']],
])

const mappedCoverage = (rows, byId) => rows.map(([id, ids], index) => ({ source_row: index + 1, ...(id.startsWith('IMP-') ? { recommendation_id: id } : { annotation_id: id }), check_ids: [...ids], status: ids.every((checkId) => byId.get(checkId)?.status === 'pass') ? 'pass' : 'fail' }))
const modeIs = (evidence, stage, mode) => { const row = phaseOf(evidence, stage); return row?.execution_mode === mode && row.expected_llm_calls === 0 && text(row.execution_mode_reason) }
const artifactChecksPass = (evidence) => {
  const selected = [[artifactOf(evidence, 'init', 'objects_to_create.seed.json'), 'not_supplied'], [artifactOf(evidence, 'dependency_classification', 'objects_audit_report.md'), 'not_applicable'], [artifactOf(evidence, 'dependency_classification', 'objects_to_create.json'), 'not_applicable'], [artifactOf(evidence, 'user_plan_approval', 'v3_user_feedback.md'), 'skipped']]
  const scan = evidence?.artifact_scan
  const scanComplete = scan?.ran === true && scan?.complete === true && list(scan?.errors).length === 0 && scan?.truncated == null
  return scanComplete && list(evidence.phases).flatMap(artifactsOf).every((row) => row?.artifact_state !== 'missing_required' && row?.missing !== true) && selected.every(([row, state]) => row?.artifact_state === state && row?.present !== true && row?.on_disk !== true && row?.artifact_state_conflict !== true && explained(row))
}
const sameRows = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected)
const callIdentitiesPass = (calls) => calls.length === EXPECTED_CALLS.length && new Set(calls.map((row) => row?.call_id)).size === EXPECTED_CALLS.length && sameRows(calls.map((row) => [row?.call_id, row?.stage]), EXPECTED_CALLS)
const freshRunPasses = (evidence) => text(evidence.run_id) && evidence.run_id !== OLD_RUN && !list(evidence.excluded_run_ids).includes(evidence.run_id) && evidence.run_path?.physically_confined === true && text(evidence.run_path?.runs_root) && text(evidence.run_path?.run_dir).startsWith(`${evidence.run_path.runs_root}${sep}`) && Date.parse(evidence.run?.started_at) > Date.parse(evidence.baseline_timestamp)
const subscriptionPreflightPasses = (before, action, evidencePaths) => {
  const prose = /(sidebar|control)/i.test(text(before?.detail)) && /(hidden|collapsed|visible)/i.test(text(before?.detail))
    && /visible/i.test(text(action?.detail)) && /hit[- ]testable/i.test(text(action?.detail))
  const structured = before?.sidebar_visible === true && before?.sidebar_hit_testable === true
    && /clicked.*library-sidebar-subscriptions/i.test(text(action?.action))
  const screenshotsBound = text(before?.screenshot) !== text(action?.screenshot) && [before, action].every((row) => text(row?.screenshot) && evidencePaths.has(row.screenshot))
  return before?.status === 'pass' && action?.status === 'pass' && screenshotsBound && (prose || structured)
}
const subscriptionChecks = (scenarios) => {
  const scenario = scenarios.find((row) => row?.id === CAMPAIGNS[1]); const nav = scenario?.subscription_navigation; const observations = list(nav?.observations); const phases = observations.map((row) => row?.phase); const before = observations[0]; const action = observations[1]; const final = observations[2]
  const evidencePaths = new Set(list(scenario?.screenshot_evidence).filter((row) => row?.decoded === true && row?.confined === true).map((row) => row?.path))
  const observationPaths = observations.map((row) => text(row?.screenshot)); const observationsBound = new Set(observationPaths).size === observations.length && observations.every((row, index) => observationPaths[index] && evidencePaths.has(row.screenshot))
  const recovery = nav?.contract_version === 1 && nav?.surface === 'Library-SubscriptionList' && nav?.scope === 'navigation-only' && Number.isInteger(nav?.recovery_attempts) && nav.recovery_attempts >= 0 && nav.recovery_attempts <= 1 && sameRows(phases, ['before', 'action', 'final']) && observationsBound && final?.status === 'pass' && ['grid_headers', 'no_subscriptions'].includes(final?.oracle) && final?.authentication_error_visible === false && final?.environment_error_visible === false
  return { recovery, preflight: subscriptionPreflightPasses(before, action, evidencePaths) }
}
const annotationChecks = (evidence) => {
  const phases = list(evidence.phases); const calls = list(evidence.llm_calls); const scenarios = list(evidence.scenarios); const subscriptions = subscriptionChecks(scenarios)
  const badTrace = list(evidence.trace_errors).some((row) => /usage_backfill_(read|write)_failed|silent.*write/i.test(`${row?.outcome_code ?? ''} ${row?.code ?? ''} ${row?.reason ?? ''}`))
  return [
    check('fresh-run', freshRunPasses(evidence), 'selected run is physically confined and newer than the excluded baseline'),
    check('run-finalized', evidence.run?.status === 'finalized', `run status is ${evidence.run?.status ?? 'missing'}`),
    check('headline-accounting', positive(evidence.headline?.wall_clock_ms) && positive(evidence.headline?.llm_tokens_total), 'headline wall time and tokens are positive'),
    check('phase-envelope', phases.length === PHASES.length && phases.every((row, index) => row?.stage === PHASES[index] && row.ran === true && TERMINAL.has(row.disposition)), `${PHASES.length} ordered terminal phases`),
    check('phase-timing', phases.every((row) => list(row?.attempts).length > 0 && list(row.attempts).every(timed)), 'every executed attempt has start/end/duration/source'),
    check('v3-stage-modes', modeIs(evidence, 'test_plan', 'deterministic_projection') && modeIs(evidence, 'review', 'deterministic_integrity_review') && modeIs(evidence, 'user_plan_approval', 'operator_gate_skipped') && modeIs(evidence, 'object_creation', 'inventory_reuse_skipped'), 'S4-S7 modes are explicit'),
    check('artifact-applicability', artifactChecksPass(evidence), 'artifact states and explanations are truthful'),
    check('llm-accounting', callIdentitiesPass(calls) && calls.every((row) => row?.lifecycle === 'completed' && positive(row.tokens_total) && TOKEN_SOURCES.has(row.token_source) && positive(row.prompt_bytes) && positive(row.duration_ms)), 'the five all-pass calls have tokens, prompt bytes, and timing; clean repro reporting is deterministic'),
    check('run-usage', evidence.run_usage?.coverage_status === 'complete' && list(evidence.run_usage?.missing_keys).length === 0 && positive(evidence.run_usage?.totals?.total_tokens), 'aggregate usage is complete'),
    check('usage-backfill', !badTrace, 'no backfill or silent-write failure'),
    check('findings-reconciliation', evidence.findings_summary && evidence.findings_summary.reconciliation_status === 'reconciled' && evidence.findings_summary.authoritative_input_status !== 'read_failed' && list(evidence.findings_summary.reconciliation_errors).length === 0 && Number(evidence.findings_summary.total) === Number(evidence.findings_summary.consolidated_count), 'findings reconcile'),
    check('scenario-results', sameRows(scenarios.map((row) => row.id), CAMPAIGNS) && scenarios.every((row) => row.priority === 'P0' && row.status === 'pass') && sameRows(list(evidence.unit_journal_units).map((row) => row?.unit_id), CAMPAIGNS) && list(evidence.unit_journal_units).every((row) => row?.status === 'pass'), 'exactly both BCIN-8194 P0 campaigns and all journal units pass'),
    check('scenario-timing', scenarios.length === 2 && scenarios.every((row) => positive(row.duration_ms)), 'scenario durations are positive'),
    check('scenario-screenshots', scenarios.length === 2 && scenarios.every((row) => list(row.screenshot_evidence).length > 0 && list(row.screenshot_evidence).every((shot) => shot.decoded === true && shot.confined === true)), 'scenario PNGs decode inside the selected run'),
    check('subscription-recovery', subscriptions.recovery, 'subscription recovery is bounded and ends on the valid final oracle'),
    check('subscription-sidebar-preflight', subscriptions.preflight, 'before/action observations prove the sidebar preflight'),
    check('final-report', evidence.final_report_status === 'pass', `final report is ${evidence.final_report_status ?? 'unknown'}`),
    check('trace-health', Number(evidence.trace_health?.unparsable_lines ?? 0) === 0 && list(evidence.trace_health?.write_failures).length === 0 && evidence.completeness?.verdict === 'pass' && list(evidence.completeness?.violations).length === 0, 'trace is closed and complete'),
  ]
}

export function buildAnnotationExitGate(evidence = {}) {
  const checks = annotationChecks(evidence); const failed = checks.filter((row) => row.status === 'fail').length; const calls = list(evidence.llm_calls); const scenarios = list(evidence.scenarios); const byId = new Map(checks.map((row) => [row.id, row]))
  return { schema_version: 1, feature: evidence.feature ?? 'BCIN-8194', run_id: evidence.run_id ?? null, excluded_run_ids: [...list(evidence.excluded_run_ids)], verdict: failed === 0 ? 'pass' : 'fail', failed_checks: failed, passed_checks: checks.length - failed, metrics: { phases: list(evidence.phases).length, llm_calls: calls.length, total_tokens: calls.reduce((sum, row) => sum + Number(row.tokens_total || 0), 0), prompt_bytes: calls.reduce((sum, row) => sum + Number(row.prompt_bytes || 0), 0), wall_clock_ms: Number(evidence.headline?.wall_clock_ms || 0), scenarios_passed: scenarios.filter((row) => row.status === 'pass').length }, checks, coverage: { annotation_rows: mappedCoverage(ANNOTATIONS, byId), improvement_recommendations: mappedCoverage(IMPROVEMENTS, byId) } }
}

const screenshotRows = (manifest) => list(manifest?.screenshots ?? manifest?.captures ?? manifest?.rows)
export function buildVisualExitGate({ manifest = null, files = [], annotationGate = null, scenarioFiles = [] } = {}) {
  const rows = screenshotRows(manifest); const byPath = new Map(list(files).map((row) => [row.path, row])); const scenarioByPath = new Map(list(scenarioFiles).map((row) => [row.path, row])); const paths = rows.map((row) => row?.screenshot_path); const names = paths.map((path) => String(path ?? '').split('/').at(-1)); const scenarioRows = list(manifest?.scenario_evidence)
  const expectedA3Ids = annotationChecks({}).map((row) => row.id); const a3Rows = list(annotationGate?.checks); const a3Checks = new Map(a3Rows.map((row) => [row?.id, row?.status])); const a3ById = new Map(a3Rows.map((row) => [row?.id, row])); const expectedAnnotations = mappedCoverage(ANNOTATIONS, a3ById); const expectedRecommendations = mappedCoverage(IMPROVEMENTS, a3ById); const annotationRows = list(annotationGate?.coverage?.annotation_rows); const recommendationRows = list(annotationGate?.coverage?.improvement_recommendations); const a3Bound = annotationGate?.verdict === 'pass' && annotationGate?.failed_checks === 0 && annotationGate?.passed_checks === expectedA3Ids.length && annotationGate?.run_id === manifest?.source_run_id && a3Rows.length === expectedA3Ids.length && new Set(a3Rows.map((row) => row?.id)).size === expectedA3Ids.length && expectedA3Ids.every((id) => a3Checks.get(id) === 'pass') && sameRows(annotationRows, expectedAnnotations) && sameRows(recommendationRows, expectedRecommendations)
  const exactMappings = rows.every((row, index) => sameRows(list(row?.requirement_ids), VISUAL_MAP[index]?.[0]) && sameRows(list(row?.annotation_ids), VISUAL_MAP[index]?.[1]) && text(row?.page_or_artifact_path))
  const scenarioPaths = scenarioRows.flatMap((row) => list(row?.screenshot_paths))
  const scenarioLinked = sameRows(scenarioRows.map((row) => row?.scenario_id), CAMPAIGNS) && new Set(scenarioPaths).size === scenarioPaths.length && scenarioRows.every((row) => row?.source_run_id === manifest?.source_run_id && list(row?.screenshot_paths).length > 0 && list(row.screenshot_paths).every((path) => path.startsWith(`scenario-evidence/${row.scenario_id}/`) && !path.split(/[\\/]/).includes('..') && scenarioByPath.get(path)?.exists === true && scenarioByPath.get(path)?.confined === true && scenarioByPath.get(path)?.png?.decoded === true))
  const checks = [check('visual-count', rows.length === 10, `${rows.length} captures`), check('visual-names', JSON.stringify(names) === JSON.stringify(VISUAL_NAMES), 'required ordered names'), check('visual-unique', new Set(paths).size === 10, 'unique paths'), check('visual-direct-children', rows.every((row) => row?.screenshot_path === basename(row?.screenshot_path ?? '') && byPath.get(row?.screenshot_path)?.direct_child === true), 'captures are direct children beside the manifest'), check('visual-source-run', text(manifest?.source_run_id) && manifest.source_run_id !== OLD_RUN && rows.every((row) => row?.source_run_id === manifest.source_run_id), 'one fresh source run'), check('visual-a3-binding', a3Bound, 'source run is bound to the passing sibling A3 gate'), check('visual-exact-mappings', exactMappings, 'known requirement and annotation mappings are exact'), check('visual-scenario-evidence', scenarioLinked, 'both fresh scenario evidence sets are linked'), check('visual-viewports', rows.every((row) => row?.viewport?.width === 1400 && row?.viewport?.height === 900), '1400x900 viewports'), check('visual-dom-assertions', rows.every((row) => row?.dom_assertion?.passed === true && text(row?.dom_assertion?.assertion)), 'passed DOM assertions'), check('visual-files', rows.every((row) => byPath.get(row?.screenshot_path)?.exists === true), 'files exist'), check('visual-hashes', rows.every((row) => /^[a-f0-9]{64}$/.test(row?.sha256 ?? '') && byPath.get(row?.screenshot_path)?.sha256 === row.sha256), 'hashes match'), check('visual-decode', rows.every((row) => { const png = byPath.get(row?.screenshot_path)?.png; return png?.decoded === true && png.width === 1400 && png.height === 900 }), 'PNGs decode at 1400x900')]
  const failed = checks.filter((row) => row.status === 'fail').length
  return { schema_version: 1, verdict: failed === 0 ? 'pass' : 'fail', failed_checks: failed, passed_checks: checks.length - failed, screenshot_count: rows.length, checks }
}

export const serializeGate = (value) => `${JSON.stringify(value, null, 2)}\n`
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const optionalJson = (path) => (existsSync(path) ? readJson(path) : null)
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const pngEvidence = (path) => { try { const bytes = readFileSync(path); return { path, exists: true, sha256: sha256(bytes), png: decodePng(bytes) } } catch (error) { return { path, exists: existsSync(path), sha256: null, png: { decoded: false, width: null, height: null, error: error.message } } } }
const inside = (root, candidate) => { const rel = relative(root, candidate); return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel) }
export const confinedPngEvidence = ({ root, rootParent = null, base, path }) => {
  const lexicalRoot = resolve(root); const citation = String(path ?? ''); const candidate = isAbsolute(citation) ? resolve(citation) : resolve(base, citation)
  let realRoot
  try {
    const entry = lstatSync(lexicalRoot); realRoot = realpathSync(lexicalRoot)
    if (!entry.isDirectory() || entry.isSymbolicLink() || (rootParent && !inside(realpathSync(rootParent), realRoot))) throw new Error('evidence root escapes its parent')
  } catch { return { path: citation, exists: existsSync(candidate), confined: false, decoded: false, png: { decoded: false, width: null, height: null, error: 'evidence root is not confined' } } }
  if (citation.split(/[\\/]/).includes('..') || !inside(lexicalRoot, candidate)) return { path: citation, exists: existsSync(candidate), confined: false, decoded: false, png: { decoded: false, width: null, height: null, error: 'path escapes evidence root' } }
  let actual
  try { actual = realpathSync(candidate) } catch { return { ...pngEvidence(candidate), path: citation, confined: false, decoded: false } }
  const confined = inside(realRoot, actual); const evidence = pngEvidence(actual)
  return { ...evidence, path: citation, confined, decoded: confined && evidence.png?.decoded === true }
}
const collectPngPaths = (value, found = []) => { if (typeof value === 'string' && /\.png$/i.test(value)) return [...found, value]; if (Array.isArray(value)) return value.reduce((rows, item) => collectPngPaths(item, rows), found); if (value && typeof value === 'object') return Object.values(value).reduce((rows, item) => collectPngPaths(item, rows), found); return found }
const scenarioEvidence = (runDir, taskRow) => { const unitDir = join(runDir, 'scenarios', taskRow.id); const result = optionalJson(join(unitDir, 'result.json')) ?? {}; const usage = optionalJson(join(unitDir, 'usage.json')) ?? {}; const meta = optionalJson(join(unitDir, 'meta.json')) ?? {}; const span = Date.parse(result.completed_at ?? meta.completed_at) - Date.parse(result.started_at ?? meta.started_at); return { id: taskRow.id, priority: taskRow.priority, status: result.status ?? taskRow.status, duration_ms: positive(usage.duration_ms) ? Number(usage.duration_ms) : (positive(span) ? span : 0), screenshot_evidence: [...new Set(collectPngPaths(result))].map((path) => confinedPngEvidence({ root: runDir, base: runDir, path })), subscription_navigation: result.subscription_navigation ?? null } }
export const finalReportStatus = (markdown) => {
  const overallMatches = [...markdown.matchAll(/^\s*\*\*Overall:\*\*\s*([a-z_]+)\s*$/gim)].map((match) => match[1].toLowerCase())
  const counts = (label) => [...markdown.matchAll(new RegExp(`^\\s*- ${label}:\\s*(\\d+)\\s*$`, 'gim'))].map((match) => Number(match[1]))
  const passCounts = counts('Pass'); const negativeGroups = ['Fail', 'Blocked', 'Unsupported'].map(counts)
  if (overallMatches.length > 1 || passCounts.length > 1 || negativeGroups.some((values) => values.length > 1)) return 'partial'
  const overall = overallMatches[0] ?? null; const passCount = passCounts[0] ?? null; const negativeCounts = negativeGroups.flat()
  const countsConsistent = negativeCounts.every((value) => value === 0) && (passCount === null || passCount === 2)
  if (overall) return ['pass', 'pass_with_parity'].includes(overall) && countsConsistent ? 'pass' : 'partial'
  return negativeCounts.length === 3 && countsConsistent && passCount === 2 ? 'pass' : 'partial'
}
const journalUnits = (journal) => Object.values(list(journal?.events).reduce((state, event) => text(event?.unit_id) && text(event?.status) ? { ...state, [event.unit_id]: { unit_id: event.unit_id, status: event.status } } : state, {}))

export function collectAnnotationEvidence({ runDir, feature, excludedRunIds = [], baselineTimestamp = null, runsRoot = null, physicallyConfined = false }) {
  const inputs = collectRunInputs(runDir, { costEventsFilename: 'events.jsonl' }); const report = buildRunReport({ ...inputs, pipeline: TRACE_PIPELINE, generatedAt: inputs.runJson?.finalized_at ?? inputs.runJson?.started_at }); const scanned = scanRunDir(runDir); const manifestPath = join(runDir, 'coverage_execution_manifest.json'); const coverageManifest = optionalJson(manifestPath)
  const detail = buildRunDetail({ report, scanned, executionContract: resolveExecutionContract({ coverageManifest, sourcePath: manifestPath, scannedFiles: scanned.files }), executionEvidence: resolveExecutionEvidence(inputs) }); const scenarios = list(inputs.taskJson?.scenarios).map((row) => scenarioEvidence(runDir, row))
  return { feature, run_id: inputs.runId, excluded_run_ids: [...excludedRunIds], baseline_timestamp: baselineTimestamp, run_path: { run_dir: realpathSync(runDir), runs_root: runsRoot, physically_confined: physicallyConfined }, run: detail.run, headline: detail.headline, artifact_scan: detail.artifact_scan, phases: detail.phases, llm_calls: detail.llm_calls, run_usage: optionalJson(join(runDir, 'run_usage.json')), findings_summary: inputs.findingsSummary, scenarios, unit_journal_units: journalUnits(optionalJson(join(runDir, 'coverage_v3_unit_journal.json'))), final_report_status: finalReportStatus(readFileSync(join(runDir, 'final_report.md'), 'utf8')), trace_health: detail.trace_health, completeness: detail.completeness, trace_errors: [...list(report.errors?.steps_by_path), ...detail.phases.flatMap((phase) => list(phase.steps))] }
}
export function resolveLatestRun(mainRoot, feature, excluded) {
  const root = realpathSync(join(mainRoot, 'output', 'qa-browser-test', feature, 'runs')); if (!excluded.length) throw new Error('At least one excluded baseline timestamp is required'); const baselines = excluded.map((id) => { const finalizedAt = optionalJson(join(root, id, 'run.json'))?.finalized_at; const timestamp = Date.parse(finalizedAt); if (!Number.isFinite(timestamp)) throw new Error(`Excluded baseline ${id} requires finalized run metadata`); return timestamp }); const baselineMs = Math.max(...baselines); const rows = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !excluded.includes(entry.name)).map((entry) => { const runDir = realpathSync(join(root, entry.name)); const finalizedAt = optionalJson(join(runDir, 'run.json'))?.finalized_at; return { runDir, runId: entry.name, finalizedAt, physicallyConfined: runDir.startsWith(`${root}${sep}`) } }).filter((row) => row.physicallyConfined && Date.parse(row.finalizedAt) > baselineMs).sort((left, right) => Date.parse(right.finalizedAt) - Date.parse(left.finalizedAt) || right.runId.localeCompare(left.runId))
  if (!rows.length) throw new Error(`No newer finalized ${feature} run remains after exclusions`)
  return { ...rows[0], baselineTimestamp: new Date(baselineMs).toISOString(), runsRoot: root }
}
const parseArgs = (argv) => { const opts = { excludedRunIds: [] }; for (let index = 0; index < argv.length; index += 1) { const arg = argv[index]; if (arg === '--latest') opts.latest = true; else if (arg === '--exclude-run') opts.excludedRunIds = [...opts.excludedRunIds, argv[++index]]; else if (arg === '--verify-visuals') opts.verifyVisuals = argv[++index]; else if (arg === '--main-root') opts.mainRoot = argv[++index]; else if (arg === '--feature') opts.feature = argv[++index]; else if (arg === '--write') opts.write = argv[++index]; else throw new Error(`Unknown option: ${arg}`) } return opts }
const writeGate = (path, gate) => { mkdirSync(dirname(path), { recursive: true }); const temp = `${path}.${process.pid}.tmp`; writeFileSync(temp, serializeGate(gate), 'utf8'); renameSync(temp, path) }
export const verifyVisuals = (path, { readPngEvidence = pngEvidence, readConfinedPngEvidence = confinedPngEvidence } = {}) => {
  const manifestPath = resolve(path); const manifestDir = realpathSync(dirname(manifestPath)); const manifest = readJson(manifestPath); const rows = screenshotRows(manifest); const scenarioPaths = list(manifest?.scenario_evidence).flatMap((row) => list(row?.screenshot_paths)); const annotationGate = optionalJson(join(manifestDir, 'annotation_exit_gate.json'))
  if (rows.length !== 10 || scenarioPaths.length > 10) return buildVisualExitGate({ manifest, files: [], annotationGate, scenarioFiles: [] })
  const files = rows.map((row) => { const physical = isAbsolute(row.screenshot_path) ? row.screenshot_path : join(manifestDir, row.screenshot_path); return { ...readPngEvidence(physical), path: row.screenshot_path, direct_child: existsSync(physical) && dirname(realpathSync(physical)) === manifestDir } }); const scenarioRoot = join(manifestDir, 'scenario-evidence'); const scenarioFiles = scenarioPaths.map((path) => readConfinedPngEvidence({ root: scenarioRoot, rootParent: manifestDir, base: manifestDir, path }))
  return buildVisualExitGate({ manifest, files, annotationGate, scenarioFiles })
}
async function main(argv) { const opts = parseArgs(argv); if (opts.verifyVisuals) return verifyVisuals(opts.verifyVisuals); if (!opts.mainRoot || !opts.feature || !opts.latest) throw new Error('Usage: verifyBcin8194AnnotationExitGate.mjs --main-root <dir> --feature BCIN-8194 --exclude-run <id> --latest [--write <path>] | --verify-visuals <manifest>'); const selected = resolveLatestRun(resolve(opts.mainRoot), opts.feature, opts.excludedRunIds); const gate = buildAnnotationExitGate(collectAnnotationEvidence({ runDir: selected.runDir, feature: opts.feature, excludedRunIds: opts.excludedRunIds, baselineTimestamp: selected.baselineTimestamp, runsRoot: selected.runsRoot, physicallyConfined: selected.physicallyConfined })); if (opts.write) writeGate(resolve(opts.write), gate); return gate }
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) try { const gate = await main(process.argv.slice(2)); process.stdout.write(serializeGate(gate)); if (gate.verdict !== 'pass') process.exitCode = 1 } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 2 }
