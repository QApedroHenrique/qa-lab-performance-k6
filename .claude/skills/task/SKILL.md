---
name: task
description: Transforma um pedido solto em uma especificação fechada (task.md) de teste de performance com k6. Primeiro passo do fluxo task → plano → questionar → feature → revisar.
argument-hint: <descrição do que você quer medir>
disable-model-invocation: true
---

# /task — especificar a tarefa

Pedido do usuário: **$ARGUMENTS**

Objetivo: gerar `.claude/tasks/<slug>/task.md`, curto e sem ambiguidade. **Não escreva código nesta etapa.**

## Passos
1. Escolha um `<slug>` curto em kebab-case.
2. Leia `docs/plano-de-performance.md`, `config/slos.js` e o código da API que será exercitado
   (rotas e serviços no repositório qa-lab-api-pagamentos). Comportamento não se supõe: se não conferiu, é suposição.
3. Se faltar informação que **muda o resultado** (carga esperada, SLO, endpoint), pergunte ao usuário.

## Formato do task.md
```markdown
# <título>

## Pergunta que o teste responde
1–2 frases, em linguagem de negócio.

## Perfil de carga
Executor, taxa, duração, massa de dados.

## Critérios de aceite
- [ ] Limites (SLO, erros, checks) e verificações de corretude (corpo, saldo, SQL).

## Hipótese
O que se espera ver e por quê (pelo código da API).

## Fora de escopo
## Suposições
```

Termine dizendo o caminho do arquivo e sugerindo `/plano <slug>`.
