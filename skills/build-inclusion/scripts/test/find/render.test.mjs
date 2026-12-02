import { describe, it, expect } from 'vitest'
import { renderFindText } from '../../lib/find/render.mjs'

describe('renderFindText', () => {
  it('names the three distinct server build stages and their source references', () => {
    const text = renderFindText({
      checkedAt: '2026-12-02T03:00:00Z',
      prs: [{
        repo: 'mstr-kiai/server', number: 15559, branch: 'm2021', verdict: 'included',
        serverBuild: { verdict: 'included', evidence: { buildVersion: '11.7.0100.00174', buildNumber: 12134, job: 'server-job', url: 'server-url' } },
        iserverImage: { verdict: 'included', evidence: { imageTag: 'ubi-m2021-.-11.7.0100.00206', buildNumber: 11885, embeddedServerVersion: '11.7.0100.00174', job: 'image-job', url: 'image-url' } },
        publishedContainer: { verdict: 'included', evidence: { componentVersion: '11.7.0100.00171', tag: 'm2021-.-11.7.0100.00205', containerVersion: '11.7.0100.0025', source: 'tags-url' } },
      }],
    })
    expect(text).toContain('server build: included  11.7.0100.00174 (Jenkins #12134)  server-url')
    expect(text).toContain('iserver image: included  ubi-m2021-.-11.7.0100.00206 (Jenkins #11885, embeds server 11.7.0100.00174)  image-url')
    expect(text).toContain('published container: included  server 11.7.0100.00171; iserver m2021-.-11.7.0100.00205; container 11.7.0100.0025  tags-url')
    expect(text).not.toContain('(branch m2021)  included')
  })
  it('renders Report Editor package evidence from the published container', () => {
    const text = renderFindText({ prs: [{
      repo: 'mstr-modules/react-report-editor', number: 1921, branch: 'm2021', verdict: 'included',
      publishedContainer: { verdict: 'included', evidence: { rreVersion: '1.2701.45', tag: 'wd-tag', containerVersion: '11.7.0100.0025', source: 'tags-url' } },
    }] })
    expect(text).toContain('published container: included  RRE 1.2701.45; web-dossier wd-tag; container 11.7.0100.0025  tags-url')
  })
  it('does not print an undefined server build for older image metadata', () => {
    const text = renderFindText({ prs: [{
      repo: 'mstr-kiai/server', number: 1, branch: 'm2021', verdict: 'included',
      publishedContainer: { verdict: 'included', evidence: { tag: 'tag', containerVersion: 'container', source: 'source' } },
    }] })
    expect(text).toContain('iserver tag; container container')
    expect(text).not.toContain('undefined')
  })
})
