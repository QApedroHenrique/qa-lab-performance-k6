# Testes de performance da API de pagamentos com k6

## Pergunta que o teste responde
A carteira digital aguenta o horário de pico dentro das metas de tempo, qual é a folga, como se comporta num salto
de tráfego e no uso prolongado, e se o dinheiro continua certo quando muitas operações acontecem ao mesmo tempo.

## Perfil de carga
- Alvo: qa-lab-api-pagamentos (do próprio autor, então pode ser estressada sem restrição), versão fixada por commit.
- Carga esperada (premissa): 50 operações/s no pico, mix de 5 operações (45/25/20/8/2%).
- Tipos: smoke, carga, estresse em escada, pico, resistência, contenção (conta quente) e idempotência concorrente.
- Massa: contas criadas no setup via API, saldo via webhook PIX assinado.

## Critérios de aceite
- [ ] SLOs definidos antes de medir, num arquivo único, e usados como limites do k6.
- [ ] Modelo aberto (taxa de chegada) na carga.
- [ ] Checks de corpo e saldo em todas as jornadas.
- [ ] Idempotência: 10 cópias simultâneas → 1 transferência e 1 débito.
- [ ] Auditoria SQL depois da carga com 0 violações.
- [ ] CPU e memória da API e do Postgres durante cada teste.
- [ ] CI no GitHub Actions com relatório no resumo da execução e no GitHub Pages.
- [ ] Relatório de resultados com números de uma execução real.

## Hipótese
Ver H1–H5 em `docs/plano-de-performance.md`, seção 2.

## Fora de escopo
Teste distribuído (k6 Cloud, vários geradores), APM/tracing, teste de front-end.

## Suposições
- Carga esperada de 50 op/s é premissa (API fictícia, sem histórico de produção).
- Sem Postgres local (decisão do usuário): números reais só do CI; localmente, só validação dos scripts.
