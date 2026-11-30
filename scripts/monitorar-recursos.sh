#!/usr/bin/env bash
# Amostra, a cada ~5 s, a CPU e a memória do processo da API (Node) e do contêiner do Postgres.
# Serve para achar o gargalo: se a latência sobe com a CPU da API em ~100%, o limite é o Node
# (um único thread); se sobe com a CPU do Postgres alta, o limite é o banco. A espera por disco
# (iowait da máquina e pressão de I/O do kernel) mostra se o COMMIT está esperando o disco gravar.
# Uso: scripts/monitorar-recursos.sh <pid-da-api> <id-do-conteiner-postgres> > relatorios/recursos.csv
set -uo pipefail

pid="$1"
conteiner="$2"
intervalo=5
ticks_por_segundo=$(getconf CLK_TCK)

ticks_da_api() { awk '{print $14 + $15}' "/proc/${pid}/stat" 2>/dev/null || echo 0; }
# Linha "cpu" de /proc/stat: total de ticks e ticks em iowait (5ª coluna numérica) da máquina inteira
ticks_da_maquina() { awk '/^cpu / { t = 0; for (i = 2; i <= NF; i++) t += $i; print t, $6 }' /proc/stat; }

echo "momento,api_cpu_pct,api_memoria_mb,postgres_cpu_pct,postgres_memoria_mb,disco_espera_pct,disco_pressao_pct"
anterior=$(ticks_da_api)
read -r maquina_total_anterior maquina_io_anterior <<< "$(ticks_da_maquina)"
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

  # % do tempo de CPU da máquina parado esperando disco, e % do tempo em que alguma tarefa esperou I/O
  # (PSI "some avg10"; vazio se o kernel não expõe /proc/pressure)
  read -r maquina_total maquina_io <<< "$(ticks_da_maquina)"
  disco_espera=$(awk -v d="$((maquina_io - maquina_io_anterior))" -v t="$((maquina_total - maquina_total_anterior))" \
    'BEGIN { printf "%.1f", (t > 0 ? d / t * 100 : 0) }')
  maquina_total_anterior=$maquina_total
  maquina_io_anterior=$maquina_io
  disco_pressao=$(awk -F'[ =]' '/^some/ { print $3 }' /proc/pressure/io 2>/dev/null)

  echo "$(date +%s),${api_cpu},${api_mem:-0},${pg_cpu:-0},${pg_mem:-0},${disco_espera},${disco_pressao}"
done
