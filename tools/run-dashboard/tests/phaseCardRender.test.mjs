// S12 — what the phase card SAYS a file is.
//
// The view model is pinned pure and tested on its own; this suite tests the
// half no unit test reaches — the shipped `dashboard.html`, running its real
// render functions against a real DOM. It exists because the defect the S12
// annotations recorded was invisible to every existing test: the data was
// right, `run_report.json` filed `phase1_github_output.md` as an `out`, and the
// PAGE listed it under "inputs" because `promptsBlock` rendered the subagent's
// output path inside the inputs column.
//
// A test that asserted only the view model would still pass with that bug in
// place. So the assertion here is deliberately made the way an operator reads
// the screen: find the heading, take everything under it, and check which file
// names appear beneath which word.
//
// HOW IT RUNS THE PAGE — the same way dashboardPage.test.mjs does, deliberately.
// That file is this one's sibling (it pins the provenance banner) and it got
// here first; two different ways to load one static page is a drift risk for no
// gain. So: the whole file is evaluated with `runScripts: 'dangerously'`, giving
// the functions the browser actually gets. `boot()` runs at the end of that
// script and immediately fetches; in jsdom that rejects and the page's own
// `.catch` swallows it, so no fetch stub is needed. Top-level `function`
// declarations become window properties — which is why `phaseRow` is callable
// here while the `const` helpers it closes over stay private. Do not convert a
// render function to a `const` arrow; the test loses its handle.
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { buildRunDetail } from '../../../lib/run-trace/dashboard/viewModel.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PAGE = join(HERE, '..', 'static', 'dashboard.html')

const RUN_DIR = '/main/output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d'
const GITHUB_OUTPUT = `${RUN_DIR}/phase1_github_output.md`
const GITHUB_PROMPT = `${RUN_DIR}/phase1_github_output.md.prompt.txt`
const MANIFEST = `${RUN_DIR}/.orch-phase1-manifest.json`

// Shaped like the pilot's phase 1: one llm call whose prompt, manifest and
// output are all named, and one declared output file. This is the exact row
// that rendered as an input.
const REPORT = {
  report_schema_version: 1,
  generated_at: '2026-07-29T00:00:00.000Z',
  run: { skill: 'qa-plan-orchestrator', feature: 'BCIN-8194', run_id: '20260728T034041Z-020d2b9d', status: 'finalized' },
  stages: [{
    gate: 'phase_1_evidence_gathering',
    stage: 'phase1',
    index: 0,
    post_completion: false,
    ran: true,
    outcome: 'closed',
    attempts: [{
      attempt: 1,
      key: 'phase1::1',
      outcome: 'closed',
      traced: true,
      opened_at: '2026-07-28T03:41:10.425Z',
      ended_at: '2026-07-28T04:20:00.000Z',
      duration_ms: 2330000,
      steps: { ok: 1, failed: 0, skipped: 0 },
      gates: { pass: 0, fail: 0, not_yet_evaluated: 0 },
      artifacts: { declared_in: 0, declared_out: 1, missing_out: 0 },
      llm_calls: { total: 1, without_output: 0 },
    }],
  }],
  artifacts: [{
    path: GITHUB_OUTPUT,
    declared: true,
    present: true,
    bytes: 5865,
    sha256: 'a'.repeat(64),
    directions: ['out'],
    missing: false,
    touched_by: [{ key: 'phase1::1', direction: 'out', ts: '2026-07-28T04:20:00.000Z' }],
  }],
  llm_calls: [{
    stage: 'phase1',
    attempt: 1,
    call_id: 'phase1::1::github',
    lifecycle: 'completed',
    agent_name: null,
    model: { value: null, measurable: false, reason: 'no agentName on the manifest' },
    tokens: { value: null, measurable: false, reason: 'not observed' },
    token_source: 'none',
    duration_ms: 2330000,
    prompt_path: GITHUB_PROMPT,
    output_path: GITHUB_OUTPUT,
    manifest_path: MANIFEST,
  }],
  errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
  metrics: {},
  completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
  trace_health: { lines_total: 4, unparsable_lines: 0, write_failures: [] },
}

let win

beforeAll(() => {
  win = new JSDOM(readFileSync(PAGE, 'utf8'), { runScripts: 'dangerously' }).window
})

