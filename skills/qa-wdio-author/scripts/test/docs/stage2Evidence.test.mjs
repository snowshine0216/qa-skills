import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENV_URLS } from '../../lib/cli/envMap.mjs'
import { bindHaltMarkdown, formatBindHalt } from '../../lib/halt/bindHalt.mjs'
import { renderAutomationPlan } from '../../lib/plan/renderAutomationPlan.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const EVIDENCE_DIR = resolve(SKILL_ROOT, '../../docs/evidence/qa-wdio-author-generic-v2/s2')
const PQ2SM_URL = 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'

export function expectedBcin9122Plan() {
  return renderAutomationPlan({
    contract: loadContractFixture('tc-shape'),
    task: {
      env: 'pq2sm',
      env_url: PQ2SM_URL,
      automation_user: 'tqmsuser',
    },
    parsed: { feature: 'BCIN-9122' },
  })
}

export function expectedDynamicHaltBind() {
  return bindHaltMarkdown(
    formatBindHalt({
      feature: 'FEAT-SYN',
      runId: 'evidence',
      errors: ['--bind-map is required (no default)'],
    }),
    { requirements: loadContractFixture('prose-shape').binding_requirements },
  )
}

describe('Stage 2 eyeball evidence', () => {
  it('E1 equals renderAutomationPlan for the SQL View contract', () => {
    const committed = readFileSync(resolve(EVIDENCE_DIR, 'bcin-9122-automation-plan.md'), 'utf8')
    expect(committed).toBe(expectedBcin9122Plan())
    expect(committed).toContain('TC81200_1')
    expect(committed).toContain('reportSqlView.config.xml')
    expect(committed).toContain('pq2sm')
    expect(committed).toContain(ENV_URLS.pq2sm)
    expect(committed).toContain('tqmsuser')
    expect(committed).toMatch(/\*\*none\*\*/)
    expect(committed).not.toMatch(/item-description/i)
    expect(committed).not.toMatch(/BCED/)
    expect(committed).not.toMatch(/ItemInfo/)
  })

  it('E2 equals bindHaltMarkdown for prose-shape declared keys only', () => {
    const committed = readFileSync(resolve(EVIDENCE_DIR, 'dynamic-halt-bind.md'), 'utf8')
    expect(committed).toBe(expectedDynamicHaltBind())
    expect(committed).toContain('targetFolder')
    expect(committed).toContain('folderPath')
    expect(committed).not.toContain('homeDashboard')
    expect(committed).not.toMatch(/Home\/Folder/)
    expect(committed).not.toMatch(/password/i)
    expect(committed).not.toContain('username')
  })
})
