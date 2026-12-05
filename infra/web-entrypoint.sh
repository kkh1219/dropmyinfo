#!/bin/sh
set -eu
LOCAL_GATEWAY_TOKEN=$(cat /run/secrets/local_gateway)
export LOCAL_GATEWAY_TOKEN
exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