const detail = () => buildRunDetail({ report: REPORT })
const phase1 = () => detail().phases.find((row) => row.stage === 'phase1')
const card = () => win.phaseRow(detail().run, phase1())

/**
 * Everything rendered under one `<h4>`, as the operator sees it: the heading's
 * own parent element. `blk io` puts the inputs column and the outputs column in
 * two sibling divs, so a heading's parent IS its column.
 */
function columnUnder(node, heading) {
  const found = [...node.querySelectorAll('h4')].find((h) => h.textContent.trim() === heading)
  if (!found) throw new Error(`no <h4> reading "${heading}" — headings present: ${[...node.querySelectorAll('h4')].map((h) => h.textContent.trim()).join(' | ')}`)
  return found.parentElement
}

describe('the phase card files a subagent output under outputs, never inputs', () => {
  it('does not name the phase’s own output anywhere in the inputs column', () => {
    // Asserted on the PATHS, not on textContent. The prompt file is named
    // `<output>.prompt.txt`, so the output's name is a strict prefix of the
    // prompt's and any substring check on the rendered text matches the
    // legitimate row as well as the illegitimate one. The `title` attributes
    // carry whole paths and are unambiguous.
    const paths = [...columnUnder(card(), 'inputs').querySelectorAll('[title]')]
      .map((node) => node.getAttribute('title'))
    expect(paths).not.toContain(GITHUB_OUTPUT)
  })

  it('names the agent prompt and the manifest in the inputs column', () => {
    const paths = [...columnUnder(card(), 'inputs').querySelectorAll('[title]')].map((node) => node.getAttribute('title'))
    expect(paths).toContain(GITHUB_PROMPT)
    expect(paths).toContain(MANIFEST)
  })

  it('names the subagent output in the outputs column', () => {
    const outputs = columnUnder(card(), 'outputs')
    const paths = [...outputs.querySelectorAll('[title]')].map((node) => node.getAttribute('title'))
    expect(paths).toContain(GITHUB_OUTPUT)
  })

  it('does not name a prompt or a manifest in the outputs column', () => {
    const paths = [...columnUnder(card(), 'outputs').querySelectorAll('[title]')].map((node) => node.getAttribute('title'))
    expect(paths).not.toContain(GITHUB_PROMPT)
    expect(paths).not.toContain(MANIFEST)
  })
})

describe('the agent-prompt block is a table, not a run of list items', () => {
  const promptTable = () => columnUnder(card(), 'inputs').querySelector('table.prompts')

  it('renders a table with named columns', () => {
    const headers = [...promptTable().querySelectorAll('thead th')].map((th) => th.textContent.trim())
    expect(headers).toEqual(['agent', 'attempt', 'file'])
  })

  it('gives each file its own row rather than two rows per call', () => {
    // One call naming a prompt and a manifest = two rows, not four, and not one
    // row holding both names.
    const rows = [...promptTable().querySelectorAll('tbody tr')]
    expect(rows).toHaveLength(2)
  })

  it('shows the basename in the cell and keeps the full path on the title', () => {
    const cell = promptTable().querySelector('tbody tr td:last-child a')
    expect(cell.textContent).toBe('phase1_github_output.md.prompt.txt')
    expect(cell.getAttribute('title')).toBe(GITHUB_PROMPT)
  })

  // The pilot's five anonymous dispatches. Until Stage 5 names them the column
  // has to say something, and an empty cell reads as a rendering fault.
  it('says "unnamed" for a call the manifest did not name', () => {
    expect(promptTable().querySelector('tbody tr td').textContent.trim()).toBe('unnamed')
  })
})

describe('the subagent-output block mirrors it under outputs', () => {
  const outputTable = () => columnUnder(card(), 'outputs').querySelector('table.prompts')

  it('renders as a table with the same columns', () => {
    const headers = [...outputTable().querySelectorAll('thead th')].map((th) => th.textContent.trim())
    expect(headers).toEqual(['agent', 'attempt', 'file'])
  })

  it('lists one row per subagent output', () => {
    expect([...outputTable().querySelectorAll('tbody tr')]).toHaveLength(1)
    expect(outputTable().querySelector('tbody tr td:last-child a').getAttribute('title')).toBe(GITHUB_OUTPUT)
  })
})

