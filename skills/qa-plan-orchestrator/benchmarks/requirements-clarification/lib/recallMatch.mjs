function quotes(item) {
  return (item?.evidence_refs || []).map((ref) => ref?.quote).filter(Boolean).join(' ')
}

export function itemSearchText(item) {
  return [
    item?.claim_statement,
    item?.question_text,
    item?.affected_property,
    quotes(item),
  ].filter(Boolean).join(' ').toLowerCase()
}

function groupHits(text, group) {
  return (group || []).some((alias) => alias && text.includes(String(alias).toLowerCase()))
}

export function itemCoversLabel(item, label) {
  if (!item || !label) return false
  if (item.implicated_property !== label.implicated_property) return false
  const text = itemSearchText(item)
  const affected = label.affected_property
  if (typeof affected === 'string' && affected && item.affected_property !== affected && !text.includes(affected.toLowerCase())) {
    return false
  }
  return (label.concepts || []).every((group) => groupHits(text, group))
}
