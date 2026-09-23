#!/bin/sh
set -eu
# Fail closed: never start the API against an outdated schema.
node apps/api/release.mjs
exec node --import tsx apps/api/src/index.ts
