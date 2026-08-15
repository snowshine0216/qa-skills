import { afterEach, describe, expect, test } from 'vitest'
import { renderGoldenPlanDetail } from '../../static/renderGoldenPlanDetail.js'
import { renderModal } from '../../static/renderModal.js'
import { startKnowledgeOpsOracle } from './knowledgeOpsOracle.mjs'

let oracle
afterEach(async () => { await oracle?.close(); oracle = null })

describe('knowledge operations oracle server', () => {
  test('serves the accepted HTML over localhost with its design identity', async () => {
    oracle = await startKnowledgeOpsOracle()
    const response = await fetch(oracle.url)
    const body = await response.text()

    expect(response.status).toBe(200)
    expect(new URL(oracle.url).hostname).toBe('127.0.0.1')
    expect(response.headers.get('content-security-policy')).toContain("script-src 'self' 'unsafe-inline'")
    expect(response.headers.get('content-security-policy')).toContain("img-src 'self' data:")
    expect(body).toContain('data-design-contract="knowledge-ops-console"')
    expect(body).toContain('data-design-version="2026-08-04-v1"')
    expect(body).not.toContain('https://fonts.bunny.net')
    const fonts = await fetch(new URL('/__design-assets/fonts.css', oracle.url))
    expect(fonts.status).toBe(200)
    expect(await fonts.text()).toContain("font-family: 'Bricolage Grotesque'")
  })

  test('does not expose arbitrary repository files', async () => {
    oracle = await startKnowledgeOpsOracle()
    const response = await fetch(new URL('/package.json', oracle.url))

    expect(response.status).toBe(404)
  })

  test('keeps the matrix shell and Help controls on the 44px accessibility target', async () => {
    oracle = await startKnowledgeOpsOracle()
    const body = await (await fetch(oracle.url)).text()

    expect(body).toContain('.ko-topbar {\n  display: flex;\n  min-height: 66px;')
    expect(body).toContain('.ko-button {\n  min-height: 44px;\n  padding: 9px 13px;')
    expect(body).toContain('.ko-icon-button { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; }')
  })
})

const artifact = overrides => ({
  artifact_id: 'domain:fixture', title: 'Fixture knowledge', status: 'processed',
  category: 'domain', source: 'fixture', path: 'domain/fixture.md',
  content: '# Fixture knowledge', digest: `sha256:${'a'.repeat(64)}`,
  feedback_allowed: true, references: [],
  review: { status: 'processed', governable: false, active_change_request: null, available_actions: [] },
  ...overrides,
})

const renderArtifact = (value, modal = {}) => renderModal({
  modalStack: [{ id: 'artifact', artifact: value, feedbackNote: '', feedbackError: '', ...modal }],
})

const digest = character => `sha256:${character.repeat(64)}`
const governedCase = Object.freeze({
  case_id: 'XF-lifecycle', suite: 'phase45', definition_digest: digest('a'), query: 'governed query',
  expected_result: 'governed result', dataset: 'knowledge/cross-functional/', cutoff: 10,
  gates: { recall: 1, precision: 1, ndcg: 1 }, snapshots: {},
  required_positive_references: [], hard_negative_references: [],
  json_reference: { reference_id: 'ref:evaluation', label: 'evaluation/phase45.json' },
})
const draft = Object.freeze({
  schema_version: 2, draft_id: 'draft-xf-lifecycle', kind: 'edit', case_id: governedCase.case_id,
  target_suite: 'phase45', definition_digest: digest('b'), enabled: false,
  application_state: 'not-enabled', completeness: 'complete', definition: {},
})
const replay = Object.freeze({
  run_id: 'eval-phase45-draft-001', definition_origin: 'draft', draft_id: draft.draft_id,
  suite: 'phase45', definition_digest: draft.definition_digest, status: 'completed', passed: false,
})
const lifecycleModal = overrides => renderModal({
  modalStack: [{
    id: 'evaluation-lifecycle', dossier: governedCase, drafts: [], replays: [], promotions: [],
    ...overrides,
  }],
})

