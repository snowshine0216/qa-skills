// @vitest-environment jsdom
// Legend colours of the Formal verification visuals (SPEC-scorecard-formal-tab §4): within one figure no two
// series look the same, in either theme. Each legend swatch's look is resolved from formal.css (its classes'
// fill, stroke, background and border, with the theme's custom properties), so a shared colour, a shared
// pattern or two solid fills too close to tell apart (CIELAB ΔE < 10) fails here.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { formalTlaVisual } from '../../../ui/js/render/formalTla.js'
import { formalPbtVisual } from '../../../ui/js/render/formalPbt.js'
import { formalCostVisual } from '../../../ui/js/render/formalCost.js'
import { formalBaseVisual } from '../../../ui/js/render/formalBase.js'
import { formalHeatmapVisual } from '../../../ui/js/render/formalHeatmap.js'
import { formalRuleBoardVisual } from '../../../ui/js/render/formalRuleBoard.js'
import { formalLedger } from './formalLedger.mjs'
import { FIXTURES } from '../readers/formal/fixtureRoot.mjs'

const CSS = readFileSync(join(resolve(FIXTURES, '..', '..', '..', '..'), 'ui', 'styles', 'formal.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

const blockVars = (selector) => {
  const at = CSS.indexOf(`${selector} {`)
  const body = CSS.slice(at, CSS.indexOf('}', at))
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}
const THEMES = { dark: blockVars(':root'), light: { ...blockVars(':root'), ...blockVars(':root[data-theme="light"]') } }
const PROPS = ['fill', 'stroke', 'background-color', 'background', 'border']

// The declarations every rule gives one class (rules that name only that class, alone or with an element).
const declarationsOf = (cls) => [...CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  .filter((m) => m[1].split(',').map((s) => s.trim()).some((sel) => new RegExp(`^(rect|i)?\\.${cls}$`).test(sel) || new RegExp(`^(rect|i)?\\.[\\w-]+\\.${cls}$|^(rect|i)?\\.${cls}\\.[\\w-]+$`).test(sel)))
  .flatMap((m) => [...m[2].matchAll(/([\w-]+):\s*([^;]+)/g)].map((d) => [d[1], d[2].trim()]))
  .filter(([prop]) => PROPS.includes(prop))

const resolveVars = (value, vars) => value.replace(/var\((--[\w-]+)\)/g, (_, name) => vars[name] ?? name)
const lookOf = (classes, vars) => classes.flatMap(declarationsOf).map(([p, v]) => `${p}:${resolveVars(v, vars)}`).sort().join(';')
const solidFill = (classes, vars) => {
  const decls = classes.flatMap(declarationsOf)
  const fills = decls.filter(([p]) => p === 'fill').map(([, v]) => resolveVars(v, vars))
  return fills.length === 1 && /^#[0-9a-f]{6}$/i.test(fills[0]) && !decls.some(([p]) => p === 'background') ? fills[0] : null
}

const hex2lab = (hex) => {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255))
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29)
  const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map(f)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
const deltaE = (a, b) => Math.hypot(...hex2lab(a).map((v, i) => v - hex2lab(b)[i]))

const body = apiResponse('/api/functions', new URLSearchParams(), formalLedger(), '2026-11-30').body
const formal = body.functions.find((f) => f.id === 'formal-verification').formal
const FIGURES = { tla: formalTlaVisual, pbt: formalPbtVisual, cost: formalCostVisual, base: formalBaseVisual, heatmap: formalHeatmapVisual, rules: formalRuleBoardVisual }

const legendSeries = (html) => {
  const host = document.createElement('div')
  host.innerHTML = html
  return [...host.querySelectorAll('.fv-legend li')].map((li) => ({
    label: li.textContent.trim(),
    classes: [...li.querySelector('.fv-swatch').classList].filter((c) => c !== 'fv-swatch'),
  }))
}

describe.each(Object.keys(FIGURES))('the %s figure legend', (name) => {
  const series = legendSeries(FIGURES[name](formal))

  it.each(Object.keys(THEMES))('no two series share a look in the %s theme', (theme) => {
    const looks = series.map((s) => [s.label, lookOf(s.classes, THEMES[theme])])
    looks.forEach(([label, look]) => expect(look, `${label} has no colour rule`).not.toBe(''))
    const seen = looks.reduce((acc, [label, look]) => ({ ...acc, [look]: [...(acc[look] ?? []), label] }), {})
    expect(Object.values(seen).filter((labels) => labels.length > 1)).toEqual([])
  })

  it.each(Object.keys(THEMES))('solid series are far enough apart to tell (ΔE ≥ 10) in the %s theme', (theme) => {
    const solids = series.map((s) => [s.label, solidFill(s.classes, THEMES[theme])]).filter(([, hex]) => hex)
    const close = solids.flatMap(([a, x], i) => solids.slice(i + 1).filter(([, y]) => deltaE(x, y) < 10).map(([b, y]) => `${a} ${x} vs ${b} ${y}: ΔE ${deltaE(x, y).toFixed(1)}`))
    expect(close).toEqual([])
  })
})
