#!/usr/bin/env bash
# doctor-checks.sh — source this file to get eks-doctor's classifiers.
#
# Usage: source skills/eks-env/scripts/doctor-checks.sh
#        verdict=$(classify_paconsumer "$ERR_MSG" "$PAC_CRASH")
#
# Every function here is pure: strings in, a verdict string out. No kubectl, no
# cluster, no filesystem. eks-doctor.sh does the I/O and hands the text over.
# That split is what makes the verdicts unit-testable against captured
# `.status.errorMessage` fixtures — see scripts/test/eks_doctor_test.sh.
#
# The `.status.errorMessage` grammar these parse, as observed live on the CTC
# cluster (2026-07-31, all 76 MstrEnvironment CRs):
#
#   The following services are not running: <svc>:<STATUS>[, <svc>:<STATUS>]* [| <prose>]
#
# STATUS is uppercase+underscore (ERROR, NOT_FOUND, STARTING, STOPPED). The
# prose tail is free text and MUST NOT be parsed for service tokens — it
# contains its own colons ("Mutiple errors in monitoring: [CRASHLOOP_BACKOFF]").
# Other errorMessage shapes (helm failures, fabric8 stack traces) have no
# services segment at all and yield no tokens.

# services_segment <err_msg> -> the "<svc>:<STATUS>, …" run, or "" if absent.
#
# Bounded on the left by the fixed operator preamble and on the right by the
# first "|", so the free-text prose tail never reaches the token parser.
services_segment() {
  local msg="$1" seg
  case "$msg" in
    *"The following services are not running:"*) ;;
    *) return 0 ;;
  esac
  seg="${msg#*The following services are not running:}"
  seg="${seg%%|*}"
  printf '%s' "$seg"
}

# service_status <err_msg> <service> -> that service's STATUS token, UPPERCASED,
# or "" when the message does not name that service.
#
# Both halves are matched case-insensitively and the status is normalised to
# uppercase. Every status seen on the cluster today is already uppercase
# (ERROR, NOT_FOUND, STARTING, STOPPED), but a future build emitting `Error`
# must not parse to "" — callers read "" as "clear", so a case change would
# silently switch off the verdicts rather than break loudly.
service_status() {
  local msg="$1" svc="$2" seg
  seg=$(services_segment "$msg")
  [[ -n "$seg" ]] || return 0
  printf '%s' "$seg" \
    | grep -oiE "(^|[^A-Za-z0-9_])${svc}:[A-Za-z_]+" \
    | head -1 \
    | grep -oiE ':[A-Za-z_]+$' \
    | tr -d ':' \
    | tr '[:lower:]' '[:upper:]'
}

# all_services_not_found <err_msg> -> 0 when EVERY listed service is NOT_FOUND.
#
# This is the tell for the version-ahead wedge (inbox entry E): when the
# operator cannot read /etc/config/tags-cmc-<ver>.json it maps no service at
# all, so it reports every one as NOT_FOUND even though the pods are Running.
# It is a version-label problem, not a service problem.
#
# Two or more services are required. A lone NOT_FOUND says one service could not
# be mapped; the cascade's meaning is "the operator mapped NOTHING", and that is
# only visible across several services.
all_services_not_found() {
  local msg="$1" seg tokens total notfound
  seg=$(services_segment "$msg")
  [[ -n "$seg" ]] || return 1
  # Uppercased for the same reason service_status normalises: a case change in
  # the operator's output must not silently reclassify the cascade.
  tokens=$(printf '%s' "$seg" \
    | grep -oE '[A-Za-z][A-Za-z0-9_]*:[A-Za-z_]+' \
    | tr '[:lower:]' '[:upper:]' || true)
  [[ -n "$tokens" ]] || return 1
  total=$(printf '%s\n' "$tokens" | grep -c '[^[:space:]]' || true)
  notfound=$(printf '%s\n' "$tokens" | grep -c ':NOT_FOUND$' || true)
  [[ "$total" -ge 2 && "$total" -eq "$notfound" ]]
}

# crashing_pod <pod_lines> <name_fragment> -> "<pod> <status>" of the first
# match, or "". <pod_lines> is `kubectl get pods --no-headers` output.
crashing_pod() {
  local pod_lines="$1" fragment="$2"
  printf '%s\n' "$pod_lines" \
    | awk -v frag="$fragment" \
        '$1 ~ frag && $3 ~ /CrashLoopBackOff|Error|RunContainerError|CreateContainerError/ {print $1" "$3; exit}'
}

