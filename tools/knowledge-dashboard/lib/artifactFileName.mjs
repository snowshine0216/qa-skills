const basename = value => String(value).replace(/\/+$/, '').split('/').at(-1)

export const artifactFileName = ({ source_path, path, title, artifact_id } = {}) => (
  [source_path, path, title, artifact_id].find(value => value != null && String(value).trim() !== '')
    ? basename([source_path, path, title, artifact_id].find(value => value != null && String(value).trim() !== ''))
    : ''
)
