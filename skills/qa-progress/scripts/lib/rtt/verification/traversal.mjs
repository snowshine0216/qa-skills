import { getAllIssueComments, getAllIssueChangelog } from '../../../../../../lib/jira/client.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

export async function readOffsetEvidence(key, kind, request) {
  const field = kind === 'comments' ? 'comments' : 'values'
  const read = kind === 'comments' ? getAllIssueComments : getAllIssueChangelog
  let entries = [], pages = [], expectedTotal = null
  const recording = async (...args) => {
    const page = await request(...args)
    pages = [...pages, { startAt: page?.startAt, total: page?.total, count: page?.[field]?.length,
      sha256: digestValue(page) }]
    const values = page?.[field]
    const ids = [...entries, ...(Array.isArray(values) ? values : [])].map(value => value?.id).filter(Boolean)
    const valid = Array.isArray(values) && values.every(value => value && typeof value === 'object') &&
      page.startAt === entries.length && Number.isSafeInteger(page.total) && page.total >= 0 &&
      (expectedTotal == null || expectedTotal === page.total) && entries.length + values.length <= page.total &&
      (values.length > 0 || entries.length === page.total) && new Set(ids).size === ids.length && pages.length <= 1000
    if (!valid) throw Object.assign(new Error('INVALID_PAGINATION'), { type: 'INVALID_PAGINATION' })
    expectedTotal = page.total
    entries = [...entries, ...values]
    return page
  }
  try {
    await read({}, key, { request: recording })
    return { status: 'complete', terminalReached: true, entries, pages, mode: 'get' }
  } catch (error) {
    return { status: 'partial', terminalReached: false, entries, pages,
      error: { code: error.type ?? 'READ_FAILED', status: error.status ?? null }, mode: 'get' }
  }
}
