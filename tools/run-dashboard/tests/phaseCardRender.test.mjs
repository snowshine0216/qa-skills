// S12 — what the phase card SAYS a file is.
//
// The view model is pinned pure and tested on its own; this suite tests the
// half no reducer unit test reaches — the shipped browser modules, running their
// real render functions against a real DOM. It exists because the defect the S12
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
// gain. The shared harness composes the real ESM domains against jsdom and
// publishes the browser actions, so `phaseRow` and the production dependencies
// it closes over are the same functions the page uses.
import { describe, it, expect, beforeAll } from 'vitest'
import { buildRunDetail } from '../../../lib/run-trace/dashboard/viewModel.mjs'
import { createDashboardWindow } from './dashboardHarness.mjs'

const RUN_DIR = '/main/output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d'
const GITHUB_OUTPUT = `${RUN_DIR}/phase1_github_output.md`
const GITHUB_PROMPT = `${RUN_DIR}/phase1_github_output.md.prompt.txt`
const MANIFEST = `${RUN_DIR}/.orch-phase1-manifest.json`
const DASHBOARD_REVISION = 'a'.repeat(64)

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
let harness

beforeAll(() => {
  harness = createDashboardWindow({ revision: DASHBOARD_REVISION })
  win = harness.window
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

  it('shows experiment identity, frozen source digest, workflow, and truthful budget usage', () => {
    const experimentRun = {
      ...run,
      experiment: {
        experiment_id: 'qpo-ablation-v4', arm_id: 'dynamic-lt5', trial_id: 'smoke-1',
        source_snapshot_sha256: 'c'.repeat(64), workflow_id: 'adaptive-gated-v1',
        template_sha256: 'd'.repeat(64),
        subagent_budget: 4, subagent_calls_used: 3,
      },
    }
    const experimentText = win.runRecordCard(experimentRun, 'on_disk').textContent
    expect(experimentText).toContain('qpo-ablation-v4')
    expect(experimentText).toContain('dynamic-lt5')
    expect(experimentText).toContain('smoke-1')
    expect(experimentText).toContain('c'.repeat(64))
    expect(experimentText).toContain('d'.repeat(64))
    expect(experimentText).toContain('adaptive-gated-v1')
    expect(experimentText).toContain('3 / 4')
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
    const rendered = ['present', 'not_supplied', 'not_applicable', 'skipped', 'relocated', 'missing_required']
      .map((artifact_state) => win.artifactStateTag({ artifact_state, missing: artifact_state === 'missing_required' }))
    expect(rendered.map((tag) => tag.textContent)).toEqual([
      'present', 'not_supplied', 'not_applicable', 'skipped', 'relocated/rejected', 'missing_required',
    ])
    expect(rendered.map((tag) => tag.className.includes('red'))).toEqual([false, false, false, false, false, true])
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
      model_source: 'unit_usage_sidecar',
      tokens_input: 50, tokens_output: 5, tokens_total: 55,
      tokens_cache_read: 0, tokens_cache_creation: 0,
      token_source: 'estimated_chars_div_4', duration_ms: 814_000,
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

  const markdownResponse = (body, contentType, sha) => new Response(body, {
    status: 200,
    headers: { 'content-type': contentType, 'x-artifact-sha256': sha },
  })
  const resetViewer = () => {
    win.clearFailure()
    win.clear(win.document.getElementById('L3'))
    win.document.getElementById('L3').classList.add('hidden')
    harness.setState({ detail: { run: detail().run } })
  }
  const clickArtifact = async ({ artifact, responseFor, inspect }) => {
    const hadOwnFetch = Object.prototype.hasOwnProperty.call(win, 'fetch')
    const previousFetch = win.fetch
    const previousState = harness.dashboard.readState()
    const previousDom = ['L3', 'failure'].map((id) => {
      const node = win.document.getElementById(id)
      return { id, className: node.className, children: [...node.childNodes] }
    })
    const requests = []
    const requestRevisions = []
    const unhandled = []
    const onUnhandled = (event) => unhandled.push(event.reason)
    try {
      resetViewer()
      win.addEventListener('unhandledrejection', onUnhandled)
      win.fetch = async (input, init = {}) => {
        const url = String(input)
        requests.push(url)
        requestRevisions.push(new win.Headers(init.headers).get('x-dashboard-revision'))
        return responseFor(url, init)
      }
      const anchor = win.artifactAnchor(detail().run, artifact.path, artifact.name)
      anchor.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
      return inspect({
        requests,
        requestRevisions,
        unhandled,
        l3: win.document.getElementById('L3'),
        failure: win.document.getElementById('failure'),
      })
    } finally {
      win.removeEventListener('unhandledrejection', onUnhandled)
      if (hadOwnFetch) win.fetch = previousFetch
      else delete win.fetch
      harness.setState(previousState)
      for (const snapshot of previousDom) {
        const node = win.document.getElementById(snapshot.id)
        while (node.firstChild) node.removeChild(node.firstChild)
        node.className = snapshot.className
        node.append(...snapshot.children)
      }
    }
  }

  it('opens old-server text Markdown through a real artifact anchor without JSON-decoding it', async () => {
    // Production mutation caught: parsing a rendered response with response.json()
    // without first negotiating its Content-Type. That is the exact stale-server
    // seam that threw `Unexpected token '#', "# Wiki Kno"... is not valid JSON`.
    const raw = '# Wiki Knowledge\n\nArchived evidence remains readable.'
    const artifact = { name: 'wiki_knowledge_BCIN-8194.md', path: `${RUN_DIR}/context/wiki_knowledge_BCIN-8194.md` }
    const result = await clickArtifact({
      artifact,
      responseFor: (url) => markdownResponse(raw, 'text/plain; charset=utf-8', 'compat-sha'),
      inspect: ({ requests, unhandled, l3, failure }) => ({
        requests,
        unhandled: unhandled.map(String),
        failure: failure.textContent,
        l3Visible: !l3.classList.contains('hidden'),
        raw: l3.querySelector('.markdown-raw')?.textContent,
        rawVisible: l3.querySelector('.markdown-raw')?.hidden === false,
        restartWarning: /restart dashboard.*rendered markdown/i.test(l3.textContent),
        footer: l3.textContent,
      }),
    })

    expect(result).toMatchObject({
      unhandled: [],
      failure: '',
      l3Visible: true,
      raw,
      rawVisible: true,
      restartWarning: true,
    })
    expect(result.requests.some((url) => new URL(url, 'http://localhost').searchParams.get('view') === 'rendered')).toBe(true)
    expect(result.requests).toHaveLength(1)
    expect(result.footer).toContain('sha256 on disk  compat-sha')
  })

  it('uses the real rendered response for controls, raw bytes, and the displayed artifact SHA', async () => {
    // Production mutations caught: detecting Markdown from the display label
    // instead of its path, bypassing fetch by injecting a viewer payload, or
    // showing the preliminary raw response SHA after rendered negotiation.
    const rawSha = 'raw-response-sha'
    const renderedSha = 'rendered-response-sha'
    const raw = '# Wiki Knowledge\n\nRendered response raw bytes.'
    const artifact = { name: 'Wiki Knowledge', path: `${RUN_DIR}/context/wiki_knowledge_BCIN-8194.md` }
    const result = await clickArtifact({
      artifact,
      responseFor: (url) => {
        const rendered = new URL(url, 'http://localhost').searchParams.get('view') === 'rendered'
        return rendered
          ? markdownResponse(JSON.stringify({ kind: 'markdown', raw, html: '<h1>Wiki Knowledge</h1><p>Rendered response raw bytes.</p>' }), 'application/json; charset=utf-8', renderedSha)
          : markdownResponse(raw, 'text/plain; charset=utf-8', rawSha)
      },
      inspect: ({ requests, requestRevisions, l3, failure }) => {
        const rendered = l3.querySelector('[aria-label="Show rendered Markdown"]')
        const rawButton = l3.querySelector('[aria-label="Show raw Markdown"]')
        const initiallyRendered = rendered?.getAttribute('aria-pressed')
        const renderedHeading = l3.querySelector('.markdown-rendered h1')?.textContent
        rawButton?.click()
        return {
          requests,
          requestRevisions,
          failure: failure.textContent,
          initiallyRendered,
          renderedHeading,
          rawSelected: rawButton?.getAttribute('aria-pressed'),
          rawText: l3.querySelector('.markdown-raw')?.textContent,
          footer: l3.textContent,
        }
      },
    })

    expect(result.failure).toBe('')
    expect(result.requests.some((url) => new URL(url, 'http://localhost').searchParams.get('view') === 'rendered')).toBe(true)
    expect(result.requests).toHaveLength(1)
    expect(result.requestRevisions).toEqual([DASHBOARD_REVISION])
    expect(result.initiallyRendered).toBe('true')
    expect(result.renderedHeading).toBe('Wiki Knowledge')
    expect(result.rawSelected).toBe('true')
    expect(result.rawText).toBe(raw)
    expect(result.footer).toContain(`sha256 on disk  ${renderedSha}`)
    expect(result.footer).not.toContain(`sha256 on disk  ${rawSha}`)
  })

  it('reports a non-2xx rendered response without opening its body as Markdown', async () => {
    const artifact = { name: 'Run notes', path: `${RUN_DIR}/notes.md` }
    const result = await clickArtifact({
      artifact,
      responseFor: () => new Response(JSON.stringify({ error: 'SERVER_BUSY', detail: 'retry later' }), {
        status: 503,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }),
      inspect: ({ requests, unhandled, l3, failure }) => ({
        requests,
        unhandled: unhandled.map(String),
        l3Visible: !l3.classList.contains('hidden'),
        failure: failure.textContent,
      }),
    })

    expect(result.requests).toHaveLength(1)
    expect(new URL(result.requests[0], 'http://localhost').searchParams.get('view')).toBe('rendered')
    expect(result.unhandled).toEqual([])
    expect(result.l3Visible).toBe(false)
    expect(result.failure).toMatch(/HTTP 503.*SERVER_BUSY.*retry later/i)
  })

  it('reports malformed rendered JSON as a negotiation error rather than a raw syntax exception', async () => {
    const artifact = { name: 'Run notes', path: `${RUN_DIR}/notes.md` }
    const result = await clickArtifact({
      artifact,
      responseFor: () => markdownResponse('{not json', 'application/json; charset=utf-8', 'bad-json-sha'),
      inspect: ({ requests, unhandled, l3, failure }) => ({
        requests,
        unhandled: unhandled.map(String),
        l3Visible: !l3.classList.contains('hidden'),
        failure: failure.textContent,
      }),
    })

    expect(result.requests).toHaveLength(1)
    expect(new URL(result.requests[0], 'http://localhost').searchParams.get('view')).toBe('rendered')
    expect(result.unhandled).toEqual([])
    expect(result.l3Visible).toBe(false)
    expect(result.failure).toMatch(/rendered Markdown.*malformed JSON/i)
    expect(result.failure).not.toMatch(/Unexpected token/i)
  })
})

describe('phase headline accounting and Agent Calls provenance', () => {
  const projectedPhase = (overrides = {}) => ({
    ...phase1(),
    disposition: 'closed_clean',
    disposition_label: 'closed',
    recovery: null,
    outstanding: [],
    outstanding_count: 0,
    attempts: [{
      ...phase1().attempts[0],
      opened_at: '2026-08-03T05:00:00.000Z',
      ended_at: '2026-08-03T05:02:14.000Z',
      duration_ms: 134_000,
      timing_source: 'cost',
    }],
    wall_time_ms: 134_000,
    wall_time_reason: null,
    wall_time_affected_attempt_ids: [],
    tokens_input: 12_000,
    tokens_output: 6_600,
    tokens_total: 18_600,
    tokens_cache_read: 900,
    tokens_cache_creation: 100,
    fully_measured_call_count: 1,
    partially_measured_call_count: 0,
    unmeasured_call_count: 0,
    unmeasured_call_ids: [],
    ...overrides,
  })

  it('places Phase 0 wall time and exact token accounting immediately after disposition', () => {
    // Production mutation caught: leaving phase accounting only in expanded
    // attempt details or placing it after the attempt/status chips.
    const node = win.phaseRow(detail().run, projectedPhase({ stage: 'phase0', label: 'P0' }))
    const headline = node.querySelector('.ph-hd').textContent.replace(/\s+/g, ' ').trim()

    expect(headline).toMatch(/closed\s*·\s*wall 2m 14s\s*·\s*18\.6k tokens/i)
    expect(headline.indexOf('wall 2m 14s')).toBeLessThan(headline.indexOf('1 attempt'))
    expect(node.textContent).toMatch(/cost events/i)
  })

  it('does not attribute mixed recorded and missing attempt timing sources to cost events', () => {
    const attempts = [
      projectedPhase().attempts[0],
      { ...projectedPhase().attempts[0], attempt: 2, key: 'phase0::2', timing_source: null },
    ]
    const headline = win.phaseRow(detail().run, projectedPhase({ attempts }))
      .querySelector('.ph-hd').textContent

    expect(headline).toContain('source not recorded')
    expect(headline).not.toContain('cost events')
  })

  it('preserves different recorded phase timing sources as explicit mixed provenance', () => {
    const attempts = [
      projectedPhase().attempts[0],
      { ...projectedPhase().attempts[0], attempt: 2, key: 'phase0::2', timing_source: 'trace' },
    ]
    const headline = win.phaseRow(detail().run, projectedPhase({ attempts }))
      .querySelector('.ph-hd').textContent

    expect(headline).toContain('mixed sources: cost events + trace events')
    expect(headline).not.toContain('source not recorded')
  })

  it.each([
    [null, 'source not recorded'],
    ['cost', 'cost events'],
    ['trace', 'trace events'],
    ['cost+trace_fallback', 'cost events with trace fallback'],
  ])('formats %s timing provenance in both expanded attempt locations', (source, expected) => {
    const attempt = { ...projectedPhase().attempts[0], timing_source: source }
    const node = win.phaseRow(detail().run, projectedPhase({ attempts: [attempt] }))
    const expanded = node.querySelector('.att')
    const terms = [...expanded.querySelectorAll('dt')]
    const timingTerm = terms.find((term) => term.textContent.trim() === 'timing source')

    expect(expanded.querySelector('.att-hd .fainter').textContent).toContain(`2m 14s · ${expected}`)
    expect(timingTerm.nextElementSibling.textContent.trim()).toBe(expected)
  })

  it.each([
    [{ tokens_input: 12_000, tokens_output: 6_600, tokens_total: 18_600, unmeasured_call_count: 1, unmeasured_call_ids: ['partial'] }, 'at least 18.6k tokens · 1 call unmeasured'],
    [{ tokens_input: null, tokens_output: null, tokens_total: null, unmeasured_call_count: 1, unmeasured_call_ids: ['missing'] }, 'tokens unmeasured'],
  ])('keeps partial and absent phase token usage honest in headline copy', (accounting, expected) => {
    const text = win.phaseRow(detail().run, projectedPhase(accounting)).querySelector('.ph-hd').textContent
    expect(text).toContain(expected)
    expect(text).not.toContain('input + output tokens')
  })

  it('uses exact zero token copy for a phase with no agent calls', () => {
    const phase = projectedPhase({
      llm_calls: [], tokens_input: 0, tokens_output: 0, tokens_total: 0,
      tokens_cache_read: 0, tokens_cache_creation: 0, fully_measured_call_count: 0,
      partially_measured_call_count: 0, unmeasured_call_count: 0, unmeasured_call_ids: [],
    })

    expect(win.phaseRow(detail().run, phase).querySelector('.ph-hd').textContent)
      .toContain('0 tokens')
  })

  it('distinguishes a measured zero-token call from a phase that made no calls', () => {
    const phase = projectedPhase({ tokens_input: 0, tokens_output: 0, tokens_total: 0 })
    const text = win.phaseRow(detail().run, phase).querySelector('.ph-hd').textContent

    expect(text).toContain('tokens measured: 0')
    expect(text).not.toContain('input + output tokens')
  })

  it('renders all six explicit token accounting/provenance columns and receipt-attested model source', () => {
    // Production mutations caught: restoring the ambiguous Tokens column,
    // omitting either cache category/provenance, adding cache to the total, or
    // exposing the storage enum `dispatch_receipt` as unexplained UI copy.
    const call = {
      attempt: 1, agent_name: 'qa-evidence-jira', model: 'gpt-5.6-terra', model_source: 'dispatch_receipt',
      tokens_input: 1_000, tokens_output: 250, tokens_total: 1_250,
      tokens_cache_read: 90, tokens_cache_creation: 10,
      tokens_reason: null, token_source: 'cost', duration_ms: 134_000, timing_source: 'cost', lifecycle: 'completed',
      prompt_path: null, manifest_path: null, output_path: null,
    }
    const table = win.llmBlock(detail().run, [call])
    const headers = [...table.querySelectorAll('thead th')].map((cell) => cell.textContent.trim())
    const cells = [...table.querySelectorAll('tbody tr td')].map((cell) => cell.textContent.trim())
    const requiredColumns = {
      'Input tokens': '1,000',
      'Output tokens': '250',
      'Input + output tokens': '1,250',
      'Cache read tokens': '90',
      'Cache creation tokens': '10',
      'Token source': 'cost',
    }

    expect(headers).toEqual(expect.arrayContaining(Object.keys(requiredColumns)))
    expect(headers).not.toContain('Tokens')
    for (const header of Object.keys(requiredColumns)) expect(headers.filter((value) => value === header)).toHaveLength(1)
    const accountingCells = Object.fromEntries(Object.keys(requiredColumns)
      .map((header) => [header, cells[headers.indexOf(header)]]))
    expect(accountingCells).toEqual(requiredColumns)
    const modelCell = cells[headers.indexOf('Model')]
    expect(modelCell).toContain('gpt-5.6-terra receipt-attested')
    expect(modelCell).not.toContain('source unknown')
    expect(table.textContent).toMatch(/input \+ output.*excludes cache/i)
  })

  it('renders a receipt-attested Phase 1 model through report projection and the full phase card', () => {
    const report = {
      ...REPORT,
      llm_calls: [{
        ...REPORT.llm_calls[0],
        agent_name: 'qa-evidence-jira',
        model: { value: 'gpt-5.6-terra', measurable: true, reason: null },
        model_source: 'dispatch_receipt',
        tokens: {
          value: { input: 1_000, output: 250, cache_read: 90, cache_creation: 10 },
          measurable: true, reason: null,
        },
        token_source: 'cost', timing_source: 'cost', duration_ms: 134_000,
      }],
    }
    const view = buildRunDetail({ report })
    const node = win.phaseRow(view.run, view.phases.find((phase) => phase.stage === 'phase1'))
    const table = [...node.querySelectorAll('table')]
      .find((candidate) => [...candidate.querySelectorAll('th')].some((header) => header.textContent === 'Model'))
    const modelCell = table.querySelector('tbody tr td:nth-child(3)')

    expect(modelCell.textContent).toContain('gpt-5.6-terra receipt-attested')
    expect(modelCell.textContent).not.toContain('source unknown')
  })

  it('keeps known token components visible when their input + output total is unmeasured', () => {
    const call = {
      attempt: 1, agent_name: 'qa-evidence-jira', model: 'gpt-5.6-terra', model_source: 'dispatch_receipt',
      tokens_input: 5, tokens_output: null, tokens_total: null,
      tokens_cache_read: 1, tokens_cache_creation: null,
      tokens_reason: 'output and cache creation tokens were not observed', token_source: 'trace',
      duration_ms: 100, timing_source: 'trace', lifecycle: 'completed',
      prompt_path: null, manifest_path: null, output_path: null,
    }
    const table = win.llmBlock(detail().run, [call])
    const headers = [...table.querySelectorAll('thead th')].map((cell) => cell.textContent.trim())
    const cells = [...table.querySelectorAll('tbody tr td')]
    const at = (heading) => cells[headers.indexOf(heading)]

    expect(at('Input tokens').textContent.trim()).toBe('5')
    expect(at('Output tokens').textContent.trim()).toBe('unmeasured')
    expect(at('Input + output tokens').textContent.trim()).toBe('unmeasured')
    expect(at('Cache read tokens').textContent.trim()).toBe('1')
    expect(at('Cache creation tokens').textContent.trim()).toBe('unmeasured')
    expect(at('Output tokens').querySelector('[title]').getAttribute('title'))
      .toBe('output and cache creation tokens were not observed')
  })

  it.each([
    ['cost', 'cost events'],
    ['trace', 'trace events'],
    ['cost+trace_fallback', 'cost events with trace fallback'],
    [null, 'source not recorded'],
  ])('labels a known duration with %s timing provenance honestly', (timingSource, expected) => {
    const call = {
      attempt: 1, agent_name: 'qa-agent', model: 'gpt-5.6-terra', model_source: 'dispatch_receipt',
      tokens_input: 1, tokens_output: 1, tokens_total: 2,
      tokens_cache_read: 0, tokens_cache_creation: 0, tokens_reason: null, token_source: 'cost',
      duration_ms: 1_000, timing_source: timingSource, lifecycle: 'completed',
      prompt_path: null, manifest_path: null, output_path: null,
    }
    const table = win.llmBlock(detail().run, [call])
    const headers = [...table.querySelectorAll('thead th')].map((cell) => cell.textContent.trim())
    const cells = [...table.querySelectorAll('tbody tr td')]

    expect(cells[headers.indexOf('Duration')].textContent).toContain(`1s · ${expected}`)
  })

  it('keeps an unknown runtime and its reason without inventing model provenance', () => {
    const call = {
      attempt: 1, agent_name: 'qa-agent', model: null, model_source: 'unknown_runtime',
      model_reason: 'dispatch receipt did not record a runtime model',
      tokens_input: null, tokens_output: null, tokens_total: null,
      tokens_cache_read: null, tokens_cache_creation: null,
      tokens_reason: 'not observed', token_source: null, duration_ms: 1_000, timing_source: null,
      lifecycle: 'completed', prompt_path: null, manifest_path: null, output_path: null,
    }
    const table = win.llmBlock(detail().run, [call])
    const headers = [...table.querySelectorAll('thead th')].map((cell) => cell.textContent.trim())
    const cells = [...table.querySelectorAll('tbody tr td')]
    const model = cells[headers.indexOf('Model')]

    expect(model.textContent).toContain('dispatch receipt missing · model unknown')
    expect(model.textContent).not.toContain('unknown_runtime')
    expect(model.textContent).not.toContain('source unknown')
    expect(model.querySelector('[title]').getAttribute('title'))
      .toBe('dispatch receipt did not record a runtime model')
  })

  it('distinguishes an invalid receipt from a missing receipt', () => {
    const call = {
      attempt: 1, agent_name: 'qa-agent', model: null, model_source: 'unknown_runtime', receipt_status: 'invalid',
      model_reason: 'dispatch receipt schema_version must be 1',
      tokens_input: null, tokens_output: null, tokens_total: null,
      tokens_cache_read: null, tokens_cache_creation: null,
      tokens_reason: 'not observed', token_source: null, duration_ms: 1_000, timing_source: null,
      lifecycle: 'completed', prompt_path: null, manifest_path: null, output_path: null,
    }
    const table = win.llmBlock(detail().run, [call])
    const headers = [...table.querySelectorAll('thead th')].map((cell) => cell.textContent.trim())
    const cells = [...table.querySelectorAll('tbody tr td')]

    expect(cells[headers.indexOf('Model')].textContent.trim()).toBe('dispatch receipt invalid · model unknown')
  })

  it.each([
    ['invalid', 'dispatch receipt invalid'],
    ['missing', 'dispatch receipt missing'],
  ])('keeps an explicit %s receipt warning visible beside a measured fallback model', (receiptStatus, warning) => {
    const call = {
      attempt: 1, agent_name: 'qa-agent', model: 'gpt-5.6-terra',
      model_source: 'declared_codex_profile', receipt_status: receiptStatus,
      tokens_input: 1, tokens_output: 1, tokens_total: 2,
      tokens_cache_read: 0, tokens_cache_creation: 0, tokens_reason: null, token_source: 'estimated',
      duration_ms: 1_000, timing_source: null, lifecycle: 'completed',
      prompt_path: null, manifest_path: null, output_path: null,
    }
    const table = win.llmBlock(detail().run, [call])
    const headers = [...table.querySelectorAll('thead th')].map((cell) => cell.textContent.trim())
    const cells = [...table.querySelectorAll('tbody tr td')]

    expect(cells[headers.indexOf('Model')].textContent).toContain(warning)
  })
})

describe('Phase 0 wiki retrieval explanation', () => {
  it('shows selected decisions and keeps rejected decisions collapsed by default', () => {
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
    const rejected = node.querySelector('details.wiki-rejected-panel')
    expect(rejected).not.toBeNull()
    expect(rejected.open).toBe(false)
    expect(rejected.querySelector('summary').textContent).toContain('rejected')
    expect(rejected.querySelector('table').textContent).toContain('insufficient_coherent_overlap')
  })
})

describe('Phase 7 wiki generation', () => {
  const phase7Card = (wiki) => {
    const view = detail()
    const run = { ...view.run, wiki_generation: wiki }
    const phase = { ...view.phases[0], stage: 'phase7', label: 'P7' }
    return win.phaseRow(run, phase)
  }

  it('renders compiled title, SHA, and a view-article link to the run-local snapshot', () => {
    const node = phase7Card({
      status: 'compiled',
      article_title: 'Library SQL View Save Plan Recovery',
      article_sha256: '87645208023b517cf049c5e6ea5a1201f41718d91fab91aaff55c147986a8a12',
      article_snapshot_path: 'context/wiki_article_BCIN-9122.md',
      canonical_article_path: '/repo/knowledge/operational/library-sql-view.md',
    })
    const block = node.querySelector('.wiki-generation')
    expect(block).not.toBeNull()
    expect(block.textContent).toContain('compiled')
    expect(block.textContent).toContain('Library SQL View Save Plan Recovery')
    expect(block.textContent).toContain('87645208023b517cf049c5e6ea5a1201f41718d91fab91aaff55c147986a8a12')
    const link = [...block.querySelectorAll('a')].find((anchor) => anchor.textContent.includes('View generated article'))
    expect(link).not.toBeUndefined()
    expect(link.getAttribute('title')).toBe('context/wiki_article_BCIN-9122.md')
    expect(block.textContent).not.toContain('/repo/knowledge/operational/library-sql-view.md')
  })

  it('says compiler output is not yet consumed and offers no article link when pending', () => {
    const node = phase7Card({ status: 'pending' })
    const block = node.querySelector('.wiki-generation')
    expect(block.textContent).toContain('pending')
    expect(block.textContent).toMatch(/compiler output has not yet been consumed/i)
    expect(block.querySelector('a')).toBeNull()
  })

  it('shows the retry instruction and no secret-bearing text when failed', () => {
    const node = phase7Card({
      status: 'failed',
      reason: 'node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs phase7 BCIN-9122 <runDir>',
      error: 'compile refused: missing frontmatter',
    })
    const block = node.querySelector('.wiki-generation')
    expect(block.textContent).toContain('failed')
    expect(block.textContent).toContain('phase7 BCIN-9122')
    expect(block.textContent).toContain('compile refused: missing frontmatter')
    expect(block.textContent).not.toMatch(/config=|Authorization|app_secret/i)
    expect(block.querySelector('a')).toBeNull()
  })

  it('renders a skipped reason without an article link', () => {
    const node = phase7Card({ status: 'skipped', reason: 'article_already_current: lessons-BCIN-1' })
    const block = node.querySelector('.wiki-generation')
    expect(block.textContent).toContain('skipped')
    expect(block.textContent).toContain('article_already_current: lessons-BCIN-1')
    expect(block.querySelector('a')).toBeNull()
  })

  it('does not render a wiki generation block on Phase 0', () => {
    const view = detail()
    const run = {
      ...view.run,
      wiki_generation: { status: 'compiled', article_snapshot_path: 'context/wiki_article_BCIN-9122.md' },
    }
    const node = win.phaseRow(run, { ...view.phases[0], stage: 'phase0' })
    expect(node.querySelector('.wiki-generation')).toBeNull()
  })
})
