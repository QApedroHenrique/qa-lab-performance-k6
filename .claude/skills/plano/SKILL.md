---
name: plano
description: Gera o plano de ação (plano.md) a partir do task.md de uma tarefa de performance. Segundo passo do fluxo.
argument-hint: <slug da task>
disable-model-invocation: true
---

# /plano — plano de ação

Task: `.claude/tasks/$ARGUMENTS/task.md` (sem argumento: pasta mais recente em `.claude/tasks/`).

Objetivo: gerar `.claude/tasks/<slug>/plano.md`. **Não altere código nesta etapa.**

## Passos
1. Leia o `task.md` e **apenas** os arquivos que serão tocados.
2. Planeje na ordem: `config/` → `lib/` → `testes/` → `scripts/` e workflow → docs.
3. Reaproveite `lib/api.js`, `lib/jornadas.js` e `lib/massa.js`. Função nova só se o teste ficar mais legível.

## Formato do plano.md
```markdown
# Plano — <título>

## Arquivos
| Arquivo | Mudança |

## Passos
1. ... (pequenos e verificáveis)

## Riscos de medição
Para cada item, "afeta" ou "não afeta" + como será tratado:
modelo fechado escondendo lentidão · massa insuficiente (saldo, colisão de chave) · requisição de preparação
contando no SLO · gerador de carga saturado (iterações descartadas) · variação do runner · oráculo de corretude.

## Como validar
Comandos exatos (execução curta contra a API local, `node scripts/montar-relatorio.mjs`).
```

Termine sugerindo `/questionar <slug>`.
