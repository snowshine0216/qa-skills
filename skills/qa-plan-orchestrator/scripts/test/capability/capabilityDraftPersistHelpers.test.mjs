// Text-extraction fidelity for the capability-evidence lane (ADR 0025 §4).
//
// `artifactExcerptText` is the ONE definition of "the text the tool-less
// draft-resolver saw": the prompt renderer inlines it and the span validator
// grounds against it. Whatever this loses is lost from BOTH sides at once — so
// a corruption here does not fail loudly, it validates clean and lands in a
// durable knowledge article. These tests pin the two ways it used to corrupt.
import { describe, it, expect } from 'vitest'
import { htmlToText, looksLikeHtml, artifactExcerptText } from '../../lib/capability/capabilityDraftPersistHelpers.mjs'

describe('htmlToText — strips markup without eating prose', () => {
  // The tag-strip pass was /<[^>]+>/g, which treats any `<`..`>` span as a tag.
  // Comparison operators and arrows are ordinary prose in technical docs, and
  // the whole clause between them was deleted with no marker.
  it('keeps prose containing unencoded comparison operators', () => {
    expect(htmlToText('if a < b and c > d then stop')).toBe('if a < b and c > d then stop')
  })

  it('keeps a lone < or > and a spaced arrow', () => {
    expect(htmlToText('rows > 100 is slow')).toBe('rows > 100 is slow')
    expect(htmlToText('latency < 5ms')).toBe('latency < 5ms')
    expect(htmlToText('Report -> Data -> Sort')).toBe('Report -> Data -> Sort')
  })

  it('still strips real tags — opening, closing, self-closing, attributed', () => {
    expect(htmlToText('<p>hello</p>')).toBe('hello')
    expect(htmlToText('<div class="x" data-y="1">hello</div>')).toBe('hello')
    expect(htmlToText('a<br/>b')).toBe('a\nb')
    expect(htmlToText('<!DOCTYPE html><p>body text</p>')).toBe('body text')
  })

  it('still drops non-prose element bodies entirely', () => {
    expect(htmlToText('<p>keep</p><script>var a = 1 < 2;</script>')).toBe('keep')
    expect(htmlToText('<style>.a{color:red}</style><p>keep</p>')).toBe('keep')
  })

  it('still decodes entities, including an ESCAPED angle bracket', () => {
    expect(htmlToText('<p>a &lt; b &amp;&amp; c &gt; d</p>')).toBe('a < b && c > d')
  })

  // Regression pin for the real shape: a doc that mixes tags AND comparisons
  // must keep every word of prose while losing every tag.
  it('keeps comparison prose that sits inside real markup', () => {
    const html = '<html><body><p>Fails when rows < 10 and cols > 3.</p></body></html>'
    expect(htmlToText(html)).toBe('Fails when rows < 10 and cols > 3.')
  })
})

describe('looksLikeHtml — narrow enough to leave Markdown alone', () => {
  // A Confluence Markdown export that merely NAMES a tag was routed through the
  // tag stripper, collapsing its tables and newlines. The function's own
  // comment claimed to be narrow enough that this could not happen.
  it('is false for Markdown that only mentions tag names inline', () => {
    expect(looksLikeHtml('a table describing <body> semantics')).toBe(false)
    expect(looksLikeHtml('the <html> element wraps the document')).toBe(false)
    expect(looksLikeHtml('| col | `<head>` notes |\n| --- | --- |')).toBe(false)
  })

  it('is true for an actual HTML document', () => {
    expect(looksLikeHtml('<!DOCTYPE html>\n<html>\n<head><title>x</title></head>')).toBe(true)
    expect(looksLikeHtml('<!doctype html><html><head></head><body>x</body></html>')).toBe(true)
    expect(looksLikeHtml('<html lang="en">\n<body>text</body>\n</html>')).toBe(true)
  })

  it('is true when a structural tag opens a line after leading whitespace', () => {
    expect(looksLikeHtml('\n  <html>\n  <body>hi</body>\n')).toBe(true)
  })

  // A minified page whose first line starts with a comment has no doctype and
  // no line-opening tag, but it does CLOSE its document tags. Prose that
  // mentions `<html>` essentially never also writes `</html>`.
  it('is true for a minified document that only closes its tags', () => {
    expect(looksLikeHtml('<!-- build 42 --><html lang="en"><body>text</body></html>')).toBe(true)
  })

  it('is still false for prose naming BOTH tags without closing them', () => {
    expect(looksLikeHtml('the <html> element contains <body> and <head>')).toBe(false)
  })

  it('is false for an empty or absent artifact', () => {
    expect(looksLikeHtml('')).toBe(false)
    expect(looksLikeHtml(null)).toBe(false)
    expect(looksLikeHtml(undefined)).toBe(false)
  })
})

describe('artifactExcerptText — routes each artifact to the right treatment', () => {
  it('passes a Markdown export through untouched, tables and newlines intact', () => {
    const md = '# Subscriptions\n\n| mode | note |\n| --- | --- |\n| PDF | uses <body> semantics |\n'
    expect(artifactExcerptText(md)).toBe(md)
  })

  // The space after the newline is the generic tag->space substitution and is
  // pre-existing (verified byte-identical against origin/main). Span matching
  // normalizes newlines and Unicode but not inner spacing, so it is harmless —
  // asserted exactly here so any future change to the substitution is visible.
  it('reduces a real HTML document to its readable text', () => {
    const html = '<!DOCTYPE html>\n<html><body><h1>Title</h1><p>Prose with a < b.</p></body></html>'
    expect(artifactExcerptText(html)).toBe('Title\n Prose with a < b.')
  })
})
