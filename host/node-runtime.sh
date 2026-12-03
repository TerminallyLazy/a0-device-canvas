# Called inside the host setup shell. Keep the system installation and shell profile intact.
device_canvas_node() {
  if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 &&
     node -e 'const [m,n]=process.versions.node.split(".").map(Number);process.exit(m>22 || (m===22 && n>=12) ? 0 : 1)' 2>/dev/null; then
    return 0
  fi
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) dc_platform=darwin-arm64; dc_hash=fceeebf57c1f4f18aa6aa92114e60e3a55fa8a31210fffac52a2886b24a957c6 ;;
    Darwin-x86_64) dc_platform=darwin-x64; dc_hash=fea7684ed898b204119a840a8283e7062eb61c5a185c1965996d2ebfc36ef666 ;;
    Linux-aarch64|Linux-arm64) dc_platform=linux-arm64; dc_hash=bf65da170e4379961830989f2ae8e56cc537797ff836568da955ea66a267a7fd ;;
    Linux-x86_64) dc_platform=linux-x64; dc_hash=87245483164e626bcc267117435d5642609c53df37a26cc51d9545cc9956b49a ;;
    *) echo 'Install Node.js 22.12 or later, then repeat setup on this computer.' >&2; return 1 ;;
  esac
  dc_package="node-v24.23.0-$dc_platform"
  dc_cache="${XDG_DATA_HOME:-$HOME/.local/share}/agent-zero/device-canvas/runtime"
  dc_target="$dc_cache/$dc_package"
  if [ ! -x "$dc_target/bin/node" ]; then
    (
      set -eu
      umask 077
      mkdir -p "$dc_cache" || exit 1
      dc_stage=$(mktemp -d "$dc_cache/.node.XXXXXXXX") || exit 1
      trap 'rm -rf "$dc_stage"' EXIT
      echo 'Preparing the private Node.js runtime for Device Canvas…'
      curl -fsSL --retry 2 "https://nodejs.org/dist/v24.23.0/$dc_package.tar.gz" -o "$dc_stage/runtime.tgz" || exit 1
      if command -v sha256sum >/dev/null 2>&1; then dc_actual=$(sha256sum "$dc_stage/runtime.tgz"); else dc_actual=$(shasum -a 256 "$dc_stage/runtime.tgz"); fi
      [ "${dc_actual%% *}" = "$dc_hash" ] || { echo 'Node.js download failed verification.' >&2; exit 1; }
      tar -xzf "$dc_stage/runtime.tgz" -C "$dc_stage" || exit 1
      "$dc_stage/$dc_package/bin/node" --version >/dev/null || exit 1
      rm "$dc_stage/runtime.tgz"
      if ln -sn "$dc_stage/$dc_package" "$dc_target" 2>/dev/null; then trap - EXIT; else test -x "$dc_target/bin/node"; fi
    ) || return 1
  fi
  PATH="$dc_target/bin:$PATH"
  export PATH
}
