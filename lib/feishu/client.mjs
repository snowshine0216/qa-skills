import * as lark from '@larksuiteoapi/node-sdk'

// I/O: create a Feishu client wrapping the Lark SDK
// SDK auto-refreshes tenant access tokens (2-hour TTL)
// Each CLI invocation makes 2 network calls: token fetch + message send
export function createFeishuClient(appId, appSecret) {
  try {
    return new lark.Client({ appId, appSecret, loggerLevel: lark.LoggerLevel.error })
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
    throw Object.assign(new Error(`Feishu send failed: ${err.message ?? String(err)}`), { type: 'SEND_FAILURE' })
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
    throw Object.assign(new Error(`Feishu card send failed: ${err.message ?? String(err)}`), { type: 'SEND_FAILURE' })
  }
}