describe('a phase that dispatched nothing', () => {
  const bare = () => {
    const report = { ...REPORT, llm_calls: [] }
    const built = buildRunDetail({ report })
    return win.phaseRow(built.run, built.phases.find((row) => row.stage === 'phase1'))
  }

  it('renders no prompt table at all rather than an empty one', () => {
    expect(columnUnder(bare(), 'inputs').querySelector('table.prompts')).toBeNull()
    expect(columnUnder(bare(), 'outputs').querySelector('table.prompts')).toBeNull()
  })

  it('still renders its declared output file', () => {
    const paths = [...columnUnder(bare(), 'outputs').querySelectorAll('[title]')].map((node) => node.getAttribute('title'))
    expect(paths).toContain(GITHUB_OUTPUT)
  })
})

describe('workflow state is legible on the run card', () => {
  const run = {
    ...detail().run,
    flag_values: [
      { flag: '--as-of', value: '2026-07-19' },
      { flag: '--exclude-defects', value: true },
      { flag: '--figma-url', value: '[redacted]' },
    ],
    provisional: { fired: true, markers: [{ kind: 'figma-pending', created_at: '2026-07-28T04:00:00.000Z' }] },
    priority_budget_diagnostic: { candidate_count: 122, compressed_count: 119, band: 'pass', budget: 147, formula: 'f = ledgerRows + spineDimensionValues' },
    advisories: [{ phaseId: 'phase6', validator: 'journey-type', message: 'manual evidence remains', ts: '2026-07-28T11:00:00.000Z' }],
    phase_state: {
      task_current_phase: 'phase_6_quality_refactor', effective_phase: 'phase7', source: 'terminal_trace',
      terminal_trace: { stage: 'phase7', attempt: 1, lifecycle: 'fail', error: 'phase-7 refuses promotion' },
    },
  }
  const text = () => win.runRecordCard(run, 'on_disk').textContent

  it('shows the effective phase and explains that terminal trace beat stale task state', () => {
    expect(text()).toContain('phase7')
    expect(text()).toContain('terminal trace')
    expect(text()).toContain('phase_6_quality_refactor')
  })

  it('shows fired provisional state, exact safe values, and redacted sensitive values', () => {
    expect(text()).toContain('figma-pending')
    expect(text()).toContain('--as-of=2026-07-19')
    expect(text()).toContain('--exclude-defects=true')
    expect(text()).toContain('--figma-url=[redacted]')
  })

  it('shows the priority diagnostic and advisories even when the run passed', () => {
    expect(text()).toContain('122')
    expect(text()).toContain('119')
    expect(text()).toContain('manual evidence remains')
  })
})

describe('failed step details are rendered as failures', () => {
  const failedCard = () => {
    const report = {
      ...REPORT,
      stages: [{
        ...REPORT.stages[0],
        attempts: [{ ...REPORT.stages[0].attempts[0], steps: { ok: 0, failed: 1, skipped: 0 } }],
      }],
      errors: {
        ...REPORT.errors,
        steps_by_path: [{
          step: 'ux_preflight', status: 'failed', outcome_code: 'missing_capture', count: 1,
          stages: ['phase1::1'], sample_reason: 'Figma capture was required but unavailable',
        }],
      },
    }
    const built = buildRunDetail({ report })
    return win.phaseRow(built.run, built.phases[0])
  }

  it('shows the failed step name and reason with a red status tag', () => {
    const node = failedCard()
    expect(node.textContent).toContain('ux_preflight')
    expect(node.textContent).toContain('Figma capture was required but unavailable')
    expect([...node.querySelectorAll('.tag.red')].map((tag) => tag.textContent)).toContain('failed')
  })
})

describe('resolved workflow context is explicit on phase cards', () => {
  const run = detail().run

  it('renders a resolved return_to_phase as historical rather than current state', () => {
    const phase = {
      ...detail().phases[0],
      stage: 'phase5b',
      return_resolution: {
        target: 'phase5a', status: 'resolved', reason: 'historical invocation input — phase5b subsequently closed',
      },
    }
    const text = win.phaseRow(run, phase).textContent
    expect(text).toContain('Return request resolved')
    expect(text).toContain('phase5a')
    expect(text).toContain('historical invocation input')
  })

  it('renders carried-evidence closure on the Phase 0.5 card', () => {
    const phase = {
      ...detail().phases[0],
      stage: 'phase0_5',
      closure_context: {
        mode: 'carried_evidence',
        source_run_id: '20260717T011413Z-6d796d22',
        reason: 'Figma evidence was carried forward; live Figma authentication was not rerun',
      },
    }
    const text = win.phaseRow(run, phase).textContent
    expect(text).toContain('Closed using carried evidence')
    expect(text).toContain('live Figma authentication was not rerun')
    expect(text).toContain('20260717T011413Z-6d796d22')
  })
})

