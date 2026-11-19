import { describe, it, expect } from 'vitest'
import { buildModel } from '../../lib/render/model.mjs'
import { renderPage } from '../../lib/render/shell.mjs'
import { PAGE_STYLES, STYLES } from '../../lib/render/styles.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'
import { syntheticInput } from './fixtures/synthetic.mjs'

const examplePage = (extra) => renderPage(buildModel(exampleInput(extra)))
const synthPage = (extra) => renderPage(buildModel(syntheticInput(extra)))

const refClasses = () => new Set([...PAGE_STYLES.matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]))
const usedClasses = (html) => new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)))

describe('page shell', () => {
  it('opens with the ref head, the ref CSS verbatim plus the owner overrides, and the title', () => {
    const html = examplePage()
    const title = 'Afternoon automation review — 2026-11-20 (Asia/Shanghai)'
    expect(html.startsWith(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${PAGE_STYLES}</style></head>\n<body><div class="wrap">\n<h1>${title}</h1>\n`)).toBe(true)
    expect(html.endsWith('</div></body></html>\n')).toBe(true)
  })

  it('writes the meta line: QE, view links, versions, commits and branch', () => {
    expect(examplePage()).toContain([
      '<p class="muted">QE: Example QE · Views: ',
      '<a href="https://ci.example.test/view/LibraryHome/" target="_blank">LibraryHome</a> · ',
      '<a href="https://ci.example.test/view/ReportEditor/" target="_blank">ReportEditor</a> · ',
      'Library <b>11.6.1200.00940</b> / iServer <b>11.6.1200.00940</b> · ',
      'web-dossier <code>4f1d2c3b9a8e</code>, <code>7c8d9e0f1a2b</code> (m2021)</p>',
    ].join(''))
  })

  it('omits QE when unset and notes running jobs', () => {
    const html = synthPage()
    expect(html).toContain('<p class="muted">Views: <a href="http://jenkins.test:8080/view/ViewA/" target="_blank">ViewA</a> · ')
    expect(html).toContain(' · running now: Busy_WDIO #1 (no completed build)</p>')
    expect(html).not.toContain('QE:')
  })

  it('keeps the ref section order', () => {
    const html = examplePage()
    const marks = ['<h1>', '<div class="counts">', '<p><b>Pattern notes.</b>', '<h2>Summary by classification</h2><div class="sumwrap"><table class="sum">',
      '<h2 id="LibraryHome">LibraryHome</h2>', '<section class="card" id="c1"', '<h2 id="ReportEditor">ReportEditor</h2>', '<section class="card" id="c4"']
    const at = marks.map((m) => html.indexOf(m))
    expect(at.every((i) => i >= 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
  })

  it('uses only class names defined by the ref CSS or the owner overrides', () => {
    const allowed = refClasses()
    expect([...usedClasses(synthPage())].filter((c) => !allowed.has(c))).toEqual([])
    expect([...usedClasses(examplePage())].filter((c) => !allowed.has(c))).toEqual([])
  })

  it('writes a per-view tally, with gathered children counted in their parent\'s view', () => {
    expect(synthPage()).toContain('<h2 id="ViewA">ViewA</h2><p class="muted"><a href="http://jenkins.test:8080/view/ViewA/" target="_blank">http://jenkins.test:8080/view/ViewA/</a> · total 7, passed 1, failed 2, unstable 1, not assessed 2, running 1. not assessed: Parent_MultiJob (job-level case), Off_WDIO (disabled)</p>')
  })

  it('shows the resolution numbers', () => {
    expect(examplePage()).toContain('<p class="muted"><b>Resolution.</b> 2 of 4 cases fully resolved · POSSIBLE PROD fully resolved 1 · unresolved: ')
  })

  it('matches the example-run page snapshot', () => {
    expect(examplePage()).toMatchSnapshot()
  })
})
