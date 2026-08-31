import { expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../../lib/env.mjs'
import {
  authorPausedFixture, failedFixture, finalizedFixture, haltedFixture, plannerPausedFixture,
} from './lifecycle.mjs'
import { v1ResumeFixture, v2RevisionFixture } from './revision.mjs'
import { FEATURE, seedRun, V2_STAGES } from './seed.mjs'

export const SKILL = 'qa-wdio-author'
export const SCREEN_DIR = join(
  resolveMainWorktreeRoot({ allowFallback: true }),
  'output/playwright/qa-wdio-author-generic-v2',
)
export const RUNS = Object.freeze({
  planner: '20260826T100000Z-planner',
  author: '20260826T100000Z-author',
  final: '20260826T100000Z-final',
  halted: '20260826T100000Z-halted',
  failed: '20260826T100000Z-failed',
  v2Revision: '20260831T120000Z-v2-rev',
  v1Resume: '20260831T120000Z-v1-resume',
})
const DUMMY = Object.freeze({
  analyzePrompt: 'dummy analyze prompt — no secrets\n',
  analyzeOut: '{"ok":true}\n',
  authorPrompt: 'dummy author prompt — no secrets\n',
  authorOut: 'describe("FEAT-V2", () => {})\n',
})

export function laterThan(stage) {
  return V2_STAGES.slice(V2_STAGES.indexOf(stage) + 1)
}

export function screenPath(name) {
  return join(SCREEN_DIR, name)
}

export const noDocumentOverflow = (page) => page.evaluate(() => {
  const clientWidth = document.documentElement.clientWidth
  const clippedByAncestor = (node) => {
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(parent).overflowX)) return true
    }
    return false
  }
  return {
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth,
    overflowers: [...document.querySelectorAll('body *')]
      .filter((node) => node.getBoundingClientRect().right > clientWidth + 1 && !clippedByAncestor(node))
      .slice(0, 8)
      .map((node) => `${node.tagName.toLowerCase()}.${node.className}:${node.textContent.trim().slice(0, 80)}`),
  }
})

function writeSidecar(runDir, relative, text) {
  const full = join(runDir, relative)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, text, 'utf8')
}

export function seedWithSidecars(root, { runId, fixture, sidecars = {} }) {
  const runDir = join(root, 'output', SKILL, FEATURE, 'runs', runId)
  mkdirSync(runDir, { recursive: true })
  seedRun(root, { runId, ...fixture({ runId, runDir }) })
  for (const [relative, text] of Object.entries(sidecars)) writeSidecar(runDir, relative, text)
  return runDir
}

export function seedV2BrowserRuns(root) {
  seedWithSidecars(root, {
    runId: RUNS.planner, fixture: plannerPausedFixture,
    sidecars: { 'ledger/automation_contract.draft.json.prompt.txt': DUMMY.analyzePrompt },
  })
  seedWithSidecars(root, {
    runId: RUNS.author, fixture: authorPausedFixture,
    sidecars: { 'work/spec.js.prompt.txt': DUMMY.authorPrompt },
  })
  seedWithSidecars(root, {
    runId: RUNS.final, fixture: finalizedFixture,
    sidecars: {
      'ledger/automation_contract.draft.json.prompt.txt': DUMMY.analyzePrompt,
      'ledger/automation_contract.draft.json': DUMMY.analyzeOut,
      'work/spec.js.prompt.txt': DUMMY.authorPrompt,
      'work/spec.js': DUMMY.authorOut,
    },
  })
  seedWithSidecars(root, { runId: RUNS.halted, fixture: haltedFixture })
  seedWithSidecars(root, { runId: RUNS.failed, fixture: failedFixture })
  seedWithSidecars(root, { runId: RUNS.v2Revision, fixture: v2RevisionFixture })
  seedWithSidecars(root, { runId: RUNS.v1Resume, fixture: v1ResumeFixture })
}

export async function gotoRun(page, baseUrl, runId) {
  await page.goto(`${baseUrl}/#${SKILL}/${FEATURE}/${runId}`)
  await expect(page.getByRole('heading', { name: runId, exact: true })).toBeVisible()
}

export async function openPhase(page, stage) {
  const phase = page.locator(`.ph[data-stage="${stage}"]`)
  await expect(phase).toBeVisible()
  await phase.locator('.ph-hd').click()
  await expect(phase).toHaveClass(/open/)
  return phase
}

export async function expectDispositions(page, stages, disposition) {
  for (const stage of stages) {
    await expect(page.locator(`.ph[data-stage="${stage}"]`)).toHaveAttribute('data-disposition', disposition)
  }
}

export async function expectNoClip(page, width) {
  expect(await noDocumentOverflow(page)).toMatchObject({
    scrollWidth: width, clientWidth: width, overflowers: [],
  })
}
