import { createHash } from 'node:crypto'
import { expandGlossaryTokens } from './glossary.mjs'

const hash = value => createHash('sha256').update(String(value)).digest('hex')
const nodeId = ({ pageId, attachment, position }) => `N-${hash(`${pageId}|${attachment.attachment_id}@${attachment.attachment_version}|${position.join('.')}`).slice(0, 20)}`
const bullet = line => {
  const match = line.replaceAll('\t', '    ').match(/^(\s*)-\s?(.*)$/)
  return match ? { level: Math.floor(match[1].length / 4), text: match[2].trim() } : null
}
const documentTitle = content => String(content).split(/\r?\n/).find(line => line.trim() && !bullet(line))?.trim() ?? null
const withExpansion = (rawText, glossarySnapshot) => expandGlossaryTokens({ text: rawText, glossarySnapshot })

const wrapperNode = ({ page, attachment, order, glossarySnapshot }) => {
  const expanded = withExpansion(attachment.title, glossarySnapshot)
  return {
    node_id: nodeId({ pageId: page.page_id, attachment, position: [order] }), parent_id: null,
    order, depth: 0, raw_text: attachment.title, expanded_text: expanded.expandedText,
    raw_path: attachment.title, expanded_path: expanded.expandedText, structural_kind: 'attachment-root',
    suggested_role: 'group', reviewed_role: null, attachment_id: attachment.attachment_id,
    attachment_version: attachment.attachment_version, source_sha256: attachment.source_sha256,
    derived_sha256: attachment.derived_sha256, glossary_matches: expanded.matches,
  }
}

const attachmentNodes = ({ page, attachment, wrapper, glossarySnapshot }) => {
  const stack = []
  const siblingCounts = new Map()
  return String(attachment.content).split(/\r?\n/).reduce((nodes, line) => {
    const parsed = bullet(line)
    if (!parsed) return nodes
    const parent = parsed.level === 0 ? wrapper : stack[parsed.level - 1] ?? wrapper
    const order = siblingCounts.get(parent.node_id) ?? 0
    siblingCounts.set(parent.node_id, order + 1)
    const position = [...(parent.position ?? [wrapper.order]), order]
    const expanded = withExpansion(parsed.text, glossarySnapshot)
    const node = {
      node_id: nodeId({ pageId: page.page_id, attachment, position }), parent_id: parent.node_id,
      order, depth: parsed.level + 1, raw_text: parsed.text, expanded_text: expanded.expandedText,
      raw_path: `${parent.raw_path} > ${parsed.text}`, expanded_path: `${parent.expanded_path} > ${expanded.expandedText}`,
      attachment_id: attachment.attachment_id, attachment_version: attachment.attachment_version,
      source_sha256: attachment.source_sha256, derived_sha256: attachment.derived_sha256,
      glossary_matches: expanded.matches, reviewed_role: null, position,
    }
    stack[parsed.level] = node
    stack.length = parsed.level + 1
    return [...nodes, node]
  }, [])
}

const classifyNodes = nodes => {
  const parents = new Set(nodes.map(node => node.parent_id).filter(Boolean))
  return nodes.map(({ position: _position, ...node }) => {
    if (node.structural_kind === 'attachment-root') return node
    const structural_kind = parents.has(node.node_id) ? 'branch' : 'leaf'
    return { ...node, structural_kind, suggested_role: structural_kind === 'leaf' ? 'mapped' : 'group' }
  })
}

export function buildXmindForest({ page, attachments, glossarySnapshot }) {
  const rawNodes = attachments.flatMap((attachment, order) => {
    const wrapper = { ...wrapperNode({ page, attachment, order, glossarySnapshot }), position: [order] }
    return [wrapper, ...attachmentNodes({ page, attachment, wrapper, glossarySnapshot })]
  })
  const nodes = classifyNodes(rawNodes)
  const roots = nodes.filter(node => node.structural_kind === 'attachment-root')
  const projection = {
    schema_version: 2, page_id: String(page.page_id), feature_key: page.feature_key ?? null,
    glossary_snapshot_digest: glossarySnapshot.digest,
    roots: roots.map(root => ({ ...root, document_title: documentTitle(attachments.find(item => item.attachment_id === root.attachment_id)?.content) })),
    nodes,
  }
  return { ...projection, digest: `sha256:${hash(JSON.stringify(projection))}` }
}

export function deriveLeafProjection(sourceHierarchy) {
  const byId = new Map(sourceHierarchy.nodes.map(node => [node.node_id, node]))
  const pathFor = (node, field) => {
    const values = []
    let current = node
    while (current) {
      if (current[field]) values.unshift(current[field])
      current = byId.get(current.parent_id)
    }
    return values.join(' > ')
  }
  return sourceHierarchy.roots.flatMap(root => {
    const nodes = sourceHierarchy.nodes.filter(node => node.attachment_id === root.attachment_id && node.parent_id && node.raw_text)
    return nodes.filter((node, index) => !nodes[index + 1] || nodes[index + 1].depth <= node.depth).map(node => ({
      id: `L-${node.node_id.slice(2)}`, source_node_id: node.node_id,
      path: pathFor(node, 'raw_text'), raw_path: pathFor(node, 'raw_text'),
      expanded_path: pathFor(node, 'expanded_text'), text: node.expanded_text,
      attachment_id: node.attachment_id, attachment_version: node.attachment_version,
      glossary_snapshot_digest: sourceHierarchy.glossary_snapshot_digest,
    }))
  })
}
