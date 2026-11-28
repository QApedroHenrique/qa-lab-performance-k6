// CONTENÇÃO — a mesma taxa de transferências, em três formatos, um depois do outro:
//   distribuidas -> origem e destino sorteados entre 100 contas (pouca disputa por lock);
//   conta_quente -> TODAS saem da mesma conta (ex.: conta de um lojista ou de folha de pagamento);
//   cruzadas     -> duas contas transferindo uma para a outra ao mesmo tempo (A→B e B→A).
// Perguntas: quanto o lock da linha da conta (SELECT ... FOR UPDATE) custa quando todos disputam a mesma
// conta? E a ordem fixa de lock evita deadlock na prática (nenhum erro 500 nas cruzadas)?
import { check } from 'k6';
import exec from 'k6/execution';
import { campo, obterToken, transferir } from '../lib/api.js';
import { fazerTransferencia } from '../lib/jornadas.js';
import { idUnico, inteiroAleatorio } from '../lib/dados.js';
import { prepararContas } from '../lib/massa.js';
import { gerarResumo } from '../lib/relatorio.js';
import { ESTATISTICAS, metricasPorFase } from '../config/slos.js';

const TAXA = Number(__ENV.TAXA_TRANSFERENCIAS || 200); // transferências/s em cada fase
const DURACAO_S = Number(__ENV.DURACAO_FASE_S || 60);
const FASES = ['distribuidas', 'conta_quente', 'cruzadas'];

const scenarios = {};
FASES.forEach((nome, i) => {
  scenarios[nome] = {
    executor: 'constant-arrival-rate',
    exec: nome,
    rate: TAXA,
    timeUnit: '1s',
    duration: `${DURACAO_S}s`,
    startTime: `${i * DURACAO_S}s`,
    preAllocatedVUs: TAXA,
    maxVUs: TAXA * 10,
    gracefulStop: '10s',
  };
});

export const options = {
  scenarios,
  thresholds: {
    ...metricasPorFase(FASES),
    // Deadlock aparece como erro 500 (o Postgres aborta uma das transações): aqui não pode haver nenhum.
    'http_req_failed{scenario:cruzadas}': ['rate==0'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ESTATISTICAS,
  setupTimeout: '2m',
};

export function setup() {
  const token = obterToken();
  const contas = prepararContas(token, 100, 10000000, 'contencao');
  const [quente] = prepararContas(token, 1, 10000000000, 'conta-quente'); // R$ 100 milhões
  const cruzadas = prepararContas(token, 2, 10000000000, 'cruzadas');
  return { token, contas, quente, cruzadas, destinos: contas };
}

export function distribuidas(dados) {
  fazerTransferencia(dados);
}

export function conta_quente(dados) {
  fazerTransferencia(dados, dados.quente);
}

export function cruzadas(dados) {
  const [a, b] = dados.cruzadas;
  const idaEVolta = exec.scenario.iterationInTest % 2 === 0;
  const valor = inteiroAleatorio(100, 10000);
  const resposta = transferir(
    dados.token,
    { origem: idaEVolta ? a : b, destino: idaEVolta ? b : a, valor },
    idUnico('cruzada'),
  );
  check(resposta, {
    'cruzada: HTTP 201 (sem deadlock)': (r) => r.status === 201,
    'cruzada: status CONCLUIDA': (r) => campo(r, 'status') === 'CONCLUIDA',
  });
}

export const handleSummary = gerarResumo('conta-quente', {
  fases: FASES.map((nome) => ({ nome, taxa: TAXA, duracaoS: DURACAO_S })),
});
