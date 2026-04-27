#!/usr/bin/env bash
# migrate-full.sh — full-mode-only stages for migrate-from-tanzu.sh.
# Sourced by migrate-from-tanzu.sh; does not run standalone.
# Expects vars: TANZU_CTX, TANZU_NS, TANZU_POD, TANZU_CTR,
#               EKS_KCFG, EKS_NS, EKS_POD, EKS_CTR, EKS_ENV_ID,
#               RUN_DIR, LOG, ALIAS, INCLUDE_IMAGES_PLUGINS

PV_ROOT="/opt/mstr/ContainerState"
SCRATCH_REMOTE="/tmp/mig-${ALIAS}-$$"

# ---------- Phase 1a — volumeMount audit ----------
phase_1a_volume_audit() {
  read iso ms <<< "$(begin_stage 1a volume-audit)"
  log "=== Phase 1a — volumeMount audit ==="
  local lib_dep="${EKS_ENV_ID}-library"
  local biweb_dep="${EKS_ENV_ID}-biweb"
  kubectl --context "$TANZU_CTX" -n "$TANZU_NS" get deploy 2>>"$LOG" \
    | grep -E '(library|biweb)' >> "$RUN_DIR/volume-audit.txt" 2>&1 || true
  kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" get deploy "$lib_dep" "$biweb_dep" -o jsonpath='{.items[*].spec.template.spec.containers[*].volumeMounts}' >> "$RUN_DIR/volume-audit.txt" 2>&1 || true
  end_stage 1a volume-audit "$iso" "$ms" pass "audit recorded → volume-audit.txt"
}

# ---------- Phase 1b — EKS backup ----------
phase_1b_eks_backup() {
  read iso ms <<< "$(begin_stage 1b eks-backup)"
  log "=== Phase 1b — EKS backup ==="
  local ts; ts=$(date -u +%Y%m%d-%H%M%S)
  local tarball="$RUN_DIR/eks-backup-libweb-${ts}.tar.gz"
  if ! eks_exec sh -c "cd $PV_ROOT && tar --exclude='library/images' --exclude='library/plugins' --exclude='web/images' --exclude='web/plugins' --exclude='*/logs/*' -czf - library web" \
       > "$tarball" 2>>"$LOG"; then
    end_stage 1b eks-backup "$iso" "$ms" fail "tar pipe failed"
    fail_run "EKS backup failed"
  fi
  if ! tar -tzf "$tarball" >/dev/null 2>&1; then
    end_stage 1b eks-backup "$iso" "$ms" fail "tarball corrupt"
    fail_run "EKS backup tarball is corrupt — likely istio truncation"
  fi
  local sz; sz=$(wc -c < "$tarball")
  end_stage 1b eks-backup "$iso" "$ms" pass "backup ok ($(printf '%d B' $sz)) → $(basename "$tarball")"
}

# ---------- Phase 4a — manifest pull/push ----------
phase_4a_manifest() {
  read iso ms <<< "$(begin_stage 4a manifest)"
  log "=== Phase 4a — manifest pull/push ==="
  local manifest_src="$HERE/manifest-canonical.tsv"
  cp "$manifest_src" "$RUN_DIR/manifest.tsv"
  local scratch_local="$RUN_DIR/scratch"
  mkdir -p "$scratch_local"
  eks_exec sh -c "rm -rf '$SCRATCH_REMOTE' && mkdir -p '$SCRATCH_REMOTE'" >>"$LOG" 2>&1

  local ok=0 fail_count=0 skip=0
  while IFS=$'\t' read -r scope src dest notes; do
    [[ "$scope" == "scope" || -z "$scope" ]] && continue
    if [[ "$scope" == "web-rename" ]]; then continue; fi   # handled in 4b
    log "  -- $scope :: $src -> $dest"
    if ! tanzu_exec test -e "$PV_ROOT/$src"; then log "    SKIP source missing"; skip=$((skip+1)); continue; fi

    local local_tar="$scratch_local/$(echo "$src" | tr '/' '_').tgz"
    local src_dir; src_dir="$(dirname "$src")"
    local src_base; src_base="$(basename "$src")"
    local dest_dir; dest_dir="$(dirname "$dest")"
    local dest_full="$PV_ROOT/$dest"

    if ! kubectl --context "$TANZU_CTX" -n "$TANZU_NS" exec "$TANZU_POD" -c "$TANZU_CTR" -- \
          tar -C "$PV_ROOT/$src_dir" -czf - "$src_base" 2>/dev/null > "$local_tar"; then
      log "    FAIL pull"; fail_count=$((fail_count+1)); continue
    fi
    if ! tar -tzf "$local_tar" >/dev/null 2>&1; then
      log "    FAIL local tar corrupt (istio truncation?)"; fail_count=$((fail_count+1)); continue
    fi

    local push_script="set -e
rm -rf '$SCRATCH_REMOTE/cur' && mkdir -p '$SCRATCH_REMOTE/cur'
tar -xzf - -C '$SCRATCH_REMOTE/cur'
mkdir -p '$PV_ROOT/$dest_dir'
rm -rf '$dest_full'
mv '$SCRATCH_REMOTE/cur/$src_base' '$dest_full'
"
    if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec -i "$EKS_POD" -c "$EKS_CTR" -- \
          sh -c "$push_script" < "$local_tar" 2>>"$LOG"; then
      log "    FAIL push"; fail_count=$((fail_count+1)); continue
    fi
    log "    OK"
    ok=$((ok+1))
  done < "$RUN_DIR/manifest.tsv"

  eks_exec sh -c "rm -rf '$SCRATCH_REMOTE'" >>"$LOG" 2>&1 || true
  if [[ $fail_count -gt 0 ]]; then
    end_stage 4a manifest "$iso" "$ms" fail "$ok OK / $fail_count FAIL / $skip SKIP"
    fail_run "manifest stage had $fail_count failures"
  else
    end_stage 4a manifest "$iso" "$ms" pass "$ok OK / $fail_count FAIL / $skip SKIP"
  fi
}

