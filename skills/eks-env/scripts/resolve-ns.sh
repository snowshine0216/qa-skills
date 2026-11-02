#!/usr/bin/env bash
# resolve-ns.sh — source this file to get the resolve_ns function
# Resolves short aliases to full namespace names.
#
# Usage: source skills/eks-env/scripts/resolve-ns.sh
#        ns=$(resolve_ns u6btx)

resolve_ns() {
  local input="$1"
  local resolved=""
  case "$input" in
    u6btx|env-ar1sr7v6ys5jhq96) resolved="env-ar1sr7v6ys5jhq96" ;;
    pq2sm|env-h3j8i7mvvjo85j7g) resolved="env-h3j8i7mvvjo85j7g" ;;
    v85h4|env-mdhjqg9uxfde763c) resolved="env-mdhjqg9uxfde763c" ;;
    wix8a|env-6gkvdnj2qdswsvp4) resolved="env-6gkvdnj2qdswsvp4" ;;
    o2fz9|env-bbgp86oxt9myb7h9) resolved="env-bbgp86oxt9myb7h9" ;;
    jlonq|env-o0glv9rywnajqv7i) resolved="env-o0glv9rywnajqv7i" ;;
    pkb3f|env-8s08da361qq2jqje) resolved="env-8s08da361qq2jqje" ;;
    3mfe8|env-5lih6wl7pvpnrygl) resolved="env-5lih6wl7pvpnrygl" ;;
    9ahb2|env-xt7onwm5e9yt8dwa) resolved="env-xt7onwm5e9yt8dwa" ;;
    cainb|env-fa80od80v0elfksv) resolved="env-fa80od80v0elfksv" ;;
    lod74|env-kozcqnp2we5nr1uk) resolved="env-kozcqnp2we5nr1uk" ;;
    4stze|env-mpqydjxdyfe5wx7c) resolved="env-mpqydjxdyfe5wx7c" ;;
    osk33|env-sjqgjxjkk9az583p) resolved="env-sjqgjxjkk9az583p" ;;
    54nav|env-523sfnijw6d27c3c) resolved="env-523sfnijw6d27c3c" ;;
    am299|env-68hgi1qx77vmlf38) resolved="env-68hgi1qx77vmlf38" ;;
    yga50|env-2ukq4dq8kj59x8fw) resolved="env-2ukq4dq8kj59x8fw" ;;
    yfwtn|ywtn|env-9u04tp2pe646y7ag)  resolved="env-9u04tp2pe646y7ag" ;;
    54kcg|env-smb00our579r08q9) resolved="env-smb00our579r08q9" ;;
    ac4b2|env-4ehx2ylx9ulp9co0) resolved="env-4ehx2ylx9ulp9co0" ;;
    h7kzr|env-e45tfatj5belyziv) resolved="env-e45tfatj5belyziv" ;;
    mtnd7|env-92ux75gfn2esv6zl) resolved="env-92ux75gfn2esv6zl" ;;
    pqc3c|env-rbu1u1xg3lt4eqjv) resolved="env-rbu1u1xg3lt4eqjv" ;;
    dgkcx|env-bt0pzi9c) resolved="env-bt0pzi9c" ;;
    # Deliberately strict: an unrecognised input fails HERE, before any caller
    # touches a kubeconfig or the cluster. migrate-nfs.sh deletes an entire
    # environment, so a typo must not get past this point. Adding a namespace
    # here also requires a $EKS_DIR/<ns>.kubeconfig (see gen-kubeconfig.sh) —
    # passing arbitrary namespaces through would only move the failure one step
    # later, to a missing-kubeconfig error.
    *) echo "Error: unknown namespace or alias '$input'. Valid aliases: u6btx, pq2sm, v85h4, wix8a, o2fz9, jlonq, pkb3f, 3mfe8, 9ahb2, cainb, lod74, 4stze, osk33, 54nav, am299, yga50, yfwtn, 54kcg, ac4b2, h7kzr, mtnd7, pqc3c" >&2; return 1 ;;
  esac
  echo "$resolved"
}

# resolve_cr_name <namespace> -> the MstrEnvironment CR's real metadata.name
#
# The CR name is NOT reliably the namespace name: 45 of 76 envs on this cluster
# name the CR something else entirely (osk33's namespace env-sjqgjxjkk9az583p
# holds a CR named `mci-osk33-dev`; env-yi0xg96n holds `agent-mizhu`), and the
# names follow no pattern — `source`, `backup`, `target`, `feature`, `test-env`.
# Any `kubectl get mstrenvironment <ns> -n <ns>` is therefore a latent bug.
#
# Requires KUBECONFIG to already point at the right cluster.
resolve_cr_name() {
  local ns="$1"
  local out rc name count
  # items[*] (not items[0]) so a namespace holding more than one CR is DETECTED
  # rather than silently resolved to whichever kubectl happened to list first —
  # migrate-nfs.sh feeds this straight into `kubectl delete`.
  out=$(kubectl get mstrenvironment -n "$ns" \
          -o jsonpath='{.items[*].metadata.name}' 2>&1); rc=$?
  if [[ $rc -ne 0 ]]; then
    # Keep kubectl's own message: an expired token, an unreachable API server
    # and a denied RBAC verb are all fixable, and must not be reported as
    # "the environment does not exist".
    echo "Error: cannot list MstrEnvironment in namespace '$ns' (kubectl exit $rc): $out" >&2
    return 1
  fi
  # Trim whitespace so a blank/whitespace-only reply is treated as "no CR"
  # rather than silently becoming an empty resource name in the caller.
  name="${out#"${out%%[![:space:]]*}"}"
  name="${name%"${name##*[![:space:]]}"}"
  if [[ -z "$name" ]]; then
    echo "Error: no MstrEnvironment CR found in namespace '$ns'" >&2
    return 1
  fi
  count=$(printf '%s' "$name" | wc -w | tr -d '[:space:]')
  if [[ "$count" -ne 1 ]]; then
    echo "Error: namespace '$ns' holds $count MstrEnvironment CRs ($name) — refusing to guess" >&2
    return 1
  fi
  printf '%s\n' "$name"
}
