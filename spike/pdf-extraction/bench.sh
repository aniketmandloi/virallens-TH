#!/usr/bin/env bash
# Usage: REPEAT=3 bash bench.sh <pdf>...
# Runs every approach on every PDF REPEAT times, each in a fresh node process under /usr/bin/time -l.
# Page text goes to out/<pdf>-<approach>.json, one summary line per run to out/results.jsonl.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out
approaches=(pdfjs-lines pdfjs-stream unpdf-text unpdf-items-lines unpdf-inspect pdfparse-text pdfparse-table)
for run in $(seq 1 "${REPEAT:-1}"); do
  for pdf in "$@"; do
    name=$(basename "$pdf" .pdf)
    for approach in "${approaches[@]}"; do
      timing="out/$name-$approach.time"
      summary=$(/usr/bin/time -l node src/run.ts "$approach" "$pdf" "out/$name-$approach.json" 2>"$timing" | tail -1) || { echo "$approach failed on $name, see $timing"; continue; }
      max_rss=$(awk '/maximum resident set size/ {print int($1/1024/1024)}' "$timing")
      cpu_sec=$(awk '/ real / {print $3 + $5}' "$timing")
      echo "${summary%\}},\"run\":$run,\"maxRssMB\":$max_rss,\"processCpuSec\":$cpu_sec}" | tee -a out/results.jsonl | cut -c1-160
    done
  done
done