describe('artifact lookup paths are clickable in the artifact viewer', () => {
  it('links run-relative paths without using HTML interpretation', () => {
    const run = detail().run
    const artifact = { name: 'artifact_lookup_BCIN-8194.md', path: `${RUN_DIR}/context/artifact_lookup_BCIN-8194.md` }
    const node = win.artifactViewerContent(run, artifact, 200,
      '| 1 | `github_context` | `context/github_raw_diff_BCIN-8194/PR-16224.patch` | github |')
    const link = node.querySelector('a')
    expect(link).not.toBeNull()
    expect(link.getAttribute('title')).toBe('context/github_raw_diff_BCIN-8194/PR-16224.patch')
    expect(node.textContent).toContain('github_context')
  })
})

describe('v3 execution and applicability are explicit on the phase card', () => {
  const rendered = () => {
    const phase = {
      ...phase1(),
      execution_mode: 'deterministic_projection',
      execution_mode_reason: 'coverage-contract v3 is authoritative',
      expected_llm_calls: 0,
      execution_steps: [{ name: 'manifest_freeze' }, { name: 'scenario_projection', counts: { scenarios: 23 } }],
      prompts: [{ ...phase1().prompts[0], prompt_bytes: 12_345 }],
      artifacts: {
        ...phase1().artifacts,
        out: [{
          name: 'v3_user_feedback.md', path: `${RUN_DIR}/v3_user_feedback.md`, bytes: null,
          artifact_state: 'skipped', missing: false, applicability_reason: '--skip-confirm accepted the snapshot',
          activation_condition: 'operator rejects snapshot', impact: 'none',
        }],
      },
    }
    return win.phaseRow(detail().run, phase)
  }

  it('names deterministic work and distinguishes zero expected calls from missing usage', () => {
    const text = rendered().textContent
    expect(text).toContain('deterministic_projection')
    expect(text).toContain('0 LLM expected')
    expect(text).toContain('manifest_freeze')
    expect(text).toContain('scenario_projection')
    expect(text).toContain('23')
  })

  it('shows prompt bytes and a neutral skipped artifact state', () => {
    const node = rendered()
    expect(node.textContent).toContain('12.1 KB')
    expect(node.textContent).toContain('skipped')
    expect(node.textContent).toContain('--skip-confirm accepted the snapshot')
    expect(node.textContent).toContain('operator rejects snapshot')
    expect(node.textContent).toContain('none')
    const skipped = [...node.querySelectorAll('.tag')].find((tag) => tag.textContent === 'skipped')
    expect(skipped.className).not.toContain('red')
  })

  it('uses red only for missing-required across every presentation state', () => {
    const rendered = ['present', 'not_supplied', 'not_applicable', 'skipped', 'missing_required']
      .map((artifact_state) => win.artifactStateTag({ artifact_state, missing: artifact_state === 'missing_required' }))
    expect(rendered.map((tag) => tag.textContent)).toEqual([
      'present', 'not_supplied', 'not_applicable', 'skipped', 'missing_required',
    ])
    expect(rendered.map((tag) => tag.className.includes('red'))).toEqual([false, false, false, false, true])
  })
})

