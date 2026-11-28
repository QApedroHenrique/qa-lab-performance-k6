// CARGA — tráfego esperado no horário de pico, mantido por alguns minutos.
// Pergunta: na carga prevista, a API cumpre os SLOs sem erros?
// Modelo aberto (taxa de chegada): novas operações chegam no ritmo definido mesmo que a API fique lenta,
// como clientes reais. Num modelo fechado (N usuários em loop), a API lenta reduziria a própria carga e
// esconderia o problema.
import { obterToken } from '../lib/api.js';
import { cenariosDoMix } from '../lib/jornadas.js';
import { prepararContas } from '../lib/massa.js';
import { gerarResumo } from '../lib/relatorio.js';
import { ENDPOINTS, ESTATISTICAS, limitesDoSlo, metricasPorEndpoint } from '../config/slos.js';

export {
  consultarSaldo,
  verExtrato,
  fazerTransferencia,
  receberPixJornada,
  transferirEEstornar,
} from '../lib/jornadas.js';

const TAXA = Number(__ENV.TAXA || 50); // operações por segundo no patamar (premissa: pico esperado)
const PATAMAR = __ENV.DURACAO || '3m';
const CONTAS = 100;
const SALDO_INICIAL = 10000000; // R$ 100.000,00 por conta: a carga nunca esbarra em saldo insuficiente

export const options = {
  scenarios: cenariosDoMix({
    taxaPorSegundo: TAXA,
    estagios: [
      { duracao: '30s', fator: 1 }, // subida
      { duracao: PATAMAR, fator: 1 }, // patamar
      { duracao: '15s', fator: 0 }, // descida
    ],
  }),
  thresholds: { ...limitesDoSlo(), ...metricasPorEndpoint(ENDPOINTS) },
  summaryTrendStats: ESTATISTICAS,
  setupTimeout: '2m',
};

export function setup() {
  const token = obterToken();
  return { token, contas: prepararContas(token, CONTAS, SALDO_INICIAL, 'carga') };
}

export const handleSummary = gerarResumo('carga', { taxa: TAXA, patamar: PATAMAR, contas: CONTAS });
