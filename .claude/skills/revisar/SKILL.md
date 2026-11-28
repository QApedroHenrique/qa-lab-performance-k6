---
name: revisar
description: Revisa a implementação de uma tarefa de performance contra o task.md, o plano e as regras do projeto. Último passo do fluxo.
argument-hint: <slug da task>
disable-model-invocation: true
---

# /revisar — revisão final

Revise o que foi implementado para `.claude/tasks/$ARGUMENTS/`. Base: `git diff`, `task.md` e `plano.md`.

Papel: revisor exigente. Só aponte problemas reais, com arquivo:linha e um cenário concreto.

## Checklist
1. **Pergunta respondida:** o teste mede o que o task.md pergunta?
2. **Modelo de carga:** executor de taxa de chegada; nenhuma iteração descartada na carga esperada.
3. **SLO:** limites vêm de `config/slos.js`; preparação fora do SLO; nenhum SLO afrouxado.
4. **Corretude:** checks no corpo; métricas próprias para duplicidade; auditoria SQL cobre o que mudou.
5. **Relatório:** a fase/teste novo aparece em `resumo.md` e `index.html`; nenhum segredo no JSON publicado.
6. **Números:** todo número citado em docs tem execução real por trás.

## Saída
Grave `.claude/tasks/<slug>/revisao.md` e mostre:
```markdown
**Veredito:** aprovado | aprovado com ressalvas | reprovado

| Severidade | Arquivo:linha | Problema | Cenário | Correção sugerida |
```
