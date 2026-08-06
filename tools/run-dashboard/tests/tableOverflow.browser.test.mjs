import { expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '../server.mjs'

const VIEWPORTS = [
  { width: 1707, height: 724 },
  { width: 1440, height: 900 },
  { width: 1001, height: 900 },
  { width: 1000, height: 900 },
  { width: 768, height: 1000 },
  { width: 390, height: 844 },
]

let server
let baseUrl
let mainRoot

test.beforeAll(async () => {
  mainRoot = mkdtempSync(join(tmpdir(), 'run-dashboard-overflow-'))
  server = startServer({ mainRoot, port: 0, floor: null })
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (mainRoot) rmSync(mainRoot, { recursive: true, force: true })
})

test('long run-detail values wrap inside every column without widening the page', async ({ page }) => {
  await page.goto(baseUrl)
  await page.evaluate(() => {
    const longPath = '/run/context/' + 'dependency_classifier_output_without_break_points_'.repeat(4) + '.json'
    const longImpact = 'state source: report_projection · reason: ' + 'dependency-classification-activation-'.repeat(8)
    const longMetric = JSON.stringify({
      key: 'dependency_classification::1', stage: 'dependency_classification',
      evidence: 'unbroken-metric-evidence-'.repeat(10), duration_ms: 278362,
    })
    document.querySelector('main').innerHTML = `
      <div class="sect"><div class="grid2">
        <div><div class="card"><div id="artifacts">
          <table class="bounded-table artifact-table">
            <colgroup><col class="col-annotate"><col class="col-path"><col class="col-origin"><col class="col-touched"><col class="col-bytes"><col class="col-state"><col class="col-impact"></colgroup>
            <thead><tr><th></th><th>Path</th><th>Origin</th><th>Touched by</th><th>Bytes</th><th>On disk</th><th>Absence / impact</th></tr></thead>
            <tbody><tr><td>✎</td><td data-long-path>${longPath}</td><td><span class="tag cyan">producer-attributed (historical)</span></td><td>dependency_classification::1</td><td>21.6 KB</td><td><span class="tag green">present</span></td><td>${longImpact}</td></tr></tbody>
          </table>
        </div></div></div>
        <div>
          <div class="card"><div class="card-hd"><h3>Findings</h3></div><div class="card-bd">
            <table class="bounded-table findings-table">
              <colgroup><col class="col-unit"><col class="col-kind"><col class="col-finding-type"><col class="col-count"><col class="col-artifact"></colgroup>
              <thead><tr><th>Unit</th><th>Kind</th><th>Finding type</th><th>Count</th><th>Artifact</th></tr></thead>
              <tbody><tr><td>campaign_83808155:master-with-a-long-suffix</td><td>scenario</td><td>unknown-finding-type-without-spaces</td><td>0</td><td>${longPath}</td></tr></tbody>
            </table>
          </div></div>
          <div class="card" style="margin-top:16px"><div class="card-hd"><h3>Metrics</h3></div><div class="card-bd">
            <table class="bounded-table metrics-table">
              <colgroup><col class="col-metric"><col class="col-value"></colgroup>
              <tbody><tr><td>longest_stage_with_an_unbroken_suffix</td><td>${longMetric}</td></tr></tbody>
            </table>
          </div></div>
        </div>
      </div></div>`
  })

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport)
    const geometry = await page.evaluate(() => {
      const grid = document.querySelector('.grid2')
      const targets = {
        document: document.documentElement,
        grid,
        leftColumn: grid.children[0],
        rightColumn: grid.children[1],
        artifacts: document.querySelector('.artifact-table'),
        findings: document.querySelector('.findings-table'),
        metrics: document.querySelector('.metrics-table'),
      }
      const path = document.querySelector('[data-long-path]')
      const lineHeight = Number.parseFloat(getComputedStyle(path).lineHeight)
      return {
        targets: Object.fromEntries(Object.entries(targets).map(([name, node]) => [name, {
          clientWidth: node.clientWidth,
          scrollWidth: node.scrollWidth,
        }])),
        pathLines: path.getBoundingClientRect().height / lineHeight,
      }
    })

    for (const [name, size] of Object.entries(geometry.targets)) {
      expect(size.scrollWidth, `${name} overflows at ${viewport.width}px`).toBeLessThanOrEqual(size.clientWidth)
    }
    expect(geometry.pathLines, `path does not wrap at ${viewport.width}px`).toBeGreaterThan(1)
  }
})

