# Plano de teste de performance — API de Pagamentos

| | |
|---|---|
| **Sistema sob teste** | [qa-lab-api-pagamentos](https://github.com/QApedroHenrique/qa-lab-api-pagamentos), versão fixada no CI (`API_REF`) |
| **Ferramenta** | k6 2.4 (scripts em JavaScript) · Postgres 16 · GitHub Actions |
| **Autor** | Pedro Henrique Barbosa dos Santos |
| **Data** | 2026-11-28 |

---

## 1. Objetivo
Responder, com números, a cinco perguntas que um time de produto faria antes de liberar uma carteira digital:

1. Na carga esperada do horário de pico, a API responde dentro das metas (SLOs) e sem erro?
2. Qual é a capacidade real, e quanta folga existe sobre a carga esperada?
3. Um salto repentino de tráfego derruba a API? Ela volta ao normal depois?
4. A API piora com o tempo de uso (vazamento de memória, tabelas que só crescem)?
5. **Sob concorrência, o dinheiro continua certo?** Nenhuma transferência duplicada, nenhum centavo criado ou perdido.

A quinta pergunta é o diferencial deste plano: desempenho bom com saldo errado é falha. Por isso, depois de toda a
carga, o banco é auditado em SQL ([seção 8](#8-oráculos-como-saber-que-o-resultado-está-certo)).

## 2. O que na arquitetura da API importa para performance
Lido no código da API antes de escrever qualquer teste:

| Característica | Por que importa |
|---|---|
| Node.js + Express: **um único thread** para JavaScript | Se a CPU da API chega a 100% de um núcleo, ela não escala na mesma máquina |
| Pool de **20 conexões** com o Postgres | No máximo 20 transações ao mesmo tempo; as demais esperam na fila do pool |
| Transferência = transação com `SELECT ... FOR UPDATE` nas duas contas, **em ordem fixa por id** | Transferências da mesma conta são processadas uma por vez (fila no lock); a ordem fixa deve evitar deadlock |
| Idempotência: a chave é gravada no **início** da transação | Cópias simultâneas do mesmo pedido esperam a primeira terminar e devolvem a mesma resposta |
| Webhook de saída publicado **depois do COMMIT**, sem bloquear a resposta | Uma consulta extra por transferência, fora do tempo de resposta |
| Tabelas `chaves_idempotencia` e `lancamentos` **só crescem** (não há expiração) | Possível degradação no uso prolongado |

### Hipóteses registradas antes de medir
Escritas antes da primeira execução, para o resultado confirmar ou derrubar, e não para a explicação ser ajustada
depois de ver o número:

| # | Hipótese | Como o teste confirma ou derruba |
|---|---|---|
| H1 | O primeiro gargalo é a CPU da API (um thread), não o Postgres | Estresse: CPU da API perto de 100% no degrau em que a latência dispara |
| H2 | Transferências saindo da mesma conta ficam bem mais lentas que distribuídas (fila no lock) | Contenção: p95 da `conta_quente` ÷ p95 das `distribuidas` |
| H3 | Transferências cruzadas (A→B e B→A ao mesmo tempo) não causam deadlock | Contenção: 0 erro na fase `cruzadas` |
| H4 | Cópias simultâneas do mesmo pedido criam uma única transferência | Idempotência: 0 duplicada, débito exato |
| H5 | O crescimento das tabelas não degrada a API numa janela de ~20 min | Resistência: p95 da janela final ÷ inicial perto de 1 |

## 3. Metas de desempenho (SLOs)
Definidas **antes** da primeira medição, em [`config/slos.js`](../config/slos.js), a fonte única que os testes e o
relatório leem.

| Tipo de operação | Endpoints | p95 | p99 |
|---|---|---|---|
| **Leitura** | `GET /contas/:id`, `GET /contas/:id/extrato` | < 200 ms | < 500 ms |
| **Escrita** | `POST /transferencias`, `POST /webhooks/pix`, `POST /transferencias/:id/estorno` | < 400 ms | < 1000 ms |
| **Erros** | respostas fora de 2xx ou falha de rede | < 1% | |
| **Checks** | status, corpo e saldo conferidos em cada resposta | > 99% | |

**Por que percentil, e não média:** a média esconde o cliente que esperou 3 segundos. O p95 diz que 95% das
operações terminaram até aquele tempo.

**Por que metas diferentes:** escrita abre transação, trava linhas e grava no livro-razão; leitura é uma consulta
por chave primária. Uma meta única seria folgada demais para leitura ou apertada demais para escrita.

## 4. Modelo de carga
### Carga esperada (premissa)
**50 operações por segundo no horário de pico**, cerca de 180 mil operações por hora. A API é fictícia e não tem
histórico de produção. Num projeto real, esse número viria do monitoramento (APM, logs do gateway) ou de uma
projeção do produto. Por ser premissa, ela pode ser trocada sem mexer no código (`TAXA=...`), e o teste de
estresse mostra a folga sobre ela.

### Mix de operações
| Operação | Peso | Justificativa |
|---|---|---|
| Consultar saldo | 45% | Abrir o app já consulta o saldo |
| Ver extrato | 25% | Segunda tela mais usada numa carteira |
| Transferir | 20% | Operação principal de escrita |
| Receber PIX (webhook do provedor) | 8% | Entrada de dinheiro, vinda de fora |
| Transferir e estornar | 2% | Raro, mas é o caminho mais pesado (2 transações) |

### Modelo aberto (taxa de chegada)
Os testes usam executores de **taxa de chegada** (`constant-arrival-rate` e `ramping-arrival-rate`): novas operações
chegam no ritmo definido, mesmo que a API fique lenta, como clientes reais que não combinam entre si.

No modelo fechado (N usuários em loop, cada um esperando a resposta anterior), a API lenta reduz a própria carga:
menos requisições por segundo chegam justamente quando ela está pior. O número fica bonito e o problema some do
relatório (o nome técnico disso é *coordinated omission*).

## 5. Tipos de teste
| Teste | Pergunta | Perfil | Aprovação | Quando roda |
|---|---|---|---|---|
| [Smoke](../testes/smoke.js) | O script e a API funcionam de ponta a ponta? | 1 usuário, 3 iterações | 100% dos checks, 0 erro | Todo push (bloqueia os demais) |
| [Carga](../testes/carga.js) | A carga esperada cabe no SLO? | Subida de 30 s, 3 min a 50 op/s, descida | SLOs da seção 3 | Todo push |
| [Idempotência sob concorrência](../testes/idempotencia-concorrente.js) | 10 cópias simultâneas do mesmo pedido criam 1 transferência? | 10 usuários × 20 pedidos × 10 cópias | 0 duplicada, 0 débito errado | Todo push |
| [Contenção](../testes/conta-quente.js) | Quanto custa disputar a mesma conta? Há deadlock? | 200 transf./s em 3 fases de 1 min | 0 erro nas cruzadas | Todo push |
| [Pico](../testes/pico.js) | A API aguenta 8× de repente e volta ao normal? | 1 min a 50, 30 s a 400, 1 min a 50 | Informativo: compara antes × depois | Todo push |
| [Estresse](../testes/estresse.js) | Qual a capacidade dentro do SLO? Como a API falha? | Degraus de 45 s: 100, 200, 400, 800, 1.200, 1.600, 2.400 op/s | Informativo: maior degrau no SLO | Todo push (por último) |
| [Resistência](../testes/resistencia.js) | A API piora com o tempo? | 50 op/s por 21 min, em 3 janelas | Informativo: janela final × inicial | Semanal e sob demanda |

**Informativo** quer dizer que passar do SLO é o resultado esperado em algum momento (o objetivo é justamente
achar onde). Esses testes não reprovam o CI; o relatório compara cada fase com o SLO.

## 6. Massa de dados
- Criada no `setup()` de cada teste, pela própria API: contas com CPF fictício válido e saldo inicial via webhook
  PIX assinado (HMAC).
- Saldo inicial alto e transferências pequenas (R$ 1 a R$ 100): a carga nunca esbarra em "saldo insuficiente".
  Assim, qualquer recusa da API é erro de verdade, e não regra de negócio.
- Requisições de preparação levam a tag `tipo:preparacao` e ficam fora do cálculo dos SLOs.
- Chaves de idempotência e ids de evento são únicos por execução, para não colidir com dados de execuções anteriores.

## 7. Ambiente
| Item | Valor |
|---|---|
| Máquina | Runner do GitHub Actions (`ubuntu-latest`), compartilhado |
| API | Versão fixada por commit, em `NODE_ENV=production` com segredos gerados a cada execução |
| Banco | Postgres 16 em contêiner, na mesma máquina |
| Gerador de carga | k6 na mesma máquina, via `localhost` |

### Limitações (e por que o resultado ainda vale)
- **API, banco e k6 dividem a mesma máquina.** O k6 consome CPU que, num ambiente real, seria só da API. Os números
  absolutos são **piores** do que seriam com o gerador de carga em outra máquina.
- **Sem rede de verdade.** Por `localhost` não há latência de rede, então os números absolutos ficam **melhores**
  do que um cliente real veria.
- **Runner compartilhado.** Duas execuções iguais variam alguns por cento.

Por isso o valor está menos no número absoluto e mais em: **comparar execuções** (a mudança X piorou o p95?),
**comportamento relativo** (quanto custa a conta quente, se a API se recupera do pico) e **onde está o gargalo**.
Num projeto real, o mesmo script rodaria contra um ambiente de homologação dimensionado como produção.

## 8. Oráculos: como saber que o resultado está certo
1. **Checks em cada resposta**: status HTTP, campos do corpo, saldo inteiro e não negativo, status da transferência.
   Resposta rápida e errada não conta como sucesso.
2. **Métricas próprias** no teste de idempotência: `transferencias_duplicadas` e `debitos_errados` (saldo antes e
   depois da rajada, com par de contas exclusivo de cada usuário virtual).
3. **Auditoria SQL depois de toda a carga** ([`sql/invariantes.sql`](../sql/invariantes.sql)), com 8 regras, todas
   com zero violações esperadas:
   saldo = livro-razão · soma dos saldos = soma dos PIX recebidos · nenhum saldo negativo ·
   transferência = 1 débito + 1 crédito · estorno = 1 débito + 1 crédito ·
   transferências = chaves de idempotência · nenhuma chave sem resposta · cada PIX = 1 crédito.
4. **Recursos**: CPU e memória da API e do Postgres amostradas a cada 5 s
   ([`scripts/monitorar-recursos.sh`](../scripts/monitorar-recursos.sh)), para apontar o gargalo em vez de adivinhar.

## 9. Critérios de saída
O CI fica **vermelho** se: o smoke falhar · a carga violar um SLO · houver transferência duplicada ou débito errado ·
houver erro nas transferências cruzadas · a auditoria SQL achar qualquer violação.

Estresse, pico e resistência **não** reprovam o CI, mas o relatório mostra cada fase contra o SLO, e uma
regressão (capacidade menor que a da execução anterior) é investigada.

## 10. Entregáveis
- Scripts k6 em [`testes/`](../testes/), com SLOs em [`config/slos.js`](../config/slos.js).
- Relatório de cada execução: resumo no GitHub Actions, painel HTML do k6 por teste e página no GitHub Pages.
- [Relatório de resultados](relatorio-de-resultados.md) com a análise de uma execução completa.
