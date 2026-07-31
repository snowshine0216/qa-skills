#!/usr/bin/env bash
# Unit tests for doctor-checks.sh — the pure classifiers behind eks-doctor.sh.
#
# Every classifier takes strings and returns a verdict string. No kubectl, no
# cluster, no filesystem: eks-doctor.sh does the I/O and hands the text here.
#
# FIXTURE PROVENANCE. Strings marked LIVE were captured verbatim from
# `.status.errorMessage` on the CTC cluster on 2026-07-31 via
# `kubectl get mstrenvironment -A -o json`. The one string marked RECONSTRUCTED
# is the NOT_FOUND-everything cascade from the 26.09 wedge: every affected env
# had already been rolled back to 26.08 by the time this stage was implemented
# (`grep -c NOT_FOUND` over all 76 CRs returned 0) and the operator pod logs had
# rotated past it, so no verbatim capture survives. It is assembled from the
# inbox entry's description ("lists every service as NOT_FOUND") applied to the
# LIVE message template. If a real capture ever turns up, replace it here first.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENTRY="$HERE/../doctor-checks.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

assert_eq() {
  local got="$1" want="$2" label="$3"
  if [[ "$got" == "$want" ]]; then
    note "PASS $label"
  else
    note "FAIL $label -> got '$got', want '$want'"
  fi
}

# shellcheck source=../doctor-checks.sh
source "$ENTRY"

# --- 0. preflight: every unit under test must actually exist ------------------
# Without this, a missing function is not a red suite: bash prints "command not
# found" to stderr, the substitution yields "", and every assertion that expects
# an empty verdict passes vacuously. Measured on the first red run of this file:
# 18 of 46 assertions "passed" against an implementation file that did not exist.
for fn in service_status all_services_not_found classify_paconsumer \
          classify_version_ahead classify_integrity_service crashing_pod; do
  if declare -F "$fn" >/dev/null; then
    note "PASS $fn is defined"
  else
    note "FAIL $fn is defined -- every assertion below it is vacuous"
  fi
done

# --- fixtures ----------------------------------------------------------------

# LIVE — u6btx, pq2sm, mtnd7, wix8a, and 16 more envs, 2026-07-31.
MSG_INTEGRITY='The following services are not running: integrityService:ERROR | integrityService is CrashLoopBackOff.'
# LIVE — env-rbu1u1xg3lt4eqjv (pqc3c): the same defect without the prose tail.
MSG_INTEGRITY_BARE='The following services are not running: integrityService:ERROR'
# LIVE — 3mfe8; a different service, with a colon inside the prose tail that the
# token parser must not mistake for a service:STATUS pair.
MSG_UNIVERSAL='The following services are not running: universalSemantic:ERROR | Mutiple errors in monitoring: [CRASHLOOP_BACKOFF] coordinator is CrashLoopBackOff., [CRASHLOOP_BACKOFF] coordinator is CrashLoopBackOff..'
# LIVE — env-hoa0kkow: two services, comma-separated, no prose tail.
MSG_TWO_SERVICES='The following services are not running: elasticsearchService:ERROR, searchService:ERROR'
# LIVE — env-9yr815i5: a non-error transient status.
MSG_STARTING='The following services are not running: scripthub:STARTING'
# LIVE — helm-val-bi-23204f2d and 5 sibling envs still pinned at 26.09.
MSG_TAGS_MISSING='/etc/config/tags-cmc-26.09.json (No such file or directory)'
# LIVE — env-35qpq88y (CR test-env). Entry C. NAMES a microstrategy-<ver>.tgz
# but is NOT a missing-chart error; the version-ahead check must not fire.
MSG_NAME_IN_USE='Exec helm install mstr-env-zibkh /home/mstr/operator/helm/microstrategy-26.08.tgz -f /tmp/values-env-35qpq88y-kxpzy.yaml -n env-35qpq88y --timeout 30m failed:
 [Error: INSTALLATION FAILED: cannot re-use a name that is still in use]'