const component = (name, overrides = {}) => ({
  name, media_type: name.endsWith('.md') ? 'text/markdown' : 'application/json',
  state: 'available', content: name.endsWith('.md') ? '# Reference plan' : '{}',
  total_bytes: 2, truncated: false, digest: digest('d'),
  parse: name.endsWith('.md') ? { status: 'not-applicable' } : { status: 'valid' },
  reference_id: `ref:${name.replaceAll(/[^a-z]/g, '')}`,
  ...overrides,
})
const goldenDetail = overrides => ({
  id: 'golden-plan', triggerId: 'golden-plan-BCVE-6124',
  detail: {
    case: { case_id: 'BCVE-6124', path: 'candidates/BCVE-6124', status: 'candidate', source_kind: 'xmindmark' },
    origin: {
      manifest_path: 'candidates/BCVE-6124', source_kind: 'xmindmark',
      source_snapshot_id: digest('a'), page_id: '6252429596', jira_keys: ['BCVE-6124'], attachments: [],
    },
    components: [
      component('case.json'), component('source-manifest.json'), component('source-hierarchy.json'),
      component('coverage-obligations.json'), component('glossary-expansions.json'),
      component('adjudication.json'), component('reference-plan.md'),
    ],
    ...overrides,
  },
})

describe('Golden Plan detail rendering oracle', () => {
  test('renders fixed backtest semantics and seven expanded component disclosures', () => {
    const html = renderGoldenPlanDetail(goldenDetail())

    expect(html).toContain('Backtest comparison result')
    expect(html).toContain('No comparison run is configured yet. This placeholder will later show the candidate plan, comparison method, coverage deltas, and persisted result.')
    expect(html).toContain('compare coverage, organization, and traceability against a QA plan produced during backtesting.')
    expect(html).toContain('retrieval evaluation, retrieval scoring, evaluation replay, or changing Golden admission/governance.')
    expect(html.match(/<details open/g)).toHaveLength(7)
    expect(html.match(/data-action="open-golden-component"/g)).toHaveLength(7)
    expect(html).toContain('disabled aria-disabled="true">Compare backtest plan</button>')
    expect(html).not.toContain('data-action="compare')
  })

  test('keeps malformed, missing, and truncated components independent', () => {
    const html = renderGoldenPlanDetail(goldenDetail({
      components: [
        component('case.json'),
        component('source-manifest.json', { content: '{}', parse: { status: 'invalid', error: 'fixture invalid JSON' } }),
        component('source-hierarchy.json', {
          state: 'missing', content: null, digest: null, total_bytes: null, reference_id: null,
          parse: { status: 'unavailable', reason: 'missing' }, error: 'fixture missing',
        }),
        component('coverage-obligations.json', {
          state: 'truncated', content: '{"partial":', truncated: true, total_bytes: 900_000,
          parse: { status: 'unavailable', reason: 'truncated' },
        }),
        component('glossary-expansions.json'), component('adjudication.json'), component('reference-plan.md'),
      ],
    }))

    expect(html.match(/<details open/g)).toHaveLength(7)
    expect(html).toContain('Malformed JSON preview')
    expect(html).toContain('Component missing')
    expect(html).toContain('Preview truncated')
    expect(html).toContain('case.json')
    expect(html).toContain('reference-plan.md')
  })

  test('labels bounded exact components as truncated and keyboard scrollable', () => {
    const html = renderModal({
      modalStack: [{
        id: 'reference', kicker: 'EXACT GOLDEN PLAN COMPONENT', previewLimit: 524_288,
        reference: {
          label: 'golden/BCVE-6124/source-hierarchy.json', content: '{"partial":true}',
          total_bytes: 900_000, digest: digest('e'), complete: true, truncated: true,
        },
      }],
    })

    expect(html).toContain('Bounded to 524288 bytes · Truncated')
    expect(html).toContain('class="reference-content" tabindex="0"')
    expect(html).toContain('aria-label="golden/BCVE-6124/source-hierarchy.json content · Truncated"')
  })
})

