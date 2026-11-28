<div align="center">

# ⚡ QA Lab — Performance com k6

**Testes de carga, estresse, pico e resistência de uma API de pagamentos, com metas de tempo definidas antes de
medir e auditoria do dinheiro no banco depois da carga.**

[![Performance](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/workflows/performance.yml/badge.svg)](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/workflows/performance.yml)
![k6](https://img.shields.io/badge/k6-2.4-7D64FF?logo=k6&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)

[**👋 Apresentação**](#-apresentação-sem-termos-técnicos) ·
[**📊 Último relatório**](https://QApedroHenrique.github.io/qa-lab-performance-k6/) ·
[**📋 Plano**](docs/plano-de-performance.md) ·
[**▶️ Como rodar**](#️-como-rodar)

</div>

---

## 👋 Apresentação (sem termos técnicos)

> Dia de pagamento, todo mundo abre o app do banco ao mesmo tempo. O app trava? E, se não travar,
> **o dinheiro de todo mundo continua certo?**

Este projeto responde essas duas perguntas para uma carteira digital de mentira (a
[API de pagamentos](https://github.com/QApedroHenrique/qa-lab-api-pagamentos) que criei no projeto anterior).
Um robô simula centenas de pessoas consultando saldo, transferindo e recebendo PIX ao mesmo tempo, e mede:

- ⏱️ **Responde rápido no horário de pico?** Com metas de tempo combinadas *antes* de medir.
- 📈 **Até onde aguenta?** O tráfego sobe em degraus até o sistema começar a falhar.
- 🌊 **E se todo mundo chegar de uma vez?** Um salto repentino, e depois: ele volta ao normal?
- 💸 **O dinheiro bate depois de tudo isso?** Confiro no banco de dados que nenhum centavo foi criado,
  perdido ou duplicado.

Tudo roda sozinho a cada alteração no GitHub, e o resultado vira uma
[página de relatório](https://QApedroHenrique.github.io/qa-lab-performance-k6/).

---

## 👀 Em 30 segundos

| | |
|---|---|
| **Sistema testado** | API de pagamentos fictícia (Node + Postgres), versão fixada por commit |
| **Testes** | 7 tipos: smoke, carga, estresse em escada, pico, resistência, contenção e idempotência concorrente |
| **Metas (SLOs)** | Leitura p95 < 200 ms · escrita p95 < 400 ms · erros < 1%, em [arquivo único](config/slos.js) |
| **Corretude** | Checks em toda resposta + [8 regras de auditoria SQL](sql/invariantes.sql) depois da carga |
| **Gargalo** | CPU e memória da API e do banco amostradas durante cada teste |
| **CI** | GitHub Actions a cada push, bateria longa toda semana, relatório publicado no Pages |

---

## 🧪 O que cada teste responde

| Teste | Pergunta | Perfil |
|---|---|---|
| [Smoke](testes/smoke.js) | O script e a API funcionam de ponta a ponta? | 1 usuário |
| [Carga](testes/carga.js) | Na carga esperada do pico, cumpre as metas? | 50 op/s por 3 min |
| [Estresse](testes/estresse.js) | Qual é a capacidade? Como falha? | Degraus de 100 a 2.400 op/s |
| [Pico](testes/pico.js) | Aguenta 8× de repente? Volta ao normal? | 50 → 400 → 50 op/s |
| [Resistência](testes/resistencia.js) | Piora com o tempo? | 50 op/s por 21 min |
| [Contenção](testes/conta-quente.js) | Quanto custa todo mundo usar a mesma conta? Há deadlock? | 200 transferências/s em 3 formatos |
| [Idempotência](testes/idempotencia-concorrente.js) | 10 cópias simultâneas do mesmo pedido = 1 transferência? | 200 pedidos × 10 cópias |

---

## 🧠 Decisões que fazem diferença

- **Metas definidas antes de medir.** Meta escrita depois do resultado vira descrição do resultado.
  Os [SLOs](config/slos.js) e as [hipóteses H1–H5](docs/plano-de-performance.md#hipóteses-registradas-antes-de-medir)
  foram registrados antes da primeira execução.
- **Percentil, não média.** A média esconde o cliente que esperou 3 segundos.
- **Modelo aberto (taxa de chegada).** Clientes reais não esperam uns pelos outros. Com "N usuários em loop",
  a API lenta reduz a própria carga e o problema some do relatório.
- **Leitura e escrita com metas diferentes.** Uma transferência trava linhas e grava no livro-razão; uma consulta não.
- **Resposta rápida e errada não é sucesso.** Cada resposta tem o corpo conferido, e o banco é auditado no fim.
- **Gargalo medido, não adivinhado.** CPU da API e do Postgres lado a lado com a latência.
- **Limitações declaradas.** API, banco e gerador de carga dividem a máquina do CI. O plano explica o que isso
  muda e por que o resultado ainda vale ([seção 7](docs/plano-de-performance.md#7-ambiente)).

---

## 📚 Documentação

| Documento | Conteúdo |
|---|---|
| [Plano de performance](docs/plano-de-performance.md) | Objetivo, arquitetura relevante, hipóteses, SLOs, modelo de carga, tipos de teste, oráculos, critérios |
| [Último relatório (Pages)](https://QApedroHenrique.github.io/qa-lab-performance-k6/) | Resultado da execução mais recente, com o painel do k6 de cada teste |

---

## ▶️ Como rodar

Pré-requisitos: [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) e a
[API](https://github.com/QApedroHenrique/qa-lab-api-pagamentos) rodando (`docker compose up -d` no repositório dela).

```bash
k6 run testes/smoke.js                       # confere se está tudo funcionando
k6 run testes/carga.js                       # carga esperada (50 op/s por 3 min)
TAXA=100 DURACAO=1m k6 run testes/carga.js   # outra taxa e duração
DEGRAUS=50,100,200 k6 run testes/estresse.js # escada personalizada
node scripts/montar-relatorio.mjs            # junta os resultados em relatorios/index.html
```

No GitHub, a aba **Actions → Performance → Run workflow** permite escolher a taxa, os degraus e incluir a resistência.

---

## 🤖 Desenvolvimento assistido por IA (Claude Code)

Mesmo fluxo dos outros projetos do laboratório: `/task` → `/plano` → `/questionar` → `/feature` → `/revisar`, com os
artefatos em [`.claude/tasks/`](.claude/tasks/performance-k6/). A etapa `/questionar` pegou, por exemplo, que o JSON
publicado levaria junto o token de acesso, e que uma fase sem leituras aparecia com "0 ms", um resultado
enganosamente bom ([questões](.claude/tasks/performance-k6/questoes.md)).

---

<div align="center">

**Outros projetos do QA Lab:**
[API de pagamentos (testes de API)](https://github.com/QApedroHenrique/qa-lab-api-pagamentos) ·
[E2E com Playwright + QA manual](https://github.com/QApedroHenrique/qa-lab-e2e-playwright)

Feito por **Pedro Henrique Barbosa dos Santos** · Licença MIT

</div>
