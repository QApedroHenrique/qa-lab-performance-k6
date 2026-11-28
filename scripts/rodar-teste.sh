#!/usr/bin/env bash
# Roda um teste do k6 e registra quando começou e terminou, para cruzar com o uso de CPU e memória
# (scripts/monitorar-recursos.sh) no relatório.
# Uso: scripts/rodar-teste.sh <nome-do-teste> [argumentos extras do k6]
set -uo pipefail

nome="$1"
shift
mkdir -p relatorios

inicio=$(date +%s)
# Porta -1: o painel não sobe servidor (evita conflito de porta entre testes seguidos), só exporta o HTML.
K6_WEB_DASHBOARD=true \
K6_WEB_DASHBOARD_PORT=-1 \
K6_WEB_DASHBOARD_EXPORT="relatorios/${nome}.html" \
  k6 run --quiet "$@" "testes/${nome}.js"
codigo=$?
echo "${nome},${inicio},$(date +%s),${codigo}" >> relatorios/linha-do-tempo.csv
exit "$codigo"
