---
name: feature
description: Implementa uma tarefa de performance seguindo o plano.md aprovado. Quarto passo do fluxo.
argument-hint: <slug da task>
disable-model-invocation: true
---

# /feature — implementação

Siga `.claude/tasks/$ARGUMENTS/plano.md` (com `task.md` e `questoes.md` como referência).
Se não existir plano, pare e sugira `/task` e `/plano`.

## Regras
- Siga o plano; se desviar, diga o motivo e atualize o `plano.md`.
- Respeite as "Regras que não podem ser quebradas" do `CLAUDE.md` (SLO só em `config/slos.js`, modelo aberto,
  tag `tipo`, `check` do corpo, nada de `sleep`).

## Validação (obrigatória)
1. Execução curta de cada teste alterado contra a API local (ex.: `TAXA=10 DURACAO=20s`).
2. `node scripts/montar-relatorio.mjs` sem erro e com a seção nova.
3. Número para README ou relatório só de execução real no CI, com o link.

Informe arquivos alterados e o resultado real dos comandos. Não faça commit sem o usuário pedir.
