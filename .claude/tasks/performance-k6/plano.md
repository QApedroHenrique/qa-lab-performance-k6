# Plano — Testes de performance com k6

## Arquivos
| Arquivo | Mudança |
|---|---|
| `config/slos.js`, `config/ambiente.js` | SLOs (fonte única) e acesso à API |
| `lib/api.js`, `lib/dados.js`, `lib/massa.js`, `lib/jornadas.js`, `lib/relatorio.js` | Cliente com tags, dados fictícios, setup, mix e resumo |
| `testes/*.js` | 7 testes: smoke, carga, estresse, pico, resistência, contenção, idempotência |
| `sql/invariantes.sql`, `sql/volume.sql` | Auditoria do dinheiro e volume das tabelas |
| `scripts/rodar-teste.sh`, `scripts/monitorar-recursos.sh`, `scripts/montar-relatorio.mjs` | Execução, CPU/memória, relatório |
| `.github/workflows/performance.yml` | CI: Postgres + API fixada + k6 + auditoria + Pages |
| `docs/plano-de-performance.md`, `docs/relatorio-de-resultados.md`, `README.md`, `CLAUDE.md` | Documentação |

## Passos
1. Ler rotas, serviços, schema e pool da API (gargalos prováveis viram hipóteses H1–H5).
2. SLOs e modelo de carga no plano, antes de qualquer número.
3. Biblioteca (`lib/`) e smoke; validar o encanamento contra uma API falsa local (sem Postgres na máquina).
4. Demais testes, um de cada vez, em execução curta.
5. Relatório e workflow; primeira execução no CI.
6. Relatório de resultados e README com os números da execução real.

## Riscos de medição
| Risco | Situação | Tratamento |
|---|---|---|
| Modelo fechado escondendo lentidão | afeta | Executores de taxa de chegada |
| Preparação contando no SLO | afeta | Tag `tipo:preparacao`; SLO filtra `tipo:leitura`/`escrita` |
| Saldo insuficiente virando "erro" | afeta | Saldo inicial alto, valores pequenos |
| Gerador saturado | afeta | `maxVUs` folgado; `dropped_iterations` por fase no relatório |
| k6 e API na mesma máquina | afeta | Declarado como limitação; foco em comparação e comportamento relativo |
| Oráculo de corretude | afeta | Checks de corpo + métricas próprias + auditoria SQL |
| Dados de execução anterior | não afeta no CI (banco novo a cada execução) | Ids únicos por execução para uso local |

## Como validar
- Execução curta de cada teste contra a API falsa (só encanamento).
- `node scripts/montar-relatorio.mjs` gerando as seções.
- Execução completa no GitHub Actions; números do relatório saem dela.
