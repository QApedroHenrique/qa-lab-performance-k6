# Questões — Testes de performance com k6

| # | Ponto | Impacto | Severidade | Resolução |
|---|---|---|---|---|
| 1 | Não há Postgres na máquina local (decisão do usuário). Qualquer número medido aqui seria contra uma API falsa. | Número enganoso | 🔴 | API falsa só para validar o encanamento (fora do repositório); todo número publicado vem do CI, com o link da execução. |
| 2 | `handleSummary` grava `setup_data`, que inclui o token de acesso, e o JSON é publicado no Pages. | Segurança | 🔴 | `setup_data` removido do JSON salvo (`lib/relatorio.js`). |
| 3 | Fase sem leitura (contenção) aparecia com "0 ms" de p95, que parece um resultado excelente. | Número enganoso | 🟡 | Fase sem requisições daquele tipo mostra "—". |
| 4 | `ps -o %cpu` dá a média desde que o processo nasceu, não o uso do momento. | Gargalo mal apontado | 🟡 | CPU calculada pela diferença de ticks em `/proc/<pid>/stat` a cada 5 s. |
| 5 | Auditoria SQL com subconsulta por linha ficaria lenta com centenas de milhares de lançamentos. | Instabilidade do CI | 🟡 | Agregação + junção (`GROUP BY`) em vez de subconsulta correlacionada. |
| 6 | `n_live_tup` fica defasado depois de muita escrita. | Número enganoso | 🟢 | `ANALYZE` antes de ler o volume. |
| 7 | O painel do k6 sobe um servidor na porta 5665; testes seguidos podem disputar a porta. | Relatório incompleto | 🟢 | `K6_WEB_DASHBOARD_PORT=-1`: só exporta o HTML. |
| 8 | Estresse com limite que reprova faria o CI ficar vermelho sempre (achar o limite é o objetivo). | Falso alarme | 🟡 | Testes informativos usam métricas por fase com limite sempre verdadeiro; a comparação com o SLO é feita no relatório. |
