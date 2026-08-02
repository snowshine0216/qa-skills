const SINGLE_VALUE_FLAGS = {
  '--profile-project': 'project',
  '--profile-path': 'target_path',
  '--profile-role': 'role',
  '--profile-url-slot': 'url_slot',
  '--profile-user-slot': 'user_slot',
}

function splitNameValue(flag, raw) {
  const eq = raw.indexOf('=')
  if (eq === -1) throw new Error(`${flag}: expected \`name=value\`, got \`${raw}\``)
  return { name: raw.slice(0, eq), value: raw.slice(eq + 1) }
}

function splitSupporting(flag, raw) {
  const { name, value } = splitNameValue(flag, raw)
  const parts = value.split(':')
  if (parts.length !== 3) {
    throw new Error(`${flag}: expected \`name=obj_name:type:location\`, got \`${raw}\``)
  }
  const [objName, type, location] = parts
  return { name, supporting: { name: objName, type, location } }
}

export function parseProfileFlags(argv) {
  const result = { cliDefault: null, overrides: {}, supporting: {} }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (flag === '--profile') {
      result.cliDefault = argv[++i]
      continue
    }
    if (flag === '--profile-supporting') {
      const { name, supporting } = splitSupporting(flag, argv[++i])
      if (!result.supporting[name]) result.supporting[name] = []
      result.supporting[name].push(supporting)
      continue
    }
    const field = Object.hasOwn(SINGLE_VALUE_FLAGS, flag) ? SINGLE_VALUE_FLAGS[flag] : null
    if (field) {
      const { name, value } = splitNameValue(flag, argv[++i])
      if (!result.overrides[name]) result.overrides[name] = {}
      result.overrides[name][field] = value
    }
  }
  return result
}
