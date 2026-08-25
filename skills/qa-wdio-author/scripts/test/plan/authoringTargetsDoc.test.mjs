// The committed authoring-targets doc must actually BE the generator's output.
//
// Renderer bullets agreeing with a local constant is worthless if the published
// reference is a hand-edited copy that drifted — a reader trusts the doc.
// Same guard stageLegendDoc.test.mjs puts on references/stage-legend.md.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderAuthoringTargetsBlock } from '../../lib/plan/authoringTargets.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const AUTHORING_TARGETS_DOC = resolve(skillRoot, 'references', 'authoring-targets.md')
const readDoc = () => readFileSync(AUTHORING_TARGETS_DOC, 'utf8')

const REQUIRED_PATHS = [
  'ItemInfo_Description.config.xml',
  'objects.js',
  'users.js',
  'ItemInfo_Description.spec.js',
  'ItemInfo_Description_Privilege.spec.js',
  'InfoWindow.js',
  'ListView.js',
]

describe('references/authoring-targets.md', () => {
  it('contains the generator output verbatim, so the doc cannot drift by hand-edit', () => {
    expect(readDoc()).toContain(renderAuthoringTargetsBlock())
  })

  it('lists the ticket 08 tracer paths and WDIO branch', () => {
    const doc = readDoc()
    for (const path of REQUIRED_PATHS) {
      expect(doc, path).toContain(path)
    }
    expect(doc).toContain('BCED-5250-item-info-description')
    expect(doc).toContain('no new POM class')
    expect(doc).toContain('pageBuilder')
    expect(doc).toContain('featureMapping.json')
  })
})

describe('renderAuthoringTargetsBlock', () => {
  it('is deterministic — the doc can be regenerated and diffed', async () => {
    const { renderAuthoringTargetsBlock: render } = await import('../../lib/plan/authoringTargets.mjs')
    expect(render()).toBe(render())
  })
})
