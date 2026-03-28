import { createFeishuClient } from '../../../../lib/feishu/client.mjs'

function buildSimpleCard({ title, body }) {
  return {
    header: { title: { tag: 'plain_text', content: title ?? 'Defect Analysis' }, template: 'blue' },
    elements: [
      { tag: 'div', text: { tag: 'lark_md', content: body ?? '' } },
    ],
  }
}

export async function sendNotification(data) {
  // Graceful skip if Feishu is not configured
  const appId = process.env.FEISHU_APP_ID
  const appSecret = process.env.FEISHU_APP_SECRET
  const chatId = process.env.FEISHU_CHAT_ID
  if (!appId || !appSecret || !chatId) {
    console.log('[feishu-notify] Feishu not configured — skipping notification')
    return
  }
  const client = createFeishuClient(appId, appSecret)
  const card = buildSimpleCard(data)
  await client.sendInteractiveCard(chatId, card)
}

// CLI entry point
if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const payloadFile = process.argv[2]
  if (!payloadFile) {
    console.error('Usage: feishu-notify.mjs <payload.json>')
    process.exit(1)
  }
  const { readFileSync } = await import('node:fs')
  const data = JSON.parse(readFileSync(payloadFile, 'utf8'))
  await sendNotification(data)
}
