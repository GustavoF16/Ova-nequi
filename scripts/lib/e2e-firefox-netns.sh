#!/bin/sh
set -eu
script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec unshare -Urn "$OVA_E2E_NODE" "$script_dir/e2e-firefox-netns.mjs" "$@"