# ---------- Phase 4b — web-rename ----------
phase_4b_web_rename() {
  read iso ms <<< "$(begin_stage 4b web-rename)"
  log "=== Phase 4b — web persist file rename ==="
  local tanzu_iserver_upper eks_iserver_upper
  tanzu_iserver_upper=$(echo "MCI-${ALIAS}-DEV-ISERVER-0" | tr '[:lower:]' '[:upper:]')
  eks_iserver_upper=$(echo "$EKS_ENV_ID-ISERVER-0" | tr '[:lower:]' '[:upper:]')
  local persist_dir="$PV_ROOT/web/webapps/web-wa-default/persist"
  if eks_exec test -e "${persist_dir}/sys_defaults_${tanzu_iserver_upper}.properties" 2>>"$LOG"; then
    if eks_exec mv "${persist_dir}/sys_defaults_${tanzu_iserver_upper}.properties" \
                   "${persist_dir}/sys_defaults_${eks_iserver_upper}.properties" 2>>"$LOG"; then
      end_stage 4b web-rename "$iso" "$ms" pass "renamed sys_defaults_${tanzu_iserver_upper}.properties → ${eks_iserver_upper}"
      return
    fi
    end_stage 4b web-rename "$iso" "$ms" fail "mv command failed"
    fail_run "web-rename failed"
  fi
  end_stage 4b web-rename "$iso" "$ms" skipped "no tanzu-named persist file present (likely already renamed)"
}

# ---------- Phase 4c — host-specific diff (review only) ----------
phase_4c_host_specific_diff() {
  read iso ms <<< "$(begin_stage 4c host-specific-diff)"
  log "=== Phase 4c — host-specific file diff (review only) ==="
  local files=("AdminServers.xml" "i-server_nodes.properties" "OidcConfig.json")
  local container_paths=(
    "$PV_ROOT/web/webapps/web-wa-default/WEB-INF/xml/AdminServers.xml"
    "$PV_ROOT/web/webapps/web-wa-default/WEB-INF/xml/i-server_nodes.properties"
    "$PV_ROOT/web/webapps/web-wa-default/WEB-INF/classes/auth/Oidc/OidcConfig.json"
  )
  local tanzu_paths=(
    "$PV_ROOT/web/config/xml/AdminServers.xml"
    "$PV_ROOT/web/config/xml/i-server_nodes.properties"
    "$PV_ROOT/web/auth/Oidc/OidcConfig.json"
  )
  local notes=""
  for i in "${!files[@]}"; do
    local f="${files[$i]}"
    tanzu_exec cat "${tanzu_paths[$i]}" > "$RUN_DIR/tanzu-source/$f" 2>>"$LOG" || true
    eks_exec   cat "${container_paths[$i]}" > "$RUN_DIR/eks-current/$f" 2>>"$LOG" || true
    if ! diff -q "$RUN_DIR/tanzu-source/$f" "$RUN_DIR/eks-current/$f" >/dev/null 2>&1; then
      notes="$notes $f:differ(keep-EKS)"
    else
      notes="$notes $f:identical"
    fi
  done
  end_stage 4c host-specific-diff "$iso" "$ms" pass "review-only:${notes}"
}

# ---------- Phase 5a — biweb rollout ----------
phase_5a_biweb_rollout() {
  read iso ms <<< "$(begin_stage 5a biweb-rollout)"
  log "=== Phase 5a — biweb rollout restart ==="
  if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" rollout restart "deployment/${EKS_ENV_ID}-biweb" >>"$LOG" 2>&1; then
    end_stage 5a biweb-rollout "$iso" "$ms" fail "restart command failed"
    fail_run "biweb rollout restart failed"
  fi
  if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" rollout status "deployment/${EKS_ENV_ID}-biweb" --timeout=5m >>"$LOG" 2>&1; then
    end_stage 5a biweb-rollout "$iso" "$ms" fail "rollout did not reach Ready within 5m"
    fail_run "biweb rollout did not stabilize"
  fi
  end_stage 5a biweb-rollout "$iso" "$ms" pass "biweb rollout completed"
}
