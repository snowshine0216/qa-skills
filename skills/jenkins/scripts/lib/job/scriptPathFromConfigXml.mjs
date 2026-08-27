// Pure: first <scriptPath> text from Jenkins config.xml. Empty/missing → null.
export function scriptPathFromConfigXml(xml) {
  if (typeof xml !== 'string' || xml === '') return null
  const match = xml.match(/<scriptPath>([\s\S]*?)<\/scriptPath>/)
  if (!match) return null
  const value = match[1].trim()
  return value === '' ? null : value
}
