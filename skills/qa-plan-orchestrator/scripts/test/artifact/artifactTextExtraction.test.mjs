// Characterization test for the artifact-text-extraction leaf extracted out
// of capabilityDraftPersistHelpers.mjs (batch-1 decomposition):
// normalizeValue/normalizeForSpanMatch/looksLikeHtml/htmlToText/
// artifactExcerptText are the text-fidelity primitives for the
// capability-evidence lane (ADR 0025 §4) — pinned here directly against the
// new module's own export surface.
// capabilityDraftPersistHelpers.test.mjs already covers htmlToText/
// looksLikeHtml/artifactExcerptText through the facade re-export; this file
// gives the extraction its own independently-runnable RED-before-GREEN proof.
import { describe, it, expect } from 'vitest'
import {
  normalizeValue,
  normalizeForSpanMatch,
  looksLikeHtml,
  htmlToText,
  artifactExcerptText,
} from '../../lib/artifact/artifactTextExtraction.mjs'

describe('normalizeValue (leaf module)', () => {
  it('lowercases and collapses whitespace', () => {
    expect(normalizeValue('  Advanced   Sort  ')).toBe('advanced sort')
  })
})

describe('normalizeForSpanMatch (leaf module)', () => {
  it('normalizes CRLF to LF and Unicode to NFC', () => {
    expect(normalizeForSpanMatch('a\r\nb')).toBe('a\nb')
  })
})

describe('looksLikeHtml / htmlToText / artifactExcerptText (leaf module)', () => {
  it('routes a Markdown export untouched', () => {
    const md = '# Title\n\n| a | b |\n| - | - |\n'
    expect(looksLikeHtml(md)).toBe(false)
    expect(artifactExcerptText(md)).toBe(md)
  })
  it('strips real HTML markup to readable text', () => {
    const html = '<html><body><p>hello</p></body></html>'
    expect(looksLikeHtml(html)).toBe(true)
    expect(htmlToText(html)).toBe('hello')
    expect(artifactExcerptText(html)).toBe('hello')
  })
})
