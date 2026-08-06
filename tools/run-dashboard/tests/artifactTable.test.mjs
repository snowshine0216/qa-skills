import { beforeAll, describe, expect, it } from 'vitest'
import { ORIGIN_TAG, scanFailureSummary, scanFailureTitle } from '../static/views/artifact-table.mjs'
import { artifactExplanationText } from '../static/views/artifact-links.mjs'
import { createDashboardWindow } from './dashboardHarness.mjs'

describe('artifact origin vocabulary', () => {
  it('labels compatibility ownership as historical rather than trace-declared', () => {
    expect(ORIGIN_TAG['producer-attributed']).toMatchObject({
      label: 'producer-attributed (historical)',
      countKey: 'producer_attributed',
    })
  })

  it('explains run-system files without assigning them to a phase', () => {
    expect(ORIGIN_TAG['run-system']).toMatchObject({
      label: 'run-system',
      countKey: 'run_system',
    })
  })

  it('keeps historical ownership visible in phase output explanations', () => {
    expect(artifactExplanationText(null, {
      origin: 'producer-attributed',
      ownership_source: 'producer_contract',
      ownership_reason: 'phase7 finalization record',
    })).toContain('producer-attributed (historical)')
  })

  it('names the rejected destination for a relocated source', () => {
    expect(artifactExplanationText(null, {
      relocated_to: '/run/context/review.md.rejected-20260804_160841Z',
    })).toContain('relocated to: /run/context/review.md.rejected-20260804_160841Z')
  })

  it('does not describe an ownership-classification failure as a hidden directory', () => {
    const summary = scanFailureSummary({
      errors: [{ code: 'OWNERSHIP_RESOLUTION_FAILED' }],
      truncated: null,
    })
    expect(summary).toContain('visible but unexplained')
    expect(summary).not.toContain('directories')
    expect(scanFailureTitle({ errors: [{ code: 'OWNERSHIP_RESOLUTION_FAILED' }], truncated: null }))
      .toBe('Artifact ownership is incomplete. ')
  })
})

