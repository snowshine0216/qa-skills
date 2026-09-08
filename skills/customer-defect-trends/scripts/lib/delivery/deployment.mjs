const hasContainment = (containment) =>
  Boolean(containment?.build || containment?.artifact || containment?.commitSha)

const hasDeployment = (record) => {
  if (!record || typeof record !== 'object') return false
  const place = record.env || record.install || record.environment || record.installReference
  const interval = record.interval || record.deployedAt || (record.validFrom && record.validTo)
  return Boolean(place && interval)
}

export function labelDeployment({ containment, deploymentRecord } = {}) {
  if (hasDeployment(deploymentRecord)) {
    return {
      deployed: true,
      recovered: deploymentRecord.recovered === true,
      status: 'deployed',
      reason: null,
    }
  }
  if (hasContainment(containment)) {
    return {
      deployed: false,
      recovered: false,
      status: 'unknown',
      reason: 'containment-not-deployment',
    }
  }
  return {
    deployed: false,
    recovered: false,
    status: 'unknown',
    reason: 'missing-deployment-record',
  }
}
