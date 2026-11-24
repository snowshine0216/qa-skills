// The committed doc must actually BE the generator's output.
//
// buildStageLegendRows agreeing with TRACE_PIPELINE is worthless if the published
// reference is a hand-edited copy that drifted — a reader trusts the doc, not the
// module. Same guard qa-browser-test puts on reference/stage-legend.md, applied
// here to references/ (plural) per skill-layout.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GENERIC_V2_PIPELINE } from '../../lib/pipeline/stagePipeline.mjs'
import { STAGE_LEGEND_NOTES } from '../../lib/docs/stageLegendNotes.mjs'
import { renderStageLegendBlock } from '../../lib/docs/stageLegend.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const LEGEND_DOC = resolve(skillRoot, 'references', 'stage-legend.md')
const readLegendDoc = () => readFileSync(LEGEND_DOC, 'utf8')

const HALT_STAGES = new Set(['inputs', 'analyze', 'plan', 'bind', 'ci_job'])

describe('references/stage-legend.md', () => {
  it('contains the generator output verbatim, so the doc cannot drift by hand-edit', () => {
    expect(readLegendDoc()).toContain(renderStageLegendBlock())
  })

  it('documents every stage the pipeline runs, in order', () => {
    const documented = readLegendDoc()
      .split('\n')
      .filter((line) => line.startsWith('| `'))
      .map((line) => line.split('|')[1].trim().replaceAll('`', ''))
    expect(documented).toEqual(GENERIC_V2_PIPELINE.map((entry) => entry.stage))
  })
})

describe('STAGE_LEGEND_NOTES ci_job', () => {
  it('names the stored Tester rule so the dashboard explains a Tester halt', () => {
    expect(STAGE_LEGEND_NOTES.ci_job.note).toMatch(/stored Tester is the automation user/)
    expect(STAGE_LEGEND_NOTES.ci_job.note).toMatch(/pins its users/)
  })
})

describe('STAGE_LEGEND_NOTES', () => {
  it('labels A1–A11 in pipeline order and never repeats a stage id', () => {
    GENERIC_V2_PIPELINE.forEach((entry, index) => {
      const { label } = STAGE_LEGEND_NOTES[entry.stage]
      expect(label).toBe(`A${index + 1}`)
      expect(label).not.toBe(entry.stage)
    })
  })

  it('names halt sites only on inputs, analyze, plan, bind, and ci_job', () => {
    for (const entry of GENERIC_V2_PIPELINE) {
      const { note } = STAGE_LEGEND_NOTES[entry.stage]
      const mentionsHalt = /halts?\b/i.test(note)
      expect(mentionsHalt, `${entry.stage} halt mention`).toBe(HALT_STAGES.has(entry.stage))
    }
  })

  it('says --plan-feedback revises and never approves', () => {
    expect(STAGE_LEGEND_NOTES.plan.note).toMatch(/--plan-feedback/)
    expect(STAGE_LEGEND_NOTES.plan.note).toMatch(/revises/)
    expect(STAGE_LEGEND_NOTES.plan.note).toMatch(/never approves/)
  })

  it('freezes whole supplied plans and treats metadata as optional enrichment', () => {
    expect(STAGE_LEGEND_NOTES.inputs.note).toMatch(/whole.*plan|supplied.*plan/i)
    expect(STAGE_LEGEND_NOTES.inputs.note).toMatch(/optional.*metadata/i)
    expect(STAGE_LEGEND_NOTES.analyze.note).toMatch(/planning gap/i)
  })
})

describe('buildStageLegendRows / renderStageLegendBlock', () => {
  it('is deterministic — the doc can be regenerated and diffed', async () => {
    const { renderStageLegendBlock: render } = await import('../../lib/docs/stageLegend.mjs')
    expect(render()).toBe(render())
  })
})
