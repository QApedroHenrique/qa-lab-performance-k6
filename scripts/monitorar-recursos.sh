#!/usr/bin/env bash
# Amostra, a cada ~5 s, a CPU e a memória do processo da API (Node) e do contêiner do Postgres.
# Serve para achar o gargalo: se a latência sobe com a CPU da API em ~100%, o limite é o Node
# (um único thread); se sobe com a CPU do Postgres alta, o limite é o banco.
# Uso: scripts/monitorar-recursos.sh <pid-da-api> <id-do-conteiner-postgres> > relatorios/recursos.csv
set -uo pipefail

pid="$1"
conteiner="$2"
intervalo=5
ticks_por_segundo=$(getconf CLK_TCK)

ticks_da_api() { awk '{print $14 + $15}' "/proc/${pid}/stat" 2>/dev/null || echo 0; }

echo "momento,api_cpu_pct,api_memoria_mb,postgres_cpu_pct,postgres_memoria_mb"
anterior=$(ticks_da_api)
while kill -0 "$pid" 2>/dev/null; do
  sleep "$intervalo"
  atual=$(ticks_da_api)
  api_cpu=$(awk -v d="$((atual - anterior))" -v t="$ticks_por_segundo" -v s="$intervalo" \
    'BEGIN { printf "%.1f", d / t / s * 100 }')
  anterior=$atual
  api_mem=$(awk '/VmRSS/ { printf "%.1f", $2 / 1024 }' "/proc/${pid}/status" 2>/dev/null)

  # docker stats: "12.34%|56.7MiB / 15.6GiB"
  estatisticas=$(docker stats --no-stream --format '{{.CPUPerc}}|{{.MemUsage}}' "$conteiner" 2>/dev/null)
  pg_cpu=$(echo "$estatisticas" | cut -d'|' -f1 | tr -d '%')
  pg_mem=$(echo "$estatisticas" | cut -d'|' -f2 | awk '{
    v = $1; u = v; gsub(/[0-9.]/, "", u); gsub(/[^0-9.]/, "", v);
    if (u == "GiB") v *= 1024; else if (u == "KiB") v /= 1024;
    printf "%.1f", v }')

  echo "$(date +%s),${api_cpu},${api_mem:-0},${pg_cpu:-0},${pg_mem:-0}"
done
