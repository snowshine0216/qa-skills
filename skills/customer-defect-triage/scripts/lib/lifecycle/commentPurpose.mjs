import { commentSemanticBlocks } from './commentText.mjs'

// Only explicit non-progress clauses are excluded. A mixed acknowledgement with
// another substantive clause retains the existing human/QE progress policy.
const NON_PROGRESS = [
  /^(?:ack(?:nowledged)?|noted|received|understood|ok(?:ay)?|got it)$/i,
  /^(?:thanks?|thank you)(?: for (?:the )?updates?)?$/i,
  /^(?:(?:we are |i am |still )?waiting(?: for (?:an? )?(?:update|response|reply|(?:the )?customer(?: feedback)?))?|still pending)$/i,
  /^(?:no (?:new )?(?:progress|updates?|change)|(?:nothing|no news) (?:new|to report)|status unchanged)(?: yet)?$/i,
  /^(?:(?:cosmetic|formatting|typo|spelling)(?:[- ]only)?(?: update| change| correction| fix)?(?: only)?|(?:fixed|corrected) (?:a )?(?:typo|spelling|formatting)(?: in (?:the )?(?:title|summary|comment))?)$/i,
  /^(?:已?收到|(?:已)?(?:知悉|了解)|好(?:的)?|谢谢|感谢|多谢|感谢更新|谢谢更新|感谢告知|谢谢告知|暂无(?:新)?进展|没有(?:新)?进展|仍在等待客户(?:反馈)?|等待客户(?:反馈)?|无(?:其他)?(?:实质)?(?:进展|更新|变化))$/,
  /^(?:仅|只)(?:修改|调整|修正|更正)(?:了)?(?:标题|摘要|描述)?(?:格式|错别字|拼写|标点)(?:而已)?$/,
]

const clauses = (text) => String(text ?? '').normalize('NFKC').toLowerCase()
  .split(/[.!?,;:。；，、！？\r\n]+/)
  .map(clause => clause.replace(/[\s\u3000]+/g, ' ').trim()).filter(Boolean)

const isNonProgressText = (text) => {
  const parts = clauses(text)
  return parts.length > 0 && parts.every(clause => NON_PROGRESS.some(pattern => pattern.test(clause)))
}

export const isExplicitNonProgressComment = (comment) => {
  const { blocks, complete } = commentSemanticBlocks(comment)
  if (!complete) return false
  const visible = blocks.filter(text => String(text).trim())
  // Accept independent acknowledgement lines or one known phrase within a block.
  return visible.length > 0 && visible.every(text => isNonProgressText(text)
    || isNonProgressText(text.replace(/[\r\n]+/g, ' ')))
}
