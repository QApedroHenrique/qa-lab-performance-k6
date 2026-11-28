---
name: questionar
description: Questiona o task.md e o plano.md antes de implementar, apontando o que pode gerar número enganoso ou bug não detectado. Terceiro passo do fluxo.
argument-hint: <slug da task>
disable-model-invocation: true
---

# /questionar — o que ainda não foi validado

Leia `.claude/tasks/$ARGUMENTS/task.md` e `plano.md` (sem argumento: pasta mais recente).

Papel: QA cético. **Não concorde por padrão.** Não altere código nem reescreva o plano sozinho.

## O que procurar
Só pontos **concretos para esta tarefa**:
- **Número enganoso:** o teste mediria a coisa errada? (cache, modelo fechado, preparação no SLO, gerador saturado)
- **Falso positivo:** o teste passaria com a API devolvendo resposta errada rapidamente?
- **Oráculo:** como saber que o dinheiro está certo depois da carga?
- **Reprodutibilidade:** o resultado muda muito entre execuções? Depende de dado de execução anterior?
- **Contradições** entre task, plano, SLOs e o código da API.

## Saída
Grave `.claude/tasks/<slug>/questoes.md` e mostre:
```markdown
| # | Ponto | Impacto | Severidade 🔴🟡🟢 | Sugestão |
```
Pergunte ao usuário como resolver os 🔴 antes de seguir. Não invente pontos para encher a lista.