# LIVE — env-yi0xg96n (CR agent-mizhu) and 4 more: the autobot chart template bug.
MSG_AUTOBOT='Exec helm upgrade mstr-env-caosg-autobot2 /home/mstr/operator/helm/autobot-26.08.tgz -f /tmp/values-env-yi0xg96n-htyub.yaml -n env-yi0xg96n --timeout 30m failed:
 [Error: UPGRADE FAILED: template: autobot/charts/ai-engine-ingestion-service/templates/recommendations-cronjob.yaml:11:36: executing "autobot/charts/ai-engine-ingestion-service/templates/recommendations-cronjob.yaml" at <include "common.libraryContextPath" .>: error calling include: template: autobot/charts/common/templates/_helpers.tpl:1043:14: executing "common.libraryContextPath" at <.Values.global.library.encodedWebApplications>: nil pointer evaluating interface {}.encodedWebApplications]'
# LIVE — env-scb: a FieldManagerConflict, dense with colons the parser must skip.
MSG_FIELDMANAGER='Failure executing: PATCH at: https://10.96.0.1:443/api/v1/namespaces/env-scb/secrets/mstr-env-8u2ky-ai-service-config?fieldManager=fabric8. Message: Apply failed with 1 conflict: conflict with "node-fetch" using v1: .data.llm_cloud_config.json. Received status: Status(apiVersion=v1, code=409, reason=Conflict, status=Failure).'

# RECONSTRUCTED — see FIXTURE PROVENANCE above. The 26.09 wedge: the operator
# cannot read tags-cmc-26.09.json, so it maps no service at all and lists every
# one as NOT_FOUND. paconsumer is in that list while its pod is 2/2 Running.
MSG_CASCADE='The following services are not running: iserver:NOT_FOUND, library:NOT_FOUND, paconsumer:NOT_FOUND, integrityService:NOT_FOUND, collaboration:NOT_FOUND, elasticsearchService:NOT_FOUND, searchService:NOT_FOUND, universalSemantic:NOT_FOUND'
# RECONSTRUCTED — the chart half of the same wedge, from the inbox entry.
MSG_CHART_MISSING='Exec helm upgrade mstr-env-abcde /home/mstr/operator/helm/microstrategy-26.09.tgz -f /tmp/values.yaml -n env-x --timeout 30m failed:
 [Error: UPGRADE FAILED: path "/home/mstr/operator/helm/microstrategy-26.09.tgz" not found]'
# RECONSTRUCTED — the operator-side tell quoted in the inbox entry.
MSG_LOAD_BUILD='ServiceStatusesHolder — Failed to load build for version 26.09: java.io.FileNotFoundException: /etc/config/tags-cmc-26.09.json'

# LIVE — u6btx pod list, 2026-07-31: integrity-service crashing, paconsumer healthy.
PODS_U6BTX='mstr-env-rtbin-integrity-service-8475979d5-m685j                  0/2   CrashLoopBackOff   70 (4m25s ago)   177m
mstr-env-rtbin-paconsumer-866cff6df8-v97vr                        2/2   Running            0                176m'
PODS_PA_CRASH='mstr-env-rtbin-paconsumer-866cff6df8-v97vr                        1/2   CrashLoopBackOff   12 (30s ago)   40m'
PODS_HEALTHY='mstr-env-rtbin-integrity-service-8475979d5-m685j                  2/2   Running   0   177m
mstr-env-rtbin-paconsumer-866cff6df8-v97vr                        2/2   Running   0   176m'

# --- 1. service_status: pull one service's status token out of the message ----
assert_eq "$(service_status "$MSG_INTEGRITY" integrityService)" "ERROR" \
  "service_status reads integrityService:ERROR"
assert_eq "$(service_status "$MSG_INTEGRITY_BARE" integrityService)" "ERROR" \
  "service_status works without a prose tail"
assert_eq "$(service_status "$MSG_CASCADE" paconsumer)" "NOT_FOUND" \
  "service_status reads paconsumer:NOT_FOUND from the cascade"
assert_eq "$(service_status "$MSG_TWO_SERVICES" searchService)" "ERROR" \
  "service_status reads the second of two comma-separated services"
assert_eq "$(service_status "$MSG_STARTING" scripthub)" "STARTING" \
  "service_status reads a non-error status"
assert_eq "$(service_status "$MSG_INTEGRITY" paconsumer)" "" \
  "service_status is empty for a service the message does not name"
assert_eq "$(service_status "$MSG_TAGS_MISSING" paconsumer)" "" \
  "service_status is empty when the message has no services segment at all"

# The prose after '|' must not be parsed: 'monitoring: [CRASHLOOP_BACKOFF]' is
# not a service:STATUS pair, and neither is anything in a fabric8 stack trace.
assert_eq "$(service_status "$MSG_UNIVERSAL" monitoring)" "" \
  "service_status ignores a colon in the prose tail"