// The real L0 shape: the BCIN-8194 row, five skill-variant badges, and all
// eight declared columns. This is the exact row design §3.1 names — desktop
// must show every column with no document scroll, and mobile may scroll only
// inside `.tbl-wrap`, never the document.
test('the real BCIN-8194 L0 row keeps every column bounded and wraps its skills naturally', async ({ page }) => {
  await page.goto(baseUrl)
  await page.evaluate(() => {
    const skills = [
      'qa-plan-orchestrator ×2', 'qa-browser-test ×1', 'qa-plan-orchestrator-static-streamlined-v6 ×1',
      'qa-browser-test-repro ×1', 'qa-plan-orchestrator ×1',
    ]
    document.querySelector('main').innerHTML = `
      <div class="sect"><div class="tbl-wrap">
        <table class="bounded-table l0-table">
          <colgroup>
            <col class="col-dot"><col class="col-feature"><col class="col-skills"><col class="col-runs">
            <col class="col-population"><col class="col-status"><col class="col-notes"><col class="col-gate">
          </colgroup>
          <thead><tr>
            <th></th><th>Feature</th><th>Skills</th><th class="num">Runs</th><th class="num">Population</th>
            <th>Status</th><th>Notes</th><th>Gate</th>
          </tr></thead>
          <tbody><tr>
            <td><span class="dot bad"></span></td>
            <td class="key">BCIN-8194</td>
            <td><div class="skill-badges">${skills.map((label) => `<span class="skill-badge">${label}</span>`).join('')}</div></td>
            <td class="num">5</td>
            <td class="num">5 / 5</td>
            <td><span class="tag green">3 finalized</span><span class="tag">1 in_progress</span><span class="tag">1 abandoned</span></td>
            <td><span class="tag amber">2 notes</span></td>
            <td><span class="tag red">1 gate fail</span></td>
          </tr></tbody>
        </table>
      </div></div>`
  })

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    const geometry = await page.evaluate(() => {
      const wrap = document.querySelector('.tbl-wrap')
      const table = document.querySelector('.l0-table')
      const headers = [...table.querySelectorAll('thead th')]
      const skillsCell = table.querySelector('tbody td:nth-child(3)')
      const badges = [...table.querySelectorAll('.skill-badge')]
      return {
        doc: { scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth },
        wrap: { scrollWidth: wrap.scrollWidth, clientWidth: wrap.clientWidth },
        wrapRect: wrap.getBoundingClientRect(),
        tableRect: table.getBoundingClientRect(),
        headers: headers.map((header) => {
          const style = getComputedStyle(header)
          const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
          return {
            text: header.textContent,
            rect: header.getBoundingClientRect(),
            clientWidth: header.clientWidth,
            scrollWidth: header.scrollWidth,
            contentLines: (header.clientHeight - padding) / Number.parseFloat(style.fontSize),
            overflowWrap: style.overflowWrap,
            wordBreak: style.wordBreak,
          }
        }),
        gateRect: headers[7].getBoundingClientRect(),
        skillsCellRect: skillsCell.getBoundingClientRect(),
        skillsCellLineHeight: Number.parseFloat(getComputedStyle(skillsCell).lineHeight) || 16,
        badgeSizes: badges.map((b) => ({
          scrollWidth: b.scrollWidth, clientWidth: b.clientWidth, scrollHeight: b.scrollHeight, clientHeight: b.clientHeight,
        })),
      }
    })

    // Common to both viewports: the document itself never scrolls sideways,
    // every declared header keeps a positive bounded box, and no skill badge
    // is clipped or forced to scroll within itself.
    expect(geometry.doc.scrollWidth, `document scrolls sideways at ${viewport.width}px`).toBe(geometry.doc.clientWidth)
    expect(geometry.headers, `expected 8 header cells at ${viewport.width}px`).toHaveLength(8)
    for (const header of geometry.headers) expect(header.rect.width, `header has no width at ${viewport.width}px`).toBeGreaterThan(0)
    for (const badge of geometry.badgeSizes) {
      expect(badge.scrollWidth, `a skill badge overflows itself at ${viewport.width}px`).toBeLessThanOrEqual(badge.clientWidth)
      expect(badge.scrollHeight, `a skill badge clips itself at ${viewport.width}px`).toBeLessThanOrEqual(badge.clientHeight)
    }

    if (viewport.width === 1440) {
      // Desktop: the table sits fully inside its wrapper — no header spills
      // out to the right — and headers do not overlap each other.
      expect(geometry.tableRect.right, 'table right edge escapes .tbl-wrap').toBeLessThanOrEqual(geometry.wrapRect.right + 0.5)
      expect(geometry.tableRect.left, 'table left edge escapes .tbl-wrap').toBeGreaterThanOrEqual(geometry.wrapRect.left - 0.5)
      const sorted = geometry.headers.map(({ rect }) => rect).sort((a, b) => a.left - b.left)
      for (let index = 1; index < sorted.length; index += 1) {
        expect(sorted[index].left, 'two header cells overlap').toBeGreaterThanOrEqual(sorted[index - 1].right - 0.5)
      }
      expect(geometry.gateRect.right, 'Gate spills past the wrapper').toBeLessThanOrEqual(geometry.wrapRect.right + 0.5)
      // Five badges do not fit on one line at desktop width — the Skills
      // cell must grow taller than a single computed line to hold them.
      expect(geometry.skillsCellRect.height, 'Skills cell stayed one line').toBeGreaterThan(geometry.skillsCellLineHeight)
    } else {
      // Mobile: the wrapper, not the document, owns the horizontal scroll.
      // Header words must remain intact rather than stacking one letter per
      // line under the generic bounded-cell `overflow-wrap:anywhere` rule.
      expect(geometry.wrap.scrollWidth, 'mobile L0 wrapper does not expose its horizontal overflow')
        .toBeGreaterThan(geometry.wrap.clientWidth)
      for (const header of geometry.headers.filter(({ text }) => text)) {
        expect(header.wordBreak, `${header.text} breaks inside words`).toBe('normal')
        expect(header.overflowWrap, `${header.text} uses character-level emergency wrapping`).toBe('normal')
        expect(header.scrollWidth, `${header.text} is clipped inside its track`).toBeLessThanOrEqual(header.clientWidth)
        expect(header.contentLines, `${header.text} is letter-stacked vertically`).toBeLessThanOrEqual(2.5)
      }
    }
  }
})
