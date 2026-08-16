import { canonicalJson } from "../canonical-json.mjs";
import { sha256 } from "../sha256.mjs";

const fields = ["issueKey", "evidenceId", "sourceKind", "authorKind", "createdAt", "environment", "outcome", "confidence"];

export const GOLDEN_OBSERVATION_BINDING_SHA256 = "d48461d3a417c49eb7f11a66eddc9cd36b2d1ae4116a04150ca06be96d120ba8";

export const observationBinding = (value) => Object.fromEntries(fields.map((field) => [field, value[field]]));

export const sortedObservationBindings = (values) => values.map(observationBinding).toSorted((left, right) =>
  left.createdAt.localeCompare(right.createdAt) || left.issueKey.localeCompare(right.issueKey) || left.evidenceId.localeCompare(right.evidenceId));

export const observationBindingSha256 = (values) => sha256(canonicalJson(sortedObservationBindings(values)));
