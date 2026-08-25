import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderAutomationPlan } from '../../lib/plan/renderAutomationPlan.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const skillRoot = resolve(here, '..', '..', '..')
const BIND_FIXTURE = JSON.parse(
  readFileSync(join(here, '..', 'bind', 'fixtures', 'valid-bind-map.json'), 'utf8'),
)
const AUTHORING_TARGETS_DOC = resolve(skillRoot, 'references', 'authoring-targets.md')

const GUIDS = Object.freeze([
  '0123456789ABCDEF0123456789ABCDEF',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
])

const HEADINGS = Object.freeze([
  'Environment',
  'Selected TCs',
  'Skips',
  'Object binds',
  'Authoring targets',
  'Local-green command',
  'CI identity',
  'Tradeoffs',
  'Out of scope',
])

const PLAN_INPUT = Object.freeze({
  feature: 'BCED-5250',
  env: 'u6btx',
  envUrl: 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/',
  automationUser: 'eligible',
  ineligibleUser: 'hidden',
  requireIneligibleUser: true,
  bindMap: BIND_FIXTURE,
})

const render = (overrides = {}) => renderAutomationPlan({ ...PLAN_INPUT, ...overrides })

const dashBullets = (text) =>
  text.split('\n').filter((line) => line.startsWith('- '))

