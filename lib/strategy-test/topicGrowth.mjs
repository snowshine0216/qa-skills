// lib/strategy-test/topicGrowth.mjs
const GROWTH_THRESHOLD = 200

export function countLines(text) {
  if (!text) return 0
  const normalized = text.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines.length
}

export function shouldPromoteToFolder({ mergedContent }) {
  return countLines(mergedContent) >= GROWTH_THRESHOLD
}

export function planTopicGrowth({ fragment }) {
  if (!fragment || typeof fragment !== 'string') {
    const err = new Error('fragment is required')
    err.code = 'TOPIC_GROWTH_INVALID'
    throw err
  }
  if (fragment.endsWith('/')) {
    const err = new Error('cannot promote a folder path')
    err.code = 'TOPIC_GROWTH_INVALID'
    throw err
  }
  if (/README\.md$/.test(fragment)) {
    const err = new Error('cannot promote a README.md directly')
    err.code = 'TOPIC_GROWTH_INVALID'
    throw err
  }
  const base = fragment.replace(/\.md$/, '')
  return {
    sourceFragment: fragment,
    newFolderFragment: `${base}/`,
    newReadmeFragment: `${base}/README.md`,
    removeSource: true,
  }
}
