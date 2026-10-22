const unavailable = (value) => !value || /^(?:Unavailable\b|not observed\b)|<[^>]+>/i.test(String(value))
const external = /\b(?:see .*\.(?:md|json)|refer to|as above|same as|shared (?:contract|setup)|(?:follow|use) (?:the )?(?:procedure|recipe|instructions) in)\b/i
const genericName = /^(?:(?:the|same|configured|default|current)\s+)?(?:report|folder|filter|object|fixture|user|username|role)$/i
const shorthand = /\b(?:open|repeat|perform|run|verify|execute|follow)\s+(?:the\s+)?(?:obs-\d+|fixture-[a-z0-9]+|AC-\d+)\b/i
const aliasOnly = /^(?:(?:observation\s+)?obs-\d+(?:\s+failed)?|fixture-[a-z0-9]+|AC-\d+)[.!]?$/i
export function recipeReadiness(record, textFields) {
  const humanContext = ['environment', 'project', 'build', 'url', 'username', 'role']
  const requiredLists = ['object_names', 'prerequisites', ...(record.category === 'excluded_case' ? ['intended_steps'] : ['steps'])]
  const missing = [...textFields.filter((field) => unavailable(record[field])),
    ...humanContext.filter((field) => unavailable(record.context[field])),
    ...requiredLists.filter((field) => !record[field]?.length || record[field].some(unavailable))]
  const prose = [...textFields.map((field) => record[field]), ...humanContext.map((field) => record.context[field]),
    ...['object_names', 'prerequisites', 'steps', 'intended_steps'].flatMap((field) => record[field] ?? [])]
  const absentNames = [...record.object_names, record.context.username, record.context.role].some((text) => genericName.test(text))
  const reasons = [...missing.map((field) => `Missing ${field}`),
    ...(prose.some((text) => external.test(text) || aliasOnly.test(text) || shorthand.test(text)) ? ['Replace shorthand or external instructions with full names and actions.'] : []),
    ...(absentNames ? ['Missing full observed object/account names.'] : [])]
  return { state: reasons.length ? 'partial' : 'complete', reasons }
}
