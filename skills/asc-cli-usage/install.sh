#!/bin/sh
# Install the pinned upstream CLI into a private directory on this destination.
set -eu
umask 077
version=7.12.0
bin_dir=${1:-"$HOME/.local/share/a0-asc/bin"}
case "$(uname -s)/$(uname -m)" in
    Linux/x86_64) asset=linux_amd64; digest=c9eeb466952095a3263f3af4380672e54d3498f64c1f52cbcaa130fc35725a47 ;;
    Linux/aarch64|Linux/arm64) asset=linux_arm64; digest=e1abbb48fa98b4c9df41a66a1dee369f71f68ebd1e8fa86df4d87d892124ac5b ;;
    Darwin/x86_64) asset=macOS_amd64; digest=377c162834f79b481a4242ec65aff38063208e095d78485ceb8f229dd249165b ;;
    Darwin/arm64) asset=macOS_arm64; digest=4b462baa06dba54b9ce24f41d3f21faf7f335f0bb9203ba80ae530e3538807a5 ;;
    *) echo "Use a supported Linux or macOS ARM64/x86_64 destination." >&2; exit 1 ;;
esac

checksum() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum < "$1"
    else
        shasum -a 256 < "$1"
    fi
}

matches() {
    actual=$(checksum "$1") || return 1
    test "${actual%% *}" = "$digest"
}

mkdir -p "$bin_dir"
if [ -x "$bin_dir/asc" ] && matches "$bin_dir/asc"; then
    printf '%s\n' "$bin_dir/asc"
    exit 0
fi
tmp=$(mktemp "$bin_dir/.asc.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
trap 'exit 1' HUP INT TERM
url="https://github.com/rorkai/App-Store-Connect-CLI/releases/download/$version/asc_${version}_$asset"
if command -v curl >/dev/null 2>&1; then
    curl --proto '=https' --proto-redir '=https' --location --fail --silent --show-error \
        --retry 2 --connect-timeout 12 --max-time 180 "$url" -o "$tmp"
else
    python3 - "$url" "$tmp" <<'PY'
import shutil
import sys
from urllib.request import urlopen

with urlopen(sys.argv[1], timeout=90) as response, open(sys.argv[2], "wb") as output:
    shutil.copyfileobj(response, output)
PY
fi
matches "$tmp" || { echo "ASC release checksum mismatch." >&2; exit 1; }
chmod 700 "$tmp"
mv -f "$tmp" "$bin_dir/asc"
printf '%s\n' "$bin_dir/asc"
