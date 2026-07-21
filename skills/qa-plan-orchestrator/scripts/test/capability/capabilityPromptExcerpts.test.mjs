// The prompt-excerpt budget (ADR 0025 §4). The token ceiling exists for ONE
// reason: the draft-resolver has zero tools, so every byte of evidence must
// arrive inline in a single deliverable prompt. An estimator that undercounts
// therefore defeats the only thing standing between the lane and a prompt no
// subagent can receive.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { estimateTokens, selectPromptExcerpts, promptExcerptsByReceipt, PER_ARTIFACT_MAX_BYTES, TOTAL_MAX_TOKENS } from '../../lib/capability/capabilityPromptExcerpts.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-prompt-excerpts-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

function exportAttempt(n, text) {
  return {
    attempt_id: `att-${n}`, tool: 'confluence-export', argv: ['confluence', 'export', String(n)],
    started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok', query_or_url: String(n),
    result_urls: [], effective_url: null, artifact_id: `att-${n}`,
    artifact: `att-${n}.page.md`, artifact_sha256: sha256(text),
  }
}

// Writes N artifacts of `text` and returns {manifest, fetchRoot}.
function fixture(texts) {
  const fetchRoot = join(dir, 'fetch-root')
  mkdirSync(fetchRoot, { recursive: true })
  const attempts = texts.map((text, i) => {
    const n = i + 2
    writeFileSync(join(fetchRoot, `att-${n}.page.md`), text)
    return exportAttempt(n, text)
  })
  return { manifest: { schema_version: 1, owner: 'orchestrator', attempts }, fetchRoot }
}

describe('estimateTokens — counts the bytes that are actually spent', () => {
  // The per-artifact cap is measured in UTF-8 BYTES, so an estimator reading
  // UTF-16 .length disagrees with it by up to 3x on non-Latin text.
  it('is unchanged for ASCII (regression pin — the ceiling must not move for Latin corpora)', () => {
    expect(estimateTokens('x'.repeat(3500))).toBe(1000)
    expect(estimateTokens('')).toBe(0)
  })

  it('counts CJK by its UTF-8 footprint, not its UTF-16 length', () => {
    const cjk = '内容'.repeat(21845) // 43,690 chars == 131,070 UTF-8 bytes
    expect(cjk.length).toBe(43_690)
    expect(Buffer.byteLength(cjk, 'utf8')).toBe(131_070)
    // The UTF-16 reading gave 12,483 — a ~3x undercount of a max-size artifact.
    expect(estimateTokens(cjk)).toBeGreaterThan(30_000)
  })

  it('gives a max-size artifact the same estimate whatever script it is in', () => {
    const ascii = 'a'.repeat(PER_ARTIFACT_MAX_BYTES)
    const cjk = '内'.repeat(Math.floor(PER_ARTIFACT_MAX_BYTES / 3))
    // Within one token of each other: both fill the same byte budget.
    expect(Math.abs(estimateTokens(ascii) - estimateTokens(cjk))).toBeLessThanOrEqual(1)
  })
})

describe('selectPromptExcerpts — the ceiling binds regardless of script', () => {
  // Four max-size artifacts must always overrun a 120K-token ceiling that three
  // of them nearly fill. Under the UTF-16 estimator a CJK corpus fit NINE,
  // costing ~393K real tokens and leaving the prompt undeliverable.
  const bigAscii = () => 'lorem ipsum dolor sit. '.repeat(6000)
  const bigCjk = () => '内容测试文档说明。'.repeat(6000)

  it('sheds the fourth max-size ASCII artifact', async () => {
    const { manifest, fetchRoot } = fixture([bigAscii(), bigAscii(), bigAscii(), bigAscii()])
    const { included, omitted } = await selectPromptExcerpts(manifest, fetchRoot)
    expect(included).toHaveLength(3)
    expect(omitted).toHaveLength(1)
    expect(omitted[0].reason).toBe('token-budget-exhausted')
  })

  it('sheds the fourth max-size CJK artifact too', async () => {
    const { manifest, fetchRoot } = fixture([bigCjk(), bigCjk(), bigCjk(), bigCjk()])
    const { included, omitted } = await selectPromptExcerpts(manifest, fetchRoot)
    expect(included).toHaveLength(3)
    expect(omitted).toHaveLength(1)
    expect(omitted[0].reason).toBe('token-budget-exhausted')
  })

  it('never lets the admitted set exceed the declared token ceiling, in either script', async () => {
    for (const make of [bigAscii, bigCjk]) {
      const { manifest, fetchRoot } = fixture([make(), make(), make(), make(), make()])
      const { included } = await selectPromptExcerpts(manifest, fetchRoot)
      const spent = included.reduce((sum, e) => sum + estimateTokens(e.text), 0)
      expect(spent).toBeLessThanOrEqual(TOTAL_MAX_TOKENS)
      // And the real UTF-8 cost must be bounded too — that is what the ceiling
      // is a proxy for.
      const realBytes = included.reduce((sum, e) => sum + Buffer.byteLength(e.text, 'utf8'), 0)
      expect(realBytes).toBeLessThanOrEqual(TOTAL_MAX_TOKENS * 3.5)
    }
  })
})

