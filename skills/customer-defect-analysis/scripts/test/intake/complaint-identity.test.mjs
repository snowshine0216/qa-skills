import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assertComplaintIdentityArtifacts } from '../../lib/intake/complaint-identity.mjs'

const temps = []

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'cda-identity-'))
  temps.push(root)
  mkdirSync(join(root, 'analysis'), { recursive: true })
  mkdirSync(join(root, 'ticket'), { recursive: true })
  return root
}

function readJson(path, label) {
  if (!existsSync(path)) throw new Error(`${label} is required before publish`)
  return JSON.parse(readFileSync(path, 'utf8'))
}

afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true })
})

describe('assertComplaintIdentityArtifacts', () => {
  it('fails closed when a named related key has no snapshot file', () => {
    const root = workspace()
    writeFileSync(join(root, 'ticket', 'jira.json'), JSON.stringify({
      key: 'BCDA-11474',
      fields: { attachment: [], description: 'See BCDA-7633' },
    }))
    writeFileSync(join(root, 'analysis', 'complaint-contract.json'), JSON.stringify({
      schemaVersion: 1,
      vizType: { statement: 'Iconic KPI with Date trend', evidence: ['ticket/description.md'] },
      slots: { metrics: ['Cost'], breakBy: [], trend: ['Date'], evidence: ['ticket/description.md'] },
      filtersAndParameters: { statement: 'Hotel date filters from the description', evidence: ['ticket/description.md'] },
      target: { kind: 'information-window', statement: 'Information window for the KPI', evidence: ['ticket/description.md'] },
      customerSymptom: { kind: 'target-opens-empty', statement: 'Information window opens with no data', evidence: ['ticket/description.md'] },
    }))
    writeFileSync(join(root, 'analysis', 'evidence-layers.json'), JSON.stringify({
      schemaVersion: 1, layers: {}, conflicts: [],
    }))

    expect(() => assertComplaintIdentityArtifacts({
      runRoot: root, analysisDir: join(root, 'analysis'), readJson,
    })).toThrow('named issue key BCDA-7633 requires ticket/related/BCDA-7633.json')
  })
})
