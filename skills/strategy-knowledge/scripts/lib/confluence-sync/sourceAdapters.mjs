import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  downloadAttachment,
  exportPageMarkdown,
  listAttachments,
  listChildren,
} from '../../../../../lib/confluence/read-client.mjs'
import { resolveConfluenceReadConfig } from '../../../../../lib/confluence/read-config.mjs'
import { collectPaginated } from './discovery.mjs'
import { selectReleaseFolders } from './releaseTargets.mjs'

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const releaseKey = value => String(value ?? '').match(/^(\d{2})[._](\d{2})/)?.slice(1, 3).join('.')

export async function createFixtureAdapter(fixtureDir) {
  const tree = await readJson(join(fixtureDir, 'tree.json'))
  const pageById = new Map(tree.pages.map(page => [String(page.id), page]))
  return {
    listPages: async () => tree.pages,
    loadBody: async page => readFile(join(fixtureDir, pageById.get(page.page_id).body_file), 'utf8'),
    listAttachments: async page => tree.attachments[page.page_id] ?? [],
    loadAttachment: async attachment => {
      const bytes = await readFile(join(fixtureDir, attachment.fixture_file))
      return attachment.fixture_file.endsWith('.xmind')
        ? Buffer.from(bytes.toString('utf8').trim(), 'base64')
        : bytes
    },
  }
}

const allChildren = ({ config, pageId, fetchImpl }) => collectPaginated(start => (
  listChildren({ config, pageId, start, fetchImpl })
))

const allAttachments = ({ config, pageId, fetchImpl }) => collectPaginated(start => (
  listAttachments({ config, pageId, start, fetchImpl })
))

export function createLiveAdapter({ source, env = process.env, fetchImpl = fetch, confluenceBin }) {
  const config = resolveConfluenceReadConfig({ envConfig: env })
  const rootPageId = String(source.root_page_id)
  const releaseFolders = async () => {
    try {
      const children = await allChildren({ config, pageId: rootPageId, fetchImpl })
      return selectReleaseFolders(children, source.release_folder_pattern)
    } catch (error) {
      throw new Error(`configured root "${rootPageId}" is not accessible`)
    }
  }
  return {
    listReleaseFolders: releaseFolders,
    listPages: async release => {
      const rootChildren = await allChildren({ config, pageId: rootPageId, fetchImpl })
      const { folders } = selectReleaseFolders(rootChildren, source.release_folder_pattern)
      const releaseFolder = folders.find(page => releaseKey(page.title) === releaseKey(release))
      if (!releaseFolder) throw new Error(`Configured release "${release}" was not found below root ${rootPageId}`)
      const releasePage = rootChildren.find(page => String(page.id) === releaseFolder.page_id)
      const releaseChildren = await allChildren({ config, pageId: releaseFolder.page_id, fetchImpl })
      return [releasePage ?? releaseFolder, ...releaseChildren]
    },
    loadBody: async (page, scratchDir) => {
      const outputPath = join(scratchDir, `${page.page_id}.page.md`)
      await exportPageMarkdown({ pageId: page.page_id, outputPath, confluenceBin })
      return readFile(outputPath, 'utf8')
    },
    listAttachments: page => allAttachments({ config, pageId: page.page_id, fetchImpl }),
    loadAttachment: async (attachment, page, scratchDir) => {
      const outputPath = join(scratchDir, `${page.page_id}-${attachment.id}-v${attachment.version}.bin`)
      await downloadAttachment({
        config,
        pageId: page.page_id,
        attachment,
        outputPath,
        maxBytes: 100 * 1024 * 1024,
        fetchImpl,
      })
      const bytes = await readFile(outputPath)
      await rm(outputPath, { force: true })
      return bytes
    },
  }
}
