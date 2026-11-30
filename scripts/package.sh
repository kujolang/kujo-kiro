#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(git show HEAD:package.json | node -pe 'JSON.parse(require("node:fs").readFileSync(0)).version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
name="kujo-kiro-v$version"
mkdir -p dist
temp=$(mktemp -d dist/.package.XXXXXX)
trap 'rm -rf "$temp"' EXIT
git archive --format=tar --prefix="$name/" HEAD | gzip -n > "$temp/$name.tar.gz"
(
  cd "$temp"
  shasum -a 256 "$name.tar.gz" > SHA256SUMS
)
mv "$temp/$name.tar.gz" "$temp/SHA256SUMS" dist/
