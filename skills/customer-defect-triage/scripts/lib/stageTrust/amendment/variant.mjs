export const AMENDMENT_SUCCESSOR_VERSIONS = Object.freeze(["v2", "v3", "v4", "v5", "v6", "v7", "v8"]);
export const AMENDMENT_SURFACE_VERSIONS = Object.freeze(["v5", "v6", "v7", "v8"]);

export const amendmentVariant = (version = "v2") => {
  if (!AMENDMENT_SUCCESSOR_VERSIONS.includes(version)) throw new Error("AMENDMENT_VERSION_INVALID");
  const suffix = version.slice(1);
  return Object.freeze({
    version,
    error: `AMENDMENT_V${suffix}_INVALID`,
    directory: `gates/stage-2/trust-amendments/${version}`,
    evidence: version === "v8" ? "attempts/v7" : `attempts/${version}`,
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
