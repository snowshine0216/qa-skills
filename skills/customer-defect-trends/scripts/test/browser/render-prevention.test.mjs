import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { projectQuantitative } from '../../lib/projection/quantitative.mjs'
import { renderDrawer } from '../../../static/render-drawer.mjs'
import { renderPrevention, renderPreventionDetail } from '../../../static/render-prevention.mjs'
import { renderShell } from '../../../static/render-shell.mjs'
import { fixturePrevention, PREVENTION_COSTS } from './fixtures/quantitative.mjs'

const STATIC_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../static')
const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+/
const FORBIDDEN_LABEL = /\beffective\b|\bprevented\b/i
const lineCount = (name) => readFileSync(join(STATIC_ROOT, name), 'utf8').split('\n').length

const bundle = fixturePrevention()
const payload = projectQuantitative({ prevention: bundle }).prevention
const recOf = (actionId) => payload.recommendations.find((row) => row.actionId === actionId)
const cardOf = (html, actionId) =>
  html.match(new RegExp(`data-action-id="${actionId}"[\\s\\S]*?</button>`))?.[0] ?? ''

const managerHtml = (preventionHtml) => renderShell({
  strip: '',
  split: 'escalated',
  ranks: '<section data-rank="deliverySurface"><h2>Delivery surface ranking</h2></section>',
  releases: '',
  rca: '<section data-rca></section>',
  metrics: '<section data-metrics></section>',
  findings: '<section data-findings></section>',
  prevention: preventionHtml,
  drawer: '',
})

describe('fixture prevention bundle', () => {
  it('QNT-15/16 engine copy: active wait, repair, exposure, retire, and one-active-trial', () => {
    expect(payload.trial.activeId).toBe('prev-active')
    expect(payload.trial.backlogIds).toEqual(expect.arrayContaining([
      'prev-repair', 'prev-waiting', 'prev-exposure', 'prev-withdrawn',
    ]))
    expect(recOf('prev-active')).toMatchObject({
      decision: 'wait-for-evidence',
      automaticReleaseClearance: false,
    })
    expect(recOf('prev-active').unmetConditions.map((row) => row.code)).toEqual([
      'verification-not-verified',
    ])
    expect(recOf('prev-repair').decision).toBe('prioritize-evidence-repair')
    expect(recOf('prev-waiting').unmetConditions.map((row) => row.code)).toEqual([
      'one-active-trial',
    ])
    expect(recOf('prev-exposure')).toMatchObject({
      decision: 'wait-for-evidence',
      costs: PREVENTION_COSTS,
      completionIsNotBenefit: true,
    })
    expect(recOf('prev-exposure').unmetConditions.map((row) => row.code)).toEqual([
      'insufficient-exposure',
    ])
    expect(recOf('prev-exposure').effectiveness.label).toBe('inconclusive')
    expect(recOf('prev-withdrawn').decision).toBe('retire-control')
    const withdrawn = bundle.actions.find((row) => row.actionId === 'prev-withdrawn')
    expect(withdrawn.history).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'withdrawal', reason: 'contradictory-replay' }),
    ]))
    expect(JSON.stringify(bundle)).not.toMatch(LEAKAGE)
    expect(JSON.stringify(payload)).not.toMatch(LEAKAGE)
  })
})

