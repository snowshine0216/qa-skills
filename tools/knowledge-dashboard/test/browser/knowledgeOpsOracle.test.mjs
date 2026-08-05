import { afterEach, describe, expect, test } from 'vitest'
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

describe('artifact detail rendering oracle', () => {
  test('opens on the exact focused tab set without Summary', () => {
    const html = renderArtifact(artifact())

    expect([...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map(match => match[1])).toEqual([
      'Knowledge content', 'Lineage', 'Review &amp; feedback',
    ])
    expect(html).toContain('data-tab="content" role="tab" aria-selected="true"')
    expect(html).not.toContain('>Summary<')
  })

  test('shows append-only feedback for every status and governance only when explicit', () => {
    for (const status of ['processed', 'needs-review', 'draft', 'rejected', 'current', 'unexpected-status']) {
      const html = renderArtifact(artifact({ status }), { tab: 'review' })
      expect(html, status).toContain('id="artifact-feedback-note"')
      expect(html, status).toContain('data-action="submit-artifact-feedback"')
      expect(html, status).not.toContain('data-action="artifact-review"')
    }

    const governable = renderArtifact(artifact({
      status: 'needs-review',
      review: { status: 'needs-review', governable: true, active_change_request: null, available_actions: ['approve', 'request-changes', 'reject'] },
    }), { tab: 'review' })
    expect(governable).toContain('data-review-action="approve"')
    expect(governable).toContain('data-action="show-change-request"')
    expect(governable).toContain('data-review-action="reject"')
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
