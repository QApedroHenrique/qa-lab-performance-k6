// ESTRESSE (escada) — a taxa sobe em degraus até a API sair do SLO ou começar a recusar.
// Pergunta: qual é a capacidade real, quanta folga existe sobre a carga esperada e COMO a API se degrada
// (fica lenta aos poucos, passa a dar erro, ou para de responder)?
// Cada degrau é um cenário separado, então o relatório mostra latência e erros por degrau.
import { obterToken } from '../lib/api.js';
import { jornadaMista } from '../lib/jornadas.js';
import { prepararContas } from '../lib/massa.js';
import { gerarResumo } from '../lib/relatorio.js';
import { ESTATISTICAS, metricasPorFase } from '../config/slos.js';

const DEGRAUS = (__ENV.DEGRAUS || '100,200,400,800,1200,1600,2400').split(',').map(Number); // operações/s
const DURACAO_S = Number(__ENV.DURACAO_DEGRAU_S || 45);
const nomeDoDegrau = (taxa) => `degrau_${String(taxa).padStart(4, '0')}`;

const scenarios = {};
DEGRAUS.forEach((taxa, i) => {
  scenarios[nomeDoDegrau(taxa)] = {
    executor: 'constant-arrival-rate',
    exec: 'misto',
    rate: taxa,
    timeUnit: '1s',
    duration: `${DURACAO_S}s`,
    startTime: `${i * DURACAO_S}s`,
    preAllocatedVUs: Math.ceil(taxa / 5),
    maxVUs: Math.max(50, taxa * 2),
    gracefulStop: '5s',
  };
});

export const options = {
  scenarios,
  thresholds: metricasPorFase(Object.keys(scenarios)),
  summaryTrendStats: ESTATISTICAS,
  setupTimeout: '2m',
};

export function setup() {
  const token = obterToken();
  return { token, contas: prepararContas(token, 100, 100000000, 'estresse') };
}

export function misto(dados) {
  jornadaMista(dados);
}

export const handleSummary = gerarResumo('estresse', {
  fases: DEGRAUS.map((taxa) => ({ nome: nomeDoDegrau(taxa), taxa, duracaoS: DURACAO_S })),
});
