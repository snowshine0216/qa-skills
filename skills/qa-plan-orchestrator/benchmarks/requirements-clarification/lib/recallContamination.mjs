export function scanSealedKeys(files, sealedTokens, kind) {
  return (files ?? []).flatMap(({ path, text }) => (
    (sealedTokens ?? [])
      .filter((token) => typeof text === 'string' && token !== '' && text.toLowerCase().includes(token.toLowerCase()))
      .map((token) => ({ path, key: token, kind }))
  ))
}

export function holdoutRefusalReasons({ contaminationCount }) {
  return contaminationCount > 0 ? ['holdout_contamination'] : []
}
