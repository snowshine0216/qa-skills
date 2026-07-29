import { expect, it } from 'vitest'
import { parseHtml, read } from './qaSkillDocumentationSupport.mjs'

it('documents the current orchestrator overview and coverage flow', () => {
  const overview = parseHtml('skills', 'qa-plan-orchestrator', 'docs', 'qa-plan-orchestrator-workflow.html')
  const zoom = parseHtml('skills', 'qa-plan-orchestrator', 'docs', 'coverage-to-final-plan.html')
  for (const marker of ['Phase 2.5', 'Coverage Spine', 'Exhaustive', 'Compression', 'Execution Contract v3']) {
    expect(overview.body.textContent).toContain(marker)
  }
  for (const marker of ['Evidence', 'Operator Overrides', 'Phase 4a', 'Phase 4b', 'Spine Preservation', 'qa_execution_contract.json']) {
    expect(zoom.body.textContent).toContain(marker)
  }
  for (const document of [overview, zoom]) {
    expect(document.querySelector('#report-container')).not.toBeNull()
    expect(document.querySelector('.toolbar')).not.toBeNull()
  }

  expect(zoom.body.textContent).toContain('operator declaration or persisted decision')
  expect(zoom.body.textContent).toContain('unknown or unconfirmed decision halts')
  expect(zoom.body.textContent).not.toMatch(/T0|T1|T2|T3|keyword default/)

  expect(overview.body.textContent).toContain('13 unconditional phases')
  expect(overview.body.textContent).toContain('14 executed when conditional Phase 4c runs')
  expect(overview.body.textContent).toContain('Phase 4a → Phase 4c → Phase 4b')
  expect(overview.body.textContent).not.toContain('13-step pipeline')

  const overviewSource = read('skills', 'qa-plan-orchestrator', 'docs', 'qa-plan-orchestrator-workflow.html')
  expect(overviewSource).toMatch(/@media\s*\(max-width:\s*600px\)[\s\S]*?\.cards-grid\s*\{\s*grid-template-columns:\s*1fr;/)
})

it('documents both gap-miner modes and the human publication boundary', () => {
  const overview = parseHtml('skills', 'qa-plan-gap-miner', 'docs', 'workflow-diagram.html')
  const learning = parseHtml('skills', 'qa-plan-gap-miner', 'docs', 'learning-loop.html')
  for (const marker of ['plan-vs-defects', 'plan-vs-plan', 'Phase 0', 'Phase 1', 'Phase 2']) {
    expect(overview.body.textContent).toContain(marker)
  }
  for (const marker of ['gap_findings.json', 'boundary_class_proposals.json', 'Draft XF Article', 'Human Review', 'Published Knowledge']) {
    expect(learning.body.textContent).toContain(marker)
  }
  for (const marker of [
    'gap real, or did the miner invent it from misreading?',
    'applies_to_keywords neither too narrow nor too broad',
    'applies_when / skip_if precise enough to make the auditor\'s job decidable',
    'Is the `scenario_template` actually parametric, or has it baked feature-specific names? Are placeholders declared explicitly in `placeholders:` with correct `source` and `cardinality`?',
    'answerable from the feature-context bundle alone',
    'applyGapFindingsToFs writes draft XF article(s)',
    'emitBoundaryProposals writes boundary_class_proposals.json',
  ]) {
    expect(learning.body.textContent).toContain(marker)
  }
  expect(learning.body.textContent).not.toContain('applyGapFindingsToFs emits draft XF article(s) and boundary_class_proposals.json')
  for (const document of [overview, learning]) {
    expect(document.querySelector('#report-container')).not.toBeNull()
    expect(document.querySelector('.toolbar')).not.toBeNull()
  }
})

it('documents browser execution contracts and recovery invariants', () => {
  const overview = parseHtml('skills', 'qa-browser-test', 'docs', 'workflow-diagram.html')
  const recovery = parseHtml('skills', 'qa-browser-test', 'docs', 'execution-and-recovery.html')
  for (const marker of ['qa-browser-test Workflow', 'Dependency Classification', 'Test Plan Creation', 'Parallel Exploratory Execution', 'SPAWN_BRIDGE=orchestrator', 'Fenced Recovery']) {
    expect(overview.body.textContent).toContain(marker)
  }
  for (const marker of ['Frozen Identity', 'Lane Authentication', 'Attempt Scratch', 'stale_generation', 'BCIN-8194', 'Create a New Run']) {
    expect(recovery.body.textContent).toContain(marker)
  }
  for (const marker of ['Current primary snapshot', '617 checks', '14 shard files', 'Historic pre-regeneration snapshot', 'externally mutable, read-only run']) {
    expect(recovery.body.textContent).toContain(marker)
  }
  const finalNode = recovery.querySelector('#finalize-node')
  const evidencePanel = recovery.querySelector('#bcin-evidence-panel')
  expect(finalNode).not.toBeNull()
  expect(evidencePanel).not.toBeNull()
  const finalBottom = Number(finalNode.getAttribute('y')) + Number(finalNode.getAttribute('height'))
  const panelTop = Number(evidencePanel.getAttribute('y'))
  expect(panelTop).toBeGreaterThan(finalBottom)
})

it('summarizes the two-week enhancement window with evidence and next work', () => {
  const report = parseHtml('docs', 'recent-qa-skill-enhancements.html')
  for (const marker of [
    '2026-07-10', '2026-07-24', 'The finding, stated first', 'The window at a glance',
    'Record shape', 'Planner recall: from 0.021 to 0.208, and an honest stop',
    'Execution contract: from prose plan to frozen identity',
    'Knowledge durability: the 143 findings that were never saved',
    'The silent-failure sweep: guards, parsers, and a test suite lying about itself',
    'Decomposition and the ratchet that admits it isn\'t done',
    'Silent-failure inventory', 'Why 3,830 tests did not catch any of this',
    'Half of the post-hoc diagnoses were wrong',
    'What is still broken', 'An evaluation scorecard', 'Seven lessons, each paid for',
    'Method, scope, and what this report does not cover',
  ]) expect(report.body.textContent).toContain(marker)
  expect(report.querySelector('#report-container')).not.toBeNull()
  expect(report.querySelector('.toolbar')).not.toBeNull()
})

it('scales wide SVGs inside mobile diagram cards instead of requiring horizontal scrolling', () => {
  const responsiveDiagrams = [
    ['skills/qa-plan-orchestrator/docs/coverage-to-final-plan.html', '.diagram-card svg'],
    ['skills/qa-plan-orchestrator/docs/benchmark-map.html', '.diagram svg'],
    ['skills/qa-plan-gap-miner/docs/workflow-diagram.html', '.diagram-card svg'],
    ['skills/qa-plan-gap-miner/docs/learning-loop.html', '.diagram-card svg'],
    ['skills/qa-browser-test/docs/execution-and-recovery.html', '.diagram-card svg'],
  ]
  for (const [path, selector] of responsiveDiagrams) {
    const source = read(...path.split('/'))
    const escapedSelector = selector.replace('.', '\\.')
    expect(source).toMatch(new RegExp(`@media\\s*\\(max-width:[\\s\\S]*?${escapedSelector}\\s*\\{[^}]*min-width:\\s*0\\s*!important`))
  }
})