describe('renderPrevention', () => {
  it('cards show action state verification trial and effectiveness as separate labels', () => {
    const html = renderPrevention(payload)
    const approved = cardOf(html, 'prev-waiting')
    const implemented = cardOf(html, 'prev-exposure')
    const withdrawn = cardOf(html, 'prev-withdrawn')

    expect(approved).toMatch(/data-action-state="approved"/)
    expect(approved).toMatch(/data-verification-status="unverified"/)
    expect(approved).toMatch(/data-trial-status="backlog"/)
    expect(approved).toMatch(/data-effectiveness="not-evaluable"/)
    expect(implemented).toMatch(/data-action-state="implemented"/)
    expect(implemented).toMatch(/data-verification-status="verified"/)
    expect(implemented).toMatch(/data-trial-status="backlog"/)
    expect(implemented).toMatch(/data-effectiveness="inconclusive"/)
    expect(withdrawn).toMatch(/data-action-state="withdrawn"/)
    expect(withdrawn).toMatch(/data-verification-status="unverified"/)
    expect(withdrawn).toMatch(/data-trial-status="backlog"/)
    expect(withdrawn).toMatch(/data-effectiveness="not-evaluable"/)
    expect(html).not.toMatch(/\bproven\b|\beffective\b/i)
  })

  it('QNT-14 sole-user self-review is not independent audit and never auto-clears a release', () => {
    const html = renderPrevention(payload)
    expect(html).toMatch(/data-prevention/)
    expect(html).toMatch(/Preventive actions/)
    expect(html).toMatch(/self-review is not independent audit/i)
    expect(html).toMatch(/Automatic release clearance: no/)
    expect(html).not.toMatch(/independent audit satisfied|independent-audit satisfied/i)
    expect(html).not.toMatch(/Automatic release clearance: yes/)
    expect(html).not.toMatch(/Clear release/)
    expect(html).not.toMatch(FORBIDDEN_LABEL)
  })

  it('QNT-15 one active trial plus backlog, unmet codes, withdrawn history retained, completion not labelled effective', () => {
    const html = renderPrevention(payload)
    const active = cardOf(html, 'prev-active')
    const repair = cardOf(html, 'prev-repair')
    const waiting = cardOf(html, 'prev-waiting')
    const withdrawn = cardOf(html, 'prev-withdrawn')
    expect(active).toMatch(/data-decision="wait-for-evidence"/)
    expect(active).toMatch(/Wait for evidence/)
    expect(active).toMatch(/Active trial/)
    expect(active).toMatch(/data-unmet-code="verification-not-verified"/)
    expect(repair).toMatch(/data-decision="prioritize-evidence-repair"/)
    expect(repair).toMatch(/Backlog|Evidence repair/)
    expect(repair).not.toMatch(/Active trial|preventive-control trial/i)
    expect(waiting).toMatch(/data-unmet-code="one-active-trial"/)
    expect(waiting).toMatch(/Backlog/)
    expect(withdrawn).toMatch(/data-decision="retire-control"/)
    expect(html).toMatch(/Completion is not customer benefit/)
    expect(html).not.toMatch(FORBIDDEN_LABEL)
    const detail = renderPreventionDetail({
      ...bundle.dossiers.find((row) => row.actionId === 'prev-withdrawn'),
      recommendation: recOf('prev-withdrawn'),
    })
    expect(detail).toMatch(/contradictory-replay/)
    expect(detail).toMatch(/data-history/)
    expect(bundle.actions.find((row) => row.actionId === 'prev-withdrawn').history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'withdrawal', reason: 'contradictory-replay' }),
      ]),
    )
  })

  it('QNT-16 insufficient-exposure card is wait-for-evidence / inconclusive with costs and no causal savings', () => {
    const html = renderPrevention(payload)
    const exposure = cardOf(html, 'prev-exposure')
    expect(exposure).toMatch(/data-decision="wait-for-evidence"/)
    expect(exposure).toMatch(/data-unmet-code="insufficient-exposure"/)
    expect(exposure).toMatch(/data-effectiveness="inconclusive"/)
    expect(exposure).toMatch(/inconclusive/)
    expect(exposure).toMatch(/executionTime/)
    expect(exposure).toMatch(/>4</)
    expect(exposure).toMatch(/falseAlarms/)
    expect(exposure).toMatch(/maintenance/)
    expect(exposure).toMatch(/reviewDelay/)
    expect(exposure).not.toMatch(/causal savings|causal-savings/i)
    expect(html).not.toMatch(/causal savings|causal-savings/i)
    expect(html).not.toMatch(FORBIDDEN_LABEL)
  })

  it('manager HTML has no overlay-accept / Accept overlay and leaks no customer tokens in the prevention region', () => {
    const prevention = renderPrevention(payload)
    const html = managerHtml(prevention)
    expect(html).not.toMatch(/overlay-accept|Accept overlay/)
    expect(html).not.toMatch(/Clear release/)
    const region = html.match(/data-prevention[\s\S]*?<\/section>/)?.[0] ?? ''
    expect(region).toMatch(/data-prevention/)
    expect(region).not.toMatch(LEAKAGE)
    expect(prevention).not.toMatch(LEAKAGE)
    expect(readFileSync(join(STATIC_ROOT, 'index.html'), 'utf8')).toMatch(/prevention\.css/)
  })

  it('places prevention in main after findings and keeps Delivery as the first main h2', () => {
    const html = managerHtml(renderPrevention(payload))
    const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? ''
    expect(main.indexOf('Delivery surface')).toBeGreaterThan(-1)
    expect(main.indexOf('Delivery surface')).toBeLessThan(main.indexOf('data-rca'))
    expect(main.indexOf('data-findings')).toBeGreaterThan(main.indexOf('data-metrics'))
    expect(main.indexOf('data-prevention')).toBeGreaterThan(main.indexOf('data-findings'))
  })

  it('renders nothing when prevention is absent so unlabeled pages stay quiet', () => {
    expect(renderPrevention(null)).toBe('')
    expect(renderPrevention(undefined)).toBe('')
    expect(renderPrevention({})).toBe('')
    expect(renderPrevention({ recommendations: [] })).toBe('')
  })
})

describe('renderPreventionDetail', () => {
  it('shows verification kind/status, unmet conditions, costs, and no clearance control', () => {
    const html = renderPreventionDetail({
      ...bundle.dossiers.find((row) => row.actionId === 'prev-exposure'),
      recommendation: recOf('prev-exposure'),
    })
    expect(html).toMatch(/detection-replay/)
    expect(html).toMatch(/verified/)
    expect(html).toMatch(/data-unmet-code="insufficient-exposure"/)
    expect(html).toMatch(/executionTime/)
    expect(html).toMatch(/Automatic release clearance: no/)
    expect(html).not.toMatch(/Clear release|Accept overlay|overlay-accept/)
    expect(html).not.toMatch(FORBIDDEN_LABEL)
    expect(html).not.toMatch(LEAKAGE)
  })
})

describe('prevention drawer', () => {
  it('renders a prevention dossier without accept or clearance controls', () => {
    const html = renderDrawer({
      open: true,
      kind: 'prevention',
      prevention: {
        ...bundle.dossiers.find((row) => row.actionId === 'prev-withdrawn'),
        recommendation: recOf('prev-withdrawn'),
      },
    })
    expect(html).toMatch(/retire-control|Retire control/)
    expect(html).toMatch(/contradictory-replay/)
    expect(html).toMatch(/self-review/)
    expect(html).not.toMatch(/overlay-accept|Accept overlay|Clear release/)
    expect(html).not.toMatch(LEAKAGE)
  })
})

describe('prevention module size', () => {
  it('keeps prevention render modules under 200 lines', () => {
    for (const file of ['render-prevention.mjs', 'prevention.css', 'app.js', 'manager-events.mjs']) {
      expect(lineCount(file), file).toBeLessThanOrEqual(200)
    }
  })
})
