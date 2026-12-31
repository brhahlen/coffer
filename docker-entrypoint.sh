#!/bin/sh
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  node ./migrate.mjs
fi

exec node ./server.js