// The canonical row's annotation identity must never change, but opening it
// has to reach the confined physical bytes — never the stale identity path
// (design §3.3). `artifactAnchor` consumes the server-decorated presentation
// fields directly; the response SHA still wins after the bytes are fetched.
describe('canonical relocated artifacts open confined bytes distinct from identity', () => {
  const RUN = { skill: 'qa-plan-orchestrator', feature: 'BCIN-8194', run_id: 'run-1' }
  const IDENTITY_PATH = '/run/context/review_delta_BCIN-8194_phase5a_r1.json'
  const OPEN_PATH = '/run/context/review_delta_BCIN-8194_phase5a_r1.json.rejected-20260804_160841Z'

  let win

  beforeAll(() => {
    win = createDashboardWindow().window
  })

  const clickAndInspect = async ({ path, label, openPath, servedPath, identitySha256, servedSha256, relocated, responseFor }) => {
    const requests = []
    win.fetch = async (url) => {
      requests.push(String(url))
      return responseFor(String(url))
    }
    const anchor = win.artifactAnchor(RUN, path, label, {
      openPath, servedPath, identitySha256, servedSha256, relocated,
    })
    anchor.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { requests, l3: win.document.getElementById('L3') }
  }

  it('fetches the decorated served_path, never the stale canonical identity path', async () => {
    const { requests } = await clickAndInspect({
      path: IDENTITY_PATH,
      label: 'review_delta_BCIN-8194_phase5a_r1.json',
      servedPath: OPEN_PATH,
      responseFor: () => new Response('{"rejected":true}', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'x-artifact-sha256': 'served-sha' },
      }),
    })

    expect(requests).toHaveLength(1)
    expect(new URL(requests[0], 'http://localhost').searchParams.get('path')).toBe(OPEN_PATH)
  })

  it('shows identity and served paths separately without a false hash-mismatch flag on relocation', async () => {
    const { l3 } = await clickAndInspect({
      path: IDENTITY_PATH,
      label: 'review_delta_BCIN-8194_phase5a_r1.json',
      openPath: OPEN_PATH,
      identitySha256: 'identity-sha-unrelated-to-served-bytes',
      servedSha256: 'sha-at-run-load',
      relocated: true,
      responseFor: () => new Response('{"rejected":true}', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'x-artifact-sha256': 'served-sha' },
      }),
    })

    expect(l3.querySelector('.path').textContent).toBe(IDENTITY_PATH)
    expect(l3.querySelector('.path-served').textContent).toContain(OPEN_PATH)
    expect(l3.textContent).toContain('sha256 on disk  served-sha')
    expect(l3.textContent).toContain('sha256 in report  identity-sha-unrelated-to-served-bytes')
    expect(l3.textContent).not.toContain('BYTES DIFFER')
  })

  it('uses served_sha256 as presentation fallback when a response omits its live SHA header', async () => {
    const { l3 } = await clickAndInspect({
      path: IDENTITY_PATH,
      label: 'review_delta_BCIN-8194_phase5a_r1.json',
      servedPath: OPEN_PATH,
      servedSha256: 'sha-at-run-load',
      relocated: true,
      responseFor: () => new Response('{"rejected":true}', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      }),
    })

    expect(l3.textContent).toContain('sha256 on disk  sha-at-run-load')
  })

  it('shows a single path and still flags a genuine mismatch when nothing was relocated', async () => {
    const { l3 } = await clickAndInspect({
      path: '/run/context/evidence.json',
      label: 'evidence.json',
      openPath: '/run/context/evidence.json',
      identitySha256: 'expected-sha',
      responseFor: () => new Response('drifted bytes', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'x-artifact-sha256': 'actual-sha' },
      }),
    })

    expect(l3.querySelector('.path').textContent).toBe('/run/context/evidence.json')
    expect(l3.querySelector('.path-served')).toBeNull()
    expect(l3.textContent).toContain('BYTES DIFFER FROM THE REPORT')
  })

  // Production mutation this test would have caught: `decorateArtifactOpenPaths`
  // realpaths every `open_path`, including a PRESENT (non-relocated) row's own
  // canonical path — so on a host where the run tree sits behind a symlink
  // (`/tmp` → `/private/tmp` on macOS) `openPath` is a different STRING than
  // `path` despite naming the identical file. Inferring "relocated" from that
  // string inequality would show a spurious "served from" line and suppress a
  // real hash-mismatch check on every ordinary artifact on such a host.
  it('does not treat a present artifact as relocated merely because its confined open_path was realpathed', async () => {
    const { l3 } = await clickAndInspect({
      path: '/tmp/run/context/evidence.json',
      label: 'evidence.json',
      openPath: '/private/tmp/run/context/evidence.json',
      identitySha256: 'expected-sha',
      relocated: false,
      responseFor: () => new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'x-artifact-sha256': 'expected-sha' },
      }),
    })

    expect(l3.querySelector('.path').textContent).toBe('/tmp/run/context/evidence.json')
    expect(l3.querySelector('.path-served')).toBeNull()
    expect(l3.textContent).toContain('bytes match the report')
    expect(l3.textContent).not.toContain('BYTES DIFFER')
  })

  it('renders plain text instead of a link when decoration says there are no openable bytes', () => {
    const node = win.artifactAnchor(RUN, IDENTITY_PATH, 'review_delta_BCIN-8194_phase5a_r1.json', {
      openPath: null,
      servedPath: null,
    })
    expect(node.tagName).toBe('SPAN')
    expect(node.textContent).toBe('review_delta_BCIN-8194_phase5a_r1.json')
    expect(node.getAttribute('href')).toBeNull()
    expect(node.title).toBe(IDENTITY_PATH)
  })
})
