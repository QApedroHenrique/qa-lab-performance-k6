// SMOKE — 1 usuário, poucas iterações.
// Pergunta: o script e a API funcionam de ponta a ponta antes de colocar carga?
// No CI, se o smoke falha, os outros testes nem rodam (medir carga sobre algo quebrado não tem valor).
import { check, group } from 'k6';
import {
  campo,
  consultarConta,
  consultarExtrato,
  estornar,
  obterToken,
  receberPix,
  transferir,
} from '../lib/api.js';
import { idUnico } from '../lib/dados.js';
import { prepararContas } from '../lib/massa.js';
import { gerarResumo } from '../lib/relatorio.js';
import { ESTATISTICAS } from '../config/slos.js';

export const options = {
  vus: 1,
  iterations: 3,
  summaryTrendStats: ESTATISTICAS,
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
  },
};

const SALDO_INICIAL = 100000; // R$ 1.000,00

export function setup() {
  const token = obterToken();
  return { token, contas: prepararContas(token, 2, SALDO_INICIAL, 'smoke') };
}

export default function ({ token, contas }) {
  const [origem, destino] = contas;
  const valor = 1234;

  group('consulta', () => {
    const conta = consultarConta(token, origem);
    check(conta, { 'conta: HTTP 200 com saldo': (r) => r.status === 200 && Number.isInteger(campo(r, 'saldo')) });
    const extrato = consultarExtrato(token, origem, 5);
    check(extrato, { 'extrato: HTTP 200': (r) => r.status === 200 });
  });

  group('transferência idempotente', () => {
    const chave = idUnico('smoke');
    const antes = campo(consultarConta(token, origem), 'saldo');
    const primeira = transferir(token, { origem, destino, valor }, chave);
    const repetida = transferir(token, { origem, destino, valor }, chave);
    const depois = campo(consultarConta(token, origem), 'saldo');

    check(primeira, { 'transferência: HTTP 201': (r) => r.status === 201 });
    check(repetida, {
      'repetição: mesma transferência': (r) => campo(r, 'id') === campo(primeira, 'id'),
      'repetição: marcada como repetida': (r) => r.headers['Idempotency-Replayed'] === 'true',
    });
    check(depois, { 'repetição: debitou uma vez só': (s) => antes - s === valor });

    const estorno = estornar(token, campo(primeira, 'id'));
    check(estorno, { 'estorno: status ESTORNADA': (r) => campo(r, 'status') === 'ESTORNADA' });
  });

  group('pix recebido', () => {
    const evento = idUnico('smoke-pix');
    const primeiro = receberPix(destino, 500, evento);
    const reenvio = receberPix(destino, 500, evento);
    check(primeiro, { 'pix: PROCESSADO': (r) => campo(r, 'status') === 'PROCESSADO' });
    check(reenvio, { 'pix reenviado: JA_PROCESSADO': (r) => campo(r, 'status') === 'JA_PROCESSADO' });
  });
}

export const handleSummary = gerarResumo('smoke');
