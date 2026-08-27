import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bindRequirementsPath } from '../../lib/contract/paths.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import {
  deriveBindRequirements,
  writeBindRequirements,
} from '../../lib/bind/bindRequirements.mjs'
import { bindMapKeys, bindMapSkeleton } from '../../lib/bind/bindSkeleton.mjs'

function tcContract() {
  return loadContractFixture('tc-shape')
}

function proseContract() {
  return loadContractFixture('prose-shape')
}

describe('deriveBindRequirements', () => {
  it('returns an empty requirements wrap from the SQL View tc-shape contract', () => {
    const contract = tcContract()
    expect(deriveBindRequirements(contract)).toEqual({ requirements: [] })
  })

  it('returns a canonical copy of prose-shape declared keys', () => {
    const contract = proseContract()
    expect(deriveBindRequirements(contract)).toEqual({
      requirements: [
        { key: 'targetFolder', kind: 'object_id_name' },
        { key: 'folderPath', kind: 'string_array' },
      ],
    })
  })

  it('does not mutate the contract when the copy is mutated', () => {
    const contract = cloneJson(proseContract())
    const before = JSON.stringify(contract)
    const derived = deriveBindRequirements(contract)
    derived.requirements.push({ key: 'extra', kind: 'object_id_name' })
    derived.requirements[0].key = 'mutated'
    expect(JSON.stringify(contract)).toBe(before)
    expect(contract.binding_requirements[0].key).toBe('targetFolder')
  })
})

describe('bindMapKeys and bindMapSkeleton', () => {
  it('emits no keys for empty requirements', () => {
    expect(bindMapKeys([])).toEqual([])
    expect(bindMapSkeleton([])).toEqual({})
  })

  it('emits only declared typed keys for prose-shape', () => {
    const { requirements } = deriveBindRequirements(proseContract())
    expect(bindMapKeys(requirements)).toEqual(['targetFolder', 'folderPath'])
    expect(bindMapSkeleton(requirements)).toEqual({
      targetFolder: { id: '', name: '' },
      folderPath: [''],
    })
  })

  it('does not put credentials or GUID examples on the skeleton', () => {
    const { requirements } = deriveBindRequirements(proseContract())
    const text = JSON.stringify(bindMapSkeleton(requirements))
    expect(text).not.toMatch(/password|username|token/i)
    expect(text).not.toMatch(/[0-9A-Fa-f]{32}/)
  })
})

describe('writeBindRequirements', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-bind-req-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes { requirements: [] } for SQL View tc-shape', async () => {
    const { requirements } = deriveBindRequirements(tcContract())
    await writeBindRequirements(runDir, requirements)
    const dest = bindRequirementsPath(runDir)
    expect(dest).toBe(join(runDir, 'ledger', 'bind_requirements.json'))
    expect(JSON.parse(readFileSync(dest, 'utf8'))).toEqual({ requirements: [] })
  })

  it('writes the wrapped prose-shape array', async () => {
    const { requirements } = deriveBindRequirements(proseContract())
    await writeBindRequirements(runDir, requirements)
    expect(JSON.parse(readFileSync(bindRequirementsPath(runDir), 'utf8'))).toEqual({
      requirements,
    })
  })
})
