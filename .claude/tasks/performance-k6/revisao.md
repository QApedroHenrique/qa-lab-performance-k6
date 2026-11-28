# Revisão — Testes de performance com k6

**Veredito:** aprovado com ressalvas

## Checklist
1. **Pergunta respondida:** carga, capacidade, gargalo, pico, contenção, idempotência e integridade têm números da
   execução #2. Resistência (H5) ainda não rodou. ✅/⏳
2. **Modelo de carga:** taxa de chegada em carga, estresse, pico, resistência e contenção; 0 iteração descartada até
   1.200 op/s. ✅
3. **SLO:** limites só de `config/slos.js`; preparação fora do SLO; nenhum SLO mudou entre as execuções #1 e #2
   (só a escada e a taxa da contenção). ✅
4. **Corretude:** checks de corpo em todas as jornadas; métricas `transferencias_duplicadas` e `debitos_errados`;
   auditoria SQL com 0 violação nas duas execuções. ✅
5. **Relatório:** sem `setup_data` no JSON publicado; fases sem leitura mostram "—". ✅
6. **Números:** todos os números do README e do relatório vêm das execuções #1 e #2 (links no texto). A CPU por
   degrau foi recalculada a partir do `recursos.csv` publicado; o primeiro rascunho tinha os degraus deslocados em
   uma posição e foi corrigido antes do commit. ✅

## Ressalvas
| Severidade | Onde | Ponto | Sugestão |
|---|---|---|---|
| 🟡 | H5 | Resistência não executada ainda. | Atualizar o relatório depois da execução agendada (segunda-feira) ou rodar sob demanda. |
| 🟡 | Estresse | k6 e API na mesma máquina; nos degraus mais altos o gerador disputa CPU. | Declarado no relatório; num ambiente real, gerador em outra máquina. |
| 🟢 | CPU por degrau | Alinhamento aproximado (amostras de 5 s a partir do início do teste, incluindo o setup). | Registrar o início de cada cenário se precisar de precisão maior. |
| 🟢 | A-1 | Não se mediu se a memória volta ao normal depois da saturação. | Teste de recuperação após saturação. |
