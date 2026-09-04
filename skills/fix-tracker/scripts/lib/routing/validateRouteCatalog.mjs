const MANIFEST_KIND = 'artifact-manifest-chain'
const IMAGE_KINDS = new Set(['embedded-artifact-ancestry', 'embedded-artifact-reference'])
const TARGET_KINDS = new Set(['build', 'image'])
const CONTAINMENT_KINDS = new Set(['source-ancestry', 'embedded-artifact-ancestry', 'embedded-artifact-reference', 'artifact-manifest-chain'])

const requiredString = (value, label, errors) => {
  if (typeof value !== 'string' || value.length === 0) return [...errors, label]
  return errors
}

const requiredBoolean = (value, label, errors) => (
  typeof value === 'boolean' ? errors : [...errors, label]
)

const targetErrors = (target, index) => {
  const label = `target[${index}]`
  const base = ['id', 'kind', 'repository', 'source_repository', 'ci', 'job']
    .reduce((errors, field) => requiredString(target?.[field], `${label}.${field}`, errors), [])
  const required = requiredBoolean(target?.required, `${label}.required`, base)
  const containment = requiredString(target?.containment?.kind, `${label}.containment.kind`, required)
  const typed = TARGET_KINDS.has(target?.kind) ? containment : [...containment, `${label}.kind`]
  const strategy = CONTAINMENT_KINDS.has(target?.containment?.kind) ? typed : [...typed, `${label}.containment.kind.unsupported`]
  return IMAGE_KINDS.has(target?.containment?.kind)
    ? requiredString(target?.dependency_key ?? target?.artifact_id, `${label}.dependency_key`, requiredString(target?.artifact_id, `${label}.artifact_id`, strategy))
    : strategy
}

const manifestErrors = (propagation) => {
  const mojoBuild = propagation?.mojo_build
  const manifests = propagation?.manifests
  const source = requiredString(propagation?.source_repository, 'propagation.source_repository', [])
  const build = ['ci', 'job'].reduce((errors, field) => requiredString(mojoBuild?.[field], `propagation.mojo_build.${field}`, errors), source)
  return ['repository', 'web_dossier_artifact', 'biweb_artifact', 'mojojs_artifact']
    .reduce((errors, field) => requiredString(manifests?.[field], `propagation.manifests.${field}`, errors), build)
}

const propagationErrors = (propagation) => {
  const source = requiredString(propagation?.source_repository, 'propagation.source_repository', [])
  if (propagation?.kind === MANIFEST_KIND) return manifestErrors(propagation)
  if (propagation?.kind === 'direct-source') return source
  if (propagation?.kind === 'package-manifest') {
    return ['package', 'source_manifest', 'downstream_manifest', 'downstream_repository']
      .reduce((errors, field) => requiredString(propagation?.[field], `propagation.${field}`, errors), source)
  }
  return [...source, 'propagation.kind']
}

const routeErrors = (route) => {
  const identity = ['repository', 'release_line']
    .reduce((errors, field) => requiredString(route?.[field], field, errors), [])
  const propagation = propagationErrors(route?.propagation)
  const targets = route?.terminal?.targets
  const targetDeclaration = Array.isArray(targets) && targets.length > 0 ? [] : ['terminal.targets']
  const targetDetails = Array.isArray(targets)
    ? targets.flatMap(targetErrors)
    : []
  const required = Array.isArray(targets) && targets.some((target) => target.required === true)
    ? []
    : ['terminal.targets.required']
  return [...identity, ...propagation, ...targetDeclaration, ...targetDetails, ...required]
}

export function validateRouteCatalog(topology) {
  const routes = topology?.routes
  if (!routes || typeof routes !== 'object') return ['routes']
  return Object.values(routes).flatMap((byRelease) => Object.values(byRelease ?? {}).flatMap(routeErrors))
}
