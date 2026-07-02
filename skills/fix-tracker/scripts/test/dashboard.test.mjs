// skills/fix-tracker/scripts/test/dashboard.test.mjs
//
// F3 regression: dashboard.html's card() interpolated f.key / f.waiting_on /
// warSource / trail segments straight into innerHTML with no escaping. Values
// are internally-sourced today (repo names, version strings, Jira keys) but
// there is no defense in depth if a future field carries less-trusted text —
// e.g. a Jira summary containing `<img src=x onerror=...>`.
//
// dashboard.html is a static file with no bundler and the repo has no jsdom
// installed at the root (only nested under skills/qa-plan-orchestrator), so
// rather than add a new dependency mid-task, this extracts the inline
// <script> body from the real shipped file and executes it in Node's
// built-in vm module against a minimal DOM/fetch stub — exercising the exact
// same source the browser runs, without a browser.
import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'

const DASHBOARD_PATH = join(process.cwd(), 'skills/fix-tracker/static/dashboard.html')

function extractInlineScript(html) {
  const m = html.match(/<script>([\s\S]*?)<\/script>/)
  if (!m) throw new Error('no inline <script> found in dashboard.html')
  return m[1]
}

// Minimal fake element: only tracks innerHTML/textContent, enough for the
// dashboard script's DOM surface (getElementById + .innerHTML/.textContent).
function makeElement() {
  return { innerHTML: '', textContent: '' }
}

function makeDom() {
  const elements = {
    board: makeElement(),
    queued: makeElement(),
    'queued-body': makeElement(),
    shipped: makeElement(),
    'shipped-body': makeElement(),
    badge: makeElement(),
  }
  const document = {
    getElementById: (id) => elements[id],
    title: '',
  }
  return { document, elements }
}

function runDashboardScript(snapshot) {
  const script = extractInlineScript(readFileSync(DASHBOARD_PATH, 'utf8'))
    .replace('__REFRESH_SECONDS__', '30')
  const { document, elements } = makeDom()
  const sandbox = {
    document,
    fetch: async () => ({ json: async () => snapshot }),
    setInterval: () => {},
    console,
  }
  vm.createContext(sandbox)
  vm.runInContext(`${script}\nglobalThis.__refresh = refresh;`, sandbox)
  return sandbox.__refresh().then(() => ({ document, elements }))
}

describe('dashboard.html inline script — HTML escaping', () => {
  it('escapes a malicious f.key so it renders as text, not markup', async () => {
    const snapshot = {
      fixes: [{
        key: '<img src=x onerror=alert(1)>',
        column: 'source_fixed',
        hops: [],
      }],
    }
    const { elements } = await runDashboardScript(snapshot)
    expect(elements.board.innerHTML).not.toContain('<img src=x onerror=alert(1)>')
    expect(elements.board.innerHTML).toContain('&lt;img')
  })

  it('escapes waiting_on and version-trail repo/version strings', async () => {
    const snapshot = {
      fixes: [{
        key: 'BCIN-1',
        column: 'source_fixed',
        waiting_on: '<script>evil()</script>',
        hops: [{ repo: 'org/<b>repo</b>', published_version: '1.<i>2</i>.3' }],
      }],
    }
    const { elements } = await runDashboardScript(snapshot)
    expect(elements.board.innerHTML).not.toContain('<script>evil()</script>')
    expect(elements.board.innerHTML).not.toContain('<b>repo</b>')
    expect(elements.board.innerHTML).not.toContain('1.<i>2</i>.3')
  })

  it('escapes the warDrift source label', async () => {
    const snapshot = {
      fixes: [{
        key: 'BCIN-1',
        column: 'built',
        hops: [],
        terminal: { war: { warVersionSource: '<b>envMap</b>' } },
      }],
    }
    const { elements } = await runDashboardScript(snapshot)
    expect(elements.board.innerHTML).not.toContain('<b>envMap</b>')
  })

  it('renders the archived (Recently shipped) strip from snapshot.archived', async () => {
    const snapshot = {
      fixes: [],
      archived: [{ key: 'BCIN-OLD', column: 'built', hops: [
        { repo: 'mstr-modules/react-object-browser', published_version: '3.16.73' },
      ] }],
    }
    const { elements } = await runDashboardScript(snapshot)
    expect(elements['shipped-body'].innerHTML).toContain('BCIN-OLD')
    expect(elements['shipped-body'].innerHTML).toContain('react-object-browser@3.16.73')
  })

  it('shows a placeholder in the shipped strip when archived is empty', async () => {
    const snapshot = { fixes: [], archived: [] }
    const { elements } = await runDashboardScript(snapshot)
    expect(elements['shipped-body'].innerHTML).toContain('none')
  })

  // The terminal war/image build number + version are the whole point of the tracker but
  // card() never printed them — only the hop trail. Surface them on the card.
  it('renders the terminal war + image build numbers and versions', async () => {
    const snapshot = {
      fixes: [{
        key: 'BCIN-8897',
        column: 'built',
        hops: [{ repo: 'mstr-modules/react-object-browser', published_version: '3.16.73' }],
        terminal: {
          war: { number: 33942, result: 'SUCCESS', warVersion: '11.6.0700.01379', warCorrelation: 'ancestry' },
          image: { number: 26596, result: 'SUCCESS', dockerTag: 'm2021-.-11.6.0700.01444', imageCorrelation: 'ancestry' },
        },
      }],
    }
    const { elements } = await runDashboardScript(snapshot)
    const html = elements.board.innerHTML
    expect(html).toContain('33942')
    expect(html).toContain('11.6.0700.01379')
    expect(html).toContain('26596')
    expect(html).toContain('m2021-.-11.6.0700.01444')
  })

  it('escapes terminal version/tag strings (defense in depth)', async () => {
    const snapshot = {
      fixes: [{
        key: 'BCIN-1', column: 'built', hops: [],
        terminal: { war: { number: 1, result: 'SUCCESS', warVersion: '<b>v</b>' }, image: null },
      }],
    }
    const { elements } = await runDashboardScript(snapshot)
    expect(elements.board.innerHTML).not.toContain('<b>v</b>')
  })
})