describe('findings summary card', () => {
  it('states an explicit clean outcome', () => {
    const node = win.findingsSummaryCard(detail().run, {
      total: 0, consolidated_count: 0, attributed_count: 0,
      reconciliation_status: 'reconciled', units: [], evidence_paths: [],
    })
    expect(node.textContent).toContain('0 findings captured')
    expect(node.textContent).toContain('reconciled')
  })

  it('lists count, unit, type, and a clickable artifact link', () => {
    const path = `${RUN_DIR}/scenarios/scenario-01/findings.jsonl`
    const node = win.findingsSummaryCard(detail().run, {
      total: 1, consolidated_count: 1, attributed_count: 1,
      reconciliation_status: 'reconciled',
      units: [{ unit_id: 'scenario-01', unit_type: 'scenario', count: 1, finding_types: ['selector'], artifact_path: path }],
      evidence_paths: [path],
    })
    expect(node.textContent).toContain('1 finding captured')
    expect(node.textContent).toContain('scenario-01')
    expect(node.textContent).toContain('selector')
    expect(node.querySelector('a').getAttribute('title')).toBe(path)
  })

  it.each([
    ['malformed', 'authoritative_input_malformed'],
    ['unreadable', 'authoritative_input_unreadable'],
  ])('does not render a %s authoritative input as a clean zero', (inputStatus, reconciliationStatus) => {
    const node = win.findingsSummaryCard(detail().run, {
      total: 0, consolidated_count: 0, attributed_count: 0,
      authoritative_input_status: inputStatus,
      reconciliation_status: reconciliationStatus,
      reconciliation_errors: [`${inputStatus}: findings.jsonl could not be trusted`],
      units: [], evidence_paths: [],
    })

    expect(node.textContent).not.toContain('0 findings captured')
    expect(node.textContent).toContain('Findings total not verified')
    expect(node.textContent).toContain(reconciliationStatus)
    expect(node.textContent).toContain(`${inputStatus}: findings.jsonl could not be trusted`)
    expect([...node.querySelectorAll('.tag.red')]).toHaveLength(1)
  })
})

describe('unit LLM timing provenance', () => {
  it('renders a positive fallback duration beside its orchestrator source', () => {
    const call = {
      attempt: 1, agent_name: 'qa-scenario-executor', model: 'claude-opus-4-7',
      tokens_total: 55, token_source: 'estimated_chars_div_4', duration_ms: 814_000,
      timing_source: 'orchestrator_envelope', lifecycle: 'completed',
      prompt_path: null, manifest_path: null, output_path: null,
    }
    const text = win.llmBlock(detail().run, [call]).textContent
    expect(text).toContain('13m 34s')
    expect(text).toContain('orchestrator_envelope')
    expect(text).not.toContain('unmeasured')
  })
})

describe('Markdown artifact viewer', () => {
  it('defaults Markdown to safe Rendered mode and offers an accessible Raw toggle', () => {
    const artifact = { name: 'qa_plan.md', path: `${RUN_DIR}/qa_plan.md` }
    const node = win.artifactViewerContent(detail().run, artifact, 200, {
      kind: 'markdown',
      raw: '# Plan\n\nraw body',
      html: '<h1>Plan</h1>\n<p>raw body</p>\n',
    })

    expect(node.querySelector('.markdown-rendered h1').textContent).toBe('Plan')
    const rendered = node.querySelector('[aria-label="Show rendered Markdown"]')
    const raw = node.querySelector('[aria-label="Show raw Markdown"]')
    expect(rendered.getAttribute('aria-pressed')).toBe('true')
    raw.click()
    expect(node.textContent).toContain('# Plan')
    expect(raw.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('Phase 0 wiki retrieval explanation', () => {
  it('shows query-source chips and selected/rejected decisions without linking rejected rows', () => {
    const view = detail()
    const run = {
      ...view.run,
      wiki_retrieval: {
        query_sources: [{ source: 'jira_summary', text: 'snapshot email notification' }],
        decisions: [
          {
            slug: 'history-list', title: 'History List subscription', disposition: 'selected', score: 21,
            matchedTerms: ['snapshot', 'subscription'], coverageRatio: 0.5,
            scoreContributions: [{ term: 'snapshot', field: 'title', value: 5.2 }],
            documentFrequency: { snapshot: 4 },
            acceptanceGate: { accepted: true, gate: 'coherent_multi_term', reason: null },
          },
          {
            slug: 'multi-selection', title: 'Multi-selection snapshots', disposition: 'rejected', score: 4,
            matchedTerms: ['snapshot'], coverageRatio: 0.1,
            acceptanceGate: { accepted: false, gate: 'coherent_multi_term', reason: 'insufficient_coherent_overlap' },
          },
        ],
      },
    }
    const phase = { ...view.phases[0], stage: 'phase0' }
    const node = win.phaseRow(run, phase)

    expect(node.textContent).toContain('jira_summary · snapshot email notification')
    expect(node.textContent).toContain('selected')
    expect(node.textContent).toContain('insufficient_coherent_overlap')
    expect(node.textContent).toContain('snapshot:title +5.2 (df 4)')
    expect(node.querySelectorAll('.wiki-selected a')).toHaveLength(1)
    expect(node.querySelectorAll('.wiki-rejected a')).toHaveLength(0)
  })
})
