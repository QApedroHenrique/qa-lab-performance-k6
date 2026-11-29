// Metas de desempenho (SLOs), definidas ANTES da primeira medição (ver docs/plano-de-performance.md, seção 3).
// Fonte única: os testes, o relatório e a documentação leem daqui.

export const SLO = {
  // GET /contas/:id e GET /contas/:id/extrato
  leitura: { p95: 200, p99: 500 },
  // POST /transferencias, POST /webhooks/pix e POST /transferencias/:id/estorno (transação com lock)
  escrita: { p95: 400, p99: 1000 },
  // Respostas inesperadas (status fora de 2xx ou falha de rede)
  taxaDeErros: 0.01,
  // Verificações funcionais (status, corpo, saldo) durante a carga
  taxaDeChecks: 0.99,
};

/** Limites (thresholds) do k6 que reprovam o teste se o SLO for violado. */
export function limitesDoSlo() {
  return {
    'http_req_duration{tipo:leitura}': [`p(95)<${SLO.leitura.p95}`, `p(99)<${SLO.leitura.p99}`],
    'http_req_duration{tipo:escrita}': [`p(95)<${SLO.escrita.p95}`, `p(99)<${SLO.escrita.p99}`],
    http_req_failed: [`rate<${SLO.taxaDeErros}`],
    checks: [`rate>${SLO.taxaDeChecks}`],
  };
}

/**
 * Nos testes que procuram o limite (estresse, pico, resistência), passar do SLO é o resultado esperado em
 * algum momento, não uma falha do teste. O k6 só mostra uma métrica filtrada (ex.: só o degrau de 400 req/s)
 * se ela tiver um limite; este limite sempre passa e serve só para a métrica aparecer no resumo.
 * O relatório (scripts/montar-relatorio.mjs) compara cada fase com o SLO.
 */
export function metricasPorFase(fases) {
  const limites = {};
  for (const fase of fases) {
    limites[`http_req_duration{scenario:${fase},tipo:leitura}`] = ['max>=0'];
    limites[`http_req_duration{scenario:${fase},tipo:escrita}`] = ['max>=0'];
    limites[`http_req_failed{scenario:${fase}}`] = ['rate>=0'];
    limites[`http_reqs{scenario:${fase}}`] = ['count>=0'];
    // 503 = a API recusando por sobrecarga (RN-17 da API, desde a 1.2.0): é proteção, não pane
    limites[`http_reqs{scenario:${fase},status:503}`] = ['count>=0'];
    limites[`iterations{scenario:${fase}}`] = ['count>=0'];
    limites[`dropped_iterations{scenario:${fase}}`] = ['count>=0'];
  }
  return limites;
}

/** Latência separada por endpoint (tag "name"), para o relatório mostrar qual operação pesa mais. */
export function metricasPorEndpoint(endpoints) {
  return Object.fromEntries(endpoints.map((nome) => [`http_req_duration{name:${nome}}`, ['max>=0']]));
}

export const ENDPOINTS = [
  'GET /contas/:id',
  'GET /contas/:id/extrato',
  'POST /transferencias',
  'POST /webhooks/pix',
  'POST /transferencias/:id/estorno',
];

export const ESTATISTICAS =['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)', 'count'];
