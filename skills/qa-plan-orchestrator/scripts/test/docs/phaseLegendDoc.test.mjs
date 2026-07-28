// S10 finding #9, second half: the committed HTML must actually BE the
// generator's output. buildPhaseLegendRows agreeing with PHASE_ORDER is
// worthless if the published doc is still a hand-edited copy, so this asserts
// the rendered block appears verbatim in the file and that the phases the
// browser sees are exactly PHASE_ORDER.
import { describe, it, expect } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PHASE_ORDER } from '../../lib/workflowState/phaseOrder.mjs'
import { renderPhaseLegendBlock } from '../../lib/docs/phaseLegend.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const WORKFLOW_HTML = resolve(skillRoot, 'docs', 'qa-plan-orchestrator-workflow.html')
const readWorkflowHtml = () => readFileSync(WORKFLOW_HTML, 'utf8')

describe('qa-plan-orchestrator-workflow.html phase legend', () => {
  it('renders one row per PHASE_ORDER phase, in order', () => {
    const document = new JSDOM(readWorkflowHtml()).window.document
    const rendered = [...document.querySelectorAll('[data-phase]')].map((node) => node.getAttribute('data-phase'))
    expect(rendered).toEqual([...PHASE_ORDER])
  })

  it('contains the generator output verbatim, so the doc cannot drift by hand-edit', () => {
    expect(readWorkflowHtml()).toContain(renderPhaseLegendBlock())
  })

  it('documents the three phases the hand-maintained table used to omit', () => {
    const document = new JSDOM(readWorkflowHtml()).window.document
    const byPhase = new Map(
      [...document.querySelectorAll('[data-phase]')].map((node) => [node.getAttribute('data-phase'), node.textContent]),
    )
    for (const phase of ['phase_1_evidence_gathering', 'phase_2_artifact_index', 'phase_7_finalization']) {
      expect(byPhase.get(phase), `${phase} row`).toMatch(/\S/)
    }
  })
})
