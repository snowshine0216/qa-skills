#!/usr/bin/env bash
# migrate-full.sh — full-mode-only stages for migrate-from-tanzu.sh.
# Sourced by migrate-from-tanzu.sh; does not run standalone.
# Expects vars: TANZU_CTX, TANZU_NS, TANZU_POD, TANZU_CTR,
#               EKS_KCFG, EKS_NS, EKS_POD, EKS_CTR, EKS_ENV_ID,
#               RUN_DIR, LOG, ALIAS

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
  write_phase_fragment 1a "volumeMount audit" \
    $'- Record Tanzu library/biweb deployment info\n- Record EKS volumeMounts to detect subPath bind mounts' \
    "✅ volumeMount audit written to \`volume-audit.txt\`  \nLibrary deployment: \`${lib_dep}\`  \nBiweb deployment: \`${biweb_dep}\`"
}

# ---------- Phase 1b — EKS backup ----------
phase_1b_eks_backup() {
  read iso ms <<< "$(begin_stage 1b eks-backup)"
  log "=== Phase 1b — EKS backup ==="
  local ts; ts=$(date -u +%Y%m%d-%H%M%S)
  local tarball="$RUN_DIR/eks-backup-libweb-${ts}.tar.gz"
  # Use wildcard excludes — plugins/images live at nested paths
  # (e.g. library/webapps/library-wa-default/plugins/) so top-level
  # 'library/plugins' patterns don't match.  '*/plugins', '*/images',
  # '*/logs' catch them regardless of depth.
  if ! eks_exec sh -c "cd '$PV_ROOT' && tar --exclude='*/plugins' --exclude='*/images' --exclude='*/logs' -czf - library web" \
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
  write_phase_fragment 1b "EKS backup" \
    $'- Snapshot EKS PV library/ and web/ directories to a local tarball\n- Validates tarball integrity before continuing' \
    "✅ Backup written: \`$(basename "$tarball")\` (${sz} B)"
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
if [ -e '$dest_full' ] && [ -d '$dest_full' ]; then
  find '$dest_full' -mindepth 1 -delete
  cp -a '$SCRATCH_REMOTE/cur/$src_base/.' '$dest_full/'
elif [ -e '$dest_full' ]; then
  cat '$SCRATCH_REMOTE/cur/$src_base' > '$dest_full'
else
  mv '$SCRATCH_REMOTE/cur/$src_base' '$dest_full'
fi
"
    if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec -i "$EKS_POD" -c "$EKS_CTR" -- \
          sh -c "$push_script" < "$local_tar" 2>>"$LOG"; then
      log "    FAIL push"; fail_count=$((fail_count+1)); continue
    fi
    log "    OK"
    ok=$((ok+1))
  done < "$RUN_DIR/manifest.tsv"

  eks_exec sh -c "rm -rf '$SCRATCH_REMOTE'" >>"$LOG" 2>&1 || true

  # Build per-row inventory for the phase fragment
  local inventory_md="| Scope | Source → Destination | Result |
|-------|----------------------|--------|"
  while IFS=$'\t' read -r scope src dest notes; do
    [[ "$scope" == "scope" || -z "$scope" ]] && continue
    [[ "$scope" == "web-rename" ]] && continue
    local row_result="✅ OK"
    # Check migration.log for result of this entry
    if grep -q "FAIL push.*${src}" "$LOG" 2>/dev/null || grep -q "FAIL pull.*${src}" "$LOG" 2>/dev/null; then
      row_result="❌ FAIL"
    elif grep -q "SKIP.*${src}" "$LOG" 2>/dev/null; then
      row_result="⏸ SKIP"
    fi
    inventory_md="${inventory_md}
| ${scope} | \`${src}\` → \`${dest}\` | ${row_result} |"
  done < "$RUN_DIR/manifest.tsv"

  if [[ $fail_count -gt 0 ]]; then
    end_stage 4a manifest "$iso" "$ms" fail "$ok OK / $fail_count FAIL / $skip SKIP"
    write_phase_fragment 4a "manifest pull/push" \
      $'- Pull each manifest entry from Tanzu PV via tar pipe\n- Push to EKS PV using inode-stable update (preserves subPath bind mounts)\n- Verify integrity at each step' \
      "❌ ${ok} OK / ${fail_count} FAIL / ${skip} SKIP

${inventory_md}"
    fail_run "manifest stage had $fail_count failures"
  else
    end_stage 4a manifest "$iso" "$ms" pass "$ok OK / $fail_count FAIL / $skip SKIP"
    write_phase_fragment 4a "manifest pull/push" \
      $'- Pull each manifest entry from Tanzu PV via tar pipe\n- Push to EKS PV using inode-stable update (preserves subPath bind mounts)\n- Verify integrity at each step' \
      "✅ ${ok} OK / ${fail_count} FAIL / ${skip} SKIP

${inventory_md}"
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
      write_phase_fragment 4b "web persist file rename" \
        $'- Rename Tanzu-named sys_defaults persist file to EKS hostname' \
        "✅ Renamed \`sys_defaults_${tanzu_iserver_upper}.properties\` → \`sys_defaults_${eks_iserver_upper}.properties\`"
      return
    fi
    end_stage 4b web-rename "$iso" "$ms" fail "mv command failed"
    fail_run "web-rename failed"
  fi
  end_stage 4b web-rename "$iso" "$ms" skipped "no tanzu-named persist file present (likely already renamed)"
  write_phase_fragment 4b "web persist file rename" \
    $'- Rename Tanzu-named sys_defaults persist file to EKS hostname' \
    "⏸ No tanzu-named persist file found (likely already renamed in a previous run)"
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
  # Build a diff table for the phase fragment
  local diff_md="| File | Verdict |
|------|---------|\n"
  for f in "${files[@]}"; do
    if [[ "$notes" == *"$f:differ"* ]]; then
      diff_md="${diff_md}| \`$f\` | differ — keeping EKS |\n"
    else
      diff_md="${diff_md}| \`$f\` | identical |\n"
    fi
  done
  write_phase_fragment 4c "host-specific diff" \
    $'- Diff AdminServers.xml, i-server_nodes.properties, OidcConfig.json between Tanzu and EKS\n- Record differences; EKS version is always kept (review only)' \
    "ℹ️ Review only (no file changes)\n\n${diff_md}"
}

# ---------- Phase 4d — web persist token files ----------
phase_4d_web_tokens() {
  read iso ms <<< "$(begin_stage 4d web-tokens)"
  log "=== Phase 4d — web persist *.token files ==="
  local persist_dir="$PV_ROOT/web/webapps/web-wa-default/persist"
  local scratch_local="$RUN_DIR/scratch/tokens"
  mkdir -p "$scratch_local"

  # List *.token files; ls exits non-zero when none match, so swallow error
  local token_names
  token_names=$(tanzu_exec sh -c "ls '$persist_dir'/*.token 2>/dev/null | xargs -I{} basename {}" 2>>"$LOG" || true)

  if [[ -z "$token_names" ]]; then
    end_stage 4d web-tokens "$iso" "$ms" skipped "no *.token files in Tanzu persist dir"
    write_phase_fragment 4d "web token files" \
      $'- Copy *.token files from Tanzu web/webapps/web-wa-default/persist/ to EKS\n- Preserves active auth sessions across migration' \
      "⏸ No \`.token\` files found at \`web/webapps/web-wa-default/persist/\` — skipped"
    return
  fi

  local ok=0 fail_count=0 token_list=()
  while IFS= read -r token_name; do
    [[ -z "$token_name" ]] && continue
    token_list+=("$token_name")
    local local_tar="$scratch_local/${token_name}.tgz"

    if ! kubectl --context "$TANZU_CTX" -n "$TANZU_NS" exec "$TANZU_POD" -c "$TANZU_CTR" -- \
          tar -C "$persist_dir" -czf - "$token_name" 2>/dev/null > "$local_tar"; then
      log "    FAIL pull $token_name"; fail_count=$((fail_count+1)); continue
    fi
    if ! tar -tzf "$local_tar" >/dev/null 2>&1; then
      log "    FAIL local tar corrupt $token_name"; fail_count=$((fail_count+1)); continue
    fi

    local push_script="set -e
mkdir -p '$persist_dir'
tar -xzf - -C '$persist_dir'
"
    if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec -i "$EKS_POD" -c "$EKS_CTR" -- \
          sh -c "$push_script" < "$local_tar" 2>>"$LOG"; then
      log "    FAIL push $token_name"; fail_count=$((fail_count+1)); continue
    fi
    log "    OK $token_name"
    ok=$((ok+1))
  done <<< "$token_names"

  local token_list_str="${token_list[*]:-}"
  if [[ $fail_count -gt 0 ]]; then
    end_stage 4d web-tokens "$iso" "$ms" fail "$ok OK / $fail_count FAIL"
    write_phase_fragment 4d "web token files" \
      $'- Copy *.token files from Tanzu web/webapps/web-wa-default/persist/ to EKS\n- Preserves active auth sessions across migration' \
      "❌ ${ok} OK / ${fail_count} FAIL  \nTokens: \`${token_list_str}\`"
    fail_run "web token phase had $fail_count failures"
  else
    end_stage 4d web-tokens "$iso" "$ms" pass "$ok token(s) copied: ${token_list_str}"
    write_phase_fragment 4d "web token files" \
      $'- Copy *.token files from Tanzu web/webapps/web-wa-default/persist/ to EKS\n- Preserves active auth sessions across migration' \
      "✅ ${ok} token(s) copied  \nFiles: \`${token_list_str}\`"
  fi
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
  write_phase_fragment 5a "biweb rollout restart" \
    $'- Trigger rollout restart on biweb deployment\n- Wait up to 5 minutes for rollout to reach Ready' \
    "✅ Biweb deployment \`${EKS_ENV_ID}-biweb\` rolled and Ready"
}

# ---------- Phase 5b — plugin copy (library + biweb) ----------
# Copies /usr/local/tomcat/webapps/0/plugins/ from Tanzu library and biweb
# pods to the corresponding EKS pods. Runs AFTER rollout restarts so plugins
# land in freshly-started pods. One plugin subdirectory at a time to stay
# within istio's ~67 MB stdout truncation limit.
phase_5b_plugins() {
  read iso ms <<< "$(begin_stage 5b plugins)"
  log "=== Phase 5b — copy plugins from Tanzu to EKS (library + biweb) ==="

  local plugin_path="/usr/local/tomcat/webapps/0/plugins"
  local scratch_local="$RUN_DIR/scratch/plugins"
  mkdir -p "$scratch_local"

  local ok=0 fail_count=0 skip=0
  local -a results=()

  for role in library biweb; do
    local t_grep e_grep
    if [[ "$role" == "library" ]]; then
      t_grep="library"; e_grep="^${EKS_ENV_ID}-library-"
    else
      t_grep="biweb"; e_grep="^${EKS_ENV_ID}-biweb-"
    fi

    # Discover Running pods on both sides
    local t_pod e_pod
    t_pod=$(kubectl --context "$TANZU_CTX" -n "$TANZU_NS" get pods --no-headers 2>>"$LOG" \
      | awk '$3=="Running" {print $1}' | grep -E "$t_grep" | head -1)
    e_pod=$(kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" get pods --no-headers 2>>"$LOG" \
      | awk '$3=="Running" {print $1}' | grep -E "$e_grep" | head -1)

    if [[ -z "$t_pod" || -z "$e_pod" ]]; then
      log "  $role: pod not found — tanzu=${t_pod:-none} eks=${e_pod:-none} — skip"
      results+=("$role: pod not found (tanzu=${t_pod:-none}, eks=${e_pod:-none}) — skipped")
      skip=$((skip+1))
      continue
    fi

    # Get container names from pod spec (first container)
    local t_ctr e_ctr
    t_ctr=$(kubectl --context "$TANZU_CTX" -n "$TANZU_NS" get pod "$t_pod" \
      -o jsonpath='{.spec.containers[0].name}' 2>>"$LOG")
    e_ctr=$(kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" get pod "$e_pod" \
      -o jsonpath='{.spec.containers[0].name}' 2>>"$LOG")

    log "  $role: tanzu=$t_pod/$t_ctr  eks=$e_pod/$e_ctr"

    # List plugin subdirectories in Tanzu pod
    local plugin_names
    plugin_names=$(kubectl --context "$TANZU_CTX" -n "$TANZU_NS" exec "$t_pod" -c "$t_ctr" -- \
      sh -c "ls '$plugin_path' 2>/dev/null" 2>>"$LOG" || true)

    if [[ -z "$plugin_names" ]]; then
      log "  $role: no plugins at $plugin_path — skip"
      results+=("$role: no plugins found at $plugin_path — skipped")
      skip=$((skip+1))
      continue
    fi

    log "  $role: plugins: $(echo "$plugin_names" | tr '\n' ' ')"

    # Ensure target directory exists on EKS pod
    kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec "$e_pod" -c "$e_ctr" -- \
      sh -c "mkdir -p '$plugin_path'" >>"$LOG" 2>&1 || true

    local role_ok=0 role_fail=0
    while IFS= read -r pname; do
      [[ -z "$pname" ]] && continue
      local local_tar="$scratch_local/${role}_${pname}.tgz"

      # Pull one plugin dir as a tar from Tanzu
      if ! kubectl --context "$TANZU_CTX" -n "$TANZU_NS" exec "$t_pod" -c "$t_ctr" -- \
            tar -C "$plugin_path" -czf - "$pname" 2>/dev/null > "$local_tar"; then
        log "  $role/$pname: FAIL pull"
        role_fail=$((role_fail+1)); continue
      fi
      if ! tar -tzf "$local_tar" >/dev/null 2>&1; then
        log "  $role/$pname: FAIL corrupt tar (istio truncation?)"
        role_fail=$((role_fail+1)); continue
      fi

      # Push to EKS pod
      if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec -i "$e_pod" -c "$e_ctr" -- \
            sh -c "mkdir -p '$plugin_path' && tar -xzf - -C '$plugin_path'" \
            < "$local_tar" 2>>"$LOG"; then
        log "  $role/$pname: FAIL push"
        role_fail=$((role_fail+1)); continue
      fi
      log "  $role/$pname: OK"
      role_ok=$((role_ok+1))
    done <<< "$plugin_names"

    ok=$((ok+role_ok))
    fail_count=$((fail_count+role_fail))
    results+=("$role: ${role_ok} OK / ${role_fail} FAIL (tanzu=$t_pod → eks=$e_pod)")
  done

  local results_str; results_str=$(printf '%s\n' "${results[@]}" | sed 's/^/- /')
  if [[ $fail_count -gt 0 ]]; then
    end_stage 5b plugins "$iso" "$ms" fail "$ok OK / $fail_count FAIL / $skip SKIP"
    write_phase_fragment 5b "plugin copy (library + biweb)" \
      $'- Copy /usr/local/tomcat/webapps/0/plugins/ from Tanzu library and biweb pods to EKS\n- One plugin subdirectory at a time to avoid istio 67 MB stdout truncation\n- Runs after rollout restarts so plugins land in freshly-started pods' \
      "❌ ${ok} OK / ${fail_count} FAIL / ${skip} SKIP

${results_str}"
    fail_run "plugin copy had $fail_count failures"
  else
    end_stage 5b plugins "$iso" "$ms" pass "${ok} plugin(s) copied; ${skip} skipped"
    write_phase_fragment 5b "plugin copy (library + biweb)" \
      $'- Copy /usr/local/tomcat/webapps/0/plugins/ from Tanzu library and biweb pods to EKS\n- One plugin subdirectory at a time to avoid istio 67 MB stdout truncation\n- Runs after rollout restarts so plugins land in freshly-started pods' \
      "✅ ${ok} plugin(s) copied / ${fail_count} FAIL / ${skip} SKIP

${results_str}"
  fi
}
