export const MAX_PAYLOAD_BYTES = 28_000
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504])

// Pure: validate that a webhook URL is safe to use
export function validateWebhookUrl(url) {
  if (!url || typeof url !== 'string') {
    throw new Error('Webhook URL must be a non-empty string')
  }
  if (!url.startsWith('https://')) {
    throw new Error(`Webhook URL must use HTTPS. Got: ${url.slice(0, 20)}...`)
  }
}

// Pure: build a simple text message as an Adaptive Card payload
export function buildTextPayload(text) {
  return buildAdaptiveCardPayload([{ type: 'TextBlock', text, wrap: true }], [], [])
}

// Pure: wrap body + actions into the Teams message envelope
export function buildAdaptiveCardPayload(body, actions, mentionEntities) {
  const card = {
    type: 'AdaptiveCard',
    version: '1.4',
    body,
    ...(actions.length > 0 ? { actions } : {}),
    ...(mentionEntities.length > 0 ? { msteams: { entities: mentionEntities } } : {}),
  }
  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: card,
      },
    ],
  }
}

// Pure: estimate JSON byte size of a payload
export function estimatePayloadSize(payload) {
  return Buffer.byteLength(JSON.stringify(payload), 'utf8')
}

// Pure: exponential backoff delay in ms (with jitter)
function backoffDelay(attempt, baseDelay) {
  const exp = Math.min(baseDelay * 2 ** attempt, 30_000)
  return exp + Math.random() * 1000
}

// I/O: post payload to webhook URL with exponential backoff retry
export async function postToWebhook(url, payload, opts = {}) {
  validateWebhookUrl(url)
  const { maxRetries = 3, baseDelay = 1_000 } = opts
  let lastError

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      const delay = backoffDelay(attempt - 1, baseDelay)
      await new Promise((resolve) => setTimeout(resolve, delay))
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    if (res.ok) return

    const body = await res.text()

    if (!RETRYABLE_STATUSES.has(res.status)) {
      throw new Error(`Teams webhook rejected payload (${res.status}): ${body}`)
    }

    lastError = new Error(`Teams webhook error (${res.status}): ${body}`)
  }

  throw lastError
}

// I/O: send a plain text message
export async function postMessage(webhookUrl, text, opts = {}) {
  const payload = buildTextPayload(text)
  if (estimatePayloadSize(payload) > MAX_PAYLOAD_BYTES) {
    throw new Error(`Message too large (>${MAX_PAYLOAD_BYTES} bytes). Split into smaller messages.`)
  }
  return postToWebhook(webhookUrl, payload, opts)
}

// I/O: send an adaptive card
export async function postAdaptiveCard(webhookUrl, body, actions, mentions, opts = {}) {
  const mentionEntities = mentions ?? []
  const payload = buildAdaptiveCardPayload(body, actions, mentionEntities)
  if (estimatePayloadSize(payload) > MAX_PAYLOAD_BYTES) {
    throw new Error(`Adaptive card too large (>${MAX_PAYLOAD_BYTES} bytes).`)
  }
  return postToWebhook(webhookUrl, payload, opts)
}
