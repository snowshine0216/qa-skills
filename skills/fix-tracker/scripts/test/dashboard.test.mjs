import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { refreshDelay, renderBoard, renderCard } from '../../static/app.js'

const staticPath = (name) => join(process.cwd(), 'skills/fix-tracker/static', name)

describe('fix-tracker board', () => {
  it('splits markup, styles, and behaviour into static assets', () => {
    const html = readFileSync(staticPath('index.html'), 'utf8')
    expect(html).toContain('styles.css')
    expect(html).toContain('app.js')
    expect(html).not.toContain('<style>')
    expect(html).not.toContain('<script>')
  })

  it('uses the server-configured refresh interval', () => {
    expect(refreshDelay({ body: { dataset: { refreshSeconds: '47' } } })).toBe(47_000)
  })

  it('places unsupported routes in a distinct visible board lane', () => {
    const html = renderBoard([{ key: 'unsupported', column: 'unsupported_route', hops: [], terminal: { targets: [] }, unsupported_route: { repository: 'org/repo', release_line: 'm9999' } }])
    expect(html).toContain('Unsupported routes')
    expect(html).toContain('org/repo')
  })

  it('renders generic targets, summaries, and retained history', () => {
    const html = renderCard({
      key: 'mstr-kiai__mojojs__10126', column: 'built', release_line: 'm2021',
      route: { propagation: { kind: 'artifact-manifest-chain' } }, hops: [],
      terminal: { targets: [{ id: 'web-dossier-war', kind: 'build', required: true,
        first_seen: { number: 69, result: 'SUCCESS', version: '11.6.0900.01920' },
        latest_successful: { number: 72, result: 'SUCCESS', version: '11.6.0900.01924' },
        matches: [{ number: 69, result: 'SUCCESS', version: '11.6.0900.01920', evidence: { kind: 'artifact-manifest-chain', war_version: '11.6.0900.01920', web_dossier_commit: 'wd123456789', biweb_version: '11.6.1', biweb_commit: 'bi123456789', mojojs_version: '11.6.2', mojojs_commit: 'mojo123456789' } }, { number: 72, result: 'SUCCESS', version: '11.6.0900.01924' }] },
      { id: 'web-dossier-image', kind: 'image', required: true,
        first_seen: { number: 154, result: 'SUCCESS', dockerTag: 'm2609-.-11.6.0900.01126' },
        latest_successful: { number: 161, result: 'SUCCESS', dockerTag: 'm2609-.-11.6.0900.01133' },
        matches: [{ number: 161, result: 'SUCCESS', dockerTag: 'm2609-.-11.6.0900.01133', embedded_artifact: { version: '11.6.0900.01924' }, evidence: { kind: 'embedded-artifact-reference', verified_upstream_war: { war_version: '11.6.0900.01924' } } }] }] },
    })
    expect(html).toContain('web-dossier-war')
    expect(html).toContain('required')
    expect(html).toContain('11.6.0900.01920')
    expect(html).toContain('11.6.0900.01924')
    expect(html).toContain('2 retained')
    expect(html).toContain('History')
    expect(html).toContain('m2609-.-11.6.0900.01133')
    expect(html).toContain('WD 11.6.0900.01920')
    expect(html).toContain('BIWeb 11.6.1')
    expect(html).toContain('MojoJS 11.6.2')
    expect(html).toContain('embeds 11.6.0900.01924')
  })

  it('renders unsupported routes distinctly and escapes opaque data', () => {
    const html = renderCard({ key: '<img>', column: 'unsupported_route', release_line: '<m2021>', hops: [],
      unsupported_route: { repository: '<repo>', release_line: '<branch>' }, terminal: { targets: [{ id: '<target>', required: true, matches: [] }] } })
    expect(html).not.toContain('<img>')
    expect(html).toContain('&lt;img&gt;')
    expect(html).toContain('Unsupported route')
  })

  it('renders flat source-ancestry provenance', () => {
    const html = renderCard({ key: 'server', column: 'built', hops: [], terminal: { targets: [{ id: 'server-release-linux', required: true, matches: [{ number: 5, result: 'SUCCESS', version: '11.6', evidence: { kind: 'source-ancestry', repository: 'mstr-kiai/server', ancestor: '1234567890abcdef', descendant: 'fedcba0987654321', contains: true } }] }] } })
    expect(html).toContain('mstr-kiai/server: 1234567890ab → fedcba098765')
  })

  it('distinguishes retained and historical build evidence and restores actionability', () => {
    const html = renderCard({ key: 'needs-action', column: 'stalled', waiting_on: 'web-dossier', stall_reason: 'needs-push', hops: [], terminal: { targets: [{
      id: 'web-dossier-war', required: true, retention_gap: true, retained_count: 1, historical_count: 2,
      matches: [{ number: 1, result: 'SUCCESS', version: 'old', retained: false }, { number: 2, result: 'SUCCESS', version: 'new', retained: true }],
    }] } })
    expect(html).toContain('1 retained · 2 historical')
    expect(html).toContain('Retention gap')
    expect(html).toContain('Waiting on: web-dossier')
    expect(html).toContain('Needs push')
  })
})
