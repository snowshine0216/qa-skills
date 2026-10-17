import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OrchestratorSpawnSignal } from "../../lib/spawnAgents.mjs"
import { runPhaseV5Generate } from "../../lib/generator/runPhaseV5Generate.mjs"
import { buildOutlineMarkdown } from "../../lib/outline/outlineMarkdown.mjs"
import { cleanProposal } from "../outline/fixtures.mjs"
import { lensIds } from "../../../benchmarks/dynamic-template-v5/test/fixtures.mjs"
import {
  LIBRARY_REPORT_MATRIX,
  pr1655Row,
  traceabilityTable,
} from "../changeImpact/fixtures/traceabilityTable.mjs"
import { write, writeJson, readJson, liveBrief, livePlan, listTree, productionRunDir, catchSpawn } from "./fixtures/v5Wrap.mjs"

describe('runPhaseV5Generate live wrap', () => {
it('fans a >10-subcategory Core Functional Flows outline out to qa-outline-section-drafter through the spawn manifest (#965)', async () => {
    const featureId = 'WRAP-FANOUT'
    const families = ['jira', 'github']
    const { runDir } = productionRunDir(featureId)
    await catchSpawn(() => runPhaseV5Generate('phase_v5_analyze', featureId, runDir))
    writeJson(join(runDir, 'coverage_brief.json'), liveBrief(featureId, families))
    await expect(runPhaseV5Generate('phase_v5_analyze', featureId, runDir)).resolves.toBeUndefined()
    const cff = Array.from({ length: 11 }, (_, i) => ({ layer: 'Core Functional Flows', title: `Flow ${i + 1}`, intent: 'i', evidence: [] }))
    const outline = buildOutlineMarkdown({ featureId, evidence: [], proposal: cleanProposal({ subcategories: [{ layer: 'EndToEnd', title: 'Journey', intent: 'j', evidence: [] }, ...cff] }) })
    write(join(runDir, 'plan_outline.md'), outline)
    const task = readJson(join(runDir, 'task.json'))
    writeJson(join(runDir, 'task.json'), { ...task, plan_outline: { path: join(runDir, 'plan_outline.md'), sha256: createHash('sha256').update(outline).digest('hex') } })

    const signal = await catchSpawn(() => runPhaseV5Generate('phase_v5_draft', featureId, runDir))
    expect(signal.manifestPath).toBe(join(runDir, 'drafts', 'outline_parts', '.orch-phase_v5_draft-parts-manifest.json'))
    const { requests } = readJson(signal.manifestPath)
    expect(requests).toHaveLength(11)
    expect(new Set(requests.map((r) => r.dispatch.agentName))).toEqual(new Set(['qa-outline-section-drafter']))
    expect(requests.every((r) => r.dispatch.args.output_file.startsWith(join(runDir, 'drafts', 'outline_parts', '')))).toBe(true)
  })

it('does not import recorded verify or compare on the live wrap path', () => {
    const generatorDir = join(dirname(fileURLToPath(import.meta.url)), '../../lib/generator')
    const files = readdirSync(generatorDir).filter((name) => name.endsWith('.mjs'))
    for (const name of files) {
      const source = readFileSync(join(generatorDir, name), 'utf8')
      expect(source, name).not.toMatch(/verification\.mjs|comparison\.mjs|verifyExperiment|compareTrial/)
    }
  })
})
