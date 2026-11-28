// PICO (spike) — tráfego normal, um salto repentino (ex.: notificação push de promoção) e volta ao normal.
// Pergunta: a API aguenta o salto? E, principalmente, ela VOLTA ao normal depois, ou fica degradada?
// "antes" e "depois" têm a mesma taxa: se o "depois" estiver pior, a API não se recuperou.
import { obterToken } from '../lib/api.js';
import { jornadaMista } from '../lib/jornadas.js';
import { prepararContas } from '../lib/massa.js';
import { gerarResumo } from '../lib/relatorio.js';
import { ESTATISTICAS, metricasPorFase } from '../config/slos.js';

const BASE = Number(__ENV.TAXA || 50);
const MULTIPLICADOR = Number(__ENV.MULTIPLICADOR_PICO || 8);
const PICO = BASE * MULTIPLICADOR;

const fase = (taxa, inicioS, duracaoS) => ({
  executor: 'constant-arrival-rate',
  exec: 'misto',
  rate: taxa,
  timeUnit: '1s',
  duration: `${duracaoS}s`,
  startTime: `${inicioS}s`,
  preAllocatedVUs: Math.ceil(taxa / 5),
  maxVUs: Math.max(50, taxa * 2),
  gracefulStop: '5s',
});

const scenarios = {
  antes: fase(BASE, 0, 60),
  pico: fase(PICO, 60, 30),
  depois: fase(BASE, 90, 60),
};

export const options = {
  scenarios,
  thresholds: metricasPorFase(Object.keys(scenarios)),
  summaryTrendStats: ESTATISTICAS,
  setupTimeout: '2m',
};

export function setup() {
  const token = obterToken();
  return { token, contas: prepararContas(token, 100, 100000000, 'pico') };
}

export function misto(dados) {
  jornadaMista(dados);
}

export const handleSummary = gerarResumo('pico', {
  fases: [
    { nome: 'antes', taxa: BASE, duracaoS: 60 },
    { nome: 'pico', taxa: PICO, duracaoS: 30 },
    { nome: 'depois', taxa: BASE, duracaoS: 60 },
  ],
});
