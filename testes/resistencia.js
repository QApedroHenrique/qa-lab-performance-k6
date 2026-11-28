// RESISTÊNCIA (soak) — a carga esperada mantida por bastante tempo.
// Pergunta: a API piora com o tempo (vazamento de memória, conexões, tabelas que só crescem)?
// O tempo é dividido em 3 janelas iguais e com a mesma taxa: se a "final" estiver pior que a "inicial",
// há degradação acumulada. Roda só sob demanda e uma vez por semana no CI, por ser longo.
import { obterToken } from '../lib/api.js';
import { jornadaMista } from '../lib/jornadas.js';
import { prepararContas } from '../lib/massa.js';
import { gerarResumo } from '../lib/relatorio.js';
import { ESTATISTICAS, metricasPorFase } from '../config/slos.js';

const TAXA = Number(__ENV.TAXA || 50);
const JANELA_MIN = Number(__ENV.JANELA_MIN || 7); // 3 janelas: 21 minutos no total
const JANELAS = ['janela_inicial', 'janela_do_meio', 'janela_final'];

const scenarios = {};
JANELAS.forEach((nome, i) => {
  scenarios[nome] = {
    executor: 'constant-arrival-rate',
    exec: 'misto',
    rate: TAXA,
    timeUnit: '1s',
    duration: `${JANELA_MIN}m`,
    startTime: `${i * JANELA_MIN}m`,
    preAllocatedVUs: Math.ceil(TAXA / 5),
    maxVUs: Math.max(50, TAXA * 2),
    gracefulStop: '5s',
  };
});

export const options = {
  scenarios,
  thresholds: metricasPorFase(JANELAS),
  summaryTrendStats: ESTATISTICAS,
  setupTimeout: '2m',
};

export function setup() {
  const token = obterToken();
  return { token, contas: prepararContas(token, 100, 100000000, 'resistencia') };
}

export function misto(dados) {
  jornadaMista(dados);
}

export const handleSummary = gerarResumo('resistencia', {
  fases: JANELAS.map((nome) => ({ nome, taxa: TAXA, duracaoS: JANELA_MIN * 60 })),
});