describe('renderAutomationPlan headings', () => {
  it('emits standing-schema headings in ticket 14 / prototype order', () => {
    const markdown = render()
    const found = [...markdown.matchAll(/^## (.+)$/gm)].map((match) => match[1])
    const normalized = found.map((heading) => HEADINGS.find((name) => heading.includes(name)))
    expect(normalized).toEqual(HEADINGS)
  })

  it('awaits --approve-plan on the status line', () => {
    const markdown = render()
    expect(markdown).toMatch(/^# Automation plan — BCED-5250 Tracer$/m)
    expect(markdown).toContain('Feature: `BCED-5250`')
    expect(markdown).toContain('Suite: Tracer (`itemInfoDescription`)')
    expect(markdown).toContain('QA plan: `qa_plan_final.md` (this run)')
    expect(markdown).toContain('Status: awaiting `--approve-plan`')
  })
})

describe('renderAutomationPlan selected TCs', () => {
  it('writes the tracer five as a pipe table with the standing columns', () => {
    const markdown = render()
    expect(markdown).toContain('| Prefix | XML id | Maps | Spec | User | Bind roles | Why |')
    expect(markdown).toContain(
      '| `[BCED-5250_01]` | `BCED-5250_01` | scenario-01 P0 | `ItemInfo_Description.spec.js` | eligible | `homeDashboard` | Home add Dashboard description; Authoring stays closed |',
    )
    expect(markdown).toContain(
      '| `[BCED-5250_02]` | `BCED-5250_02` | scenario-08 P0 | `ItemInfo_Description.spec.js` | eligible | `homeReport` | Home edit Report description |',
    )
    expect(markdown).toContain(
      '| `[BCED-5250_03]` | `BCED-5250_03` | scenario-09 P0 | `ItemInfo_Description.spec.js` | eligible | `folderDocument`, `folderPath` | Folder add Document description |',
    )
    expect(markdown).toContain(
      '| `[BCED-5250_04]` | `BCED-5250_04` | scenario-04 P0 | `ItemInfo_Description.spec.js` | eligible | `folderReport`, `folderPath` | Folder edit Report description + Description column refresh |',
    )
    expect(markdown).toContain(
      '| `[BCED-5250_05]` | `BCED-5250_05` | scenario-26 P0 | `ItemInfo_Description_Privilege.spec.js` | ineligible | `homeDashboard`, `folderDocument`, `folderPath` | Hide Add/Edit description (and Home Rename). QBT blocked (user missing); still author |',
    )
  })

  it('restores description TCs in afterEach and leaves the protocol out of this plan', () => {
    const afterTable = render().split('## Selected TCs')[1].split('## Skips')[0]
    expect(afterTable).toContain(
      'Each description TC restores the object description in `afterEach` (restore protocol is not this plan).',
    )
  })
})

describe('renderAutomationPlan binds and secrets', () => {
  it('shows bind-map display names and folderPath strings, never fixture GUIDs', () => {
    const markdown = render()
    expect(markdown).toContain('Home Dashboard')
    expect(markdown).toContain('Home Report')
    expect(markdown).toContain('Folder Document')
    expect(markdown).toContain('Folder Report')
    expect(markdown).toContain('Automation Project')
    expect(markdown).toContain('`["Shared Reports"]`')
    expect(markdown).toContain('Source of truth is this run’s `bind_map.json`. This plan **does not store GUIDs**.')
    expect(markdown).toContain('`[BCED-5250_01]` Home add; `[BCED-5250_05]` privilege Home')
    expect(markdown).toContain('Folder TCs (`openFolderByPath`)')
    for (const guid of GUIDS) {
      expect(markdown).not.toContain(guid)
    }
    expect(markdown).not.toMatch(/"id"\s*:/)
  })

  it('mentions password only as the empty CLI flag, and never users.json or a CI job name', () => {
    const markdown = render()
    const windows = [...markdown.matchAll(/password/gi)].map((match) => {
      const at = match.index
      return markdown.slice(Math.max(0, at - 48), at + 48)
    })
    expect(windows.length).toBeGreaterThan(0)
    for (const window of windows) {
      const emptyFlag = window.includes('--params.credentials.password=')
      const emptyRow = /Password\s*\|\s*empty CLI flag/.test(window)
      expect(emptyFlag || emptyRow, window).toBe(true)
    }
    expect(markdown).toContain('--params.credentials.password=')
    expect(markdown).not.toContain('users.json')
    expect(markdown).not.toMatch(/LibraryWeb_/)
    expect(markdown).not.toMatch(/--ci-job\s+\S/)
  })
})

describe('renderAutomationPlan environment and local-green', () => {
  it('interpolates envUrl and automationUser into the local-green command', () => {
    const markdown = render({
      envUrl: 'https://example.test/MicroStrategyLibrary/',
      automationUser: 'alice',
    })
    expect(markdown).toContain(
      'HEADLESS=1 npm run regression --',
    )
    expect(markdown).toContain('--xml=specs/regression/config/ItemInfo_Description.config.xml')
    expect(markdown).toContain('--baseUrl=https://example.test/MicroStrategyLibrary/')
    expect(markdown).toContain('--params.credentials.username=alice')
    expect(markdown).toContain('--params.credentials.password=')
  })

  it('puts the ineligible username in Environment iff requireIneligibleUser is true', () => {
    const required = render()
    const envRequired = required.split('## Selected TCs')[0]
    expect(envRequired).toContain('Automation ineligible user')
    expect(envRequired).toContain('`hidden`')

    const omitted = render({ requireIneligibleUser: false })
    const envOmitted = omitted.split('## Selected TCs')[0]
    expect(envOmitted).not.toContain('Automation ineligible user')
    expect(envOmitted).not.toContain('`hidden`')
    expect(envOmitted).not.toContain('--ineligible-user')
  })
})

describe('renderAutomationPlan authoring targets', () => {
  it('emits Authoring-targets bullets equal to references/authoring-targets.md', () => {
    const markdown = render()
    const planSection = markdown.split('## Authoring targets')[1].split('## Local-green command')[0]
    const doc = readFileSync(AUTHORING_TARGETS_DOC, 'utf8')
    expect(dashBullets(planSection)).toEqual(dashBullets(doc))
    expect(planSection).toContain('ItemInfo_Description.config.xml')
    expect(planSection).toContain('objects.js')
    expect(planSection).toContain('users.js')
    expect(planSection).toContain('ItemInfo_Description.spec.js')
    expect(planSection).toContain('ItemInfo_Description_Privilege.spec.js')
    expect(planSection).toContain('InfoWindow.js')
    expect(planSection).toContain('ListView.js')
    expect(planSection).toContain('BCED-5250-item-info-description')
  })

  it('identifies CI by ConfigFile, empty tcList, and the WDIO branch — not a job name', () => {
    const markdown = render()
    const section = markdown.split('## CI identity')[1].split('## Tradeoffs')[0]
    expect(section).toContain('ConfigFile=ItemInfo_Description.config.xml')
    expect(section).toMatch(/empty `tcList`/)
    expect(section).toContain('BCED-5250-item-info-description')
    expect(section).not.toMatch(/LibraryWeb_/)
  })
})
