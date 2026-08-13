const versions = Object.freeze(["v2", "v3", "v4", "v5", "v6", "v7"]);

export const amendmentVariant = (version = "v2") => {
  if (!versions.includes(version)) throw new Error("AMENDMENT_VERSION_INVALID");
  const suffix = version.slice(1);
  return Object.freeze({
    version,
    error: `AMENDMENT_V${suffix}_INVALID`,
    directory: `gates/stage-2/trust-amendments/${version}`,
    evidence: `attempts/${version}`,
    schemas: Object.freeze({
      baseline: `customer-defect-triage/stage-trust-amendment-baseline/${version}`,
      successor: `customer-defect-triage/stage-trust-amendment-successor/${version}`,
      contract: `customer-defect-triage/stage-trust-amendment-contract/${version}`,
      verification: `customer-defect-triage/stage-trust-amendment-verification/${version}`,
      approval: `customer-defect-triage/stage-trust-amendment-approval/${version}`,
      seal: `customer-defect-triage/stage-trust-amendment-seal/${version}`,
    }),
  });
};