# classify_paconsumer <err_msg> <paconsumer_crash_line> -> fail|cascade|nonfatal|clear
#
#   fail     a real Platform Analytics warehouse migration abort
#   cascade  paconsumer is named, but only inside the NOT_FOUND-everything
#            cascade — the PA verdict is suppressed and the version-ahead check
#            owns the diagnosis
#   nonfatal paconsumer is named with a status that is not an error (STARTING,
#            or a lone NOT_FOUND)
#   clear    no paconsumer signal
#
# Before this split, eks-doctor.sh fired the PA verdict on a bare
# `grep -qiE 'paconsumer'` against errorMessage. Under the cascade that matched
# `paconsumer:NOT_FOUND` and produced a red FAIL while the pod was 2/2 Running
# with 0 restarts — observed on u6btx and pq2sm, 2026-07-31.
classify_paconsumer() {
  local msg="$1" pac_crash="${2:-}" status
  # Pod-level evidence outranks the message: a crashing paconsumer pod is a real
  # failure whatever the CR says, and the message can lag a reconcile.
  if [[ -n "$pac_crash" ]]; then
    printf 'fail\n'; return 0
  fi
  status=$(service_status "$msg" paconsumer)
  case "$status" in
    "")                                     printf 'clear\n' ;;
    ERROR|FAILED|CRASHLOOP_BACKOFF|STOPPED) printf 'fail\n' ;;
    NOT_FOUND) if all_services_not_found "$msg"; then
                 printf 'cascade\n'
               else
                 printf 'nonfatal\n'
               fi ;;
    *)                                      printf 'nonfatal\n' ;;
  esac
}

# classify_version_ahead <err_msg> <spec_version> -> "<kind> <version>" or "".
#
# Inbox entry E. The operator image ships per-version assets that stop at 26.08:
# charts at /home/mstr/operator/helm/microstrategy-<ver>.tgz and service tags at
# /etc/config/tags-cmc-<ver>.json. A CR carrying a spec.microstrategyVersion
# beyond that wedges every upgrade, in up to three visible ways:
#
#   tags     the tags file is missing        (LIVE: 6 helm-val-bi envs at 26.09)
#   chart    the helm chart is missing
#   build    -- folded into `tags`: the operator's "Failed to load build for
#            version <v>" is always accompanied by the FileNotFoundException
#            naming the tags file, so the tags arm claims it first
#   cascade  no asset is named, but every service is NOT_FOUND
#
# Naming an asset is NOT enough on its own. `cannot re-use a name that is still
# in use` (inbox entry C) quotes microstrategy-26.08.tgz in the helm command
# line it echoes back, and that chart exists — so each arm requires a
# not-found proof term alongside the filename.
classify_version_ahead() {
  local msg="$1" spec_ver="${2:-}" ver
  local missing_re='not found|No such file or directory|FileNotFoundException'

  if printf '%s' "$msg" | grep -qiE "$missing_re"; then
    ver=$(printf '%s' "$msg" \
      | grep -oE 'tags-cmc-[0-9]+\.[0-9]+(\.[0-9]+)*\.json' \
      | head -1 | sed -E 's/^tags-cmc-//; s/\.json$//')
    if [[ -n "$ver" ]]; then printf 'tags %s\n' "$ver"; return 0; fi

    ver=$(printf '%s' "$msg" \
      | grep -oE 'microstrategy-[0-9]+\.[0-9]+(\.[0-9]+)*\.tgz' \
      | head -1 | sed -E 's/^microstrategy-//; s/\.tgz$//')
    if [[ -n "$ver" ]]; then printf 'chart %s\n' "$ver"; return 0; fi
  fi

  ver=$(printf '%s' "$msg" \
    | grep -oiE 'Failed to load build for version [0-9]+\.[0-9]+(\.[0-9]+)*' \
    | head -1 | grep -oE '[0-9]+\.[0-9]+(\.[0-9]+)*' | head -1)
  if [[ -n "$ver" ]]; then printf 'build %s\n' "$ver"; return 0; fi

  # No asset named, but the shape gives it away. Report the spec version, since
  # that is the field the operator failed to resolve and the field to roll back.
  if all_services_not_found "$msg"; then
    printf 'cascade %s\n' "${spec_ver:-<unset>}"; return 0
  fi
  return 0
}

# classify_integrity_service <err_msg> <integrity_crash_line> -> fail|clear
#
# Inbox entry F. `integrity-service` CrashLoopBackOff is a Test Center MIGRATOR
# defect, not an image-pin problem: the migrator picks upgrade scripts over the
# range (installed, target], so DDL added to upgrade/<ver>/ after the DB was
# first stamped <ver> never runs. It reproduces on both the m2021 and m2608
# tags. Independent of the version-ahead wedge, and older than it.
#
# NOT_FOUND is deliberately not a fail: under the cascade every service reads
# NOT_FOUND, and that says nothing about the migrator.
classify_integrity_service() {
  local msg="$1" crash="${2:-}" status
  if [[ -n "$crash" ]]; then
    printf 'fail\n'; return 0
  fi
  status=$(service_status "$msg" integrityService)
  case "$status" in
    ERROR|FAILED|CRASHLOOP_BACKOFF) printf 'fail\n' ;;
    *)                              printf 'clear\n' ;;
  esac
}
