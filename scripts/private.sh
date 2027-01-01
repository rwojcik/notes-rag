#!/bin/bash
set -euo pipefail
run() { RAG_PRIVATE=$1 pnpm exec vitest run evaluation/private.test.ts; }
run fixed
run tokens
run exact &
first=$!
run generative &
second=$!
wait $first
wait $second
run report
