import { createHash } from "node:crypto";
import { canonicalLeanJson } from "../../../../../lib/canonical-json.mjs";

const APPROVAL_KEYS = [
  "approved",
  "approved_at",
  "authorization_digest",
  "human_plan_sha256",
  "reuse_digest",
];
const exactKeys = (value, keys) =>
  value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).sort().join("|") === [...keys].sort().join("|");
const sha256 = (value) =>
  `sha256:${createHash("sha256").update(value).digest("hex")}`;

export function authorizationDigest(authorization) {
  return sha256(canonicalLeanJson(authorization));
}

export function approvalErrors(approval, authorization, humanBytes) {
  if (!exactKeys(approval, APPROVAL_KEYS))
    return ["fix_plan.json approval has invalid fields"];
  const errors = [];
  if (approval.approved !== true)
    errors.push("fix plan needs explicit human approval");
  if (!String(approval.approved_at ?? "").trim())
    errors.push("approval.approved_at is required");
  else if (Number.isNaN(Date.parse(approval.approved_at)))
    errors.push("approval.approved_at must be an ISO-8601 timestamp");
  if (approval.authorization_digest !== authorizationDigest(authorization)) {
    errors.push(
      "approval authorization digest does not match current fix_plan.json authorization",
    );
  }
  if (approval.human_plan_sha256 !== sha256(humanBytes)) {
    errors.push(
      "approval human plan digest does not match current fix_plan.md",
    );
  }
  if (!/^sha256:[a-f0-9]{64}$/.test(String(approval.reuse_digest))) {
    errors.push("approval.reuse_digest must be a canonical SHA-256 identity");
  }
  return errors;
}
