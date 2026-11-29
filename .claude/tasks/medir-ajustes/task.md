# Medir os ajustes da API 1.2.0 (antes × depois)

## Objetivo
A API passou da 1.1.0 (`ecba1ed`) para a 1.2.0 (`8045c4a`), com ajustes para os achados A-1, A-2 e A-3 deste projeto.
Medir com a **mesma bateria e os mesmos SLOs** e comparar com a execução #2.

## O que precisa mudar aqui
- `API_REF` no workflow.
- Relatório: separar **Recusadas (503)**, que são a proteção da API, de **Outros erros**, que seriam pane.
  Sem isso, a proteção apareceria como "erro" e o resultado ficaria enganoso.
- Auditoria SQL, regra 6: as chaves agora expiram em 24 h. A regra passa a comparar cada transferência
  da janela com a sua chave, nos dois sentidos.

## Critérios de aceite
| Achado | Esperado depois do ajuste |
|---|---|
| A-1 | No degrau de 2.400/s, a latência fica limitada (p95 na casa das centenas de ms, não de segundos), a memória não dispara e o excesso vira 503 |
| A-2 | Não é mensurável numa bateria de menos de 1 h (a janela é de 24 h); está coberto pelos testes CT-IDE-07 e CT-IDE-08 da API |
| A-3 | Na contenção, a razão do p99 (conta quente ÷ distribuídas) cai em relação ao 2,9× |
| — | Os SLOs da carga continuam cumpridos, a auditoria SQL fica em 0 violação e a idempotência em 0 duplicada |
