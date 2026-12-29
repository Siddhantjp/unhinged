#!/bin/bash
# Builds the app, starts the local back end, then runs every test.
cd "$(dirname "$0")/.." && npm run build || exit 1
sed 's/url: ""/url: "http:\/\/127.0.0.1:54321"/; s/key: ""/key: "anon"/' public/config.js > dist/config.js
bash tests/local-stack.sh && node tests/rules.mjs && bash tests/local-stack.sh && python3 tests/walk.py
