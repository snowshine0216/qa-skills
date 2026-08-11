#!/usr/bin/env bash
# Capture the cluster state that must survive an NFS PVC recreation.

capture_current_storage_state() { # $1=output dir $2=CR name
  local out_dir="$1" cr_name="$2"
  kc get mstrenvironment "$cr_name" -o json > "$out_dir/cr.current.json" 2>/dev/null \
    || die "Environment $NS (CR $cr_name) not found (or cluster unreachable)"
  PVC_CLAIM=$(kc get pvc -o name 2>/dev/null | sed 's#persistentvolumeclaim/##' | grep -E -- '-persistent-storage$' | grep -v -- '-worker-node-' | head -1)
  [[ -n "$PVC_CLAIM" ]] || die "Could not find the shared -persistent-storage PVC in $NS"
  RELEASE="${PVC_CLAIM%-persistent-storage}"
  CUR_SC=$(kc get pvc "$PVC_CLAIM" -o jsonpath='{.spec.storageClassName}' 2>/dev/null)
  PV=$(kc get pvc "$PVC_CLAIM" -o jsonpath='{.spec.volumeName}' 2>/dev/null)
  DNS=$(kc get mstrenvironment "$cr_name" -o jsonpath='{.spec.dnsEntry}' 2>/dev/null)
  LB_IP=$(kc get svc "${RELEASE}-istio-ingressgateway" -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null)
}

capture_odbc_state() { # $1=output dir
  local out_dir="$1" pod cont path pods
  # OUT_DIR is reused across attempts. Remove both markers before probing so a
  # missing pod, unresolved ODBCINI, or failed read cannot resurrect stale DSN
  # state from an earlier migration.
  rm -f "$out_dir/odbc.ini.current" "$out_dir/odbc.ini.current.path" \
    || die "Could not clear stale ODBC capture artifacts"
  pods=$(kc get pods -o name 2>/dev/null) || die "Could not list pods while capturing ODBC state"
  pod=$(printf '%s\n' "$pods" | sed 's#pod/##' | grep -E -- '-iserver-0$' | head -1)
  [[ -n "$pod" ]] || die "No iServer pod found; cannot capture ODBC state"
  cont=$(kc get pod "$pod" -o jsonpath='{.spec.containers[0].name}' 2>/dev/null) \
    || die "Could not resolve the iServer container while capturing ODBC state"
  [[ -n "$cont" ]] || die "iServer container name is empty; cannot capture ODBC state"
  path=$(capture_exec "$pod" -c "$cont" -- sh -c 'PID=$(pgrep -x MSTRSvr | head -1); tr "\0" "\n" < /proc/$PID/environ | grep "^ODBCINI=" | cut -d= -f2-' 2>/dev/null) \
    || die "Could not resolve ODBCINI from the live MSTRSvr process"
  [[ -n "$path" ]] || die "Could not resolve ODBCINI from the live MSTRSvr process"
  if capture_exec "$pod" -c "$cont" -- cat "$path" > "$out_dir/odbc.ini.current" 2>/dev/null; then
    printf '%s\n' "$path" > "$out_dir/odbc.ini.current.path" \
      || die "Could not persist the captured ODBCINI path"
  else
    rm -f "$out_dir/odbc.ini.current" || die "Could not remove failed ODBC capture artifact"
    die "Could not read resolved ODBCINI=$path from the live iServer"
  fi
}

capture_tomcat_state() { # $1=output dir
  local out_dir="$1" pod cont
  LIB_POD=$(pod_for_tier "$RELEASE" library) || die "No Library pod found; cannot capture config"
  cont=$(container_for_pod "$LIB_POD")
  capture_exec "$LIB_POD" -c "$cont" -- cat /usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties > "$out_dir/configOverride.properties.current" 2>/dev/null || die "Could not capture Library configOverride.properties"
  MOBILE_POD=$(pod_for_tier "$RELEASE" mobile) || die "No Mobile pod found; cannot capture persisted Mobile configuration"
  cont=$(container_for_pod "$MOBILE_POD")
  capture_exec "$MOBILE_POD" -c "$cont" -- tar czf - -C /usr/local/tomcat/webapps/0/WEB-INF/xml mobile > "$out_dir/mobile-config.current.tgz" 2>/dev/null || die "Could not capture Mobile configuration"
  tar tzf "$out_dir/mobile-config.current.tgz" | grep -q '^mobile/' || die "Captured Mobile configuration archive is invalid"
}

capture_standard_secrets() { # $1=output dir
  local out_dir="$1" secret
  CAPTURED_SECRETS=()
  for secret in jfrog-secret hypernow-certificate-secret image-pull-secret; do
    if kc get secret "$secret" -o yaml > "$out_dir/secret-$secret.yaml" 2>/dev/null; then CAPTURED_SECRETS+=("$secret"); fi
  done
}

capture_migration_state() { # $1=output dir $2=CR name
  capture_current_storage_state "$1" "$2"
  capture_odbc_state "$1"
  capture_tomcat_state "$1"
  capture_retained_plugins "$RELEASE" "$LIB_POD" "$1"
  capture_standard_secrets "$1"
}
