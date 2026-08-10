import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { formatWikiKnowledgeArtifact } from '../../knowledge/wikiHelpers.mjs'

const researchFamilies = new Set(['knowledge_pack', 'deep_research', 'supplemental_research', 'capability'])
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: QPO research projection ${message}`) }
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const contained = (root, path) => { const child = relative(resolve(root), resolve(path)); return Boolean(child) && !child.startsWith('..') && !isAbsolute(child) }
const targetSafe = target => typeof target === 'string' && target.startsWith('context/') && !target.includes('..') && !isAbsolute(target)
const canonical = value => `${JSON.stringify(value, null, 2)}\n`

const writeNoReplace = async ({ path, bytes }) => {
  await mkdir(resolve(path, '..'), { recursive: true })
  try { await writeFile(path, bytes, { flag: 'wx' }) } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    if (!(await readFile(path)).equals(bytes)) fail(`projection output drifted: ${path}`)
  }
}
const row = ({ laneRoot, path, targetPath, bytes }) => Object.freeze({ source_path: relative(laneRoot, path), target_path: targetPath, byte_size: bytes.length, sha256: digest(bytes) })
const projectionPath = ({ laneRoot, family, bytes, extension }) => join(laneRoot, 'qpo-research-projections', family, `${digest(bytes)}.${extension}`)

const ordinaryRows = async ({ laneRoot, family, provider }) => {
  if (!Array.isArray(provider?.ordinary_artifacts) || provider.ordinary_artifacts.length === 0) fail(`${family} requires selector-provided ordinary artifacts`)
  const targets = new Set()
  return Promise.all(provider.ordinary_artifacts.map(async artifact => {
    if (!targetSafe(artifact?.target_path) || typeof artifact?.body_text !== 'string' || targets.has(artifact.target_path)) fail(`${family} selector-provided artifact is invalid`)
    targets.add(artifact.target_path)
    const bytes = Buffer.from(artifact.body_text); const path = projectionPath({ laneRoot, family, bytes, extension: artifact.target_path.endsWith('.json') ? 'json' : 'md' })
    if (!contained(laneRoot, path)) fail('projection escapes lane root')
    await writeNoReplace({ path, bytes })
    return row({ laneRoot, path, targetPath: artifact.target_path, bytes })
  }))
}

const wikiRows = async ({ laneRoot, featureId, provider }) => {
  if (!Array.isArray(provider?.articles)) fail('wiki_knowledge requires selected articles')
  const bytes = Buffer.from(formatWikiKnowledgeArtifact(featureId, { status: provider.status || 'ok', articles: provider.articles }))
  const path = projectionPath({ laneRoot, family: 'wiki_knowledge', bytes, extension: 'md' })
  await writeNoReplace({ path, bytes })
  return [row({ laneRoot, path, targetPath: `context/wiki_knowledge_${featureId}.md`, bytes })]
}

const xfRows = async ({ laneRoot, featureId, provider }) => {
  if (!Array.isArray(provider?.articles)) fail('xf_knowledge requires selected articles')
  const bytes = Buffer.from(canonical({ articles: provider.articles }))
  const path = projectionPath({ laneRoot, family: 'xf_knowledge', bytes, extension: 'json' })
  await writeNoReplace({ path, bytes })
  return [row({ laneRoot, path, targetPath: `context/xf_knowledge_${featureId}.json`, bytes })]
}

export const materializeQpoResearchProjection = async ({ featureId, family, laneRoot, provider }) => {
  if (typeof featureId !== 'string' || !featureId || typeof family !== 'string' || typeof laneRoot !== 'string' || !isAbsolute(laneRoot)) fail('requires feature coordinates and an absolute lane root')
  if (provider?.not_applicable === true) {
    if (typeof provider.reason !== 'string' || !provider.reason) fail('not-applicable research requires a justification')
    return Object.freeze([])
  }
  if (family === 'wiki_knowledge') return Object.freeze(await wikiRows({ laneRoot, featureId, provider }))
  if (family === 'xf_knowledge') return Object.freeze(await xfRows({ laneRoot, featureId, provider }))
  if (researchFamilies.has(family)) return Object.freeze(await ordinaryRows({ laneRoot, family, provider }))
  return Object.freeze([])
}