assert_eq "$(service_status "$MSG_FIELDMANAGER" Message)" "" \
  "service_status ignores colons in a FieldManagerConflict message"

# Every status observed on the cluster today is uppercase, but a status that is
# not must NOT parse to "" — that reads as "clear" and would silence the very
# verdicts this stage adds. Normalise instead of going quiet.
assert_eq "$(service_status 'The following services are not running: integrityService:Error' integrityService)" "ERROR" \
  "service_status normalises a mixed-case status rather than returning empty"
assert_eq "$(classify_integrity_service 'The following services are not running: integrityService:Error' "")" "fail" \
  "a mixed-case integrityService:Error still fails, it does not go quiet"
assert_eq "$(classify_paconsumer 'The following services are not running: paconsumer:error' "")" "fail" \
  "a lowercase paconsumer:error still fails, it does not go quiet"
if all_services_not_found 'The following services are not running: iserver:Not_Found, library:not_found'; then
  note "PASS all_services_not_found is case-insensitive"
else
  note "FAIL all_services_not_found is case-insensitive"
fi

# --- 2. all_services_not_found: the cascade shape --------------------------—--
if all_services_not_found "$MSG_CASCADE"; then
  note "PASS all_services_not_found is true for the NOT_FOUND-everything cascade"
else
  note "FAIL all_services_not_found is true for the NOT_FOUND-everything cascade"
fi
for m in "$MSG_INTEGRITY" "$MSG_TWO_SERVICES" "$MSG_STARTING" "$MSG_TAGS_MISSING" "$MSG_AUTOBOT" ""; do
  if all_services_not_found "$m"; then
    note "FAIL all_services_not_found stays false for '${m:0:44}…'"
  else
    note "PASS all_services_not_found stays false for '${m:0:44}…'"
  fi
done
# A single NOT_FOUND is not a cascade — the cascade's meaning is "the operator
# mapped NOTHING", which needs more than one service to be visible.
if all_services_not_found 'The following services are not running: paconsumer:NOT_FOUND'; then
  note "FAIL a single NOT_FOUND service is not treated as a cascade"
else
  note "PASS a single NOT_FOUND service is not treated as a cascade"
fi

# --- 3. classify_paconsumer — the false positive this stage exists to kill ----
# A7 (first half): suppressed on an all-NOT_FOUND message.
assert_eq "$(classify_paconsumer "$MSG_CASCADE" "")" "cascade" \
  "PA verdict is SUPPRESSED under the NOT_FOUND cascade (the u6btx/pq2sm false positive)"
# A7 (second half): still fires on a real paconsumer:ERROR.
assert_eq "$(classify_paconsumer 'The following services are not running: paconsumer:ERROR' "")" "fail" \
  "PA verdict still fires on paconsumer:ERROR"
# Pod-level evidence outranks the message: a crashing pod is a real PA failure
# even while the message is a cascade.
assert_eq "$(classify_paconsumer "$MSG_CASCADE" "mstr-env-rtbin-paconsumer-866cff6df8-v97vr CrashLoopBackOff")" "fail" \
  "a crashing paconsumer pod overrides cascade suppression"
assert_eq "$(classify_paconsumer "" "mstr-env-rtbin-paconsumer-866cff6df8-v97vr CrashLoopBackOff")" "fail" \
  "a crashing paconsumer pod fails even with an empty errorMessage"
assert_eq "$(classify_paconsumer "$MSG_INTEGRITY" "")" "clear" \
  "PA verdict is clear when the message names a different service (u6btx today)"
assert_eq "$(classify_paconsumer "" "")" "clear" \
  "PA verdict is clear on a healthy env"
assert_eq "$(classify_paconsumer 'The following services are not running: paconsumer:STARTING' "")" "nonfatal" \
  "paconsumer:STARTING is reported, but is not a migration abort"

# --- 4. classify_version_ahead (entry E) --------------------------------------
assert_eq "$(classify_version_ahead "$MSG_TAGS_MISSING" 26.09)" "tags 26.09" \
  "version-ahead names the missing tags-cmc file (LIVE helm-val-bi envs)"
assert_eq "$(classify_version_ahead "$MSG_CHART_MISSING" 26.09)" "chart 26.09" \
  "version-ahead names the missing helm chart"
