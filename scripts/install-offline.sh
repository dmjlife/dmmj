#!/bin/sh
# Retry an offline npm install, fetching only the tarballs npm reports missing.
# Usage: sh scripts/install-offline.sh [extra package spec, e.g. lucide-react]
cd "$(dirname "$0")/.."

PKGS=""
if [ -n "$1" ]; then
  PKGS="$1"
fi

i=0
while [ $i -lt 80 ]; do
  i=$((i + 1))
  if [ -n "$PKGS" ]; then
    out=$(npm install --offline --no-audit --no-fund --loglevel=error $PKGS 2>&1)
  else
    out=$(npm install --offline --no-audit --no-fund --loglevel=error 2>&1)
  fi
  if [ $? -eq 0 ]; then
    echo "INSTALL_DONE after $i attempt(s)"
    exit 0
  fi
  # Pull the first missing tarball URL (or packument) out of the error output.
  url=$(printf '%s\n' "$out" | grep -oE 'https://registry\.npmjs\.org/[^ ]*\.tgz' | head -n 1)
  pkg=""
  if [ -z "$url" ]; then
    pkg=$(printf '%s\n' "$out" | grep -oE 'https://registry\.npmjs\.org/[^ ]* failed' | head -n 1 | sed 's|https://registry\.npmjs\.org/||; s| failed||')
  fi
  if [ -n "$url" ]; then
    printf 'attempt %s: caching tarball %s\n' "$i" "$url"
    npm cache add "$url" >/dev/null 2>&1
  elif [ -n "$pkg" ]; then
    printf 'attempt %s: caching packument %s\n' "$i" "$pkg"
    npm cache add "$pkg" >/dev/null 2>&1
  else
    echo "INSTALL_FAILED_NO_CACHEABLE_URL"
    printf '%s\n' "$out"
    exit 1
  fi
done
echo "INSTALL_RETRY_EXHAUSTED"
exit 1