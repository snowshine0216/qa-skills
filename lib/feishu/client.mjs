import * as lark from '@larksuiteoapi/node-sdk'

function flattenLogArgs(args) {
  return args.flat(6).filter((value) => value !== undefined)
}

function pickShortMessage(values) {
  for (const value of values) {
    if (typeof value === 'string') return value.split(/config=|headers=/)[0].trim()
    if (value && typeof value === 'object' && typeof value.message === 'string') {
      return value.message.split(/config=|headers=/)[0].trim()
    }
  }
  return 'feishu request failed'
}

function pickCode(values) {
  for (const value of values) {
    if (value && typeof value === 'object' && typeof value.code === 'string') return value.code
  }
  return null
}

function redactFeishuText(text) {
  return String(text)
    .replace(/SENTINEL_[A-Z0-9_]+/g, '[redacted]')
    .replace(/(secret|token|password|authorization|app_secret|appSecret|app_id|appId)["']?\s*[:=]\s*["']?[^,\s}"']+/gi, '$1=[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
}

export function formatFeishuLogMessage(args) {
  const values = flattenLogArgs(Array.isArray(args) ? args : [args])
  const code = pickCode(values)
  const message = redactFeishuText(pickShortMessage(values)).slice(0, 300)
  return code ? `${code}: ${message}` : message
}

// Pure: token mint / destructure of tenant_access_token is AUTH, not a bad card.
export function classifyFeishuSendError(error) {
  const haystack = [error?.message, error?.code]
    .filter((value) => value != null && value !== '')
    .join(' ')
    .toLowerCase()
  if (
    haystack.includes('tenant_access_token')
    || haystack.includes('token endpoint')
    || /cannot destructure property ['"]?tenant_access_token['"]?/.test(haystack)
  ) {
    return 'AUTH_FAILURE'
  }
  return 'SEND_FAILURE'
}

function throwTypedSendError(prefix, err) {
  throw Object.assign(new Error(`${prefix}: ${err.message ?? String(err)}`), {
    type: classifyFeishuSendError(err),
  })
}

export function createFeishuLogger({ write = console.error } = {}) {
  const emit = (level) => (...msg) => {
    write(`[feishu:${level}] ${formatFeishuLogMessage(msg)}`)
  }
  return {
    error: emit('error'),
    warn: emit('warn'),
    info: emit('info'),
    debug: emit('debug'),
    trace: emit('trace'),
  }
}

// I/O: create a Feishu client wrapping the Lark SDK
// SDK auto-refreshes tenant access tokens (2-hour TTL)
// Each CLI invocation makes 2 network calls: token fetch + message send
export function createFeishuClient(appId, appSecret) {
  try {
    return new lark.Client({
      appId,
      appSecret,
      loggerLevel: lark.LoggerLevel.error,
      logger: createFeishuLogger(),
    })
  } catch (err) {
    throw Object.assign(new Error(`Failed to create Feishu client: ${err.message}`), { type: 'AUTH_FAILURE' })
  }
}

// Pure: build message API parameters
export function buildMessagePayload(chatId, content, msgType) {
  const serialized = msgType === 'text'
    ? JSON.stringify({ text: content })
    : JSON.stringify(content)
  return {
    receive_id: chatId,
    msg_type: msgType,
    content: serialized,
  }
}

// I/O: send a text message to a Feishu chat
export async function sendMessage(client, chatId, text) {
  try {
    await client.im.message.create({
      params: { receive_id_type: 'chat_id' },
      data: buildMessagePayload(chatId, text, 'text'),
    })
  } catch (err) {
    throwTypedSendError('Feishu send failed', err)
  }
}

// I/O: send an interactive card to a Feishu chat
export async function sendInteractiveCard(client, chatId, card) {
  try {
    await client.im.message.create({
      params: { receive_id_type: 'chat_id' },
      data: buildMessagePayload(chatId, card, 'interactive'),
    })
  } catch (err) {
    throwTypedSendError('Feishu card send failed', err)
  }
}