describe('artifact detail rendering oracle', () => {
  test('opens on the exact focused tab set without Summary', () => {
    const html = renderArtifact(artifact())

    expect([...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map(match => match[1])).toEqual([
      'Knowledge content', 'Lineage',
    ])
    expect(html).toContain('data-tab="content" role="tab" aria-selected="true"')
    expect(html).not.toContain('>Summary<')
    expect(html).not.toContain('data-tab="review"')
  })

  test('keeps feedback absent and renders governance inline only when explicit', () => {
    for (const status of ['processed', 'needs-review', 'draft', 'rejected', 'current', 'unexpected-status']) {
      const html = renderArtifact(artifact({ status }))
      expect(html, status).not.toContain('data-action="review-center-action"')
      expect(html, status).not.toContain('data-review-action="feedback"')
      expect(html, status).not.toContain('id="artifact-feedback-note"')
      expect(html, status).not.toContain('data-action="submit-artifact-feedback"')
      expect(html, status).not.toContain('data-action="artifact-review"')
    }

    const governable = renderArtifact(artifact({
      status: 'needs-review',
      review: { status: 'needs-review', governable: true, active_change_request: null, available_actions: ['approve', 'request-changes', 'reject'] },
    }))
    expect(governable).toContain('data-review-action="approve"')
    expect(governable).toContain('data-action="inline-review-action"')
    expect(governable).toContain('data-review-action="request-changes"')
    expect(governable).toContain('data-review-action="reject"')
    expect(governable).not.toContain('data-review-action="feedback"')
  })

  test('renders escaped candidate publication before bounded proposal JSON with fallback disclosure', () => {
    const html = renderArtifact(artifact({
      status: 'needs-review',
      content: '{"article":{"body_preview":"source <script>"}}',
      truncated: true,
      total_bytes: 800_000,
      promotion_preview: {
        target_path: 'domain/fixture.md',
        candidate_content: '# Candidate <script>alert(1)</script>',
        candidate_digest: `sha256:${'b'.repeat(64)}`,
        body_source: 'body-preview',
        body_source_path: 'staging/missing.md',
        fallback_reason: 'ENOENT',
        source_artifact_title: 'Original fixture source',
        source_artifact_id: 'source:fixture@v3',
        source_snapshot: `sha256:${'c'.repeat(64)}`,
      },
    }))

    expect(html).toContain('Candidate publication')
    expect(html).toContain('Bounded source proposal JSON')
    expect(html.indexOf('Candidate publication')).toBeLessThan(html.indexOf('Bounded source proposal JSON'))
    expect(html).toContain('Preview fallback used')
    expect(html).toContain('ENOENT')
    expect(html).toContain('Source artifact title')
    expect(html).toContain('Original fixture source')
    expect(html).toContain('Source artifact ID')
    expect(html).toContain('source:fixture@v3')
    expect(html).toContain('Source snapshot / digest')
    expect(html).toContain(`sha256:${'c'.repeat(64)}`)
    expect(html).toContain('Body source path')
    expect(html).toContain('staging/missing.md')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>alert(1)</script>')
  })
})

describe('evaluation lifecycle rendering oracle', () => {
  test('separates governed identity, replay, and inactive draft editing without Summary', () => {
    const html = lifecycleModal({ drafts: [draft] })

    expect(html).toContain('Governed definition')
    expect(html).toContain('Replay governed case')
    expect(html).toContain('Inactive draft revisions')
    expect(html).toContain('Edit as draft')
    expect(html).toContain('class="compound-action"')
    expect(html).not.toContain('>Summary<')
    expect(html).not.toContain('Golden')
  })

  test('renders persisted replay provenance and accepts pass or fail for promotion eligibility', () => {
    const html = lifecycleModal({ drafts: [draft], replays: [replay] })

    expect(html).toContain('Replay draft')
    expect(html).toContain('Draft definition')
    expect(html).toContain('Phase 4.5')
    expect(html).toContain(draft.definition_digest)
    expect(html).toContain(replay.run_id)
    expect(html).toContain('Failed')
    expect(html).toContain('Eligible for promotion')
    expect(html).toContain('data-action="propose-evaluation-draft"')
    expect(html).not.toContain('disabled>Propose for review')
  })

  test('blocks promotion without a matching completed draft replay', () => {
    const mismatch = { ...replay, definition_digest: digest('d') }
    const html = lifecycleModal({ drafts: [draft], replays: [mismatch] })

    expect(html).toContain('Run this exact draft before promotion')
    expect(html).toContain('disabled>Propose for review')
  })

  test('binds review actions to the exact promotion and expected digest of their draft', () => {
    const other = {
      promotion_id: 'promotion-other-first', draft_id: 'draft-other',
      definition_digest: digest('d'), promotion_digest: digest('e'), status: 'proposed',
    }
    const visible = {
      promotion_id: 'promotion-visible', draft_id: draft.draft_id,
      definition_digest: draft.definition_digest, promotion_digest: digest('f'), status: 'proposed',
    }
    const html = lifecycleModal({ drafts: [draft], replays: [replay], promotions: [other, visible] })

    expect(html).toContain('data-promotion-id="promotion-visible"')
    expect(html).toContain(`data-expected-promotion-digest="${visible.promotion_digest}"`)
    expect(html).toMatch(new RegExp(`data-action="decide-evaluation-promotion"[^>]*data-draft-id="${draft.draft_id}"`))
    expect(html).not.toContain('data-promotion-id="promotion-other-first"')
  })

  test('shows approved promotion as awaiting apply with the exact operator command and truthful lifecycle copy', () => {
    const applyCommand = "node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/apply-evaluation-promotion.mjs --state-root '/absolute/dashboard-state' --promotion 'promotion-xf-001' --repo-root '/absolute/non-protected-feature-worktree'"
    const promotion = {
      promotion_id: 'promotion-xf-001', draft_id: draft.draft_id,
      definition_digest: draft.definition_digest, promotion_digest: digest('c'),
      status: 'approved', application_state: 'pending-apply', application_label: 'Awaiting apply',
      apply_command: applyCommand, apply_attempt: null, latest_replay: replay,
    }
    const html = lifecycleModal({ drafts: [draft], replays: [replay], promotions: [promotion] })

    expect(html).toContain('Awaiting apply')
    expect(html).toContain('Approval records pending apply; it does not change the governed corpus.')
    expect(html).toContain('Apply writes only the operator-supplied feature worktree.')
    expect(html).toContain('Active appears only after the authoritative governed digest is observed.')
    expect(html).toContain(applyCommand.replaceAll('&', '&amp;').replaceAll("'", '&#39;'))
    expect(html).toContain('data-action="copy-evaluation-apply-command"')
    expect(html).not.toContain('<span class="badge good">Active')
  })

  test.each([
    ['pending-apply', 'Awaiting apply', null, 'same original canonical target root'],
    ['applied-to-worktree', 'Applied to worktree', 'complete', 'Applied to a feature worktree, not authoritative'],
    ['active', 'Active', 'complete', 'Authoritative governed digest observed'],
  ])('renders the %s lifecycle without conflating worktree application and activation', (applicationState, label, attemptStatus, expected) => {
    const promotion = {
      promotion_id: 'promotion-lifecycle', draft_id: draft.draft_id,
      definition_digest: draft.definition_digest, promotion_digest: digest('e'), status: 'approved',
      application_state: applicationState, application_label: label,
      apply_command: "node apply --state-root '/state' --promotion 'promotion-lifecycle' --repo-root '/absolute/non-protected-feature-worktree'",
      apply_attempt: attemptStatus ? {
        attempt_id: 'apply-1', status: attemptStatus, phase: 'complete', target_file: '/feature/cases/phase45-retrieval.json',
        resulting_digest: digest('f'), recovery_guidance: null,
      } : {
        attempt_id: 'apply-1', status: 'incomplete', phase: 'prepared',
        canonical_target_root: '/absolute/operator-feature-worktree',
        recovery_guidance: "Re-run the apply command to resume durable attempt apply-1 after prepared. Replace --repo-root '/absolute/non-protected-feature-worktree' with the same original canonical target root '/absolute/operator-feature-worktree'.",
      },
    }

    const html = lifecycleModal({ drafts: [draft], replays: [replay], promotions: [promotion] })

    expect(html).toContain(label)
    expect(html).toContain(expected)
    if (applicationState === 'pending-apply') {
      expect(html).toContain('/absolute/non-protected-feature-worktree')
      expect(html).toContain('/absolute/operator-feature-worktree')
    }
    if (applicationState !== 'active') expect(html).not.toContain('Authoritative governed digest observed')
  })

  test('offers a successor revision from a terminal changes-requested latest draft', () => {
    const promotion = {
      promotion_id: 'promotion-xf-changes', draft_id: draft.draft_id,
      definition_digest: draft.definition_digest, promotion_digest: digest('d'),
      status: 'changes-requested', application_state: 'not-applied', latest_replay: replay,
    }
    const html = lifecycleModal({ drafts: [{ ...draft, is_latest: true }], replays: [replay], promotions: [promotion] })

    expect(html).toContain('Changes requested')
    expect(html).toContain(`data-action="revise-evaluation-draft" data-draft-id="${draft.draft_id}"`)
    expect(html).toContain('>Revise draft</button>')
  })
})
