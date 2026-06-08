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
    *) echo "Error: unknown namespace or alias '$input'. Valid aliases: u6btx, pq2sm, v85h4, wix8a, o2fz9, jlonq, pkb3f, 3mfe8, 9ahb2, cainb, lod74, 4stze, osk33, 54nav, am299, yga50, yfwtn, 54kcg, ac4b2, h7kzr, mtnd7, pqc3c" >&2; return 1 ;;
  esac
  echo "$resolved"
}
