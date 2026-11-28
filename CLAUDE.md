# QA Lab — Performance com k6

Testes de performance da **API de pagamentos fictícia** ([qa-lab-api-pagamentos](https://github.com/QApedroHenrique/qa-lab-api-pagamentos)),
que é o sistema sob teste. A API mora no outro repositório; aqui ficam só os testes. Tudo em português (código, docs, commits).

## Stack
k6 2.4 (JavaScript, sem Node em tempo de execução) · Postgres 16 · Node 22 só para montar o relatório · GitHub Actions + Pages.

## Comandos
| Comando | Uso |
|---|---|
| `k6 run testes/smoke.js` | Smoke (API precisa estar rodando em `BASE_URL`, padrão `http://localhost:3000`) |
| `TAXA=20 DURACAO=30s k6 run testes/carga.js` | Carga com outra taxa/duração (variáveis de ambiente) |
| `bash scripts/rodar-teste.sh <teste>` | Roda um teste, exporta o painel HTML e registra início/fim |
| `node scripts/montar-relatorio.mjs` | Junta `relatorios/*.json` em `resumo.md`, `resumo.json` e `index.html` |

Rodar a API localmente: no repositório dela, `docker compose up -d` (API + Postgres em `localhost:3000`).

## Onde fica cada coisa
- `config/slos.js` **fonte única dos SLOs** (testes, relatório e docs leem daqui). `config/ambiente.js` URL e segredos fictícios.
- `lib/api.js` cliente da API (tags `name` e `tipo`) · `lib/jornadas.js` operações do mix e o MIX · `lib/massa.js` setup ·
  `lib/dados.js` CPF fictício e ids únicos · `lib/relatorio.js` handleSummary.
- `testes/*.js` um arquivo por tipo de teste. `sql/invariantes.sql` auditoria do dinheiro depois da carga.
- `scripts/` execução no CI, monitor de CPU/memória e montagem do relatório.
- `docs/plano-de-performance.md` (premissas, SLOs, hipóteses H1–H5) e `docs/relatorio-de-resultados.md` (análise de uma execução).

## Regras que não podem ser quebradas
- SLO muda só em `config/slos.js`, com o motivo no plano. Nunca afrouxar um SLO para o CI ficar verde.
- Modelo aberto (executores `*-arrival-rate`) nos testes de carga; `vus` + loop só no smoke e na idempotência.
- Toda requisição leva a tag `tipo` (`leitura`, `escrita` ou `preparacao`). Massa de dados é `preparacao` (fora do SLO).
- Toda jornada faz `check` do corpo, não só do status. Resposta rápida e errada não é sucesso.
- Teste informativo (estresse, pico, resistência) usa `metricasPorFase`, nunca um limite que reprove por desenho.
- Nada de `sleep` para "dar tempo": o ritmo vem do executor.
- Número no relatório ou no README só sai de uma execução real (link da execução junto). Sem estimativa.
- `setup_data` não vai para o JSON publicado (tem o token).

## Fluxo de trabalho com skills
Para qualquer mudança não trivial, usar em ordem: `/task` → `/plano` → `/questionar` → `/feature` → `/revisar`.
Os artefatos ficam em `.claude/tasks/<slug>/` (`task.md`, `plano.md`, `questoes.md`, `revisao.md`).
