import { $, clear, el } from './dom.mjs'

export const api = async (ctx, path, options) => {
  const response = options ? await ctx.fetch(path, options) : await ctx.fetch(path)
  if (!response.ok) throw new Error(path + ' → ' + response.status + ' ' + (await response.text()).slice(0, 400))
  return response.json()
}

export const loud = (ctx, fn) => (...args) => Promise.resolve()
  .then(() => fn(...args))
  .catch((error) => showFailure(ctx, error))

export function showFailure(ctx, error) {
  const box = $(ctx, 'failure')
  clear(ctx, box)
  box.classList.remove('hidden')
  box.appendChild(el(ctx, 'div', { cls: 'callout red' }, [
    el(ctx, 'b', { text: 'That request failed, and nothing on screen changed. ' }),
    String(error && error.message ? error.message : error),
  ]))
}

export const clearFailure = (ctx) => { const box = $(ctx, 'failure'); clear(ctx, box); box.classList.add('hidden') }

export const isPngResponse = (ctx, response) => response.ok
  && (response.headers.get('content-type') || '').toLowerCase().startsWith('image/png')

export const responseMediaType = (response) => (response.headers.get('content-type') || '')
  .split(';', 1)[0].trim().toLowerCase()

export async function readFailureDetail(response) {
  const text = await response.text()
  if (responseMediaType(response) !== 'application/json') return text
  try {
    const body = JSON.parse(text)
    return [body.error, body.detail].filter(Boolean).join(': ') || text
  } catch {
    return text
  }
}

export async function readMarkdownResponse(response) {
  const mediaType = responseMediaType(response)
  const text = await response.text()
  if (mediaType === 'text/plain') {
    return { kind: 'markdown-raw', raw: text, restartRequired: true }
  }
  if (mediaType !== 'application/json') {
    throw new Error(`rendered Markdown response used unsupported Content-Type ${mediaType || '(missing)'}`)
  }
  let document
  try { document = JSON.parse(text) } catch {
    throw new Error('rendered Markdown response carried malformed JSON')
  }
  if (document?.kind !== 'markdown' || typeof document.raw !== 'string' || typeof document.html !== 'string') {
    throw new Error('rendered Markdown response did not contain kind, raw, and html')
  }
  return document
}

export async function readArtifactResponse(ctx, response) {
  const isPng = isPngResponse(ctx, response)
  const payload = isPng
    ? { kind: 'image', objectUrl: ctx.window.URL.createObjectURL(await response.blob()) }
    : await response.text()
  return { isPng, payload }
}