describe('selectPromptExcerpts — shed evidence is announced, not silent', () => {
  // Every other degrade path in this lane warns. A run grounded on a third of
  // its evidence otherwise looks identical to a complete one at the console.
  it('warns once, naming the shed receipts and the reason', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const big = () => 'lorem ipsum dolor sit. '.repeat(6000)
      const { manifest, fetchRoot } = fixture([big(), big(), big(), big()])
      await selectPromptExcerpts(manifest, fetchRoot)
      const said = warn.mock.calls.map((c) => c.join(' ')).join('\n')
      expect(said).toMatch(/CAPABILITY_EVIDENCE_OMITTED/)
      expect(said).toMatch(/att-5/)
      expect(said).toMatch(/token-budget-exhausted/)
    } finally {
      warn.mockRestore()
    }
  })

  // The validator re-derives the same selection to check assertion spans. It
  // must not re-report the renderer's budget decision as if it were a second
  // incident.
  it('stays silent on the validator path, which only re-derives the selection', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const big = () => 'lorem ipsum dolor sit. '.repeat(6000)
      const { manifest, fetchRoot } = fixture([big(), big(), big(), big()])
      const byReceipt = await promptExcerptsByReceipt(manifest, fetchRoot)
      expect(byReceipt.size).toBe(3)
      expect(byReceipt.has('receipt:att-5#att-5')).toBe(false) // the shed one
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('says nothing when every eligible artifact fit', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { manifest, fetchRoot } = fixture(['# small\n\nprose', '# also small\n\nprose'])
      const { included, omitted } = await selectPromptExcerpts(manifest, fetchRoot)
      expect(included).toHaveLength(2)
      expect(omitted).toHaveLength(0)
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })
})

// Characterization (Batch 2B): an eligible attempt whose artifact file is
// missing/unreadable on disk (manifest/artifact drift — the artifact never
// made it to disk, or was cleaned up out from under the manifest) must be
// omitted with reason 'unreadable' and must NOT consume any of the byte/token
// budget — a budget charge for bytes that were never read would under-admit
// every artifact that follows it for no reason.
describe('selectPromptExcerpts — an unreadable artifact is omitted without consuming budget', () => {
  it('omits a missing artifact file as reason "unreadable" and still admits the next eligible one', async () => {
    const { manifest, fetchRoot } = fixture(['# small\n\nprose'])
    // A second eligible attempt whose artifact file was never written.
    manifest.attempts.push({
      attempt_id: 'att-99', tool: 'confluence-export', argv: ['confluence', 'export', '99'],
      started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok', query_or_url: '99',
      result_urls: [], effective_url: null, artifact_id: 'att-99',
      artifact: 'att-99-missing.page.md', artifact_sha256: sha256('never written'),
    })

    const { included, omitted } = await selectPromptExcerpts(manifest, fetchRoot)
    expect(included).toHaveLength(1)
    expect(omitted).toEqual([{ attempt: manifest.attempts[1], reason: 'unreadable' }])
  })

  it('promptExcerptsByReceipt excludes the unreadable artifact\'s receipt token entirely', async () => {
    const { manifest, fetchRoot } = fixture(['# small\n\nprose'])
    manifest.attempts.push({
      attempt_id: 'att-99', tool: 'confluence-export', argv: ['confluence', 'export', '99'],
      started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok', query_or_url: '99',
      result_urls: [], effective_url: null, artifact_id: 'att-99',
      artifact: 'att-99-missing.page.md', artifact_sha256: sha256('never written'),
    })

    const byReceipt = await promptExcerptsByReceipt(manifest, fetchRoot)
    expect(byReceipt.has('receipt:att-99#att-99')).toBe(false)
    expect(byReceipt.size).toBe(1)
  })
})
