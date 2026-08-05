import { randomUUID } from 'node:crypto'
import { link, mkdir, open, readFile, readdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { appendDurableJsonl, readDurableJsonl } from './durableJsonl.mjs'

const syncDirectory = async root => {
  const handle = await open(root, 'r')
  try { await handle.sync() } finally { await handle.close() }
}

const exclusiveJson = async (root, name, value) => {
  const temporary = join(root, `.${name}.${randomUUID()}.tmp`)
  const handle = await open(temporary, 'wx', 0o600)
  try { await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`); await handle.sync() } finally { await handle.close() }
  try {
    await link(temporary, join(root, name))
    await syncDirectory(root)
  } finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error }) }
  return value
}

const readJson = path => readFile(path, 'utf8').then(JSON.parse)
const optionalJson = async path => {
  try { return await readJson(path) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

export const createPromotionPersistence = async stateRoot => {
  const root = join(stateRoot, 'evaluation-promotions')
  const promotionsRoot = join(root, 'promotions')
  const requestsRoot = join(root, 'requests')
  const decisionsRoot = join(root, 'decisions')
  await Promise.all([
    mkdir(promotionsRoot, { recursive: true }),
    mkdir(requestsRoot, { recursive: true }),
    mkdir(decisionsRoot, { recursive: true }),
  ])
  const savePromotion = packet => exclusiveJson(promotionsRoot, `${packet.promotion_id}.json`, packet)
  const getPromotion = promotionId => optionalJson(join(promotionsRoot, `${promotionId}.json`))
  const listPromotionEntries = async () => Promise.all(
    (await readdir(promotionsRoot)).filter(name => name.endsWith('.json')).toSorted()
      .map(async name => Object.freeze({
        source_id: name.slice(0, -'.json'.length),
        record: await readJson(join(promotionsRoot, name)),
      })),
  )
  const saveRequest = record => exclusiveJson(requestsRoot, `${record.request_id}.json`, record)
  const getRequest = requestId => optionalJson(join(requestsRoot, `${requestId}.json`))
  const appendDecision = decision => appendDurableJsonl(
    join(decisionsRoot, `${decision.promotion_id}.jsonl`), decision,
  )
  const listDecisions = promotionId => readDurableJsonl(join(decisionsRoot, `${promotionId}.jsonl`))
  const listDecisionEntries = async () => Promise.all(
    (await readdir(decisionsRoot)).filter(name => name.endsWith('.jsonl')).toSorted()
      .map(async name => Object.freeze({
        source_id: name.slice(0, -'.jsonl'.length),
        records: Object.freeze(await readDurableJsonl(join(decisionsRoot, name))),
      })),
  )
  const getDecision = async promotionId => {
    const decisions = await listDecisions(promotionId)
    if (decisions.length > 1) throw new Error('Promotion has multiple terminal decisions')
    return decisions[0] ?? null
  }
  return Object.freeze({
    root, promotionsRoot, requestsRoot, decisionsRoot,
    savePromotion, getPromotion, listPromotionEntries, saveRequest, getRequest,
    appendDecision, listDecisions, listDecisionEntries, getDecision,
  })
}
