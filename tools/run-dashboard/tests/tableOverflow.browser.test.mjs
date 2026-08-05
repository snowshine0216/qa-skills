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