assert_eq "$(classify_version_ahead "$MSG_LOAD_BUILD" 26.09)" "tags 26.09" \
  "version-ahead fires on the operator's load-build failure"
assert_eq "$(classify_version_ahead "$MSG_CASCADE" 26.09)" "cascade 26.09" \
  "the NOT_FOUND cascade alone implicates the spec version"
assert_eq "$(classify_version_ahead "$MSG_CASCADE" "")" "cascade <unset>" \
  "cascade verdict is honest when spec.microstrategyVersion is unreadable"

# The three regressions that matter: messages that MENTION a versioned asset or
# a helm failure but are a different defect entirely.
assert_eq "$(classify_version_ahead "$MSG_NAME_IN_USE" 26.08)" "" \
  "no version-ahead verdict on 'cannot re-use a name' (names microstrategy-26.08.tgz)"
assert_eq "$(classify_version_ahead "$MSG_AUTOBOT" 26.08)" "" \
  "no version-ahead verdict on the autobot chart template bug"
assert_eq "$(classify_version_ahead "$MSG_INTEGRITY" 26.08)" "" \
  "no version-ahead verdict on the integrity-service defect"
assert_eq "$(classify_version_ahead "" 26.08)" "" \
  "no version-ahead verdict on a healthy env"

# --- 5. classify_integrity_service (entry F) ----------------------------------
assert_eq "$(classify_integrity_service "$MSG_INTEGRITY" "$(crashing_pod "$PODS_U6BTX" -integrity-service-)")" "fail" \
  "integrity-service defect is named on u6btx (message + crashing pod)"
assert_eq "$(classify_integrity_service "$MSG_INTEGRITY_BARE" "")" "fail" \
  "integrity-service defect is named from the message alone"
assert_eq "$(classify_integrity_service "" "mstr-env-rtbin-integrity-service-8475979d5-m685j CrashLoopBackOff")" "fail" \
  "integrity-service defect is named from the pod alone"
assert_eq "$(classify_integrity_service "$MSG_CASCADE" "")" "clear" \
  "integrityService:NOT_FOUND under the cascade is NOT the migrator defect"
assert_eq "$(classify_integrity_service "$MSG_UNIVERSAL" "")" "clear" \
  "a different service's ERROR is not the integrity-service defect"
assert_eq "$(classify_integrity_service "" "")" "clear" \
  "integrity-service is clear on a healthy env"

# --- 6. crashing_pod: pure text extraction over `kubectl get pods` lines -------
assert_eq "$(crashing_pod "$PODS_U6BTX" -integrity-service-)" \
  "mstr-env-rtbin-integrity-service-8475979d5-m685j CrashLoopBackOff" \
  "crashing_pod finds the crashing integrity-service pod"
assert_eq "$(crashing_pod "$PODS_U6BTX" -paconsumer-)" "" \
  "crashing_pod ignores the healthy paconsumer pod on the same env"
assert_eq "$(crashing_pod "$PODS_PA_CRASH" -paconsumer-)" \
  "mstr-env-rtbin-paconsumer-866cff6df8-v97vr CrashLoopBackOff" \
  "crashing_pod finds a crashing paconsumer pod"
assert_eq "$(crashing_pod "$PODS_HEALTHY" -integrity-service-)" "" \
  "crashing_pod returns nothing when every pod is Running"
assert_eq "$(crashing_pod "" -paconsumer-)" "" \
  "crashing_pod returns nothing for an empty pod list"

# --- 7. each new verdict routes the operator to a runbook section -------------
# A verdict the operator cannot act on is worth little, so the milestone requires
# a pointer per failure. Stage 2 owns emitting the anchor; Stage 3 writes the
# section it names.
#
# STAGE 3 OBLIGATION: the anchors below are dangling until Stage 3 lands the two
# headings. Stage 3's known_issues_links_test.sh (row A11) must resolve anchors
# emitted by eks-doctor.sh, not only those in the known-issues symptom index —
# otherwise a Stage-3 rename silently breaks these two pointers.
DOCTOR="$HERE/../eks-doctor.sh"
for ref in \
  "references/known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags" \
  "references/debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl"
do
  if grep -qF "$ref" "$DOCTOR"; then
    note "PASS eks-doctor.sh points at $ref"
  else
    note "FAIL eks-doctor.sh points at $ref"
  fi
done

echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] && exit 0 || exit 1
