# Relatório de resultados — performance da API de Pagamentos

| | |
|---|---|
| **Execução analisada** | [#2 no GitHub Actions](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/runs/46167996201) (2026-11-28) |
| **Execução anterior** | [#1](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/runs/46166682979), que levou ao ajuste descrito na [seção 6](#6-o-que-a-primeira-execução-ensinou) |
| **API** | qa-lab-api-pagamentos @ `ecba1ed`, `NODE_ENV=production` |
| **Máquina** | GitHub Actions `ubuntu-latest`: 4 vCPU, 15 GB, com API, Postgres e k6 na mesma máquina |
| **Plano** | [plano-de-performance.md](plano-de-performance.md) (SLOs e hipóteses registrados antes desta execução) |
| **Atualização (2026-11-30)** | API 1.2.0 medida em 3 execuções ([5](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/runs/46211233513), [6](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/runs/46467326047) e [7](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/runs/46488244172)): ver a [seção 7](#7-depois-da-análise-api-120-e-a-hipótese-do-disco) |

---

## 1. Resumo para decisão
| Pergunta | Resposta |
|---|---|
| Aguenta o pico esperado (50 op/s)? | **Sim, com folga.** Leitura p95 2,3 ms (meta 200 ms), escrita p95 5,5 ms (meta 400 ms), 0 erro |
| Qual a capacidade? | **1.200 op/s dentro do SLO**, 24 vezes a carga esperada. Satura entre 1.200 e 1.600 op/s |
| Qual é o gargalo? | **A CPU da API**: um processo Node, que trava em ~100% de um núcleo. O Postgres ainda tinha folga |
| Aguenta um salto de 8×? | **Sim**, e volta ao normal: escrita p95 depois do pico = 1,05× a de antes |
| O dinheiro continua certo? | **Sim.** 0 transferência duplicada em 2.000 cópias simultâneas; 8 regras de auditoria SQL com 0 violação sobre ~100 mil transferências |

**Recomendação:** a API está pronta para a carga prevista. Antes de crescer muito além dela, é preciso tratar dois pontos:
1. A saturação vira **fila sem limite**: a API nunca recusa, a latência vai a segundos e a memória cresce.
2. A tabela de chaves de idempotência **cresce para sempre**.

Ambos estão na [seção 4](#4-achados-e-recomendações).

---

## 2. Resultados por teste

### Carga: 50 op/s por 3 minutos
| Endpoint | Requisições | Mediana | p95 | p99 | Máximo |
|---|---|---|---|---|---|
| `GET /contas/:id` | 4.556 | 0,6 ms | 1,9 ms | 2,5 ms | 9,5 ms |
| `GET /contas/:id/extrato` | 2.531 | 1,2 ms | 2,6 ms | 3,7 ms | 8,0 ms |
| `POST /webhooks/pix` | 909 | 2,1 ms | 4,5 ms | 7,2 ms | 116 ms |
| `POST /transferencias` | 2.227 | 3,1 ms | 5,7 ms | 9,3 ms | 116 ms |
| `POST /transferencias/:id/estorno` | 202 | 2,0 ms | 3,4 ms | 10 ms | 71 ms |

Todos os SLOs foram cumpridos com folga de dezenas de vezes. Como esperado, a transferência é a operação mais cara:
duas contas travadas, três `INSERT` e dois `UPDATE` na mesma transação.

### Estresse: escada de 45 s por degrau
| Degrau | Obtida | Leitura p95 | Escrita p95 | Escrita p99 | Erros | Descartadas | CPU da API* | CPU do Postgres* | No SLO |
|---|---|---|---|---|---|---|---|---|---|
| 100/s | 100/s | 1,0 ms | 3,2 ms | 7,3 ms | 0% | 0 | ~8% | ~6% | ✅ |
| 200/s | 200/s | 0,9 ms | 2,8 ms | 5,6 ms | 0% | 0 | ~14% | ~10% | ✅ |
| 400/s | 400/s | 1,2 ms | 4,4 ms | 15 ms | 0% | 0 | ~28% | ~24% | ✅ |
| 800/s | 800/s | 1,5 ms | 6,0 ms | 24 ms | 0% | 0 | ~53% | ~44% | ✅ |
| **1.200/s** | 1.200/s | 3,3 ms | 13 ms | 61 ms | 0% | 0 | ~76% | ~69% | ✅ |
| 1.600/s | 1.595/s | **315 ms** | 208 ms | 245 ms | 0% | 225 | **~101%** | ~105% | ❌ |
| 2.400/s | **1.495/s** | **5.912 ms** | 3.178 ms | 3.383 ms | 0% | **40.731** | ~105% | ~110% | ❌ |

\* Média das amostras de 5 s dentro do degrau, lidas do `recursos.csv` publicado com o relatório. 100% = um núcleo inteiro.
O Postgres usa vários processos e a máquina tem 4 vCPU, então ~100% do Postgres é cerca de um quarto da capacidade dele.

**Como a API se degrada:** a CPU da API para de subir em ~100% (um núcleo). Daí em diante, a vazão não cresce
mais: com 2.400/s pedidos, entregou 1.495/s. O excedente vira fila, e a latência passa de milissegundos para segundos.
**Nenhuma requisição foi recusada** (0% de erro): a API não se protege, só fica lenta.

### Pico: 50 → 400 → 50 op/s
| Fase | Leitura p95 | Escrita p95 | Escrita p99 | Erros |
|---|---|---|---|---|
| Antes (50/s) | 1,6 ms | 3,7 ms | 6,0 ms | 0% |
| Pico (400/s) | 1,1 ms | 3,8 ms | 8,7 ms | 0% |
| Depois (50/s) | 1,8 ms | 3,9 ms | 6,8 ms | 0% |

400 op/s está bem abaixo da capacidade, então o salto foi absorvido sem degradação, e a API voltou ao patamar
anterior (1,05×).

### Contenção: 200 transferências/s por fase
| Fase | Escrita p95 | Escrita p99 | Erros |
|---|---|---|---|
| Contas distribuídas | 2,7 ms | 8,2 ms | 0% |
| Todas saindo da mesma conta | 3,4 ms (**1,25×**) | 24 ms (**2,9×**) | 0% |
| Cruzadas (A→B e B→A ao mesmo tempo) | 2,7 ms | 11 ms | 0% |

O lock da conta aparece **na cauda**: o p99 triplica quando todos disputam a mesma conta. As 12 mil transferências
cruzadas terminaram sem nenhum erro, então a ordem fixa de lock evita deadlock na prática.

### Idempotência sob concorrência
200 pedidos, cada um disparado em **10 cópias simultâneas** (2.000 requisições de transferência):
**0 transferência duplicada, 0 débito errado**, e em todos os pedidos exatamente uma resposta original e nove marcadas
como repetição. O mesmo resultado se repetiu na execução #1.

### Integridade do dinheiro (auditoria SQL depois de toda a bateria)
Sobre 99.752 transferências, 234.482 lançamentos e 23.552 PIX recebidos, as **8 regras deram 0 violação**:
- saldo = livro-razão;
- soma dos saldos = soma dos PIX recebidos;
- nenhum saldo negativo;
- transferência = 1 débito + 1 crédito;
- estorno = 1 débito + 1 crédito;
- transferências = chaves de idempotência;
- nenhuma chave sem resposta;
- PIX = 1 crédito.

Isso inclui o degrau de 2.400/s, em que a API estava saturada: **lenta, mas certa**.

---

## 3. Hipóteses (registradas antes de medir)
| # | Hipótese | Resultado | Evidência |
|---|---|---|---|
| H1 | O primeiro gargalo é a CPU da API, não o Postgres | ✅ **Confirmada** | API em ~100% de um núcleo a partir de 1.600/s, exatamente onde a latência dispara; a vazão para de crescer; Postgres em ~1 de 4 núcleos |
| H2 | Transferências da mesma conta ficam bem mais lentas | 🟡 **Parcial** | A 200/s: p95 1,25×, mas p99 2,9×. A 30/s (execução #1): nenhuma diferença (0,92×). O custo existe, mas só aparece na cauda e com taxa alta |
| H3 | Transferências cruzadas não causam deadlock | ✅ **Confirmada** | 12.000 transferências cruzadas a 200/s, 0 erro (e 1.800 a 30/s na execução #1) |
| H4 | Cópias simultâneas criam uma única transferência | ✅ **Confirmada** | 200 × 10 cópias, 0 duplicada, débito exato; auditoria SQL confirma 1 transferência por chave |
| H5 | O crescimento das tabelas não degrada a API em ~20 min | ✅ **Confirmada** (1 execução) | Execução [7](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/runs/46488244172): 21 min a 50 op/s, escrita p95 da janela final ÷ inicial = 1,11× (2,7 → 3,0 ms), 0 erro, memória da API estável (106 → 107 MB). Uma execução só: vale repetir no agendamento semanal |

---

## 4. Achados e recomendações
Nenhum é defeito funcional: o dinheiro esteve certo o tempo todo. São riscos de operação, em ordem de prioridade.

### A-1 · Saturação vira fila sem limite (sem proteção contra sobrecarga) — 🟡
- **Observado:** a 2.400/s, a API aceitou tudo. A latência p95 foi a ~6 s, a memória da API foi de ~170 MB para
  409 MB durante o degrau, e o k6 precisou descartar 40.731 operações por falta de resposta.
- **Por que importa:** um cliente real desiste depois de alguns segundos e tenta de novo, o que aumenta a fila.
  Sem limite, um pico forte pode esgotar a memória e derrubar o processo.
- **Recomendação:**
  - recusar cedo quando a fila passar de um limite (HTTP 503 com `Retry-After`) e definir um tempo máximo por requisição;
  - para capacidade, rodar mais de um processo (cluster do Node ou réplicas atrás de um balanceador), porque um
    processo usa um núcleo só.
- **Não medido:** se a memória volta ao normal depois. O estresse é o último teste da bateria. Um teste de
  recuperação após saturação seria o próximo passo.

### A-2 · Chaves de idempotência nunca expiram — 🟡
- **Observado:** `chaves_idempotencia` termina a bateria com 99.752 linhas e 52 MB (~550 bytes por transferência,
  com índices). Não há rotina de limpeza no código da API.
- **Estimativa (limite superior):** se o pico esperado durasse o dia todo, 10 transferências/s dariam ~860 mil
  chaves e ~470 MB por dia, para sempre.
- **Recomendação:** expirar chaves depois de uma janela (gateways de pagamento costumam usar 24 h). O teste de
  resistência (H5) vai mostrar se o crescimento já afeta a latência.

### A-3 · Conta muito movimentada tem cauda de latência maior — 🟢
- **Observado:** p99 de 24 ms contra 8 ms nas contas distribuídas (200 transferências/s).
- **Leitura:** é o custo esperado do lock por conta, que é o que garante saldo correto. Ainda está muito
  abaixo do SLO. Passa a importar para contas de lojistas com milhares de transferências por segundo, um cenário fora
  da carga prevista.

---

## 5. Limitações desta análise
- **Mesma máquina:** k6, API e Postgres dividem 4 vCPU. No degrau de 2.400/s, o próprio k6 disputa CPU. Mesmo
  assim, a CPU da API parou em ~100% de um núcleo enquanto o Postgres ainda tinha núcleos livres, o que indica
  que o limite é o processo Node, e não a máquina.
- **Sem rede:** por `localhost`, os números absolutos são melhores do que um cliente real veria.
- **Variação:** entre as execuções #1 e #2, os p95 da carga variaram menos de 1 ms (escrita 6,0 → 5,5 ms).
- **CPU por degrau** é aproximada: amostras de 5 s alinhadas pelo início do teste.

## 6. O que a primeira execução ensinou
Na execução #1, **todos os degraus (até 800/s) ficaram dentro do SLO**, e a contenção a 30 transferências/s não
mostrou diferença nenhuma. Os testes passaram, mas não responderam à pergunta deles: o limite não foi achado, e o
lock quase não era disputado (30/s × ~4 ms = a conta ocupada ~12% do tempo).

A correção foi aumentar o teste, não afrouxar a conclusão: a escada foi até 2.400/s e a contenção foi para
200/s. Os SLOs não mudaram. Um teste de estresse que termina "tudo verde" não achou o limite, só mostrou que o
limite está mais acima.

## 7. Depois da análise: API 1.2.0 e a hipótese do disco
A recomendação do A-1 virou a **API 1.2.0** (`8045c4a`): no limite, ela recusa na hora com **503
`SERVICO_SOBRECARREGADO`** em vez de enfileirar. O mesmo código foi medido 3 vezes:

| | [Execução 5](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/runs/46211233513) | [Execução 6](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/runs/46467326047) | [Execução 7](https://github.com/QApedroHenrique/qa-lab-performance-k6/actions/runs/46488244172) |
|---|---|---|---|
| Maior degrau dentro do SLO | 800/s | 1.200/s | 1.600/s |
| Degrau 1.200/s: leitura · escrita p95 · escrita p99 | 128 · 165 · 363 ms (❌, 3,1% recusadas) | 90 · 98 · 121 ms ✅ | 2,9 · 5,9 · 62 ms ✅ |
| Degrau 2.400/s: leitura p95 · recusadas (503) | 249 ms · 47,3% | 337 ms · 62,2% (868 descartadas) | 185 ms · 28,8% |
| CPU da API no estresse (média / máx.) | 58% / 118% | 70% / 118% | 59% / 119% |
| CPU do Postgres no estresse (média / máx.) | 45% / 101% | 54% / 146% | 41% / 90% |
| Espera por disco no estresse (máx.) | não medida | **1,7%** | **0,2%** |
| Memória da API no estresse (máx.) | 170 MB | 178 MB | 169 MB (era **409 MB** na versão anterior, execução 2) |

**A-1 resolvido.** Na versão anterior, a 2.400/s, a leitura p95 chegava a 5.912 ms e o k6 descartava 40.731
operações. Na 1.2.0, a API recusa parte das requisições (que o cliente pode repetir depois), responde o resto em
algumas centenas de milissegundos (leitura p95 de 185 a 337 ms, contra 5.912 ms), sem outro erro, e a memória
para em ~170 MB.

**A hipótese do disco foi refutada.** Na execução 5, todas as escritas ficaram mais lentas na cauda, inclusive o
webhook PIX, que não mudou. A suspeita era o COMMIT esperando o disco do runner. O monitor passou a medir o iowait
da máquina e a pressão de I/O do kernel, e no estresse a espera por disco não passou de **1,7%** (execução 6) e
**0,2%** (execução 7). Enquanto isso, a CPU da API ficou em ~118% e a do Postgres chegou a 146%. Não foi o disco.

**O que essa variação ensina.** O mesmo código deu 800, 1.200 e 1.600 op/s dentro do SLO. A CPU da API chegou ao
mesmo teto (~118%) nas três, mas o ponto em que a latência dispara mudou. A explicação mais provável é a variação
do próprio runner compartilhado do GitHub (CPU disputada com outras máquinas virtuais), que este monitor não
consegue separar. Por isso:
- **A capacidade vale como faixa, não como número.** Entre 800 e 1.600 op/s dentro do SLO, ainda de 16 a 32 vezes
  a carga esperada. Para planejar, vale o pior caso: **800 op/s**.
- **Uma execução não basta para comparar versões.** A queda da execução 5 parecia uma regressão da 1.2.0, e a
  execução 7 do mesmo código foi a melhor das três. Comparação de capacidade entre versões precisa de várias
  repetições, ou de máquina dedicada.
- **O gargalo continua sendo CPU** (H1). O próximo passo de capacidade é o mesmo do A-1: mais de um processo Node.

